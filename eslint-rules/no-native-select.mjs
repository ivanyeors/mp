// mp/no-native-select: a list of choices is our Select from
// components/ui/select.tsx (a menu on a desktop, a sheet on a phone), never a
// browser <select> (owner, 2026-12-23: "Convert all plain drop downs to our
// UI"). Each browser and phone draws <select> its own way, a wheel on an
// iPhone, and none match the rest of the platform.
//
// Reported: a JSX <select> element. Give Select a `name` to post its value in
// a form.
// Not reported: tests, which stand a <select> in for our Select when they mock
// it (eslint.config.mjs turns the rule off there).
// ponytail: reads JSX only, so createElement("select") gets through; widen to
// that if one ever turns up.

/** @type {import("eslint").Rule.RuleModule} */
const rule = {
  meta: {
    type: "problem",
    docs: { description: "Choices are picked with our Select, not a browser <select>" },
    schema: [],
    messages: {
      nativeSelect:
        "A browser <select> draws its own menu. Use Select, SelectTrigger, SelectValue, SelectContent and " +
        "SelectItem from @/components/ui/select; give Select a `name` to post its value in a form.",
    },
  },
  create(context) {
    return {
      JSXOpeningElement(node) {
        if (node.name.type === "JSXIdentifier" && node.name.name === "select") {
          context.report({ node, messageId: "nativeSelect" });
        }
      },
    };
  },
};

export default rule;
