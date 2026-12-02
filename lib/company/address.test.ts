import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { DEFAULT_APPOINTMENT_SETTINGS } from "@/lib/appointments/settings";

const COMPANY = join(process.cwd(), "company");
const files = [
  ...readdirSync(COMPANY).filter((f) => f.endsWith(".md")).map((f) => join(COMPANY, f)),
  ...readdirSync(join(COMPANY, "agents")).map((f) => join(COMPANY, "agents", f)),
];

describe("the showroom address the agents are told", () => {
  const venue = DEFAULT_APPOINTMENT_SETTINGS.venue;
  const street = venue.split(",")[0];
  const postal = /\b\d{6}\b/.exec(venue)![0];

  it("is the appointment venue wherever a street number or postal code is written", () => {
    const wrong = files.flatMap((file) =>
      readFileSync(file, "utf8")
        .split("\n")
        .flatMap((line, i) => {
          const streets = line.match(/\b\d+[A-Za-z]? Sin Ming Lane/g) ?? [];
          const postals = line.match(/Singapore \d{6}\b/g) ?? [];
          const bad = [...streets.filter((s) => s !== street), ...postals.filter((p) => p !== `Singapore ${postal}`)];
          return bad.map((b) => `${file.slice(COMPANY.length + 1)}:${i + 1} ${b}`);
        }),
    );
    expect(wrong).toEqual([]);
  });

  it("is written in full at least once, in the manual", () => {
    expect(readFileSync(join(COMPANY, "manual.md"), "utf8")).toContain(venue);
  });
});
