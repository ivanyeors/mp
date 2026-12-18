import { describe, expect, it } from "vitest";
import { groupByPerson } from "@/lib/results/account-results";

const sleepers = [
  { id: "s-mum", name: "Mum" },
  { id: "s-dad", name: "Dad" },
];

const row = (id: string, data: Record<string, unknown>, source = "online_purchase") => ({ id, data, source });

const groups = (rows: ReturnType<typeof row>[]) =>
  groupByPerson(rows, sleepers).map((p) => [p.heading, p.rows.map((r) => r.id)]);

describe("groupByPerson", () => {
  it("puts an unanswered or For me Result under the holder, first, then each person by name", () => {
    expect(
      groups([
        row("mine", {}),
        row("mum", { pillowFor: "other", sleeperId: "s-mum" }),
        row("me", { pillowFor: "self" }),
        row("dad", { pillowFor: "other", sleeperId: "s-dad" }),
      ]),
    ).toEqual([
      ["For you", ["mine", "me"]],
      ["For Dad", ["dad"]],
      ["For Mum", ["mum"]],
    ]);
  });

  it("trusts an Assist link Result's answer only when Staff gave it", () => {
    expect(
      groups([
        row("assist-own", { pillowFor: "other", sleeperId: "s-mum" }, "staff_assisted"),
        row("assist-staff", { pillowFor: "other", sleeperId: "s-mum", pillowForBy: "staff" }, "staff_assisted"),
      ]),
    ).toEqual([
      ["For you", ["assist-own"]],
      ["For Mum", ["assist-staff"]],
    ]);
  });

  it("shows a name not yet a Sleeper under that name, and a typed name that is one under the Sleeper", () => {
    expect(
      groups([
        row("grandma", { pillowFor: "other", name: "Grandma" }),
        row("mum-typed", { pillowFor: "other", name: " mum " }),
      ]),
    ).toEqual([
      ["For Grandma", ["grandma"]],
      ["For Mum", ["mum-typed"]],
    ]);
  });

  it("files For someone else with no name, or a Sleeper since removed, under its own heading, last", () => {
    expect(
      groups([
        row("blank", { pillowFor: "other", name: "" }),
        row("mine", {}),
        row("gone", { pillowFor: "other", sleeperId: "s-removed" }),
        row("mum", { pillowFor: "other", sleeperId: "s-mum" }),
      ]),
    ).toEqual([
      ["For you", ["mine"]],
      ["For Mum", ["mum"]],
      ["For someone else", ["blank", "gone"]],
    ]);
  });
});
