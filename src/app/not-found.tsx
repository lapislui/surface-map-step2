import Link from "next/link";

export default function NotFound() {
  return (
    <main className="grid flex-1 place-items-center px-6 py-24 text-center">
      <div>
        <p className="font-mono text-xs uppercase tracking-[0.22em] text-signal">404 · off the map</p>
        <h1 className="mt-4 font-display text-5xl">Nothing charted here.</h1>
        <p className="mt-3 text-muted">That target, host or page isn&apos;t in any converted scan.</p>
        <Link href="/" className="mt-8 inline-block rounded-full bg-signal px-5 py-2.5 text-sm font-medium text-ink">
          Back to targets
        </Link>
      </div>
    </main>
  );
}
