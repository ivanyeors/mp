// Unit tests for the local `mp` rules, run through ESLint's RuleTester with
// the TypeScript parser so JSX and TS syntax parse as they do in the repo.
// typescript-eslint is not a direct dependency; its parser comes from the
// eslint-config-next/typescript config the repo already loads.
import { RuleTester } from "eslint";
import nextTs from "eslint-config-next/typescript";
import { describe, it } from "vitest";
import brandName from "./brand-name.mjs";
import noComment from "./no-comment.mjs";
import noEffect from "./no-effect.mjs";
import noNativeDateInput from "./no-native-date-input.mjs";
import noNativeSelect from "./no-native-select.mjs";
import positionedScroller from "./positioned-scroller.mjs";
import telegramLink from "./telegram-link.mjs";

RuleTester.describe = describe;
RuleTester.it = it;

const parser = nextTs.find((config) => config.languageOptions?.parser)?.languageOptions?.parser;

const tester = new RuleTester({
  languageOptions: {
    parser,
    parserOptions: { ecmaFeatures: { jsx: true } },
  },
});

const effect = (line: number, name = "useEffect") => ({ messageId: "effect", line, data: { name } });
const alias = (line: number, name: string) => effect(line, `${name} (an alias of an effect hook)`);

tester.run("mp/no-effect", noEffect, {
  valid: [
    "useMemo(() => 1, []);",
    "useSyncExternalStore(subscribe, getSnapshot);",
    "const useEffectLike = 1; useEffectLike;",
    'const k = "use" + "Effect"; obj[k];',
    'const s = "useEffect is mentioned in a string";',
  ],
  invalid: [
    { code: "useEffect(() => {}, []);", errors: [effect(1)] },
    { code: "useLayoutEffect(() => {});", errors: [effect(1, "useLayoutEffect")] },
    { code: "useInsertionEffect(() => {});", errors: [effect(1, "useInsertionEffect")] },
    { code: "React.useEffect(() => {}, []);", errors: [effect(1)] },
    {
      code: 'import { useEffect } from "react";\nuseEffect(() => {});',
      errors: [effect(1), effect(2)],
    },
    {
      code: 'import { useEffect as onMount } from "react";\nonMount(() => {});',
      errors: [effect(1), alias(2, "onMount")],
    },
    {
      code: "const onMount = useEffect;\nonMount(() => {}, []);",
      errors: [effect(1), alias(2, "onMount")],
    },
    {
      code: "const onMount = React.useEffect;\nconst again = onMount;\nagain(() => {});",
      errors: [effect(1), alias(2, "onMount"), alias(3, "again")],
    },
    {
      code: "const { useEffect: onMount } = React;\nonMount(() => {}, []);",
      errors: [effect(1), alias(2, "onMount")],
    },
    { code: 'React["useEffect"](() => {}, []);', errors: [effect(1)] },
    { code: "React[`useLayoutEffect`](() => {});", errors: [effect(1, "useLayoutEffect")] },
    { code: "(0, useEffect)(() => {}, []);", errors: [effect(1)] },
    { code: "useEffect.call(null, () => {}, []);", errors: [effect(1)] },
    { code: "useEffect!(() => {}, []);", errors: [effect(1)] },
    { code: "(useEffect as typeof useEffect)(() => {}, []);", errors: [effect(1), effect(1)] },
    {
      code: 'function C() {\n  onMount(() => {});\n}\nimport { useEffect as onMount } from "react";',
      errors: [alias(2, "onMount"), effect(4)],
    },
    { code: 'export { useEffect as useOnChange } from "react";', errors: [effect(1)] },
    { code: 'export * from "react";', errors: [effect(1, 'export * from "react"')] },
    {
      code: 'import { useIsomorphicLayoutEffect } from "framer-motion";\nuseIsomorphicLayoutEffect(() => {});',
      errors: [effect(1, "useIsomorphicLayoutEffect"), effect(2, "useIsomorphicLayoutEffect")],
    },
    {
      code: 'import { useImmediateEffect, useOnValueChange, useOnElementChange } from "@dnd-kit/react/hooks";',
      errors: [effect(1, "useImmediateEffect"), effect(1, "useOnValueChange"), effect(1, "useOnElementChange")],
    },
    { code: 'import { useUnmountEffect } from "framer-motion";', errors: [effect(1, "useUnmountEffect")] },
  ],
});

const line = (n: number) => ({ messageId: "comment", line: n });

tester.run("mp/no-comment", noComment, {
  valid: [
    "const a = 1;",
    "// ponytail: linear scan, fine below 1,000 rows; index it past that\nconst a = 1;",
    "// ponytail: one shortcut\n// two\n// three\n// four lines is the limit\nconst a = 1;",
    "/** ponytail: JSDoc-style shortcut note */\nconst a = 1;",
    { code: "// @vitest-environment jsdom\nconst a = 1;", filename: "lib/x.test.ts" },
    { code: "// @vitest-environment happy-dom\nconst a = 1;", filename: "components/x.spec.tsx" },
    'readFileSync(/*turbopackIgnore: true*/ path, "utf8");',
    '"use client";\nconst a = 1;',
    '"use server";\nexport async function f() {}',
    'export async function f() {\n  "use cache: remote";\n}',
  ],
  invalid: [
    { code: "// a note\nconst a = 1;", errors: [line(1)] },
    { code: "// one run\n// of three\n// line comments\nconst a = 1;", errors: [line(1), line(2), line(3)] },
    { code: "/**\n * JSDoc is a comment,\n * counted per line\n */\nexport function f() {}", errors: [line(1), line(2), line(3), line(4)] },
    { code: "const el = <div>{/* a JSX comment */}</div>;", errors: [line(1)] },
    { code: "const el = (\n  <div>\n    {/* two\n        lines */}\n  </div>\n);", errors: [line(3), line(4)] },
    { code: "const a = 1; // trailing\nconst b = 2; // trailing\n", errors: [line(1), line(2)] },
    {
      code: "// ponytail: one\n// two\n// three\n// four\n// five is past the limit\n// six\nconst a = 1;",
      errors: [line(5), line(6)],
    },
    {
      code: "/* ponytail: one\n   two\n   three\n   four\n   five */\nconst a = 1;",
      errors: [line(5)],
    },
    { code: "// note: ponytail: not at the start\nconst a = 1;", errors: [line(1)] },
    { code: "// eslint-disable-next-line no-console\nconsole.log(1);", errors: [line(1)] },
    { code: "// @ts-expect-error not a directive this codebase uses\nconst a: number = '';", errors: [line(1)] },
    { code: "/* webpackIgnore: true */\nconst a = 1;", errors: [line(1)] },
    {
      code: "// @vitest-environment mount_only_the_link_opens_once\nconst a = 1;",
      filename: "lib/x.test.ts",
      errors: [line(1)],
    },
    { code: "// @vitest-environment jsdom\nconst a = 1;", filename: "lib/x.ts", errors: [line(1)] },
    { code: "const a = 1;\n// @vitest-environment jsdom", filename: "lib/x.test.ts", errors: [line(2)] },
    { code: "// a note\n// @vitest-environment jsdom\nconst a = 1;", filename: "lib/x.test.ts", errors: [line(1), line(2)] },
    { code: "#! reloads on identity params only\nconst a = 1;", errors: [line(1)] },
    { code: '"mount-only: the link opens once";\nconst a = 1;', errors: [{ messageId: "string", line: 1 }] },
    { code: "function f() {\n  `a template note`;\n}", errors: [{ messageId: "string", line: 2 }] },
    { code: 'const a = 1;\n"use client";', errors: [{ messageId: "string", line: 2 }] },
  ],
});

const tg = 'import { sendTelegram } from "@/lib/telegram/notify";\n';
const raw = (line: number) => ({ messageId: "rawUrl", line });

tester.run("mp/telegram-link", telegramLink, {
  valid: [
    tg + "const url = `${origin}/settings/results/${id}`;",
    tg + "const maps = `https://search.google.com/local/reviews?placeid=${placeId}`;",
    tg + "const path = `${origin}${statusPath}`;",
    tg + "const line = `Chat ID: ${chatId}`;",
    tg + "const line = `Payment link ${link}`;",
    "const email = `Platform: ${platformUrl}`;",
  ],
  invalid: [
    { code: tg + "const line = `Platform: ${platformUrl}`;", errors: [raw(2)] },
    { code: tg + "const line = `View more: ${origin}/settings/results/${id}`;", errors: [raw(2)] },
    { code: tg + "const line = `Platform: ${getPublicOrigin(req)}/settings/results/${id}`;", errors: [raw(2)] },
    {
      code: 'import { telegramLink } from "@/lib/telegram/text";\nconst line = `${label}: ${a.url}`;',
      errors: [raw(2)],
    },
    {
      code: 'import { joinTelegram } from "@/lib/telegram/text";\nconst line = `${sentence}\\nOpen: ${origin}${path}`;',
      errors: [raw(2)],
    },
    { code: tg + "const line = `🔗 ${row.maps_uri ?? googleReviewsUrl()}`;", errors: [raw(2)] },
  ],
});

const unpositioned = (line: number) => ({ messageId: "static", line });

tester.run("mp/positioned-scroller", positionedScroller, {
  valid: [
    '<div className="relative flex-1 overflow-y-auto" />;',
    '<div className={cn("relative flex-1 space-y-8 overflow-y-auto", pad)} />;',
    '<div className="relative z-10 flex flex-col lg:absolute lg:inset-0 lg:overflow-y-auto" />;',
    '<div className="fixed inset-0 overflow-auto" />;',
    '<div className={cn("flex-1", open ? "sticky top-0 overflow-y-scroll" : "hidden")} />;',
    '<div className="overflow-hidden truncate" />;',
    '<div className="text-overflow-auto-ish" />;',
    '<DialogContent className="max-h-[85vh] overflow-y-auto" />;',
    "<div className={panelClass} />;",
  ],
  invalid: [
    {
      code: '<div ref={previewPanelRef}\n  className={cn("flex-1 space-y-8 overflow-y-auto", configuratorPreviewPadClassName)} />;',
      errors: [unpositioned(2)],
    },
    { code: '<div className="flex-1 overflow-y-auto px-5 py-6" />;', errors: [unpositioned(1)] },
    { code: '<div className="w-full overflow-auto" />;', errors: [unpositioned(1)] },
    { code: '<aside className="lg:overflow-y-auto" />;', errors: [unpositioned(1)] },
    { code: "<div className={`max-h-64 overflow-x-auto ${gap}`} />;", errors: [unpositioned(1)] },
    { code: '<div className={clsx("flex-1", "overflow-y-scroll")} />;', errors: [unpositioned(1)] },
  ],
});

const nativeDate = (type: string) => ({ messageId: "nativeDate", line: 1, data: { type } });
const nativeTime = (type: string) => ({ messageId: "nativeTime", line: 1, data: { type } });

tester.run("mp/no-native-date-input", noNativeDateInput, {
  valid: [
    '<DatePicker value={day} onChange={setDay} />;',
    '<TimePicker value={start} onChange={setStart} />;',
    '<input type="text" name="date" />;',
    '<Input type="number" />;',
    "<input type={kind} />;",
    'const field = { type: "date" };',
  ],
  invalid: [
    { code: '<input type="date" />;', errors: [nativeDate("date")] },
    { code: '<Input type="datetime-local" value={v} />;', errors: [nativeDate("datetime-local")] },
    { code: "<Input type={'month'} />;", errors: [nativeDate("month")] },
    { code: "<input type={`week`} />;", errors: [nativeDate("week")] },
    { code: '<input type="Date" />;', errors: [nativeDate("Date")] },
    { code: '<Input type="time" value={start} />;', errors: [nativeTime("time")] },
    { code: "<input type={`time`} step={900} />;", errors: [nativeTime("time")] },
  ],
});

tester.run("mp/no-native-select", noNativeSelect, {
  valid: [
    '<Select value={kind} onValueChange={setKind}><SelectItem value="a">A</SelectItem></Select>;',
    '<Select name="status" defaultValue="" />;',
    "<Foo.select />;",
    '<input type="text" name="select" />;',
  ],
  invalid: [
    { code: '<select value={kind} onChange={pick}><option value="a">A</option></select>;', errors: [{ messageId: "nativeSelect", line: 1 }] },
    { code: '<select name="status" />;', errors: [{ messageId: "nativeSelect", line: 1 }] },
  ],
});

const brand = (found: string) => ({ messageId: "brand", data: { found } });

tester.run("mp/brand-name", brandName, {
  valid: [
    'const name = "Mpillow Premium";',
    "const line = `Your ${size} Mbolster`;",
    "const el = <p>Mpillow Basic</p>;",
    "expect(words).not.toMatch(/money pillow/i);",
    'const unrelated = "pillow money";',
  ],
  invalid: [
    { code: 'const name = "Money Pillow";', errors: [brand("Money Pillow")] },
    { code: 'const name = "the moneypillow shop";', errors: [brand("moneypillow")] },
    { code: "const line = `Money-Pillows for ${who}`;", errors: [brand("Money-Pillows")] },
    { code: "const el = <p>Welcome to Money  Pillow</p>;", errors: [brand("Money  Pillow")] },
    { code: 'const el = <img alt="A Money Pillow" />;', errors: [brand("Money Pillow")] },
  ],
});
