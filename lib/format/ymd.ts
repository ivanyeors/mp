const YMD = /^\d{4}-\d{2}-\d{2}$/;

export function isYmd(value: string | undefined): value is string {
  return !!value && YMD.test(value);
}
