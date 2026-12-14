import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { buttonVariants } from "@/components/ui/button";

const css = readFileSync(join(process.cwd(), "app/globals.css"), "utf8");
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

  it("brand colours are the same in light and dark mode", () => {
    expect(css).toContain("--brand-gradient:");
    expect(darkBlock).not.toContain("--brand-");
  });
});
