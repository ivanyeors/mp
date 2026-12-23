import { describe, expect, it } from "vitest";
import { appointmentIcsHref } from "@/lib/appointments/ics";
import { GET } from "../route";

function call(qs: string): Response {
  return GET(new Request(`http://localhost/api/appointments/ics?${qs}`)) as Response;
}

describe("GET /api/appointments/ics", () => {
  it("400s when start/end are missing", () => {
    expect(call("summary=Hi").status).toBe(400);
  });

  it("400s when start/end lack an offset/Z (naive datetime would corrupt the time)", () => {
    const res = call("start=2026-07-27T14:30:00&end=2026-07-27T15:30:00");
    expect(res.status).toBe(400);
  });

  it("serves text/calendar for offset-bearing start/end", async () => {
    const res = call(
      "start=2026-07-27T14:30:00%2B08:00&end=2026-07-27T15:30:00%2B08:00&summary=Mpillow",
    );
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("text/calendar");
    expect(res.headers.get("content-disposition")).toContain("appointment.ics");
    const body = await res.text();
    expect(body).toContain("BEGIN:VEVENT");
    expect(body).toContain("DTSTART:20260727T063000Z");
  });

  it("accepts Z-suffixed datetimes (the format slots.ts emits)", () => {
    expect(call("start=2026-07-27T06:30:00.000Z&end=2026-07-27T07:30:00.000Z").status).toBe(200);
  });
});

describe("GET /api/appointments/ics — home visit", () => {
  const visit = {
    summary: "Mpillow Customisation",
    startIso: "2027-01-06T06:00:00.000Z",
    endIso: "2027-01-06T07:30:00.000Z",
    description: "Customisation · 1 person",
    uid: "ev-1",
  };

  it("asks for a home visit's file with no place in the link, and prints Your home", async () => {
    const href = appointmentIcsHref({ ...visit, place: { visit: "home" } });
    const params = new URL(href, "http://localhost").searchParams;
    expect(params.get("visit")).toBe("home");
    expect(params.has("location")).toBe(false);
    expect(await call(params.toString()).text()).toContain("LOCATION:Your home\r\n");
  });

  it("never prints a place sent beside visit=home", async () => {
    const body = await call(
      "start=2027-01-06T06:00:00Z&end=2027-01-06T07:30:00Z&visit=home&location=Blk+123+Example+Street+4",
    ).text();
    expect(body).toContain("LOCATION:Your home");
    expect(body).not.toContain("Example Street");
  });

  it("still names the studio for a studio visit", async () => {
    const href = appointmentIcsHref({ ...visit, place: { visit: "studio", location: "Mpillow Studio, 1 Road" } });
    expect(await call(href.split("?")[1]!).text()).toContain("LOCATION:Mpillow Studio\\, 1 Road");
  });
});
