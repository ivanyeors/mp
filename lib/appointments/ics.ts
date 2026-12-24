import { HOME_VISIT_CALENDAR_PLACE } from "./home-visit";

type VEventInput = {
  summary: string;
  startIso: string;
  endIso: string;
  location?: string;
  description?: string;
  uid: string;
  stampIso?: string;
};

export type IcsLinkInput = {
  summary: string;
  startIso: string;
  endIso: string;
  description: string;
  uid: string;
  place: { visit: "studio"; location: string } | { visit: "home" };
};

export function appointmentIcsHref(input: IcsLinkInput): string {
  const params = new URLSearchParams({
    summary: input.summary,
    start: input.startIso,
    end: input.endIso,
    ...(input.place.visit === "home" ? { visit: "home" } : { location: input.place.location }),
    description: input.description,
    uid: input.uid,
  });
  return `/api/appointments/ics?${params.toString()}`;
}

export function icsPlace(params: URLSearchParams): string | undefined {
  return params.get("visit") === "home" ? HOME_VISIT_CALENDAR_PLACE : (params.get("location") ?? undefined);
}

export function toIcsUtc(iso: string): string {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) throw new Error(`Invalid datetime: ${iso}`);
  const d = new Date(ms);
  const p = (n: number, w = 2) => String(n).padStart(w, "0");
  return (
    `${p(d.getUTCFullYear(), 4)}${p(d.getUTCMonth() + 1)}${p(d.getUTCDate())}` +
    `T${p(d.getUTCHours())}${p(d.getUTCMinutes())}${p(d.getUTCSeconds())}Z`
  );
}

export function escapeIcsText(v: string): string {
  return v
    .replace(/\\/g, "\\\\")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,")
    .replace(/\r\n|\r|\n/g, "\\n");
}

const utf8Octets = (ch: string) => {
  const cp = ch.codePointAt(0) ?? 0;
  return cp < 0x80 ? 1 : cp < 0x800 ? 2 : cp < 0x10000 ? 3 : 4;
};

export function foldIcsLine(line: string): string {
  const parts: string[] = [];
  let part = "";
  let octets = 0;
  for (const ch of line) {
    const n = utf8Octets(ch);
    if (octets + n > (parts.length ? 74 : 75)) {
      parts.push(part);
      part = "";
      octets = 0;
    }
    part += ch;
    octets += n;
  }
  parts.push(part);
  return parts.join("\r\n ");
}

export function icsFile(lines: readonly string[]): string {
  return lines.map(foldIcsLine).join("\r\n") + "\r\n";
}

export function buildVEvent(input: VEventInput): string {
  const dtstamp = toIcsUtc(input.stampIso ?? input.startIso);
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Mpillow//Appointments//EN",
    "BEGIN:VEVENT",
    `UID:${escapeIcsText(input.uid)}`,
    `DTSTAMP:${dtstamp}`,
    `DTSTART:${toIcsUtc(input.startIso)}`,
    `DTEND:${toIcsUtc(input.endIso)}`,
    `SUMMARY:${escapeIcsText(input.summary)}`,
  ];
  if (input.location) lines.push(`LOCATION:${escapeIcsText(input.location)}`);
  if (input.description) lines.push(`DESCRIPTION:${escapeIcsText(input.description)}`);
  lines.push("END:VEVENT", "END:VCALENDAR");
  return icsFile(lines);
}
