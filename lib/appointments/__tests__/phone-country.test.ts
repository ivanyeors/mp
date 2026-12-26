import { describe, expect, it } from "vitest";
import { COUNTRY_CODES } from "@/lib/shipping/countries";
import { normalizePhone } from "@/lib/appointments/phone";
import { dialCountry, flagEmoji, internationalPhone, phoneCountry, savedPhone } from "@/lib/appointments/phone-country";

describe("phoneCountry", () => {
  it("reads the country from the calling code typed after +", () => {
    expect(phoneCountry("+65 8780 5311")).toMatchObject({ iso: "SG", flag: "🇸🇬", name: "Singapore" });
    expect(phoneCountry("+60 12-345 6789")).toMatchObject({ iso: "MY", flag: "🇲🇾" });
    expect(phoneCountry("+62812345678")).toMatchObject({ iso: "ID", flag: "🇮🇩" });
    expect(phoneCountry("+44 7700 900123")).toMatchObject({ iso: "GB", flag: "🇬🇧" });
    expect(phoneCountry("+1 415 555 0100")).toMatchObject({ iso: "US", flag: "🇺🇸" });
    expect(phoneCountry(" +852 5123 4567")).toMatchObject({ iso: "HK", dialCode: "852" });
    expect(phoneCountry("+971501234567")).toMatchObject({ iso: "AE" });
  });

  it("detects as soon as the code is complete, not before", () => {
    expect(phoneCountry("+")).toBeNull();
    expect(phoneCountry("+8")).toBeNull();
    expect(phoneCountry("+85")).toBeNull();
    expect(phoneCountry("+852")).toMatchObject({ iso: "HK" });
    expect(phoneCountry("+6")).toBeNull();
    expect(phoneCountry("+65")).toMatchObject({ iso: "SG" });
  });

  it("shows no country for a code nobody has", () => {
    expect(phoneCountry("+999 1234")).toBeNull();
    expect(phoneCountry("+0 1234")).toBeNull();
  });

  it("a number with no + is Singapore, as normalizePhone reads it", () => {
    for (const typed of ["", "8780 5311", "6587805311", "9"]) expect(phoneCountry(typed)).toMatchObject({ iso: "SG" });
    expect(normalizePhone("8780 5311")).toBe("+6587805311");
    expect(phoneCountry(null)).toMatchObject({ iso: "SG" });
  });

  it("builds a flag from any ISO code", () => {
    expect(flagEmoji("jp")).toBe("🇯🇵");
  });

  it("reads a number with no + as the given country's, and a typed code over it", () => {
    expect(phoneCountry("12 345 6789", "MY")).toMatchObject({ iso: "MY", dialCode: "60" });
    expect(phoneCountry("+44 7700 900123", "MY")).toMatchObject({ iso: "GB" });
    expect(phoneCountry("416 555 0100", "CA")).toMatchObject({ iso: "CA", dialCode: "1" });
  });

  it("knows the calling code of every country an address can be in", () => {
    expect(COUNTRY_CODES.filter((code) => !dialCountry(code))).toEqual([]);
  });
});

describe("internationalPhone", () => {
  it.each([
    ["8780 5311", "SG", "+6587805311"],
    ["6587805311", "SG", "+6587805311"],
    ["012-345 6789", "MY", "+60123456789"],
    ["12 345 6789", "MY", "+60123456789"],
    ["07700 900123", "GB", "+447700900123"],
    ["1 415 555 0100", "US", "+14155550100"],
    ["416 555 0100", "CA", "+14165550100"],
    ["06 1234 5678", "IT", "+390612345678"],
    ["+44 7700 900123", "MY", "+447700900123"],
  ])("%s in %s is %s", (typed, home, saved) => {
    expect(internationalPhone(typed, home)).toBe(saved);
  });

  it.each([["", "SG"], ["12", "MY"], ["1234 5678", "SG"], ["call me", "MY"]])("%j in %s is no number", (typed, home) => {
    expect(internationalPhone(typed, home)).toBeNull();
  });
});

describe("savedPhone", () => {
  it.each([
    ["9123 4567", "SG", "+6591234567"],
    ["9123 4567", "MY", "+6591234567"],
    ["9123 4567", "HK", "9123 4567"],
    ["6123-4567", "MO", "6123-4567"],
    ["+65 9123 4567", "HK", "+6591234567"],
    ["6591234567", "HK", "+6591234567"],
    ["012-345 6789", "MY", "012-345 6789"],
    [null, "HK", ""],
  ])("%j on an address in %s loads as %j", (stored, home, shown) => {
    expect(savedPhone(stored, home)).toBe(shown);
  });
});
