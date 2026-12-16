import { describe, expect, it } from "vitest";

import { RESULT_CHANGED_WHILE_SUBMITTING, resultWriteRefusal } from "../submit";

describe("the Result write in a submit", () => {
  it("a written row goes on", () => {
    expect(resultWriteRefusal({ data: [{ id: "r1" }], error: null })).toBeNull();
  });

  it.each([
    ["the conditional update matched nothing: another press saved it first", { data: [], error: null }],
    [
      "the insert hit the primary key: another press inserted the Result first",
      { data: null, error: { code: "23505", message: "duplicate key value violates unique constraint" } },
    ],
  ])("%s is a lost race, 409", async (_why, write) => {
    const res = resultWriteRefusal(write)!;
    expect(res.status).toBe(409);
    expect((await res.json()).error).toBe(RESULT_CHANGED_WHILE_SUBMITTING);
  });

  it("any other database error is still a 500 with its message", async () => {
    const res = resultWriteRefusal({ data: null, error: { code: "08006", message: "connection reset" } })!;
    expect(res.status).toBe(500);
    expect((await res.json()).error).toBe("connection reset");
  });
});
