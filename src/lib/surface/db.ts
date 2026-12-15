import { Pool } from "pg";
import type { SurfaceModel } from "../converter/types";

// Converted scans in Postgres (Neon on Vercel, any Postgres elsewhere). Server side
// only. Every import is a new row in `scans`, so earlier scans of a target are kept;
// the site shows the latest one. The views give plain tables for running SQL by hand.

const SCHEMA = `
create table if not exists targets (
  id         text primary key,
  domain     text not null,
  created_at timestamptz not null default now()
);
create table if not exists scans (
  id          bigint generated always as identity primary key,
  target_id   text not null references targets(id) on delete cascade,
  scanned_at  timestamptz not null,
  imported_at timestamptz not null default now(),
  model       jsonb not null
);
create index if not exists scans_latest on scans (target_id, id desc);

create table if not exists web_checks (
  id           uuid primary key default gen_random_uuid(),
  target_id    text not null references targets(id) on delete cascade,
  confirmed_at timestamptz not null default now(), -- when permission to check the sites was confirmed
  status       text not null default 'running',
  finishing_at timestamptz,
  finished_at  timestamptz
);
create unique index if not exists web_checks_one_open on web_checks (target_id) where status in ('running', 'finishing');
create table if not exists web_check_hosts (
  check_id   uuid not null references web_checks(id) on delete cascade,
  host       text not null,
  attempts   int not null default 0,
  claimed_at timestamptz,
  done_at    timestamptz,
  result     jsonb,
  primary key (check_id, host)
);

create or replace view latest_scans as
  select distinct on (target_id) * from scans order by target_id, id desc;
create or replace view latest_hosts as
  select s.target_id, h->>'name' as host, (h->>'inScope')::boolean as in_scope, (h->>'resolved')::boolean as resolved,
         (h->>'live')::boolean as live, h->'ips' as ips, h->'cnames' as cnames, h->'discoveredBy' as discovered_by
  from latest_scans s, jsonb_array_elements(s.model->'hosts') h;
create or replace view latest_ips as
  select s.target_id, i->>'ip' as ip, i->>'provider' as provider, i->>'kind' as kind, i->'hosts' as hosts
  from latest_scans s, jsonb_array_elements(s.model->'ips') i;
create or replace view latest_findings as
  select s.target_id, f->>'severity' as severity, f->>'title' as title, f->'assets' as assets, f->>'recommendation' as recommendation
  from latest_scans s, jsonb_array_elements(s.model->'findings') f;
`;

// Hosted URLs say "sslmode=require", which newer pg versions will stop verifying: ask for the full check.
const url = () => (process.env.DATABASE_URL || process.env.POSTGRES_URL)?.replace(/sslmode=(require|prefer|verify-ca)\b/, "sslmode=verify-full");

/** The database is used whenever one is linked (DATABASE_URL). */
export const dbEnabled = () => !!url();

let pool: Pool | undefined;
let ready: Promise<void> | undefined;

export async function db(): Promise<Pool> {
  if (!pool) {
    pool = new Pool({ connectionString: url(), max: 5, idleTimeoutMillis: 10_000, connectionTimeoutMillis: 15_000 });
    // An idle connection dropped by the server must not crash the process.
    pool.on("error", (e) => console.error("Database connection lost:", e.message));
  }
  ready ??= createSchema(pool).catch((e) => {
    ready = undefined; // try again on the next request
    throw e;
  });
  await ready;
  return pool;
}

async function createSchema(p: Pool) {
  const { rows } = await p.query<{ ok: boolean }>("select to_regclass('latest_findings') is not null and to_regclass('web_check_hosts') is not null as ok");
  if (rows[0].ok) return;
  const c = await p.connect();
  try {
    await c.query("begin");
    await c.query("select pg_advisory_xact_lock(727001)"); // two first requests at once
    await c.query(SCHEMA);
    await c.query("commit");
  } catch (e) {
    await c.query("rollback").catch(() => undefined);
    throw e;
  } finally {
    c.release();
  }
}

/** Closes the pool so a command-line run can exit. */
export async function closeDb() {
  await pool?.end();
  pool = ready = undefined;
}

export async function dbScanIds(): Promise<string[]> {
  if (!dbEnabled()) return [];
  const { rows } = await (await db()).query<{ target_id: string }>("select distinct target_id from scans");
  return rows.map((r) => r.target_id);
}

/** "<row id>:<import time>" of a target's latest scan, or null when the database does not have it.
 *  The time keeps a cached page from surviving a switch to another database. */
export async function dbLatestScan(targetId: string): Promise<string | null> {
  if (!dbEnabled()) return null;
  const { rows } = await (await db()).query<{ stamp: string }>("select id || ':' || extract(epoch from imported_at) as stamp from scans where target_id = $1 order by id desc limit 1", [targetId]);
  return rows[0]?.stamp ?? null;
}

export async function readDbScan(stamp: string): Promise<SurfaceModel | null> {
  const { rows } = await (await db()).query<{ model: SurfaceModel }>("select model from scans where id = $1", [stamp.split(":")[0]]);
  return rows[0]?.model ?? null;
}

/** JSON for a jsonb column: Postgres cannot store the \u0000 character. */
export const toJsonb = (v: unknown) => JSON.stringify(v).replace(/(?<!\\)((?:\\\\)*)\\u0000/g, "$1");

export async function saveDbScan(targetId: string, model: SurfaceModel) {
  // One statement, so a target never exists without its scan.
  const json = toJsonb(model);
  await (await db()).query(
    `with t as (
       insert into targets (id, domain) values ($1, $2)
       on conflict (id) do update set domain = excluded.domain returning id
     )
     insert into scans (target_id, scanned_at, model) select id, $3, $4::jsonb from t`,
    [targetId, model.meta.target, model.meta.scannedAt, json],
  );
}
