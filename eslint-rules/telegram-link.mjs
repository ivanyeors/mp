// mp/telegram-link: a Telegram message shows a short label that links to an
// address, never the address itself (owner, 2026-12-05: "make the links
// cleaner, same for all telegram chat links"). Build the line with
// telegramLink(label, url) from lib/telegram/text.ts.
//
// Reported, in a file that imports from @/lib/telegram/: a template literal
// that writes a URL-like value straight after text, such as
// `Platform: ${platformUrl}`, `${label}: ${a.url}` or `Open: ${origin}${path}`.
// Not reported: a template that builds an address, where the value comes
// first or follows URL syntax (`${origin}/settings/results/${id}`,
// `https://x/?placeid=${id}`).
//
// A value is URL-like when its name ends in url, uri, origin or href
// (`platformUrl`, `row.maps_uri`, `getPublicOrigin(req)`).
// ponytail: scoped by import, so a renderer that imports nothing from
// lib/telegram/ is not checked; widen to a list of files if one slips through.

const URLISH = /(url|uri|origin|href)$/i;
const URL_SYNTAX_BEFORE = /[/=?&#]$/;

function urlish(node) {
  switch (node.type) {
    case "Identifier":
      return URLISH.test(node.name);
    case "MemberExpression":
      return !node.computed && node.property.type === "Identifier" && URLISH.test(node.property.name);
    case "CallExpression":
      return urlish(node.callee);
    case "ChainExpression":
    case "TSNonNullExpression":
      return urlish(node.expression);
    case "LogicalExpression":
    case "ConditionalExpression":
      return [node.left, node.right, node.consequent, node.alternate].some((n) => n && urlish(n));
    default:
      return false;
  }
}

/** @type {import("eslint").Rule.RuleModule} */
const rule = {
  meta: {
    type: "problem",
    docs: { description: "Telegram messages link a short label instead of writing out an address" },
    schema: [],
    messages: {
      rawUrl:
        "This writes an address into the text after \"{{before}}\". In Telegram messages, link a short label " +
        "instead: telegramLink(\"🔗 Open Result\", url) from @/lib/telegram/text.",
    },
  },
  create(context) {
    let telegramFile = false;
    const candidates = [];
    return {
      ImportDeclaration(node) {
        if (String(node.source.value).startsWith("@/lib/telegram/")) telegramFile = true;
      },
      TemplateLiteral(node) {
        node.expressions.forEach((expression, i) => {
          const before = node.quasis[i].value.cooked ?? "";
          if (before && !URL_SYNTAX_BEFORE.test(before) && urlish(expression)) {
            candidates.push({ node: expression, before: before.trim().slice(-30) });
          }
        });
      },
      "Program:exit"() {
        if (!telegramFile) return;
        for (const { node, before } of candidates) context.report({ node, messageId: "rawUrl", data: { before } });
      },
    };
  },
};

export default rule;
