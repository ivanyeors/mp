// mp/no-native-date-input: every date and every time of day is picked with
// our own components, never the browser's own control: DatePicker,
// DateRangePicker or DateTimePicker from components/ui/date-picker.tsx for a
// date (owner, 2026-12-19: "audit all date selection, to *always* use our date
// / date range components"), and TimePicker from components/ui/time-picker.tsx
// for a time (owner, 2026-12-23, on a phone's own time wheel in the sleep log:
// "ensure all our date selection components are using from our UI components
// and not using the default component"). Each browser draws these inputs
// differently, and none match the rest of the platform.
//
// Reported: a JSX `type` attribute set to date, datetime-local, month, week or
// time, written as a string, or as a string or plain template literal in
// braces.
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
    docs: { description: "Dates and times are picked with our picker components, not a browser date or time input" },
    schema: [],
    messages: {
      nativeDate:
        'A browser <input type="{{type}}"> draws its own date control. Use DatePicker, DateRangePicker or ' +
        "DateTimePicker from @/components/ui/date-picker; they take and give the same yyyy-MM-dd strings.",
      nativeTime:
        'A browser <input type="{{type}}"> draws its own time control. Use TimePicker from ' +
        "@/components/ui/time-picker; it takes and gives the same HH:mm string.",
    },
  },
  create(context) {
    return {
      JSXAttribute(node) {
        if (node.name.type !== "JSXIdentifier" || node.name.name !== "type") return;
        const type = literalValue(node.value);
        const kind = type?.toLowerCase();
        if (type && kind === "time") context.report({ node, messageId: "nativeTime", data: { type } });
        else if (type && DATE_TYPES.has(kind)) context.report({ node, messageId: "nativeDate", data: { type } });
      },
    };
  },
};

export default rule;
