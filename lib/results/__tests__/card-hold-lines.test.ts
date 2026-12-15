import { describe, expect, it } from "vitest";
import { cardHoldLines } from "@/lib/results/card-hold-lines";

const pillow = {
  id: "a",
  product_type: "pillow",
  suggested_size: "S",
  suggested_tier: "premium",
  suggested_length: null,
  authorized_amount: 450,
};
const bolster = {
  id: "b",
  product_type: "bolster",
  suggested_size: null,
  suggested_tier: null,
  suggested_length: "short",
  authorized_amount: "130.00",
};

describe("cardHoldLines", () => {
  it("asks for the stored quote of a lone Result", () => {
    const hold = cardHoldLines(pillow, null);
    expect(hold.total).toBe(450);
    expect(hold.lines).toEqual([{ name: "Mpillow S premium hold", amount: 450 }]);
    expect(hold.metadata).toEqual({ result_id: "a" });
  });

  it("asks for both quotes of a pair on one hold, named for the attach check", () => {
    const hold = cardHoldLines(pillow, bolster);
    expect(hold.total).toBe(580);
    expect(hold.lines.map((l) => l.amount)).toEqual([450, 130]);
    expect(hold.lines[1].name).toBe("Mbolster short hold");
    expect(hold.metadata).toEqual({ result_id: "a", paired_result_id: "b", paired_result_amount: "130" });
  });
});
