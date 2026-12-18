// mp/positioned-scroller: an element that scrolls (overflow-auto,
// overflow-y-auto, overflow-scroll, at any breakpoint) is also positioned
// (relative, absolute, fixed or sticky).
//
// Why: a scroll box only clips descendants it is the containing block for. A
// static one lets every absolutely positioned descendant out, most often an
// `sr-only` label, which is position: absolute. Those land at their unscrolled
// spot below the box and stretch the page, so it scrolls on into blank space.
// The configurator's options panel did this on an iPad: each add-on stepper's
// "<name> quantity" label grew the page by the length of the list (owner,
// 2026-12-18, screen recording of "Your Custom Mpillow").
//
// Read on a host element (lower-case tag) from the string literals in its
// className, whether written straight or passed to cn()/clsx().
// ponytail: a class built at runtime (a variable, a template with an
// expression) is not seen; read the variable's literal if one slips through.

const SCROLLS = /(^|\s|:)overflow(-[xy])?-(auto|scroll)(\s|$)/;
const POSITIONED = /(^|\s|:)(relative|absolute|fixed|sticky)(\s|$)/;

function literals(node, out) {
  if (!node) return out;
  switch (node.type) {
    case "Literal":
      if (typeof node.value === "string") out.push(node.value);
      break;
    case "TemplateLiteral":
      for (const q of node.quasis) out.push(q.value.cooked ?? "");
      break;
    case "JSXExpressionContainer":
      literals(node.expression, out);
      break;
    case "CallExpression":
      for (const a of node.arguments) literals(a, out);
      break;
    case "LogicalExpression":
      literals(node.left, out);
      literals(node.right, out);
      break;
    case "ConditionalExpression":
      literals(node.consequent, out);
      literals(node.alternate, out);
      break;
    case "ArrayExpression":
      for (const e of node.elements) literals(e, out);
      break;
    default:
      break;
  }
  return out;
}

/** @type {import("eslint").Rule.RuleModule} */
const rule = {
  meta: {
    type: "problem",
    docs: { description: "A scroll container is positioned, so absolute descendants stay inside it" },
    schema: [],
    messages: {
      static:
        "This element scrolls but is not positioned, so an absolute child (an sr-only label, a badge) escapes it " +
        "and stretches the page into blank space. Add `relative`.",
    },
  },
  create(context) {
    return {
      JSXOpeningElement(node) {
        if (node.name.type !== "JSXIdentifier" || !/^[a-z]/.test(node.name.name)) return;
        const attr = node.attributes.find(
          (a) => a.type === "JSXAttribute" && a.name.type === "JSXIdentifier" && a.name.name === "className",
        );
        if (!attr) return;
        const text = literals(attr.value, []).join(" ");
        if (SCROLLS.test(text) && !POSITIONED.test(text)) context.report({ node: attr, messageId: "static" });
      },
    };
  },
};

export default rule;
