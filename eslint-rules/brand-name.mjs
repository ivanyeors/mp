// mp/brand-name: the brand is Mpillow, never "Money Pillow" (owner). `mp` is
// code shorthand only. This was a paragraph in CLAUDE.md; a paragraph is a
// rule an agent can miss, so it is a lint error wherever text is written:
// string literals, template literals and JSX text, in product code, tests and
// tooling alike. A regular expression is left alone, so a test may still
// assert that copy does not say it, and so is a `*.check.ts` script, where a
// list of banned phrases has to spell the wrong name (eslint.config.mjs).

const WRONG = /money[\s-]*pillows?/i;

/** @type {import("eslint").Rule.RuleModule} */
const rule = {
  meta: {
    type: "problem",
    docs: { description: 'The brand is written "Mpillow", never "Money Pillow"' },
    schema: [],
    messages: {
      brand:
        'Write "Mpillow", not "{{found}}". The brand is Mpillow; the products are Mpillow Basic, ' +
        "Mpillow Premium and Mbolster.",
    },
  },
  create(context) {
    const check = (node, text) => {
      const found = typeof text === "string" ? WRONG.exec(text) : null;
      if (found) context.report({ node, messageId: "brand", data: { found: found[0] } });
    };
    return {
      Literal(node) {
        if (!node.regex) check(node, node.value);
      },
      TemplateElement(node) {
        check(node, node.value.cooked);
      },
      JSXText(node) {
        check(node, node.value);
      },
    };
  },
};

export default rule;
