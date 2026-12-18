import { TEAM_NOTE_PREFIX } from "@/lib/reviews/cards";
import type { TelegramDenial } from "@/lib/telegram/operators";

export function deniedMessage(reason: TelegramDenial, user: { id: number }, roleName?: string): string {
  switch (reason) {
    case "inactive":
      return "Not sent — your Telegram access is switched off. Ask an admin to turn it back on.";
    case "profile_archived":
      return "Not sent — your staff profile is archived, so your Telegram access is off. Ask an admin if this is a mistake.";
    case "member_inactive":
      return "Not sent — your Admin Panel login is deactivated, so your Telegram access is off. Ask an admin if this is a mistake.";
    case "member_invited":
      return "Not sent — your Admin Panel login hasn't been accepted yet. Sign in to the Admin Panel once with the invited email, then try again.";
    case "role_forbidden":
      return `Not sent — your login's role${roleName ? ` (${roleName})` : ""} doesn't include "answer customer messages". Ask an Owner to turn it on under Users & permissions → Roles.`;
    case "forbidden":
      return `Not sent — your Telegram access doesn't include "answer customer messages". Ask an admin to turn it on under Users & permissions → Telegram.`;
    case "not_linked":
      return `Not sent — you're not set up to answer customers yet. Ask an admin to link your staff profile under Settings → Users & permissions → Telegram, then send /link with your code. (Your Telegram ID: ${user.id}) To talk to the team under a card, start with ${TEAM_NOTE_PREFIX}.`;
  }
}
