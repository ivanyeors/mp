import { describe, expect, it } from "vitest";
import type { OutputFile } from "./drive";
import { outputsOf } from "./overview";
import { parseSpendCsv, previousMonth, spendFiles, spendMonths, spendWaterfall, type SpendRow } from "./spend";

const HEADER = "month,type,category,item,supplier,date,currency,amount,fx_to_sgd,amount_sgd,source_agent,source,confidence";

const file = (name: string, folder: string, modifiedTime = "2026-11-08T00:00:00Z"): OutputFile => ({
  id: `${folder}/${name}`, name, mimeType: "text/csv", modifiedTime, webViewLink: null, md5: null, folder,
});

const row = (r: Partial<SpendRow> & Pick<SpendRow, "type" | "category" | "amountSgd">): SpendRow => ({
  month: "2026-10", item: "", supplier: "", date: "", currency: "SGD", amount: "", sourceAgent: "fin", source: "", confidence: "high", ...r,
});

describe("spendFiles", () => {
  const files = spendFiles(outputsOf([
    file("2026-11-08_fin_spend-2026-10.csv", "2026/2026-11"),
    file("2026-11-20_fin_spend-2026-10.csv", "2026/2026-11"),
    file("2026-10-08_fin_spend-2026-09.csv", "2026/2026-10"),
    file("2026-11-07_fin_stripe-2026-10.csv", "2026/2026-11"),
    file("2026-11-08_ops_spend-2026-10.csv", "2026/2026-11"),
    file("2026-11-08_fin_spend-2026-13.csv", "2026/2026-11"),
    file("2026-11-08_fin_spend-2026-10.md", "2026/2026-11"),
  ]));

  it("keeps Finance's spend CSVs only, one per month, newest month first", () => {
    expect([...files.keys()]).toEqual(["2026-10", "2026-09"]);
  });

  it("takes the later file when a month was filed twice", () => {
    expect(files.get("2026-10")?.file.name).toBe("2026-11-20_fin_spend-2026-10.csv");
  });
});

describe("parseSpendCsv", () => {
  const csv = [
    HEADER,
    '2026-10,opex,Software and hosting,Claude Max,Anthropic,2026-10-03,USD,200.00,1.31,262.00,fin,INV-1,high',
    '2026-10,Capex,Equipment and machines,"3D scanner, handheld",Revopoint,2026-10-12,SGD,"1,480.00",1,"1,480.00",ops,2026-10-19_ops_weekly.md,weird',
    '2026-10,opex,Marketing and ads,Credit note,Agency,2026-10-20,SGD,-50.00,1,-50.00,fin,CN-9,medium',
    '2026-10,stock,Materials,Latex,Supplier,2026-10-05,SGD,900,1,900,supplier,PO-1,high',
    '2026-10,opex,Other opex,No amount,Someone,2026-10-05,SGD,see PDF,1,see PDF,fin,X,high',
    '2026-09,opex,Software and hosting,Wrong month,Vercel,2026-09-05,USD,20,1.3,26,fin,Y,high',
    '2026-10,opex,,No category,Vercel,2026-10-05,USD,20,1.3,26,fin,Z,high',
  ].join("\r\n");
  const ledger = parseSpendCsv(csv, "2026-10");

  it("reads amounts with thousands separators and credits as negatives", () => {
    expect(ledger.rows.map((r) => r.amountSgd)).toEqual([262, 1480, -50]);
    expect(ledger.rows[1]).toMatchObject({ type: "capex", item: "3D scanner, handheld", sourceAgent: "ops" });
  });

  it("counts every row it cannot use instead of guessing", () => {
    expect(ledger.skipped).toBe(4);
  });

  it("reads an unknown confidence as low", () => {
    expect(ledger.rows.map((r) => r.confidence)).toEqual(["high", "low", "medium"]);
  });

  it("reads nothing from a file without the header", () => {
    expect(parseSpendCsv("a,b\n1,2", "2026-10")).toEqual({ rows: [], skipped: 1 });
  });
});

describe("spendWaterfall", () => {
  const rows = [
    row({ type: "opex", category: "Software and hosting", amountSgd: 300.1 }),
    row({ type: "opex", category: "software and hosting", amountSgd: 100.2 }),
    row({ type: "opex", category: "Marketing and ads", amountSgd: 1200 }),
    row({ type: "opex", category: "Other opex", amountSgd: 5000 }),
    row({ type: "capex", category: "Equipment and machines", amountSgd: 1480 }),
    row({ month: "2026-09", type: "opex", category: "Marketing and ads", amountSgd: 1000 }),
    row({ month: "2026-09", type: "capex", category: "Tooling and moulds", amountSgd: 2000 }),
  ];
  const steps = spendWaterfall(rows, "2026-10");

  it("stacks opex largest first with Other last, then the subtotal, capex and the total", () => {
    expect(steps.map((s) => [s.label, s.kind])).toEqual([
      ["Marketing and ads", "opex"],
      ["Software and hosting", "opex"],
      ["Other opex", "opex"],
      ["Opex", "subtotal"],
      ["Equipment and machines", "capex"],
      ["Total spend", "total"],
    ]);
  });

  it("starts each step where the last one ended and the totals at zero", () => {
    expect(steps.map((s) => [s.from, s.to])).toEqual([
      [0, 1200],
      [1200, 1600.3],
      [1600.3, 6600.3],
      [0, 6600.3],
      [6600.3, 8080.3],
      [0, 8080.3],
    ]);
  });

  it("compares each step with the month before, and a category new this month with zero", () => {
    expect(steps.map((s) => s.before)).toEqual([1000, 0, 0, 1000, 0, 3000]);
  });

  it("has nothing to compare with when the month before has no ledger", () => {
    expect(spendWaterfall(rows, "2026-09").map((s) => s.before)).toEqual([null, null, null, null]);
  });

  it("walks back down for a month of net credits", () => {
    const credit = spendWaterfall([row({ type: "opex", category: "Marketing and ads", amountSgd: -50 })], "2026-10");
    expect(credit.map((s) => [s.from, s.to])).toEqual([[0, -50], [0, -50], [0, -50]]);
  });

  it("folds the smallest categories into Other past eight", () => {
    const many = Array.from({ length: 10 }, (_, i) => row({ type: "opex", category: `Category ${i}`, amountSgd: 100 - i }));
    const folded = spendWaterfall(many, "2026-10").filter((s) => s.kind === "opex");
    expect(folded).toHaveLength(8);
    expect(folded.at(-1)).toMatchObject({ label: "Other", amount: 93 + 92 + 91, before: null });
  });

  it("returns no steps for a month with no rows", () => {
    expect(spendWaterfall(rows, "2026-08")).toEqual([]);
  });
});

describe("spendMonths", () => {
  it("totals each month by type, oldest first", () => {
    expect(spendMonths([
      row({ type: "opex", category: "A", amountSgd: 10.5 }),
      row({ type: "capex", category: "B", amountSgd: 4.5 }),
      row({ month: "2026-09", type: "opex", category: "A", amountSgd: 7 }),
    ])).toEqual([
      { month: "2026-09", opex: 7, capex: 0, total: 7 },
      { month: "2026-10", opex: 10.5, capex: 4.5, total: 15 },
    ]);
  });
});

describe("previousMonth", () => {
  it("crosses the year", () => {
    expect(previousMonth("2027-01")).toBe("2026-12");
    expect(previousMonth("2026-11")).toBe("2026-10");
  });
});
