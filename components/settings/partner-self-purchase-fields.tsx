"use client";

import { useMemo, useState } from "react";
import { formResetRef } from "@/components/ui/form-reset";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

export function PartnerField({ partners }: { partners: { id: string; name: string }[] }) {
  const [picked, setPicked] = useState("");
  const partnerId = partners.some((p) => p.id === picked) ? picked : "";
  const clearOnFormReset = useMemo(() => formResetRef(() => setPicked("")), []);
  return (
    <div className="relative flex flex-col gap-1 text-sm">
      <Label htmlFor="self-purchase-partner" className="font-normal text-muted-foreground">
        Partner
      </Label>
      <Select value={partnerId} onValueChange={setPicked}>
        <SelectTrigger id="self-purchase-partner" className="w-full min-w-0">
          <SelectValue placeholder="Select partner" />
        </SelectTrigger>
        <SelectContent sheetTitle="Partner">
          {partners.map((p) => (
            <SelectItem key={p.id} value={p.id}>
              {p.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <input
        ref={clearOnFormReset}
        name="partner_id"
        required
        value={partnerId}
        onChange={() => {}}
        tabIndex={-1}
        aria-hidden
        className="pointer-events-none absolute inset-x-0 bottom-0 h-px opacity-0"
      />
    </div>
  );
}

export function RateKindField() {
  return (
    <div className="flex flex-col gap-1 text-sm">
      <Label htmlFor="self-purchase-kind" className="font-normal text-muted-foreground">
        Kind
      </Label>
      <Select name="kind" defaultValue="percent">
        <SelectTrigger id="self-purchase-kind" className="w-full min-w-0">
          <SelectValue />
        </SelectTrigger>
        <SelectContent sheetTitle="Kind">
          <SelectItem value="percent">Percent off MSRP</SelectItem>
          <SelectItem value="flat">Flat $ off per unit</SelectItem>
        </SelectContent>
      </Select>
    </div>
  );
}
