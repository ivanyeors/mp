import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { loadBindings, transform } from "next/dist/build/swc/index.js";
import { beforeAll, describe, expect, it } from "vitest";

async function built(file: string, env: "production" | "development"): Promise<string> {
  const out = await transform(readFileSync(file, "utf8"), {
    filename: file,
    jsc: {
      parser: { syntax: "typescript", tsx: file.endsWith(".tsx") },
      target: "es2022",
      transform: {
        react: { runtime: "automatic" },
        optimizer: { simplify: true, globals: { typeofs: { window: "object" }, envs: { NODE_ENV: JSON.stringify(env) } } },
      },
      minify: { compress: { dead_code: true, unused: true, passes: 2 }, mangle: false },
    },
    minify: true,
    module: { type: "es6" },
  });
  return out.code as string;
}

const HOOK = "hooks/use-star-catch.ts";
const SCENE = "components/explore/explore-scene.ts";
const EXPERIENCE = "components/explore/explore-experience.tsx";
const PAGE = "app/[lang]/explore/page.tsx";

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    if (statSync(p).isDirectory()) return f === "__tests__" ? [] : sources(p);
    return /\.(ts|tsx)$/.test(f) && !/\.(test|check)\.tsx?$/.test(f) ? [p] : [];
  });
}

beforeAll(async () => {
  await loadBindings();
}, 60_000);

describe("dev hooks are dead code in a production build (Next's own SWC, NODE_ENV inlined)", () => {
  it.each([
    [HOOK, ["__starCatch", ".taps.push(", "dev.current.runId="]],
    [SCENE, ["__starCatch", "createFxDemo("]],
    [PAGE, ["parseFxDemo(", "isHeldSheepState(", "Number(bloom)", /"1"===launched|launched==="1"/]],
  ] as [string, (string | RegExp)[]][])("%s keeps no dev hook", async (file, hooks) => {
    const prod = await built(file, "production");
    const dev = await built(file, "development");
    const has = (code: string, hook: string | RegExp) => (typeof hook === "string" ? code.includes(hook) : hook.test(code));
    for (const hook of hooks) {
      expect(has(dev, hook), `${hook} in the development build`).toBe(true);
      expect(has(prod, hook), `${hook} survives the production build of ${file}`).toBe(false);
    }
    expect(prod).not.toContain("NODE_ENV");
  });

  it("the page passes no held sheep, no fx demo, the real launch date and the real flowers in production", async () => {
    const prod = await built(PAGE, "production");
    expect(prod).toMatch(/sheepHold:null/);
    expect(prod).toMatch(/fxDemo:null/);
    expect(prod).toMatch(/launchAt:Date\.parse\(EXPLORE_LAUNCH_AT\)/);
    expect(prod).toMatch(/flowers:flowers[,}]/);
  });

  it("the scene is created with dev off in production", async () => {
    expect(await built(EXPERIENCE, "production")).toMatch(/dev:!1[,}]/);
    expect(await built(EXPERIENCE, "development")).toMatch(/dev:!0[,}]/);
  });

  it("no module of the game, its page or its hook names __starCatch once built for production", async () => {
    const files = [...sources("components/explore"), ...sources("lib/star-catch"), ...sources("app/[lang]/explore"), HOOK];
    const left: string[] = [];
    for (const f of files) if ((await built(f, "production")).includes("__starCatch")) left.push(f);
    expect(files.length).toBeGreaterThan(20);
    expect(left).toEqual([]);
  }, 60_000);
});
