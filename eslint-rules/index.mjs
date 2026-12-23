// The local `mp` ESLint plugin: rules this repo enforces that no published
// plugin does. Registered in eslint.config.mjs, which also scopes each rule.

import brandName from "./brand-name.mjs";
import noComment from "./no-comment.mjs";
import noEffect from "./no-effect.mjs";
import noNativeDateInput from "./no-native-date-input.mjs";
import noNativeSelect from "./no-native-select.mjs";
import positionedScroller from "./positioned-scroller.mjs";
import telegramLink from "./telegram-link.mjs";

const plugin = {
  meta: { name: "mp" },
  rules: {
    "brand-name": brandName,
    "no-comment": noComment,
    "no-effect": noEffect,
    "no-native-date-input": noNativeDateInput,
    "no-native-select": noNativeSelect,
    "positioned-scroller": positionedScroller,
    "telegram-link": telegramLink,
  },
};

export default plugin;
