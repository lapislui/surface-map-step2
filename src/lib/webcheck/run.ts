import "server-only";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { DATA_DIR } from "../converter/import";
import type { SurfaceModel } from "../converter/types";
import { SCANS_PREFIX, blobEnabled, writeBlob } from "../surface/blob";
import { db, dbLatestScan, readDbScan, saveDbScan, toJsonb } from "../surface/db";
import { getTarget } from "../surface/load";
import { mergeWebCheck } from "./merge";
import { probeHost } from "./probe";
import { openBrowser } from "./screenshot";
import type { CheckProgress, HostResult } from "./types";

// A web check is a list of hosts in the database, worked through a few at a time. Each
// step is one short request, so a long check fits the host's time limit, survives a closed
// tab, and two open tabs never check the same host twice.

const BATCH = 4;
const STALE = "5 minutes"; // longer than any step can run
const MAX_ATTEMPTS = 2;

/** In-scope names that resolve. Names that are an alias for another company's server are listed apart. */
export function checkableHosts(m: SurfaceModel) {
  const own = (n: string) => n === m.meta.target || n.endsWith("." + m.meta.target);
  const hosts = m.hosts.filter((h) => h.inScope && h.resolved && !h.name.startsWith("*"));
  const outside = hosts.filter((h) => h.cnames.some((c) => !own(c)));
  return { own: hosts.filter((h) => !outside.includes(h)).map((h) => h.name), outside: outside.map((h) => h.name) };
}

/** The target's latest scan. One that only exists in Blob or data/scans is added to the database first. */
async function loadModel(targetId: string): Promise<SurfaceModel> {
  const stamp = await dbLatestScan(targetId);
  const stored = stamp ? await readDbScan(stamp) : null;
  if (stored) return stored;
  const model = (await getTarget(targetId))?.model;
  if (!model) throw new Error("This target no longer exists. Import its scan again.");
  await saveDbScan(targetId, model);
  return model;
}

/** Starts a check. Call only after the user confirmed they have permission. */
export async function startCheck(targetId: string, opts: { includeOutside: boolean }): Promise<void> {
  const { own, outside } = checkableHosts(await loadModel(targetId));
  const hosts = opts.includeOutside ? [...own, ...outside] : own;
  if (!hosts.length) throw new Error("None of this target's names point at a server, so there is nothing to check.");
  // One statement; the unique index makes a second click (or tab) join the open check.
  await (await db()).query(
    `with c as (insert into web_checks (target_id) values ($1)
                on conflict (target_id) where status in ('running', 'finishing') do nothing returning id)
     insert into web_check_hosts (check_id, host) select c.id, h from c, unnest($2::text[]) h`,
    [targetId, hosts],
  );
}

export async function stopCheck(targetId: string) {
  await (await db()).query("update web_checks set status = 'stopped', finished_at = now() where target_id = $1 and status = 'running'", [targetId]);
}

const PROGRESS = `
  select c.id, c.status, c.confirmed_at,
         count(*)::int as total, count(h.done_at)::int as finished,
         count(*) filter (where jsonb_array_length(h.result->'pages') > 0)::int as live,
         count(*) filter (where jsonb_path_exists(h.result, '$.pages[*].screenshot'))::int as screenshots
  from web_checks c join web_check_hosts h on h.check_id = c.id`;

async function progress(where: string, value: string): Promise<CheckProgress | null> {
  const pool = await db();
  const { rows } = await pool.query<{
    id: string; status: CheckProgress["status"]; confirmed_at: Date; total: number; finished: number; live: number; screenshots: number;
  }>(`${PROGRESS} where ${where} group by c.id order by c.confirmed_at desc limit 1`, [value]);
  const r = rows[0];
  if (!r) return null;
  const recent = await pool.query<{ host: string; live: boolean; note: string | null }>(
    `select host, jsonb_array_length(result->'pages') > 0 as live, result->>'note' as note
     from web_check_hosts where check_id = $1 and done_at is not null order by done_at desc, host limit 8`,
    [r.id],
  );
  return {
    id: r.id,
    status: r.status,
    startedAt: r.confirmed_at.toISOString(),
    total: r.total,
    finished: r.finished,
    live: r.live,
    screenshots: r.screenshots,
    recent: recent.rows.map((x) => ({ host: x.host, live: x.live, note: x.note ?? undefined })),
  };
}

export const latestCheck = (targetId: string) => progress("c.target_id = $1", targetId);

/** Checks the next few hosts and, when none are left, adds everything to the target. */
export async function stepCheck(checkId: string): Promise<CheckProgress | null> {
  const pool = await db();
  const { rows } = await pool.query<{ target_id: string; host: string; attempts: number }>(
    `update web_check_hosts w set attempts = attempts + 1, claimed_at = now()
     from web_checks c
     where c.id = w.check_id and c.status = 'running' and w.check_id = $1 and w.host in (
       select host from web_check_hosts
       where check_id = $1 and done_at is null and (claimed_at is null or claimed_at < now() - interval '${STALE}')
       order by host limit ${BATCH} for update skip locked)
     returning c.target_id, w.host, w.attempts`,
    [checkId],
  );

  if (rows.length) {
    const save = (r: HostResult) => pool.query("update web_check_hosts set result = $3::jsonb, done_at = now() where check_id = $1 and host = $2", [checkId, r.host, toJsonb(r)]);
    // A host that already took a whole step down with it is given up on, not retried forever.
    const todo = rows.filter((r) => r.attempts <= MAX_ATTEMPTS);
    for (const r of rows) if (!todo.includes(r)) await save({ host: r.host, pages: [], note: "Check did not finish" });
    const browser = todo.length
      ? await openBrowser().catch((e: unknown) => {
          console.error("No browser for screenshots:", e instanceof Error ? e.message : e);
          return undefined;
        })
      : undefined;
    try {
      await Promise.all(
        todo.map(async (r) => {
          const result = await probeHost(r.host, { browser, saveScreenshot: (file, jpeg) => storeScreenshot(r.target_id, file, jpeg) }).catch((e: unknown) => {
            console.error(`Web check of ${r.host} failed:`, e instanceof Error ? e.message : e);
            return { host: r.host, pages: [], note: "Check failed" } satisfies HostResult;
          });
          await save(result);
        }),
      );
    } finally {
      await browser?.close().catch(() => undefined);
    }
  }

  await finishIfDone(checkId);
  return progress("c.id = $1", checkId);
}

async function storeScreenshot(targetId: string, file: string, jpeg: Buffer) {
  if (blobEnabled()) return writeBlob(`${SCANS_PREFIX}${targetId}/screenshots/${file}`, jpeg, "image/jpeg");
  const dir = path.join(DATA_DIR, targetId, "screenshots");
  await mkdir(dir, { recursive: true });
  await writeFile(path.join(dir, file), jpeg);
}

async function finishIfDone(checkId: string) {
  const pool = await db();
  // Only one request gets to merge; if it dies, another may take over after a while.
  const { rows } = await pool.query<{ target_id: string }>(
    `update web_checks set status = 'finishing', finishing_at = now()
     where id = $1 and (status = 'running' or (status = 'finishing' and finishing_at < now() - interval '${STALE}'))
       and not exists (select 1 from web_check_hosts where check_id = $1 and done_at is null)
     returning target_id`,
    [checkId],
  );
  if (!rows.length) return;
  const targetId = rows[0].target_id;
  try {
    const { rows: results } = await pool.query<{ result: HostResult }>("select result from web_check_hosts where check_id = $1", [checkId]);
    await saveDbScan(targetId, mergeWebCheck(await loadModel(targetId), results.map((r) => r.result), new Date()));
    await pool.query("update web_checks set status = 'done', finished_at = now() where id = $1", [checkId]);
  } catch (e) {
    await pool.query("update web_checks set status = 'running' where id = $1", [checkId]);
    throw e;
  }
}
