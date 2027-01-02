/**
 * Resolves any static file in `apps/web/public/` to a content-hashed URL (`?h=<sha256-8>`)
 * computed automatically during Vite build/startup. Changing a single byte of any logo,
 * meme, avatar, or banner immediately invalidates both browser and Cloudflare edge caches —
 * even without bumping `APP_VERSION`.
 */
export function assetUrl(path: string): string {
  const hash = __PUBLIC_ASSET_HASHES__[path];
  return hash ? `${path}?h=${hash}` : path;
}
