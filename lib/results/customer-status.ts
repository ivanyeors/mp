export const STATUS_COPY: Record<string, { title: string; body: string }> = {
  held: {
    title: "Pending review",
    body: "We’re reviewing your measurements. You’ll be able to accept or decline the final build soon.",
  },
  assigned: {
    title: "Ready for your decision",
    body: "Your final build is ready to accept or decline.",
  },
  accepted: {
    title: "Accepted",
    body: "Payment is being captured and production will start.",
  },
  declined: {
    title: "Declined",
    body: "Your hold was released. Start a new customisation anytime.",
  },
  expired: {
    title: "Expired",
    body: "This review window expired and the hold was released.",
  },
  captured: {
    title: "In production",
    body: "Payment captured — we’re making your pillow.",
  },
};

const TITLE_WITHOUT_COPY: Record<string, string> = {
  cancelled: "Cancelled",
  awaiting_payment: "Waiting for payment",
};

export function statusTitle(status: string | null): string {
  if (!status) return "Not finished";
  return STATUS_COPY[status]?.title ?? TITLE_WITHOUT_COPY[status] ?? status;
}
