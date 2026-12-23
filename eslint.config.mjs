import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";
import mp from "./eslint-rules/index.mjs";

// Lint has no warnings (agent-rails PRD, decision 2): every rule is `error` or
// off. ESLint's bulk suppressions (eslint-suppressions.json) only count rules
// set to `error`, and a warning nobody is made to fix is noise. So every rule
// any config below sets to `warn` is raised to `error` here, options kept,
// including the React Compiler rules this file used to downgrade and any
// `warn` a future eslint-config-next adds.
function promoteWarnings(configs) {
  return configs.map((config) => {
    if (!config.rules) return config;
    const rules = Object.fromEntries(
      Object.entries(config.rules).map(([name, value]) => {
        const [severity, ...options] = Array.isArray(value) ? value : [value];
        const isWarn = severity === "warn" || severity === 1;
        return [name, isWarn ? ["error", ...options] : value];
      }),
    );
    return { ...config, rules };
  });
}

const SHOPIFY_MESSAGE =
  "Nothing new integrates with Shopify: this platform replaces it (owner, 2026-10-21). " +
  "The Shopify integration is removed; what is left is the one-time customer import " +
  "(lib/customer-migration/) and the cutover (ADR 0029), run from scripts/. " +
  "Build this on this platform's own data instead.";

const SHOPIFY_TABLE_MESSAGE =
  "The shopify_* tables keep old rows only and nothing reads or writes them (analytics tracks this " +
  "site's sales, dated by Stripe: ADR 0036). Use this platform's own tables.";

const SCRIPTS_MESSAGE =
  "Product code does not import from scripts/: those are one-off operational scripts, not a library, " +
  "and scripts/ is exempt from the Shopify ban, so an import from there is a way around it. " +
  "Move what you need into lib/.";

// Each ban is a regex on the import string. A path with a segment that is
// exactly `shopify` covers `@/lib/shopify/...`, `@/lib/./shopify/...`,
// `../inventory/../shopify/...` and `@/app/api/shopify/...` (folders that
// are gone and stay gone), and leaves
// `@/lib/shopify-redirects` and `./shopify-csv` alone.
const SHOPIFY = { regex: "^@shopify/|(^|/)shopify(/|$)", message: SHOPIFY_MESSAGE };
const SCRIPTS = { regex: "(^|/)scripts(/|$)", message: SCRIPTS_MESSAGE };

const TOOLING = [".claude/**", "eslint-rules/**", "*.config.{js,mjs,cjs,ts,mts,cts}"];

// no-restricted-imports covers `import` and `export ... from`;
// no-restricted-syntax covers `import()` and `require()` whose source is a
// string or a template literal (any of its static parts).
// esquery reads `/.../` as the regex's bounds, so a `/` inside is /.
// ponytail: both read the import string, not the resolved file: a path that
// reaches a Shopify module without a `shopify` segment (a symlink, a tsconfig
// alias added for it, a computed import() source) still gets through. The
// upgrade is import/no-restricted-paths (eslint-config-next already loads
// eslint-plugin-import), which resolves the path first.
function banModules(...bans) {
  if (bans.length === 0) return { "no-restricted-imports": "off", "no-restricted-syntax": "off" };
  const esq = (regex) => regex.replaceAll("/", "\\u002F");
  return {
    "no-restricted-imports": ["error", { patterns: bans.map(({ regex, message }) => ({ regex, message })) }],
    "no-restricted-syntax": [
      "error",
      ...bans.flatMap(({ regex, message }) => [
        { selector: `ImportExpression[source.value=/${esq(regex)}/]`, message },
        { selector: `ImportExpression > TemplateLiteral > TemplateElement[value.cooked=/${esq(regex)}/]`, message },
        { selector: `CallExpression[callee.name='require'] > Literal[value=/${esq(regex)}/]`, message },
        { selector: `CallExpression[callee.name='require'] > TemplateLiteral > TemplateElement[value.cooked=/${esq(regex)}/]`, message },
      ]),
      // The shopify_* tables keep old rows only: nothing queries them.
      ...(bans.includes(SHOPIFY)
        ? [{ selector: "CallExpression[callee.property.name='from'] > Literal.arguments:first-child[value=/^shopify_/]", message: SHOPIFY_TABLE_MESSAGE }]
        : []),
    ],
  };
}

const eslintConfig = defineConfig([
  ...promoteWarnings([...nextVitals, ...nextTs]),
  {
    // ESLint directive comments (`eslint-disable`, `/* eslint ... */`) do
    // nothing: a violation that exists today is counted in
    // eslint-suppressions.json, and a new one gets fixed.
    // reportUnusedDisableDirectives defaults to `warn`; no warnings here.
    linterOptions: { noInlineConfig: true, reportUnusedDisableDirectives: "error" },
    plugins: { mp },
  },
  // One-off operational scripts (WhatsApp Graph API probes, seeds, Stripe sync)
  // parse untyped third-party JSON responses. tsconfig.json already excludes
  // scripts/** from typechecking for the same reason; mirror that for this one
  // rule so `pnpm lint` can be a hard CI gate on application code instead of
  // failing every run on five pre-existing `any` annotations. Every other rule
  // still applies to scripts/.
  {
    files: ["scripts/**/*.ts", "scripts/**/*.mts", "scripts/**/*.mjs"],
    rules: {
      "@typescript-eslint/no-explicit-any": "off",
    },
  },
  // The product rails (PRD decisions 3-5) apply to every linted file; the
  // exemptions below are listed, so a new root folder or file is covered
  // without anyone remembering to add it. What ESLint lints outside app/,
  // components/, lib/, hooks/ and proxy.ts, and which side each is on:
  //   product:  public/sw.js (a hand-written service worker)
  //   tooling:  scripts/**, .claude/** (hooks, skills, preview fixtures),
  //             eslint-rules/**, the root *.config.* files
  {
    rules: {
      "mp/no-effect": "error",
      "mp/no-comment": "error",
      "mp/telegram-link": "error",
      "mp/no-native-date-input": "error",
      "mp/no-native-select": "error",
      "mp/brand-name": "error",
      ...banModules(SHOPIFY, SCRIPTS),
    },
  },
  // hooks/ is the one place effects live.
  { files: ["hooks/**"], rules: { "mp/no-effect": "off" } },
  // Vendored primitives.
  { files: ["components/ui/**"], rules: { "mp/no-effect": "off", "mp/no-comment": "off" } },
  // A test that mocks our Select stands a browser <select> in for it.
  { files: ["**/__tests__/**", "**/*.test.{ts,tsx}"], rules: { "mp/no-native-select": "off" } },
  // Rewritten whole by scripts/gen-silhouette-master.mjs, header included.
  { files: ["lib/spatial-fillings/silhouette-master.ts"], rules: { "mp/no-comment": "off" } },
  // The customisation pages, where a panel scrolls inside a fixed-height
  // column (see eslint-rules/positioned-scroller.mjs). Elsewhere a static
  // scroll box sits in a page that scrolls anyway; widen this when one bites.
  {
    files: [
      "app/\\[lang\\]/mp-config/**",
      "app/\\[lang\\]/mbolster-config/**",
      "app/\\[lang\\]/mp-maker/**",
      "components/configurator/**",
      "components/spatial/**",
    ],
    rules: { "mp/positioned-scroller": "error" },
  },
  // Tooling keeps the house style (comments that say why) and may import
  // scripts/; it still may not reach Shopify.
  {
    files: TOOLING,
    rules: { "mp/no-effect": "off", "mp/no-comment": "off", ...banModules(SHOPIFY) },
  },
  // The rule, its tests and a check that bans the phrase have to spell the wrong name.
  { files: ["eslint-rules/**", "**/*.check.ts"], rules: { "mp/brand-name": "off" } },
  // The one-time import and the cutover are run from scripts/.
  {
    files: ["scripts/**"],
    rules: { "mp/no-effect": "off", "mp/no-comment": "off", ...banModules() },
  },
  globalIgnores([
    "node_modules/**",
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Agent sessions check out git worktrees here (gitignored, and skipped by
    // vitest.config.ts); each is a full copy of the repo, not code of its own.
    ".claude/worktrees/**",
    // A standalone Node CLI vendored from Scino/fstack; the Next.js rules
    // misfire on it. Its own tsconfig checks it:
    //   tsc -p .claude/skills/statechart/scripts/tsconfig.json
    ".claude/skills/statechart/scripts/**",
  ]),
]);

export default eslintConfig;
