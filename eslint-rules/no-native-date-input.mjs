// mp/no-native-date-input: every date is picked with our own components,
// DatePicker, DateRangePicker or DateTimePicker from
// components/ui/date-picker.tsx, never the browser's own date control (owner,
// 2026-12-19: "audit all date selection, to *always* use our date / date range
// components"). Each browser draws <input type="date"> differently, and none
// match the calendar the rest of the platform uses.
//
// Reported: a JSX `type` attribute set to date, datetime-local, month or week,
// written as a string, or as a string or plain template literal in braces.
// Not reported: type="time" (a time of day is not a date; DateTimePicker uses
// one beside its calendar).
// ponytail: reads only literal JSX attributes, so a computed type
// (`type={kind}`) or createElement("input", { type: "date" }) gets through;
// widen to those if one ever turns up.

const DATE_TYPES = new Set(["date", "datetime-local", "month", "week"]);

function literalValue(value) {
  if (!value) return null;
  if (value.type === "Literal" && typeof value.value === "string") return value.value;
  if (value.type !== "JSXExpressionContainer") return null;
  const expression = value.expression;
  if (expression.type === "Literal" && typeof expression.value === "string") return expression.value;
  if (expression.type === "TemplateLiteral" && expression.expressions.length === 0) {
    return expression.quasis[0]?.value.cooked ?? null;
  }
  return null;
}

/** @type {import("eslint").Rule.RuleModule} */
const rule = {
  meta: {
    type: "problem",
    docs: { description: "Dates are picked with our DatePicker components, not a browser date input" },
    schema: [],
    messages: {
      nativeDate:
        'A browser <input type="{{type}}"> draws its own date control. Use DatePicker, DateRangePicker or ' +
        "DateTimePicker from @/components/ui/date-picker; they take and give the same yyyy-MM-dd strings.",
    },
  },
  create(context) {
    return {
      JSXAttribute(node) {
        if (node.name.type !== "JSXIdentifier" || node.name.name !== "type") return;
        const type = literalValue(node.value);
        if (type && DATE_TYPES.has(type.toLowerCase())) {
          context.report({ node, messageId: "nativeDate", data: { type } });
        }
      },
    };
  },
};

export default rule;
