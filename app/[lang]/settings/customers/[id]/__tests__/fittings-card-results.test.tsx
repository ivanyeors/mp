import { describe, expect, it, vi } from "vitest";
import { renderToString } from "react-dom/server";
import type { ResultFittingView } from "@/lib/fitting-import/result-fittings";
import type { FittingRecordView } from "@/lib/fitting-import/view";

vi.mock("next/navigation", () => ({
    usePathname: () => "/en-sg/settings/customers/c-1",
    useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}));

const { CustomerFittingsCard, fittingsDescription } = await import("../customer-fittings-card");

const render = (el: React.ReactElement) => renderToString(el).replaceAll("<!-- -->", "");

const answers = {
    sleeperType: null,
    sleepSymptoms: [],
    bloodPressure: null,
    acidReflux: null,
    earDiscomfortSideSleep: null,
    bedFirmness: null,
    usesBolster: null,
    ageGroup: null,
    gender: null,
    discoverySource: null,
    referredBy: null,
    servicedBy: null,
    notes: null,
    otherAnswers: [],
    configurationType: null,
    profileSide: null,
};

const fromResult: ResultFittingView = {
    ...answers,
    id: "0e000000-0000-4000-8000-00000000a001",
    source: "result",
    orderId: "o-1",
    orderItemId: "i-1",
    orderNumber: "MP1042",
    fittedAt: "2026-11-20T04:00:00.000Z",
    shoulderLengthIn: 18,
    neckToBackIn: 2.5,
    headToBackIn: -1,
    neckLengthIn: 4.25,
    recommendedSize: "M",
    gender: "Female",
};

const fromForm: FittingRecordView = {
    ...answers,
    id: "0e000000-0000-4000-8000-0000000000c1",
    source: "google_form",
    fittedAt: "2024-05-01T03:00:00.000Z",
    importedAt: "2026-11-01T00:00:00.000Z",
    createdCustomer: false,
    matchedBy: "email",
    nameOnForm: "Mei Tan",
    emailOnForm: null,
    mobileOnForm: null,
    files: [],
    photos: [],
    shoulderLengthIn: 17.5,
    neckToBackIn: 2.5,
    headToBackIn: 0,
    neckLengthIn: null,
    recommendedSize: "S",
};

describe("the customer page's Fitting card", () => {
    it("shows a paid Result's measurements, with its order and a link to the Result, for a customer with no other fitting", () => {
        const html = render(<CustomerFittingsCard customerId="c-1" fittings={[]} fromResults={[fromResult]} canFit={false} />);
        expect(html).not.toContain("No fitting on record");
        expect(html).toContain("One fitting from a paid Result.");
        expect(html).toContain("Mpillow M");
        for (const shown of ["18 in", "2.5 in", "-1 in", "4.25 in", "Female"]) expect(html).toContain(shown);
        expect(html).toContain("From their Result, paid on order MP1042");
        expect(html).toContain('href="/en-sg/settings/results/0e000000-0000-4000-8000-00000000a001"');
        expect(html).not.toContain("Remove");
    });

    it("lists a paid Result among the fittings, newest first, with what changed since the visit before", () => {
        const html = render(<CustomerFittingsCard customerId="c-1" fittings={[fromForm]} fromResults={[fromResult]} canFit={false} />);
        expect(html.indexOf("Mpillow M")).toBeLessThan(html.indexOf("Mpillow S"));
        expect(html).toContain("was 17.5 in");
    });

    it("says so when the paid Results could not be read, rather than showing nothing", () => {
        const html = render(<CustomerFittingsCard customerId="c-1" fittings={[]} fromResults={null} canFit={false} />);
        expect(html).toContain("Could not load the measurements from their paid Results.");
    });
});

describe("fittingsDescription", () => {
    it("counts each kind of fitting and says which the customer sees on their Profile", () => {
        expect(fittingsDescription({ imported: 2, recorded: 0, results: 0 })).toBe(
            "2 fittings from the fitting form. Measurements are in inches, with what each was at the visit before when it changed. The customer sees the same on their Profile, without the photos.",
        );
        expect(fittingsDescription({ imported: 1, recorded: 1, results: 1 })).toBe(
            "3 fittings, 1 from the fitting form, 1 recorded by Staff and 1 from a paid Result. Measurements are in inches, with what each was at the visit before when it changed. The customer sees the same on their Profile, without the photos or the paid Results.",
        );
        expect(fittingsDescription({ imported: 0, recorded: 0, results: 2 })).toBe(
            "2 fittings from paid Results. Measurements are in inches, with what each was at the visit before when it changed. A paid Result's answers are not on the customer's Profile.",
        );
    });
});
