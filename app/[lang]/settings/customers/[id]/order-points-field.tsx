"use client";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { POINTS_PER_DOLLAR, formatPoints } from "@/lib/points/value";
import { buildsPointsNote, type StaffOrderPointsBalance } from "@/lib/staff-orders/shared";

export function OrderPointsField({
    customerName,
    balance,
    max,
    hasBuild,
    input,
    applied,
    onInput,
    onApply,
    onRemove,
}: {
    customerName: string;
    balance: StaffOrderPointsBalance | null;
    max: number | null;
    hasBuild: boolean;
    input: string;
    applied: number;
    onInput: (value: string) => void;
    onApply: (points: number) => void;
    onRemove: () => void;
}) {
    if (!balance && !applied) return null;

    const usable = balance !== null && !balance.partner && balance.available >= Math.max(balance.minRedeem, POINTS_PER_DOLLAR);
    const typed = /^\d+$/.test(input.trim()) ? Number(input) : 0;
    const share = balance ? `${Math.round(balance.maxShare * 100)}%` : "";
    const buildsNote = balance && hasBuild ? buildsPointsNote(balance) : null;

    return (
        <div className="space-y-1.5">
            <Label htmlFor="staff-order-points">Points (optional)</Label>
            {usable || applied ? (
                <div className="flex gap-2">
                    <Input
                        id="staff-order-points"
                        inputMode="numeric"
                        value={input}
                        readOnly={applied > 0}
                        aria-describedby="staff-order-points-help"
                        onChange={(e) => onInput(e.target.value.replace(/\D/g, "").slice(0, 7))}
                        placeholder={max ? `Up to ${max.toLocaleString("en-SG")}` : "e.g. 500"}
                    />
                    {applied ? (
                        <Button type="button" variant="outline" aria-label="Remove points" onClick={onRemove}>
                            Remove
                        </Button>
                    ) : (
                        <>
                            {max ? (
                                <Button type="button" variant="outline" onClick={() => onApply(max)}>
                                    Use {max.toLocaleString("en-SG")}
                                </Button>
                            ) : null}
                            <Button
                                type="button"
                                variant="outline"
                                aria-label="Apply points"
                                disabled={typed <= 0}
                                onClick={() => onApply(typed)}
                            >
                                Apply
                            </Button>
                        </>
                    )}
                </div>
            ) : null}
            <div id="staff-order-points-help" className="space-y-1 text-xs text-muted-foreground">
                {!balance ? (
                    <p>Points can&apos;t be used right now. Remove them to create the order.</p>
                ) : balance.partner ? (
                    <p>{customerName} is a partner, and partners can&apos;t use points.</p>
                ) : !usable ? (
                    <p>
                        {customerName} has {formatPoints(balance.available)}. The fewest that can be used at once is{" "}
                        {formatPoints(balance.minRedeem)}.
                    </p>
                ) : (
                    <>
                        <p>
                            {customerName} has {formatPoints(balance.available)}.
                            {max === null
                                ? ""
                                : max > 0
                                  ? ` This order can take up to ${formatPoints(max)}.`
                                  : " Nothing in this order can take points yet."}
                        </p>
                        <p>
                            Up to {share} of the products, after any discount code, in steps of {POINTS_PER_DOLLAR}. Never a
                            service fee or delivery. Points used are not refunded.
                        </p>
                    </>
                )}
                {buildsNote && balance && !balance.partner ? <p>{buildsNote}</p> : null}
            </div>
        </div>
    );
}
