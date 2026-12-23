import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  CLOSED_CARD,
  closeGuideCard,
  goToGuideStep,
  guideCardSnapshot,
  moveGuideCard,
  openGuide,
  openGuideTask,
  parseCardState,
  resetGuideCardForTest,
  setGuideCardMinimised,
  showGuideTasks,
  subscribeGuideCard,
} from "../card-store";

describe("the guide card's saved state", () => {
  beforeEach(() => resetGuideCardForTest());

  it("reads nothing, rubbish or another shape as closed", () => {
    for (const raw of [null, "", "not json", "[]", "7", '{"open":true}', '{"open":"yes","guide":"orders"}']) {
      expect(parseCardState(raw).open, String(raw)).toBe(false);
    }
  });

  it("reads back what it wrote, and refuses a step that is not a whole number from 0", () => {
    const saved = { open: true, minimised: true, guide: "orders", task: "refund", step: 2, x: 40, y: 120 };
    expect(parseCardState(JSON.stringify(saved))).toEqual(saved);
    expect(parseCardState(JSON.stringify({ ...saved, step: -1 })).step).toBe(0);
    expect(parseCardState(JSON.stringify({ ...saved, step: 1.5 })).step).toBe(0);
  });

  it("pins a task at its first step, moves through it, and tells whoever is listening", () => {
    const heard = vi.fn();
    const stop = subscribeGuideCard(heard);
    openGuideTask("orders", "refund");
    expect(guideCardSnapshot()).toMatchObject({ open: true, minimised: false, guide: "orders", task: "refund", step: 0 });
    goToGuideStep(3);
    expect(guideCardSnapshot().step).toBe(3);
    goToGuideStep(-2);
    expect(guideCardSnapshot().step).toBe(0);
    setGuideCardMinimised(true);
    expect(guideCardSnapshot().minimised).toBe(true);
    expect(heard).toHaveBeenCalledTimes(4);
    stop();
    showGuideTasks();
    expect(heard).toHaveBeenCalledTimes(4);
    expect(guideCardSnapshot()).toMatchObject({ open: true, guide: "orders", task: null, step: 0 });
  });

  it("opens a page's task list, un-minimised, when help is asked for", () => {
    openGuideTask("orders", "refund");
    setGuideCardMinimised(true);
    openGuide("customers");
    expect(guideCardSnapshot()).toMatchObject({ open: true, minimised: false, guide: "customers", task: null, step: 0 });
  });

  it("keeps where the card was dragged to after it is closed", () => {
    openGuide("orders");
    moveGuideCard(31.6, 208.2);
    closeGuideCard();
    expect(guideCardSnapshot()).toEqual({ ...CLOSED_CARD, x: 32, y: 208 });
    openGuide("orders");
    expect(guideCardSnapshot()).toMatchObject({ open: true, x: 32, y: 208 });
  });
});
