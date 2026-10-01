/**
 * Item slug rule (spec §4) — dependency-free, so client modules (the
 * request list) can use it without pulling in server code.
 */
export const ITEM_SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/**
 * True when a request path can't be a real catalog page: it doesn't
 * decode, or its decoded form still holds a "%" (no slug may contain one).
 * Next decodes route params a second time while matching prerendered
 * paths and would answer such URLs with a 500; proxy.ts turns them into
 * a 404 first.
 */
export function isUndecodablePath(pathname: string): boolean {
  try {
    return decodeURIComponent(pathname).includes("%");
  } catch {
    return true;
  }
}
