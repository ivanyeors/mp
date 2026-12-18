import { readdirSync, readFileSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import { join, relative, sep } from "node:path";
import { describe, expect, it } from "vitest";
import nextConfig from "@/next.config";

const picomatch = createRequire(import.meta.url)("next/dist/compiled/picomatch") as (
  glob: string,
  options: { dot: boolean; contains: boolean },
) => (path: string) => boolean;

const READS_HARNESS = /\b(startChat|replyToCustomer)\(/;

function routeFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (name === "__tests__" || name === "node_modules") return [];
    return statSync(path).isDirectory() ? routeFiles(path) : /^route\.tsx?$/.test(name) ? [path] : [];
  });
}

const routes = () =>
  routeFiles(join(process.cwd(), "app"))
    .filter((f) => READS_HARNESS.test(readFileSync(f, "utf8")))
    .map((f) => relative(process.cwd(), f).split(sep).join("/").replace(/^app/, "").replace(/\/route\.tsx?$/, ""));

const tracedFor = (route: string) =>
  Object.entries(nextConfig.outputFileTracingIncludes ?? {})
    .filter(([glob]) => picomatch(glob, { dot: true, contains: true })(route))
    .flatMap(([, includes]) => includes);

describe("company/chat reaches every route that starts a chat or runs the reply job", () => {
  it("finds those routes", () => {
    expect(routes().sort()).toEqual(["/api/support/chat", "/api/support/chat/[id]/messages"]);
  });

  it("traces company/chat/**/*.md (router.md, flags.md) into each, as the loader reads them at run time", () => {
    for (const route of routes()) expect([route, tracedFor(route)]).toEqual([route, expect.arrayContaining(["./company/chat/**/*.md"])]);
  });
});
