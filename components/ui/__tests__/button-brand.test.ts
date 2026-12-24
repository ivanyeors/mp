import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { buttonVariants } from "@/components/ui/button";

const css = ["app/tailwind.css", "app/globals.css"].map((file) => readFileSync(join(process.cwd(), file), "utf8")).join("\n");
const darkBlock = css.slice(css.indexOf("\n.dark {"), css.indexOf("}", css.indexOf("\n.dark {")));

describe("brand buttons", () => {
  it("every variant is a pill", () => {
    for (const variant of ["default", "onColor", "destructive", "outline", "secondary", "ghost", "link"] as const) {
      expect(buttonVariants({ variant })).toContain("rounded-button");
    }
    expect(css).toContain("--radius-button: 9999px;");
  });

  it("primary is the filled brand gradient, never white or theme grey", () => {
    const primary = buttonVariants({ variant: "default" });
    expect(primary).toContain("btn-brand");
    expect(primary).not.toMatch(/\bbg-(white|primary)\b/);
  });

  it("secondary is the brand outline, tertiary and link carry brand text", () => {
    expect(buttonVariants({ variant: "outline" })).toContain("btn-brand-outline");
    expect(buttonVariants({ variant: "secondary" })).toContain("text-brand-ink");
    expect(buttonVariants({ variant: "link" })).toContain("link-brand");
  });

  it("white primary exists only as the on-colour variant", () => {
    expect(buttonVariants({ variant: "onColor" })).toContain("btn-on-color");
  });

  it("a dropdown field is not a brand button: plain border, field radius", () => {
    const field = buttonVariants({ variant: "field" });
    expect(field).toContain("rounded-field");
    expect(field).toContain("border");
    expect(field).not.toMatch(/btn-brand|brand-ink/);
    expect(readFileSync(join(process.cwd(), "components/ui/select.tsx"), "utf8")).toContain('variant="field"');
  });

  it("primary wears the dock's sheen and its hover noise stops for reduced motion", () => {
    const dock = readFileSync(join(process.cwd(), "components/ui/shadcn-io/dock/index.tsx"), "utf8");
    const sheen = /--brand-sheen: (.+);/.exec(css)?.[1] ?? "";
    expect(dock).toContain(sheen);
    const start = css.indexOf("@utility btn-brand {");
    const primary = css.slice(start, css.indexOf("@keyframes brand-noise-drift", start));
    expect(primary).toContain("animation: brand-noise-drift");
    expect(primary).toMatch(/prefers-reduced-motion: reduce\) \{\s+&:hover::after \{\s+animation: none/);
  });

  it("brand colours are the same in light and dark mode", () => {
    expect(css).toContain("--brand-gradient:");
    expect(darkBlock).not.toContain("--brand-");
  });
});
