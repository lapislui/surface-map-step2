/**
 * Importing reads scan folders by path and writes to data/scans, so it only works
 * on the machine that holds the scans: in development, or in a production build
 * started with SURFACE_ALLOW_IMPORT=1 that only you can reach. Hosted copies
 * (Vercel: read-only file system) are view-only.
 */
export const importEnabled = () => process.env.NODE_ENV !== "production" || process.env.SURFACE_ALLOW_IMPORT === "1";
