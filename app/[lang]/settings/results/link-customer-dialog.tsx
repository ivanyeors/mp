"use client";

import { useRef, useState } from "react";
import { BadgeCheck, Loader2, UserPlus } from "lucide-react";
import { toast } from "sonner";

import { OrderCustomerDialog, type OrderCustomer } from "@/app/[lang]/settings/orders/order-customer-dialog";
import { SingleSelectOptionRows } from "@/components/configurator/single-select-option-rows";
import { MarketingBox } from "@/components/results/marketing-box";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { usePaidInStore } from "@/hooks/use-paid-in-store";
import { pillowForChoices, SLEEPER_CHOICE } from "@/lib/configurator/pillow-for-picker";
import type { Sleeper } from "@/lib/customer-pillow/people";
import { findSleeperByName, SLEEPER_NAME_MAX } from "@/lib/customer-pillow/staff";
import { isMarketingEmailState, type MarketingEmailState } from "@/lib/marketing-consent/state";
import { measuredForSomeoneElse } from "@/lib/results/result-customer";
import { PaidInStoreFields, postPaidInStore } from "./paid-in-store-fields";
import { useAnnouncePaidInStore } from "./record-paid-in-store-dialog";

export type LinkedResult = {
  resultIds: string[];
  customerId: string;
  email: string;
  marketingEmail: MarketingEmailState | null;
};

type PillowFor = "self" | { sleeperId: string } | { newName: string };

type LinkBody = { mode: "link"; customerId: string; phone?: string; marketingEmail: boolean; pillowFor?: PillowFor };

type Linked = LinkedResult & { notice: string | null };

type Refused = { error: string; field: string | null; stayedLinked: Linked | null };

type Errors = { phone?: string; person?: string; form?: string };

type Names = { holder: string | null; sleepers: Sleeper[]; failed: boolean };

const PICKER_DESCRIPTION =
  "Pick someone already in the CRM, or add them. Their email becomes this Result's, and it shows on their Customer page.";

const PICKER_EMAIL_HELP =
  "This Result's emails go here. If someone already has this email, they're linked instead: nobody is created twice.";

const OFFLINE = "Couldn't link the customer. Check your connection and try again.";

function choiceForName(resultName: string | null, holder: string, sleepers: readonly Sleeper[]): string {
  const same = findSleeperByName(sleepers, resultName);
  if (same) return `${SLEEPER_CHOICE}${same.id}`;
  return resultName?.trim() && !measuredForSomeoneElse(resultName, holder) ? "self" : "";
}

async function loadNames(customerId: string): Promise<Names> {
  try {
    const res = await fetch(`/api/shop/customers/${encodeURIComponent(customerId)}/sleepers`, { cache: "no-store" });
    const json = await res.json().catch(() => null);
    if (!res.ok || !Array.isArray(json?.sleepers)) return { holder: null, sleepers: [], failed: true };
    return { holder: typeof json.holder === "string" ? json.holder : null, sleepers: json.sleepers as Sleeper[], failed: false };
  } catch {
    return { holder: null, sleepers: [], failed: true };
  }
}

async function linkResult(resultId: string, body: LinkBody, fallbackEmail: string): Promise<Linked | Refused> {
  try {
    const res = await fetch(`/api/results/${encodeURIComponent(resultId)}/customer`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const json = await res.json().catch(() => null);
    const linked: Linked | null =
      typeof json?.customerId === "string"
        ? {
            resultIds: Array.isArray(json.resultIds)
              ? json.resultIds.filter((id: unknown) => typeof id === "string")
              : [resultId],
            customerId: json.customerId,
            email: typeof json.email === "string" ? json.email : fallbackEmail,
            marketingEmail: isMarketingEmailState(json.marketingEmail) ? json.marketingEmail : null,
            notice: typeof json.notice === "string" ? json.notice : null,
          }
        : null;
    if (res.ok && linked) return linked;
    return {
      error: typeof json?.error === "string" ? json.error : "Couldn't link the customer.",
      field: typeof json?.field === "string" ? json.field : null,
      stayedLinked: linked && linked.resultIds.length > 0 ? linked : null,
    };
  } catch {
    return { error: OFFLINE, field: null, stayedLinked: null };
  }
}

export type LinkPreset = { customer: OrderCustomer; holder: string; sleepers: Sleeper[]; choice: string };

export function LinkCustomerDialog({
  resultId,
  pair,
  resultName,
  canNamePillows,
  paidInStore,
  preset,
  onClose,
  onLinked,
  onRecorded,
}: {
  resultId: string;
  pair: boolean;
  resultName: string | null;
  canNamePillows: boolean;
  paidInStore?: { refusal: string | null };
  preset?: LinkPreset;
  onClose: () => void;
  onLinked: (linked: LinkedResult) => void;
  onRecorded?: () => void;
}) {
  const [picked, setPicked] = useState<OrderCustomer | null>(preset?.customer ?? null);
  const [names, setNames] = useState<Names | null>(preset ? { holder: preset.holder, sleepers: preset.sleepers, failed: false } : null);
  const [choice, setChoice] = useState(preset?.choice ?? "");
  const [newName, setNewName] = useState(preset ? (resultName?.trim() ?? "") : "");
  const [phone, setPhone] = useState("");
  const [marketing, setMarketing] = useState(!preset);
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<Errors>({});
  const [recordIt, setRecordIt] = useState(false);
  const offerRecord = Boolean(paidInStore && paidInStore.refusal === null && !preset);
  const noRecordBecause = preset ? null : (paidInStore?.refusal ?? null);
  const paid = usePaidInStore(resultId, offerRecord && recordIt);
  const announce = useAnnouncePaidInStore();
  const latestPick = useRef<string | null>(null);

  const pick = async (customer: OrderCustomer) => {
    setErrors({});
    setPicked(customer);
    setNames(null);
    latestPick.current = customer.id;
    if (!canNamePillows) return;
    const loaded = await loadNames(customer.id);
    if (latestPick.current !== customer.id) return;
    setNames(loaded);
    setChoice(choiceForName(resultName, loaded.holder ?? customer.name, loaded.sleepers));
    setNewName(resultName?.trim() ?? "");
  };

  if (!picked) {
    return (
      <OrderCustomerDialog
        canCreateCustomer
        title="Link a customer"
        description={PICKER_DESCRIPTION}
        emailHelp={PICKER_EMAIL_HELP}
        onClose={onClose}
        onPicked={(customer) => void pick(customer)}
      />
    );
  }

  const askPhone = !picked.phone;
  const loadingNames = canNamePillows && names === null;
  const holder = names?.holder ?? picked.name;
  const askPerson = Boolean(names && (names.sleepers.length > 0 || preset));
  const pillowFor = (): PillowFor | undefined => {
    if (!askPerson) return undefined;
    if (choice === "self") return "self";
    if (choice === "other") return { newName: newName.trim() };
    return { sleeperId: choice.slice(SLEEPER_CHOICE.length) };
  };
  const personError = (): string | null => {
    if (!askPerson) return null;
    if (!choice) return "Choose who this is for.";
    if (choice === "other" && !newName.trim()) return "Type their name.";
    return null;
  };

  const back = () => {
    latestPick.current = null;
    setErrors({});
    setPicked(null);
  };

  const submit = async () => {
    const unanswered = personError();
    if (unanswered) {
      setErrors({ person: unanswered });
      return;
    }
    const paidInput = offerRecord && recordIt ? paid.input : null;
    if (offerRecord && recordIt && !paidInput) {
      setErrors({ form: "Say how it was paid, or untick They paid in store." });
      return;
    }
    setErrors({});
    setBusy(true);
    const body: LinkBody = {
      mode: "link",
      customerId: picked.id,
      phone: askPhone && phone.trim() ? phone.trim() : undefined,
      marketingEmail: marketing,
      pillowFor: pillowFor(),
    };
    try {
      const answer = await linkResult(resultId, body, picked.email);
      if ("error" in answer) {
        if (answer.stayedLinked) {
          onLinked(answer.stayedLinked);
          toast.error(answer.error);
          if (answer.stayedLinked.notice) toast.warning(answer.stayedLinked.notice);
          return;
        }
        setErrors(
          answer.field === "phone"
            ? { phone: answer.error }
            : answer.field === "pillowFor"
              ? { person: answer.error }
              : { form: answer.error },
        );
        return;
      }
      const done = preset ? "Saved who it's for." : `Linked to ${picked.name}.`;
      if (paidInput) {
        const recorded = await postPaidInStore(resultId, paidInput);
        onLinked(answer);
        if (recorded.ok || recorded.orderId) onRecorded?.();
        announce(recorded, recorded.ok ? done : `${done} The payment wasn't recorded:`);
        if (answer.notice) toast.warning(answer.notice);
        return;
      }
      onLinked(answer);
      if (answer.notice) toast.warning(`${done} ${answer.notice}`);
      else toast.success(done);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open onOpenChange={(open) => (!open && !busy ? onClose() : undefined)}>
      <DialogContent className="max-h-[90dvh] max-w-lg overflow-y-auto">
        <DialogHeader>
          <DialogTitle>
            {preset ? "Change who it's for" : `Link ${picked.name} to ${pair ? "this Mpillow and Mbolster" : "this Result"}?`}
          </DialogTitle>
          <DialogDescription>
            {pair ? "Their" : "Its"} emails go to <span className="font-medium text-foreground">{picked.email}</span>, and{" "}
            {pair ? "they show" : "it shows"} on their Customer page.
          </DialogDescription>
        </DialogHeader>

        <form
          className="min-w-0 space-y-4"
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            void submit();
          }}
        >
          {loadingNames ? (
            <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <Loader2 className="h-3.5 w-3.5 animate-spin" /> Reading the names on this account…
            </p>
          ) : names?.failed ? (
            <p className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
              Couldn&apos;t read the names on this account, so this won&apos;t say who it&apos;s for.
              <Button type="button" variant="link" size="sm" className="h-auto p-0 text-xs" onClick={() => void pick(picked)}>
                Try again
              </Button>
            </p>
          ) : askPerson && names ? (
            <div className="space-y-2">
              <p id="link-customer-person" className="text-sm font-medium">
                Who is this for?
              </p>
              <SingleSelectOptionRows
                labelledBy="link-customer-person"
                options={pillowForChoices(names.sleepers, holder)}
                value={choice}
                invalid={Boolean(errors.person) && !choice}
                onChange={(value) => {
                  setChoice(value);
                  setErrors((was) => ({ ...was, person: undefined }));
                }}
              />
              {choice === "other" ? (
                <div className="space-y-1.5">
                  <Label htmlFor="link-customer-new-name">Their name</Label>
                  <Input
                    id="link-customer-new-name"
                    value={newName}
                    maxLength={SLEEPER_NAME_MAX}
                    autoComplete="off"
                    aria-invalid={Boolean(errors.person) && !newName.trim()}
                    onChange={(e) => setNewName(e.target.value)}
                    placeholder="Name or nickname"
                  />
                  <p className="text-xs text-muted-foreground">
                    They&apos;re added to {holder}&apos;s account. A name it already has is used, not added twice.
                  </p>
                </div>
              ) : null}
              {errors.person ? (
                <p role="alert" className="text-xs text-destructive">
                  {errors.person}
                </p>
              ) : null}
            </div>
          ) : null}

          {askPhone ? (
            <div className="space-y-1.5">
              <Label htmlFor="link-customer-phone">
                Mobile <span className="text-muted-foreground">(encouraged)</span>
              </Label>
              <Input
                id="link-customer-phone"
                type="tel"
                inputMode="tel"
                autoComplete="off"
                value={phone}
                aria-invalid={Boolean(errors.phone)}
                aria-describedby="link-customer-phone-help"
                onChange={(e) => setPhone(e.target.value)}
                placeholder="9123 4567"
              />
              <p id="link-customer-phone-help" className="text-xs text-muted-foreground">
                They have no mobile on file. A mobile lets the team reach them on WhatsApp.
              </p>
              {errors.phone ? (
                <p role="alert" className="text-xs text-destructive">
                  {errors.phone}
                </p>
              ) : null}
            </div>
          ) : null}

          <MarketingBox checked={marketing} onCheckedChange={setMarketing} />

          {offerRecord ? (
            <div className="space-y-3">
              <label className="flex items-start gap-2.5 rounded-md border p-3">
                <Checkbox
                  checked={recordIt}
                  onCheckedChange={(v) => {
                    setRecordIt(v === true);
                    setErrors((was) => ({ ...was, form: undefined }));
                  }}
                  className="mt-0.5"
                />
                <span className="space-y-0.5">
                  <span className="block text-sm">They paid in store: record a paid order</span>
                  <span className="block text-xs text-muted-foreground">
                    Its fittings and photos then show on their Customer page.
                  </span>
                </span>
              </label>
              {recordIt ? <PaidInStoreFields id="link-paid" paid={paid} email={picked.email} /> : null}
            </div>
          ) : noRecordBecause ? (
            <p data-no-record className="rounded-md border border-dashed p-3 text-xs text-muted-foreground">
              Can&apos;t record an in-store payment here: {noRecordBecause}
            </p>
          ) : null}

          {errors.form ? (
            <p role="alert" className="text-sm text-destructive">
              {errors.form}
            </p>
          ) : null}

          <DialogFooter>
            <Button type="button" variant="outline" disabled={busy} onClick={preset ? onClose : back}>
              {preset ? "Cancel" : "Back"}
            </Button>
            <Button
              type="submit"
              disabled={busy || loadingNames || (offerRecord && recordIt && !paid.input)}
            >
              {busy ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : offerRecord && recordIt ? (
                <BadgeCheck className="h-4 w-4" />
              ) : (
                <UserPlus className="h-4 w-4" />
              )}
              {preset ? "Save" : offerRecord && recordIt ? "Link and record payment" : "Link customer"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
