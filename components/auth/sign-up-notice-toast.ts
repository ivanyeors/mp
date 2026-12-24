import { toast } from "sonner";
import { resubscribeMe } from "@/lib/auth/sign-in-actions";
import type { SignUpNotice } from "@/lib/auth/sign-in-intent";

export function showSignUpNotice(notice: SignUpNotice) {
  if (notice === "subscribed") {
    toast.success("You're on our email list", {
      description: "Important updates, event invites and offers. Unsubscribe anytime, in your Profile or any email.",
    });
  } else if (notice === "already") {
    toast("You're already on our email list", {
      description: "Change which emails you get in your Profile.",
    });
  } else {
    toast("You unsubscribed from our emails before", {
      description: "We won't send you offers unless you say so.",
      duration: 15000,
      action: {
        label: "Email me again",
        onClick: () => {
          void resubscribeMe().then((r) =>
            r.ok
              ? toast.success("You're on our email list again")
              : toast.error("That didn't save. Turn emails on in your Profile."),
          );
        },
      },
    });
  }
}
