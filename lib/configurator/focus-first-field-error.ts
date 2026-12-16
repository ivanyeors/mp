export const FIELD_ERROR_ATTR = "data-field-error-key";

export function fieldErrorId(key: string): string {
  return `field-error-${key}`;
}

export function fieldErrorProps(key: string, errors: Record<string, string>) {
  return {
    "data-field-error-key": key,
    "aria-invalid": Boolean(errors[key]),
    "aria-describedby": errors[key] ? fieldErrorId(key) : undefined,
  };
}

export function firstFieldWithError(
  root: ParentNode,
  errors: Record<string, string>,
): HTMLElement | null {
  for (const el of root.querySelectorAll<HTMLElement>(`[${FIELD_ERROR_ATTR}]`)) {
    const keys = (el.getAttribute(FIELD_ERROR_ATTR) ?? "").split(/\s+/);
    if (keys.some((key) => errors[key])) return el;
  }
  return null;
}

export function focusFirstFieldError(
  root: ParentNode | null,
  errors: Record<string, string>,
): HTMLElement | null {
  const target = root ? firstFieldWithError(root, errors) : null;
  if (!target) return null;
  const reduceMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
  target.focus({ preventScroll: true });
  target.scrollIntoView({ block: "center", behavior: reduceMotion ? "auto" : "smooth" });
  return target;
}

export function focusFirstFieldErrorAfterRender(
  root: () => ParentNode | null,
  errors: Record<string, string>,
): void {
  requestAnimationFrame(() => {
    focusFirstFieldError(root(), errors);
  });
}
