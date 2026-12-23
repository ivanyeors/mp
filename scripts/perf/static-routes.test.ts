// @vitest-environment node
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";

const script = path.join(import.meta.dirname, "static-routes.mjs");
const listed = [...readFileSync(script, "utf8").split("const PRERENDERED = [")[1]!.split("];")[0]!.matchAll(/"([^"]+)"/g)].map((m) => m[1]!);

function guard(saved: string[], tags = "db:products") {
  const build = mkdtempSync(path.join(tmpdir(), "static-routes-"));
  mkdirSync(path.join(build, "server/app"), { recursive: true });
  const routes = Object.fromEntries(saved.map((srcRoute) => [srcRoute.replace("[lang]", "en-US"), { srcRoute }]));
  writeFileSync(path.join(build, "prerender-manifest.json"), JSON.stringify({ routes, dynamicRoutes: {} }));
  writeFileSync(path.join(build, "server/app/en-US.meta"), JSON.stringify({ headers: { "x-next-cache-tags": tags } }));
  const run = spawnSync(process.execPath, [script, build], { encoding: "utf8" });
  return { status: run.status, said: run.stdout + run.stderr };
}

describe("the build guard", () => {
  it("passes a build that saves the listed pages alone", () => {
    const { status, said } = guard(listed);
    expect(status).toBe(0);
    expect(said).not.toContain("warning");
  });

  it.each([
    "/[lang]/account",
    "/[lang]/account/orders/[orderNumber]",
    "/[lang]/settings",
    "/[lang]/results/[id]",
    "/[lang]/pay/[token]",
    "/[lang]/shop/checkout",
    "/[lang]/unsubscribe",
    "/[lang]/page-builder-preview",
    "/[lang]/page-builder-preview/[page]",
    "/[lang]/shop/filtered",
    "/[lang]/shop/[slug]/variant",
    "/[lang]/blog/filtered",
    "/[lang]/faq/question",
    "/[lang]/appointments/booking",
    "/[lang]/appointments/confirmed",
    "/api/account/orders",
  ])("fails a build that saves %s for every visitor", (route) => {
    const { status, said } = guard([...listed, route]);
    expect(status).toBe(1);
    expect(said).toContain(`${route} is saved`);
  });

  it("warns, and passes, when a listed page is rendered per visit or the database was down", () => {
    const { status, said } = guard(listed.filter((r) => r !== "/[lang]/shop"), "");
    expect(status).toBe(0);
    expect(said).toContain("warning: /[lang]/shop is rendered on every visit");
    expect(said).toContain("was the database reachable");
  });

  it("fails a saved page that read a table nothing drops it for", () => {
    expect(guard(listed, "db:products,db:customers")).toMatchObject({ status: 1 });
  });
});
