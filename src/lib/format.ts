// Plain helpers usable from both server and client components.

/** Fixed locale + UTC so server and client render the same string. */
export const fmtDate = (iso: string) =>
  new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

export const shotUrl = (scanId: string, file: string) =>
  `/shots/${encodeURIComponent(scanId)}/${encodeURIComponent(file)}`;

export const hostHref = (id: string, host: string) => `/targets/${id}/hosts/${encodeURIComponent(host)}`;
