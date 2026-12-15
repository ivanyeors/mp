import { describe, expect, it } from "vitest";
import { normalizePhone } from "@/lib/appointments/phone";
import { flagEmoji, phoneCountry } from "@/lib/appointments/phone-country";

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
});
