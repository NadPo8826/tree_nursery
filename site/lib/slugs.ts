/**
 * Item slug rule (spec §4) — dependency-free, so client modules (the
 * request list) can use it without pulling in server code.
 */
export const ITEM_SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
