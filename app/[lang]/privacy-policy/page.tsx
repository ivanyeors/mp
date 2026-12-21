import type { Metadata } from "next";
import { englishOnlyPageMetadata } from "@/lib/seo/page-meta";
import Link from "next/link";

import { DEFAULT_LOCALE, isSupportedLocale, type Locale } from "@/lib/i18n/locales";
import { withLocale } from "@/lib/i18n/routing";
import {
  SUPPORT_WHATSAPP_DISPLAY,
  SUPPORT_WHATSAPP_URL,
} from "@/lib/contact";
import { CHAT_PRIVACY_ANCHOR, CHAT_TOPICS_PRIVACY_ANCHOR } from "@/lib/support/chat-privacy";

const EFFECTIVE_DATE = "21 December 2026";

const SHOPIFY_MOVE_DATE: string | null = null;

const AI_TRANSFER_CHECKED: string | null = null;

function shopifyMoveNotice(date: string): string[] {
  return [
    `On ${date}, we moved customer accounts from our previous online store to this website. For each customer of that store with an email address, we moved their name, email address, phone number and default delivery address; the number and total value of their orders there; the notes and tags our staff kept; and whether they had agreed to receive marketing email. We did not move passwords or payment details, and orders from the previous store are not shown in your account.`,
  ];
}

const STAR_CATCH_GUEST_DAYS = 30;

const STAR_CATCH_DATA =
  "Star catch, the game on our Explore page: the rounds you play, the taps you make in each round and the score we work out from them. If you are signed in, your best score is shown on a public leaderboard under your first name and the first letter of your last name. You can hide yourself from the leaderboard at any time from the leaderboard itself.";

const STAR_CATCH_COOKIE = `A game cookie: if you play Star catch without signing in, an HTTP-only cookie remembers the rounds you played for up to ${STAR_CATCH_GUEST_DAYS} days, so that they can be added to your account if you sign in. We remove the cookie once they are added`;

const STAR_CATCH_RETENTION = `We delete Star catch rounds played without signing in ${STAR_CATCH_GUEST_DAYS} days after they are played. For a signed-in customer we keep the best round while the account is open, and delete the other rounds after 35 days.`;

type PolicyItem = string | { id: string; text: string };

type PolicySection = {
  title: string;
  intro?: string[];
  list?: PolicyItem[];
  outro?: string[];
};

const SECTIONS: PolicySection[] = [
  {
    title: "1. Who we are",
    intro: [
      "This Privacy Policy explains how Mellow Life Pte Ltd (\"Mpillow\", \"we\", \"us\", or \"our\") collects, uses, and protects personal data when you visit our website, shop for customisable pillows and sleep products, create an account, book an appointment, or contact us for support.",
      "Mpillow is a Singapore-based company that designs and sells customisable pillows and related sleep products. We are the data controller for personal data described in this policy.",
    ],
  },
  {
    title: "2. Who this policy applies to",
    intro: ["This policy applies if you:"],
    list: [
      "Browse our website or shop online",
      "Place an order as a guest or registered customer",
      "Create or use an Mpillow account",
      "Complete a pillow customisation, measurement, or configuration flow",
      "Book an appointment or request support",
      "Subscribe to updates or marketing communications where offered",
    ],
  },
  {
    title: "3. Personal data we collect",
    intro: ["Depending on how you interact with us, we may collect:"],
    list: [
      "Identity and contact details: name, email address, phone number",
      "Account details: login email, authentication method, and account preferences",
      "Order and transaction details: products purchased, customisation choices, order history, payment status, receipts, refunds, and delivery information",
      "Shipping and billing details: recipient name, address, city, state, postal code, country, and phone number",
      "Saved addresses linked to your account",
      "Support and communication content: messages you send through our website chat, email, WhatsApp, or other channels",
      "Customisation and sleep-related responses you provide when configuring a pillow or completing a measurement flow",
      "Technical and usage data: browser type, device information, pages viewed, and interactions with our site",
      "First-party visit analytics: an anonymous visitor identifier and the pages you view during a visit, so we can understand how people move through the site and improve the experience",
      "Cookie and cart data: identifiers needed to maintain your shopping cart and site preferences",
      { id: "star-catch", text: STAR_CATCH_DATA },
    ],
  },
  {
    title: "4. How we use your personal data",
    intro: ["We use personal data to:"],
    list: [
      "Process and fulfil orders, including payment, shipping, delivery, and after-sales support",
      "Provide account access, order history, saved addresses, and customisation tracking",
      "Operate pillow customisation, measurement, and appointment-related services",
      "Respond to enquiries, warranty claims, returns, and customer support requests",
      {
        id: CHAT_PRIVACY_ANCHOR,
        text: "Answer messages in our website chat. An AI assistant writes the first replies. To write them, we send our AI service provider, Anthropic, the text of your chat messages and, if the chat is linked to your customer record (you are signed in, or the email you verified in the chat matches our customer records) and started less than 24 hours ago, the details it looks up to answer you from your own orders (order number, items, status, courier, tracking link and dates), appointments (type, time and place), returns (reference, order number, status, outcome and dates) and points balance. Anthropic processes this outside Singapore and does not use it to train its models. Anthropic deletes it within 30 days, unless its safety systems flag it, in which case it can be kept for up to two years. Before we store your chat messages or send them to Anthropic, we remove card numbers and NRIC or FIN numbers that we recognise in them. You can ask for a person at any time with \"Talk to the team\" in the chat.",
      },
      {
        id: CHAT_TOPICS_PRIVACY_ANCHOR,
        text: "Learn which topics customers ask about in our website chat, so we can write clearer answers and improve our products and service. When our AI assistant reads a question in the chat, it notes one or two topics for it from a fixed list and, if the question or part of it fits none of those topics, a one-sentence summary of it. The assistant is told to write the summary without names, contact details, order numbers or other personal details, and we do not keep a summary that contains an @ sign, four or more digits or a web address. We do not note topics for a message the assistant passes to our team as a health question, a privacy request, a sign of distress, a message in another language or a request for a person. We keep the topics and the summary with your message and delete them with the chat, 12 months after its last message.",
      },
      "Send transactional messages such as order confirmations, payment receipts, shipping updates, and refund notices",
      "Prevent fraud, protect our services, and maintain security",
      "Measure storefront visits (first-party visit analytics) and improve our website, products, and customer experience",
      "Measure our advertising: if you arrive from one of our ads and later buy, we send the advertising platforms we use the ad's click identifier, your order number, your order's value and currency, the time you paid, and a one-way hashed form of your email address, so they can tell which ads led to purchases. They do not receive your email address in readable form.",
      "Comply with legal, tax, accounting, and regulatory obligations",
      "Send marketing communications only where permitted by law and, where required, with your consent. You may opt out at any time.",
    ],
  },
  {
    title: "5. Legal bases for processing",
    intro: [
      "Where applicable under Singapore's Personal Data Protection Act (PDPA) and other relevant laws, we process personal data based on one or more of the following:",
    ],
    list: [
      "Your consent, such as when you subscribe to marketing updates or submit optional information",
      "Performance of a contract, such as processing your order or providing account services",
      "Legitimate interests, such as improving our services, securing our platform, and preventing misuse, provided those interests are not overridden by your rights",
      "Legal obligations, such as record-keeping, tax, and compliance requirements",
    ],
  },
  {
    title: "6. How we share personal data",
    intro: [
      "We do not sell your personal data. We may share personal data with trusted service providers who help us operate our business, including:",
    ],
    list: [
      "Payment processors, to process payments, refunds, and tax where applicable",
      "Hosting, database, and authentication providers",
      "Email and messaging providers used to send transactional or support communications",
      "Delivery and logistics partners needed to ship your order",
      "Analytics, maps, or review providers where used to improve site functionality or display store information",
      "Advertising platforms, to measure which of our ads led to purchases, as described in Section 4",
      "An AI service provider (Anthropic) that writes the first replies in our website chat and sorts chat questions by topic, as described in Section 4",
      "Professional advisers, insurers, or authorities where required by law or to protect our legal rights",
    ],
    outro: [
      "We require service providers to handle personal data only for the purposes we specify and to apply appropriate safeguards.",
      ...(SHOPIFY_MOVE_DATE ? shopifyMoveNotice(SHOPIFY_MOVE_DATE) : []),
    ],
  },
  {
    title: "7. Cookies and similar technologies",
    intro: [
      "We use cookies and similar technologies to keep our website working properly and to improve your experience.",
    ],
    list: [
      "Essential cookies: for example, an HTTP-only cart token cookie that remembers your shopping cart for up to 30 days",
      "Preference cookies: to remember settings such as language where applicable",
      STAR_CATCH_COOKIE,
      "First-party visit analytics: a long-lived anonymous visitor cookie (and related browser storage) used to measure pages viewed and improve the site experience; this runs when you use the storefront",
      "Third-party analytics or marketing cookies: only if separately enabled on our site, and where required we will ask for your consent before using those non-essential cookies",
    ],
    outro: [
      "You can control cookies through your browser settings. Disabling essential cookies may affect cart persistence and checkout.",
    ],
  },
  {
    title: "8. How long we keep personal data",
    intro: [
      "We retain personal data only for as long as necessary for the purposes described in this policy, including:",
    ],
    list: [
      "Operating your account and fulfilling orders",
      "Providing warranty, returns, and customer support",
      "Meeting legal, tax, and accounting requirements",
      "Resolving disputes and enforcing our agreements",
      "Maintaining security logs and fraud-prevention records",
    ],
    outro: [
      "We delete each website chat, with its messages, 12 months after its last message. Our team also receives a copy of each chat message in its internal messaging group, and a copy of each chat transcript we email is sent to our team's email inboxes. Those copies are not deleted with the chat and are kept longer.",
      STAR_CATCH_RETENTION,
      "When data is no longer needed, we delete it or anonymise it where appropriate.",
    ],
  },
  {
    title: "9. Cross-border transfers",
    intro: [
      "Some of our service providers may process personal data outside Singapore. Where this occurs, we take reasonable steps to ensure that personal data receives a standard of protection comparable to that required under applicable law, including through contractual safeguards where appropriate.",
      ...(AI_TRANSFER_CHECKED ? aiTransferNotice() : []),
    ],
  },
  {
    title: "10. Security",
    intro: [
      "We implement reasonable administrative, technical, and organisational measures to protect personal data against unauthorised access, loss, misuse, or alteration. No online service can guarantee absolute security, but we work to safeguard the data you share with us.",
    ],
  },
  {
    title: "11. Your rights and choices",
    intro: ["Subject to applicable law, you may have the right to:"],
    list: [
      "Request access to the personal data we hold about you",
      "Request correction of inaccurate or incomplete personal data",
      "Withdraw consent where processing is based on consent",
      "Unsubscribe from marketing communications",
      "Request deletion of personal data, subject to legal and operational limits such as completed orders, tax records, warranty claims, or dispute resolution",
    ],
    outro: [
      "To exercise these rights, contact us using the details in Section 14. We may need to verify your identity before responding.",
      "If you make one of these requests in our website chat, the AI assistant does not act on it. Our team reads the request and answers you.",
    ],
  },
  {
    title: "12. Children",
    intro: [
      "Our website and services are not directed at children under 13. We do not knowingly collect personal data from children. If you believe a child has provided us with personal data, please contact us and we will take appropriate steps to delete it.",
    ],
  },
  {
    title: "13. Changes to this policy",
    intro: [
      "We may update this Privacy Policy from time to time to reflect changes in our practices, services, or legal requirements. The updated version will be posted on this page with a revised effective date. We encourage you to review this policy periodically.",
    ],
  },
  {
    title: "14. Contact us",
    intro: [
      "If you have questions about this Privacy Policy or wish to make a privacy request, contact us through our support page or the channels below:",
    ],
    list: [
      "Website chat: use the chat on this website",
      `WhatsApp: ${SUPPORT_WHATSAPP_DISPLAY}`,
    ],
    outro: ["Mellow Life Pte Ltd · Mpillow"],
  },
];

function aiTransferNotice(): string[] {
  return [
    "Our AI service provider, Anthropic, processes website chat messages outside Singapore under a data processing agreement that requires it to protect personal data to a standard comparable to Singapore's PDPA.",
  ];
}

function PolicyParagraphs({ paragraphs }: { paragraphs: string[] }) {
  return paragraphs.map((paragraph) => (
    <p key={paragraph} className="leading-relaxed text-muted-foreground">
      {paragraph}
    </p>
  ));
}

function PolicySectionBlock({ section }: { section: PolicySection }) {
  return (
    <section className="space-y-3">
      <h2 className="text-lg font-semibold tracking-tight">{section.title}</h2>
      {section.intro ? <PolicyParagraphs paragraphs={section.intro} /> : null}
      {section.list ? (
        <ul className="list-disc space-y-1.5 pl-5 text-muted-foreground">
          {section.list.map((item) =>
            typeof item === "string" ? (
              <li key={item} className="leading-relaxed">
                {item}
              </li>
            ) : (
              <li key={item.id} id={item.id} className="scroll-mt-24 leading-relaxed">
                {item.text}
              </li>
            ),
          )}
        </ul>
      ) : null}
      {section.outro ? <PolicyParagraphs paragraphs={section.outro} /> : null}
    </section>
  );
}

export async function generateMetadata({ params }: { params: Promise<{ lang: string }> }): Promise<Metadata> {
  return englishOnlyPageMetadata("privacyPolicy", (await params).lang);
}

export default async function PrivacyPolicyPage({ params }: { params: Promise<{ lang: string }> }) {
  const { lang } = await params;
  const locale: Locale = isSupportedLocale(lang) ? lang : DEFAULT_LOCALE;
  const homeHref = withLocale("/", locale);
  const supportHref = withLocale("/support", locale);

  return (
    <main className="mx-auto w-full max-w-3xl px-4 py-12 md:py-16">
      <div className="space-y-3">
        <h1 className="text-3xl font-semibold tracking-tight md:text-4xl">Privacy Policy</h1>
        <p className="leading-relaxed text-muted-foreground">
          We care about protecting your data. This policy explains what personal data Mpillow collects,
          why we collect it, and how you can contact us about your privacy.
        </p>
        <p className="text-sm text-muted-foreground">Effective date: {EFFECTIVE_DATE}</p>
      </div>

      <div className="mt-10 space-y-8">
        {SECTIONS.map((section) => (
          <PolicySectionBlock key={section.title} section={section} />
        ))}
      </div>

      <div className="mt-10 space-y-2 border-t pt-6 text-sm text-muted-foreground">
        <p>
          Questions about your data?{" "}
          <Link href={supportHref} className="underline underline-offset-4">
            Contact support
          </Link>{" "}
          or WhatsApp{" "}
          <a
            className="underline underline-offset-4"
            href={SUPPORT_WHATSAPP_URL}
            target="_blank"
            rel="noopener noreferrer"
          >
            {SUPPORT_WHATSAPP_DISPLAY}
          </a>
          .
        </p>
        <Link href={homeHref} className="inline-block underline underline-offset-4">
          Back to home
        </Link>
      </div>
    </main>
  );
}
