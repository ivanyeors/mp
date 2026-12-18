"use client";

import type { ReactNode } from "react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { SiteLink } from "@/components/ui/site-link";
import { SUPPORT_WHATSAPP_DISPLAY, SUPPORT_WHATSAPP_URL } from "@/lib/contact";
import { CHAT_PRIVACY_PATH } from "@/lib/support/chat-privacy";
import { AI_LINK_CLASS, chatStaysOpenAt } from "./ai-reply-body";

export const ASSISTANT_INFO_TITLE = "About this assistant";

export const ASSISTANT_INFO = {
  intro: "The mpillow AI assistant is an AI, not a person. It answers first, in seconds.",
  can: [
    "Answer questions from information Mpillow has published, such as our FAQ, prices, fitting locations and team hours.",
    "If you're signed in, or the email you verified matches our customer records, look up your own orders, appointments, returns and, where points are offered, your points, for 24 hours after the chat starts.",
  ],
  cannot: [
    "Change anything for you, such as an order or an address",
    "Book, move or cancel a fitting",
    "Give medical advice",
    "Act on a request about your personal data",
    "Answer in a language other than English. It's built to pass those messages to our team.",
  ],
  wrong: {
    ask: "It can get things wrong. Check anything important with our team: choose “Talk to the team” at any time and a person will reply here.",
    team: "It can get things wrong. Our team has this chat now and will reply here.",
    ended: "It can get things wrong. This chat has ended, so to check anything with our team, start a new chat or message us on WhatsApp.",
  },
  data: "Your messages, and any order, appointment, return or points details it reads, are sent to Anthropic, our AI provider, to write its replies.",
  topics: "It also notes the topics of your questions, leaving out personal details, so we can see what people ask about and improve our answers.",
  dataLink: "How we handle chat messages",
} as const;

export type TeamReach = keyof typeof ASSISTANT_INFO.wrong;

export function teamReachOf(chat: { status: string; handler: string }): TeamReach {
  if (chat.status !== "open") return "ended";
  return chat.handler === "ai" ? "ask" : "team";
}

function Part({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-1.5">
      <h3 className="text-sm font-semibold text-foreground">{title}</h3>
      {children}
    </section>
  );
}

function Bullets({ items }: { items: readonly string[] }) {
  return (
    <ul className="list-disc space-y-1 pl-5">
      {items.map((item) => (
        <li key={item}>{item}</li>
      ))}
    </ul>
  );
}

export function AssistantInfo({
  reach,
  children,
  open,
  onOpenChange,
  onCloseAutoFocus,
}: {
  reach: TeamReach;
  children?: ReactNode;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  onCloseAutoFocus?: (event: Event) => void;
}) {
  const privacyInNewTab = !chatStaysOpenAt(CHAT_PRIVACY_PATH);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {children ? <DialogTrigger asChild>{children}</DialogTrigger> : null}
      <DialogContent data-typography-scope="app" onCloseAutoFocus={onCloseAutoFocus} className="max-h-[85dvh] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="text-lg font-semibold">{ASSISTANT_INFO_TITLE}</DialogTitle>
          <DialogDescription>{ASSISTANT_INFO.intro}</DialogDescription>
        </DialogHeader>
        <div className="space-y-4 text-sm leading-relaxed text-muted-foreground">
          <Part title="What it can do">
            <Bullets items={ASSISTANT_INFO.can} />
          </Part>
          <Part title="What it can't do">
            <Bullets items={ASSISTANT_INFO.cannot} />
          </Part>
          <Part title="It can be wrong">
            <p>{ASSISTANT_INFO.wrong[reach]}</p>
          </Part>
          <Part title="Your messages">
            <p>
              {ASSISTANT_INFO.data} {ASSISTANT_INFO.topics}{" "}
              <SiteLink
                href={CHAT_PRIVACY_PATH}
                className={AI_LINK_CLASS}
                {...(privacyInNewTab ? { target: "_blank", rel: "noopener noreferrer" } : {})}
              >
                {ASSISTANT_INFO.dataLink}
              </SiteLink>
            </p>
          </Part>
          <Part title="Report a problem">
            <p>
              If a reply looks wrong, tell us on{" "}
              <a href={SUPPORT_WHATSAPP_URL} target="_blank" rel="noopener noreferrer" className={AI_LINK_CLASS}>
                WhatsApp at {SUPPORT_WHATSAPP_DISPLAY}
              </a>
              .
            </p>
          </Part>
        </div>
      </DialogContent>
    </Dialog>
  );
}
