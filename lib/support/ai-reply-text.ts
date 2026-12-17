export const NAMED_LINK = /\[([^\]]*)\]\(([^)\s]*)\)/g;
export const BOLD = /\*\*([^*]+)\*\*|__([^_]+)__/g;

export function absoluteTarget(target: string, origin: string): string {
  return target.startsWith("/") && !target.startsWith("//") ? `${origin.replace(/\/$/, "")}${target}` : target;
}

export function aiReplyAsPlainText(text: string, origin = ""): string {
  return text
    .replace(NAMED_LINK, (_, words: string, target: string) => `${words}: ${origin ? absoluteTarget(target, origin) : target}`)
    .replace(BOLD, (_, a: string | undefined, b: string | undefined) => a ?? b ?? "")
    .trim();
}
