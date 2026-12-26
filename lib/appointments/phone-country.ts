import { normalizePhone } from "@/lib/appointments/phone";

const DIAL_CODES =
  "1US 7RU 20EG 27ZA 30GR 31NL 32BE 33FR 34ES 36HU 39IT 40RO 41CH 43AT 44GB 45DK 46SE 47NO 48PL 49DE " +
  "51PE 52MX 53CU 54AR 55BR 56CL 57CO 58VE 60MY 61AU 62ID 63PH 64NZ 65SG 66TH 81JP 82KR 84VN 86CN " +
  "90TR 91IN 92PK 93AF 94LK 95MM 98IR 211SS 212MA 213DZ 216TN 218LY 220GM 221SN 222MR 223ML 224GN " +
  "225CI 226BF 227NE 228TG 229BJ 230MU 231LR 232SL 233GH 234NG 235TD 236CF 237CM 238CV 239ST 240GQ " +
  "241GA 242CG 243CD 244AO 245GW 246IO 248SC 249SD 250RW 251ET 252SO 253DJ 254KE 255TZ 256UG 257BI " +
  "258MZ 260ZM 261MG 262RE 263ZW 264NA 265MW 266LS 267BW 268SZ 269KM 290SH 291ER 297AW 298FO 299GL " +
  "350GI 351PT 352LU 353IE 354IS 355AL 356MT 357CY 358FI 359BG 370LT 371LV 372EE 373MD 374AM 375BY " +
  "376AD 377MC 378SM 380UA 381RS 382ME 383XK 385HR 386SI 387BA 389MK 420CZ 421SK 423LI 500FK 501BZ " +
  "502GT 503SV 504HN 505NI 506CR 507PA 508PM 509HT 590GP 591BO 592GY 593EC 594GF 595PY 596MQ 597SR " +
  "598UY 599CW 670TL 672NF 673BN 674NR 675PG 676TO 677SB 678VU 679FJ 680PW 681WF 682CK 683NU 685WS " +
  "686KI 687NC 688TV 689PF 690TK 691FM 692MH 850KP 852HK 853MO 855KH 856LA 880BD 886TW 960MV 961LB " +
  "962JO 963SY 964IQ 965KW 966SA 967YE 968OM 970PS 971AE 972IL 973BH 974QA 975BT 976MN 977NP 992TJ " +
  "993TM 994AZ 995GE 996KG 998UZ";

const ISO_BY_DIAL_CODE = new Map(
  DIAL_CODES.split(" ").map((entry) => [entry.slice(0, -2), entry.slice(-2)] as const),
);

const DIAL_CODE_BY_ISO = new Map([
  ...[...ISO_BY_DIAL_CODE].map(([dialCode, iso]) => [iso, dialCode] as const),
  ..."GU MP AS CA BM PR DO JM BS BB TT AG DM GD KN LC VC SX KY VG VI AI MS TC".split(" ").map((iso) => [iso, "1"] as const),
  ["KZ", "7"],
  ["VA", "39"],
  ["JE", "44"],
  ["GG", "44"],
  ["IM", "44"],
  ["BQ", "599"],
  ["MF", "590"],
  ["BL", "590"],
  ["YT", "262"],
] as const);

const KEEPS_LEADING_ZERO = new Set(["IT", "SM", "VA", "CG", "CI", "GA"]);

export type PhoneCountry = { iso: string; dialCode: string; flag: string; name: string };

const regionNames = new Intl.DisplayNames(["en"], { type: "region" });

export function flagEmoji(iso: string): string {
  return String.fromCodePoint(...[...iso.toUpperCase()].map((c) => 0x1f1e6 + c.charCodeAt(0) - 65));
}

function country(dialCode: string, iso: string): PhoneCountry {
  return { iso, dialCode, flag: flagEmoji(iso), name: regionNames.of(iso) ?? iso };
}

export const DEFAULT_PHONE_COUNTRY: PhoneCountry = country("65", "SG");

export function dialCountry(iso: string): PhoneCountry | null {
  const code = iso.trim().toUpperCase();
  const dialCode = DIAL_CODE_BY_ISO.get(code);
  return dialCode ? country(dialCode, code) : null;
}

// ponytail: one flag per calling code, so +1 is always the US (never Canada) and +7 always Russia
// (never Kazakhstan). Upgrade path: an area-code table for those two codes.
export function phoneCountry(raw: string | null | undefined, home?: string): PhoneCountry | null {
  const typed = raw?.trim() ?? "";
  if (!typed.startsWith("+")) return home ? dialCountry(home) : DEFAULT_PHONE_COUNTRY;
  const digits = typed.replace(/\D/g, "");
  for (const length of [1, 2, 3]) {
    const dialCode = digits.slice(0, length);
    const iso = dialCode.length === length ? ISO_BY_DIAL_CODE.get(dialCode) : undefined;
    if (iso) return country(dialCode, iso);
  }
  return null;
}

export function internationalPhone(raw: string | null | undefined, home: string): string | null {
  const typed = raw?.trim() ?? "";
  const from = dialCountry(home);
  if (typed.startsWith("+") || !from || from.iso === "SG") return normalizePhone(typed);
  const digits = typed.replace(/\D/g, "");
  if (!digits) return null;
  const national =
    from.dialCode === "1" ? digits.replace(/^1/, "") : KEEPS_LEADING_ZERO.has(from.iso) ? digits : digits.replace(/^0/, "");
  return normalizePhone(`+${from.dialCode}${national}`);
}

const EIGHT_DIGIT_NUMBERS = new Set(
  ("HK MO MN LA KH TL BT DK NO LV LT EE SI MD CY MT AL MK ME BA RS HR HU BG LU GT SV HN NI CR PA CU HT BO UY " +
    "TN QA KW BH OM LB TM AM MU DJ BF NE TG BJ ML MR GA TD CF LS SZ BW NA SL PG PF KI").split(" "),
);

export function savedPhone(raw: string | null | undefined, home: string): string {
  const typed = raw?.trim() ?? "";
  const bareLocal = /^\d{8}$/.test(typed.replace(/[\s().-]/g, "")) && EIGHT_DIGIT_NUMBERS.has(home.trim().toUpperCase());
  return bareLocal ? typed : (normalizePhone(typed) ?? typed);
}
