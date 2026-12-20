export type ResultStatus =
  | "held"
  | "assigned"
  | "accepted"
  | "declined"
  | "expired"
  | "captured"
  | "cancelled"
  | "awaiting_payment";

export type ResultState = {
  status: ResultStatus;
  filling_template_id: number | null;
  payment_intent_id: string | null;
  balance_paid?: boolean;
  order_paid?: boolean;
};

export type Transition =
  | { action: "assign"; filling_template_id: number }
  | { action: "request_payment" }
  | { action: "accept" }
  | { action: "decline" }
  | { action: "expire" }
  | { action: "capture" }
  | { action: "cancel" }
  | { action: "order" }
  | { action: "reopen" };

export type TransitionResult =
  | { ok: true; status: ResultStatus; releaseHold: boolean }
  | { ok: false; error: string };

const ORDERABLE = new Set<ResultStatus>(["held", "expired", "cancelled", "declined"]);

export function transitionResult(
  state: ResultState,
  transition: Transition,
): TransitionResult {
  switch (transition.action) {
    case "assign": {
      if (state.status !== "held") {
        return { ok: false, error: `Cannot assign from status ${state.status}` };
      }
      if (!transition.filling_template_id) {
        return { ok: false, error: "Assign requires a Filling Template" };
      }
      return { ok: true, status: "assigned", releaseHold: false };
    }
    case "request_payment": {
      if (state.status !== "held" || state.payment_intent_id) {
        return { ok: false, error: `Cannot request payment from status ${state.status}${state.payment_intent_id ? " with a hold" : ""}` };
      }
      return { ok: true, status: "assigned", releaseHold: false };
    }
    case "accept": {
      if (state.status !== "assigned") {
        return { ok: false, error: `Cannot accept from status ${state.status}` };
      }
      return { ok: true, status: "accepted", releaseHold: false };
    }
    case "decline": {
      if (state.status !== "assigned") {
        return { ok: false, error: `Cannot decline from status ${state.status}` };
      }
      return {
        ok: true,
        status: "declined",
        releaseHold: state.payment_intent_id != null,
      };
    }
    case "expire": {
      if (state.status !== "held" && state.status !== "assigned") {
        return { ok: false, error: `Cannot expire from status ${state.status}` };
      }
      return {
        ok: true,
        status: "expired",
        releaseHold: state.payment_intent_id != null,
      };
    }
    case "order": {
      if (!ORDERABLE.has(state.status) || state.payment_intent_id) {
        return { ok: false, error: `Cannot make an unpaid Order from status ${state.status}${state.payment_intent_id ? " with a hold" : ""}` };
      }
      return { ok: true, status: "awaiting_payment", releaseHold: false };
    }
    case "reopen": {
      if (state.status !== "awaiting_payment") {
        return { ok: false, error: `Cannot reopen from status ${state.status}` };
      }
      return { ok: true, status: "held", releaseHold: false };
    }
    case "capture": {
      if (state.status === "awaiting_payment") {
        if (!state.order_paid) return { ok: false, error: "Capture requires the Result's Order to be paid" };
        return { ok: true, status: "captured", releaseHold: false };
      }
      if (state.status !== "accepted") {
        return { ok: false, error: `Cannot capture from status ${state.status}` };
      }
      if (!state.payment_intent_id && !state.balance_paid) {
        return {
          ok: false,
          error:
            "Capture requires a captured hold or a paid Balance payment — this Result has neither",
        };
      }
      return { ok: true, status: "captured", releaseHold: false };
    }
    case "cancel": {
      if (state.status !== "held" && state.status !== "assigned") {
        return { ok: false, error: `Cannot cancel from status ${state.status}` };
      }
      return {
        ok: true,
        status: "cancelled",
        releaseHold: state.payment_intent_id != null,
      };
    }
  }
}
