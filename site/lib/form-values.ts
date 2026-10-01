/** A number from a form field, or the fallback when it's empty or not a number. */
export function formNumber(formData: FormData, key: string, fallback = 0): number {
  const v = Number(formData.get(key));
  return Number.isFinite(v) ? v : fallback;
}
