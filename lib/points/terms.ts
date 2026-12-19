import { DEFAULT_RETURN_WINDOW_DAYS } from "@/lib/rma/eligibility";
import { inPersonPointsFrom, type PointsSettings } from "./settings";
import { stepEndLabel, type WelcomeStep } from "./welcome";
import { POINTS_PER_DOLLAR, formatDollarsShort, formatEarnRate, formatPointsCount, pointsToDollars } from "./value";

export interface PointsTermsSection {
  heading: string;
  paragraphs: string[];
}

export const POINTS_TERMS_UPDATED = "19 December 2026";

const share = (s: number) => (s === 0.5 ? "half" : `${Math.round(s * 100)}%`);
const months = (n: number) => `${n} ${n === 1 ? "month" : "months"}`;

const joinAnd = (parts: readonly string[]) =>
  parts.length < 2 ? (parts[0] ?? "") : `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}`;

export function activityPointsTermsSections(s: PointsSettings): PointsTermsSection[] {
  const worth = (points: number) => `${formatPointsCount(points)} (${formatDollarsShort(pointsToDollars(points))})`;
  const washes = [
    s.careSheets > 0 ? `${worth(s.careSheets)} for each pillow when you've washed its cover sheets, every wash day` : null,
    s.careCase > 0 ? `${worth(s.careCase)} for each pillow when you've washed its pillow case, on the third wash day of each month` : null,
    s.careWhole > 0 ? `${worth(s.careWhole)} for each pillow when you've washed the whole pillow, once a year` : null,
  ].filter((p): p is string => p !== null);
  const care = washes.length > 0 || s.careMonth > 0;
  const reviews = [
    s.review > 0
      ? `When our team has checked and approved your review on mpillow.com of a Premium Mpillow, Basic Mpillow or Mbolster you bought, we add ${worth(s.review)}, once for each of those products, whatever the stars. A review our team doesn't approve adds nothing.`
      : null,
    s.googleReview > 0
      ? `When our team finds your review of Mpillow on Google and links it to your account, we add ${worth(s.googleReview)}, once, whatever the stars. Telling us you've posted it doesn't add points by itself.`
      : null,
  ].filter((p): p is string => p !== null);
  return [
    ...(care
      ? [
          {
            heading: "Points for looking after your pillows",
            paragraphs: [
              ...(washes.length
                ? [`Every pillow on your account is washed on one wash day each week, which you choose in your account. When you tick Mark done there, we add ${joinAnd(washes)}.`]
                : []),
              ...(s.careMonth > 0
                ? [`When every wash of a month is ticked, we add ${worth(s.careMonth)} more, once for that month. A wash that can no longer be ticked doesn't count against it.`]
                : []),
              "A wash can be ticked from its day until the next one of its kind comes round, or for 35 days for the whole pillow. After that it can no longer be ticked, and the next one stands. A bolster has no wash days.",
            ],
          },
        ]
      : []),
    ...(s.sleepNight > 0
      ? [
          {
            heading: "Points for logging your sleep",
            paragraphs: [
              `When you log last night's sleep, or the night before's, in your account, we add ${worth(s.sleepNight)} for that night, once. Changing it later doesn't add more.`,
              "Your sleep log is yours alone: our team never sees it. If you delete it, the points stay, and a night you log again doesn't add more.",
            ],
          },
        ]
      : []),
    ...(s.visit > 0
      ? [
          {
            heading: "Points for visits",
            paragraphs: [
              `When you come to a re-adjustment visit you booked with us, we add ${worth(s.visit)} once our team marks it attended, once for each visit, however many pillows you bring.`,
            ],
          },
        ]
      : []),
    ...(reviews.length ? [{ heading: "Points for reviews", paragraphs: reviews }] : []),
    ...(care || s.sleepNight > 0 || s.visit > 0 || reviews.length
      ? [
          {
            heading: "Using these points",
            paragraphs: [
              "Points for looking after your pillows, logging your sleep, visits and reviews can be used as soon as we add them, and we don't take them back.",
            ],
          },
        ]
      : []),
  ];
}

const sgDay = (d: Date) =>
  new Intl.DateTimeFormat("en-SG", { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Singapore" }).format(d);

export const IN_PERSON_POINTS_TERMS =
  "Points can't be used on a pillow you customise online. They can be used on a pillow you customise with us in person, when you pay for it on your own phone through the payment link we give you, signed in to your account, by the same rules as at checkout; the price of a fitting or re-adjustment service on that order doesn't count towards the half. Only the account the order was made for can use its points. Paying with our shop's QR code at the counter takes no points. If that order is cancelled, or its payment link expires before you pay, the points you used come back to your account.";

export function pointsTermsUpdated(s: Pick<PointsSettings, "inPersonNoticeAt">): string {
  return s.inPersonNoticeAt ? sgDay(new Date(`${s.inPersonNoticeAt}T00:00:00+08:00`)) : POINTS_TERMS_UPDATED;
}

export function customPillowPointsTerms(s: Pick<PointsSettings, "inPersonNoticeAt">, now: Date = new Date()): string[] {
  const from = inPersonPointsFrom(s);
  if (!from) return ["Points can't be used on custom pillows."];
  if (from.getTime() <= now.getTime()) return [IN_PERSON_POINTS_TERMS];
  return [
    "Points can't be used on custom pillows.",
    `From ${sgDay(from)}, this changes: ${IN_PERSON_POINTS_TERMS}`,
  ];
}

export function pointsTermsSections(
  s: PointsSettings,
  welcome: readonly Pick<WelcomeStep, "until" | "points" | "allocation">[] = [],
  now: Date = new Date(),
): PointsTermsSection[] {
  const min = formatDollarsShort(pointsToDollars(s.minRedeem));
  const bonus = s.claimBonus > 0 ? `${formatPointsCount(s.claimBonus)} (${formatDollarsShort(pointsToDollars(s.claimBonus))})` : null;
  const worth = (points: number) => `${formatPointsCount(points)} (${formatDollarsShort(pointsToDollars(points))})`;
  return [
    {
      heading: "What a point is worth",
      paragraphs: [
        `${POINTS_PER_DOLLAR} points are worth S$1, always. Points are a discount on a future shop order, not money: they can't be cashed out, transferred to anyone else, or bought.`,
      ],
    },
    {
      heading: "Earning points",
      paragraphs: [
        `You earn ${formatEarnRate(s.earnPerDollar)} for every S$1 you pay for products, before GST. Shipping doesn't earn points, and neither does the part of an order paid with points or a discount code.`,
        `Points from an order are pending at first. They become yours to use ${DEFAULT_RETURN_WINDOW_DAYS} days after the order is delivered, once its return window has closed. Your account shows them, and the day they can be used.`,
        "If you return something after its points became usable, we take back the points it earned, as far as your balance allows.",
      ],
    },
    {
      heading: "Using points",
      paragraphs: [
        `Use points at checkout on any shop order when you're signed in, in steps of S$1, from ${min}, up to ${share(s.maxShare)} of the products' price after any discount code.`,
        ...customPillowPointsTerms(s, now),
        "Points used are not refunded. A return refunds money only, up to the money you paid on that order.",
        "If you leave checkout without paying, the points you chose come back to your account.",
      ],
    },
    ...(s.milestones.length
      ? [
          {
            heading: "Bonus milestones",
            paragraphs: [
              `When the points you've earned from orders add up to a milestone, we add bonus points to your account, once for each milestone: ${s.milestones
                .map((m) => `at ${m.at.toLocaleString("en-SG")} points earned, ${worth(m.bonus)}`)
                .join("; ")}.`,
              "Only points earned on orders count towards a milestone, from the day they become usable. Bonus points, points for signing in, points for past purchases, points for saying who a pillow is for, points for looking after your pillows, logging your sleep, visits and reviews, and points we add for any other reason don't count. Using points doesn't set you back. If you return something after its points became usable, the points we take back come off your total.",
              "A bonus you've received is yours to keep, even if a return later takes your total below its milestone. Each milestone gives its bonus once.",
            ],
          },
        ]
      : []),
    ...(s.namePillow > 0
      ? [
          {
            heading: "Points for saying who a pillow is for",
            paragraphs: [
              `When you tell us in your account who a pillow or bolster you bought is for, we add ${worth(s.namePillow)} for each one, once. Saying it's for you counts too. The order must be paid, and it must be a pillow or bolster you still have.`,
              "Changing or removing your answer later doesn't add more. Only another pillow or bolster you buy does.",
            ],
          },
        ]
      : []),
    ...activityPointsTermsSections(s),
    {
      heading: "Points for past purchases",
      paragraphs: [
        `If you bought from us before our new website, we add points to your account once for what you spent then: ${formatEarnRate(s.earnPerDollar)} for every S$1, as your account with us recorded it.`,
      ],
    },
    ...(bonus
      ? [
          {
            heading: "Points for signing in",
            paragraphs: [
              `If you had an Mpillow account before our new website, signing in to it within ${months(s.claimBonusMonths)} of the email we sent you about it adds ${bonus} to your account, once.`,
            ],
          },
        ]
      : []),
    ...(welcome.length
      ? [
          {
            heading: "Welcome points",
            paragraphs: [
              `If you did not have an Mpillow account before our new website, claiming on our Explore page adds welcome points to your account, once. How many depends on when you claim, in Singapore time: ${welcome
                .map((w) => `${formatPointsCount(w.points)} until ${stepEndLabel(w.until)}`)
                .join("; ")}.`,
              `Each of these has a limited number to give (${[...new Set(welcome.map((w) => w.allocation.toLocaleString("en-SG")))].join(", ")}). When they have all been claimed, the next one starts early. The Explore page shows how many are left. If you had an account with us before, you get the points for signing in instead.`,
            ],
          },
        ]
      : []),
    {
      heading: "Points don't expire",
      paragraphs: ["Your points stay in your account for as long as you have it, however long it is between orders."],
    },
    {
      heading: "Partners",
      paragraphs: ["Partner accounts neither earn nor use points. Partners have their own rewards."],
    },
    {
      heading: "Changes to these terms",
      paragraphs: [
        "We tell you 30 days before we change these terms. A change never takes away points you already have.",
      ],
    },
  ];
}
