import { describe, expect, it } from "vitest";

import { draftAnswersFrom } from "../continue-draft";
import { pickPillowFor, pillowForChoiceOf, pillowForChoices, sleeperAfterTyping } from "../pillow-for-picker";

const SLEEPERS = [
  { id: "s-mum", name: "Mum" },
  { id: "s-kai", name: "Kai" },
];

describe("Pillow for picker", () => {
  it("offers For me, each person on the account, then For someone else", () => {
    expect(pillowForChoices(SLEEPERS).map((c) => c.label)).toEqual(["For me", "For Mum", "For Kai", "For someone else"]);
    expect(pillowForChoices([]).map((c) => c.label)).toEqual(["For me", "For someone else"]);
  });

  it("names the account holder in place of me when Staff answer for them", () => {
    expect(pillowForChoices(SLEEPERS, "Jorge Lim")).toEqual([
      { value: "self", label: "For Jorge Lim" },
      { value: "sleeper:s-mum", label: "For Mum" },
      { value: "sleeper:s-kai", label: "For Kai" },
      { value: "other", label: "For someone else" },
    ]);
  });

  it("picking a person fills their name and keeps who they are", () => {
    const picked = pickPillowFor("sleeper:s-kai", { name: "Jamie Tan" }, "Jamie Tan", SLEEPERS);
    expect(picked).toEqual({ pillowFor: "other", sleeperId: "s-kai", name: "Kai" });
    expect(pillowForChoiceOf(picked, SLEEPERS)).toBe("sleeper:s-kai");
  });

  it("someone else after a person clears their name and the pick", () => {
    const picked = pickPillowFor("other", { pillowFor: "other", sleeperId: "s-kai", name: "Kai" }, "Jamie Tan", SLEEPERS);
    expect(picked).toEqual({ pillowFor: "other", sleeperId: null, name: "" });
    expect(pillowForChoiceOf(picked, SLEEPERS)).toBe("other");
  });

  it("for me after a person gives back the buyer's name", () => {
    expect(pickPillowFor("self", { pillowFor: "other", sleeperId: "s-mum", name: "Mum" }, "Jamie Tan", SLEEPERS)).toEqual({
      pillowFor: "self",
      sleeperId: null,
      name: "Jamie Tan",
    });
  });

  it("typing another name lets go of the picked person; a case change does not", () => {
    expect(sleeperAfterTyping("Dad", "s-mum", SLEEPERS)).toBeNull();
    expect(sleeperAfterTyping(" mum ", "s-mum", SLEEPERS)).toBe("s-mum");
  });

  it("shows nothing chosen before an answer, and someone else for a pick no longer on the account", () => {
    expect(pillowForChoiceOf({ name: "" }, SLEEPERS)).toBe("");
    expect(pillowForChoiceOf({ pillowFor: "other", sleeperId: "gone", name: "Nana" }, SLEEPERS)).toBe("other");
  });

  it("a reopened Draft keeps the person picked, and only for someone else", () => {
    expect(draftAnswersFrom({ name: "Mum", pillowFor: "other", sleeperId: "s-mum" })).toMatchObject({ sleeperId: "s-mum" });
    expect(draftAnswersFrom({ name: "Ada", pillowFor: "self", sleeperId: "s-mum" })).not.toHaveProperty("sleeperId");
  });
});
