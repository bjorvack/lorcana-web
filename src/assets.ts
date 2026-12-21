/** Build-time content hash of public/ (see vite.config.ts). */
declare const __ASSET_VERSION__: string | undefined;

/** The version query appended to every fetched public asset. */
export const ASSET_VERSION: string =
  typeof __ASSET_VERSION__ === 'undefined' ? 'dev' : __ASSET_VERSION__;

/** The `?v=<hash>` suffix: a changed asset gets a new URL, so no stale cache hit. */
export const VERSION_QUERY = `?v=${ASSET_VERSION}`;

/** Appends the asset version to a public asset URL. */
export const versioned = (url: string): string => `${url}${VERSION_QUERY}`;
