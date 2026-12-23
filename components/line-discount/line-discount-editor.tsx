"use client";

import { useCallback, useId, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { LineDiscount } from "@/lib/staff-orders/shared";
import { cn } from "cn";
import { lineDiscountHint, readLineDiscount } from "./line-discount";

export function LineDiscountEditor({
    inputId,
    name,
    gross,
    initial,
    money,
    onApply,
    onCancel,
}: {
    inputId: string;
    name: string;
    gross: number;
    initial: LineDiscount | undefined;
    money: (n: number) => string;
    onApply: (discount: LineDiscount) => void;
    onCancel: () => void;
}) {
    const [kind, setKind] = useState<LineDiscount["kind"]>(initial?.kind ?? "percent");
    const [text, setText] = useState(initial ? String(initial.value) : "");
    const input = useRef<HTMLInputElement | null>(null);
    const id = useId();
    const focusOnOpen = useCallback((el: HTMLInputElement | null) => {
        input.current = el;
        el?.focus();
        el?.select();
    }, []);

    const reading = readLineDiscount(kind, text, gross, money);
    const apply = () => {
        if (reading.ok) onApply(reading.discount);
    };
    const choose = (next: LineDiscount["kind"]) => {
        setKind(next);
        input.current?.focus();
    };

    return (
        <div role="group" aria-label={`Discount on ${name}`} className="mt-2 space-y-1.5 rounded-md border bg-muted/40 p-2.5">
            <div className="flex flex-wrap items-center gap-2">
                <div className="inline-flex rounded-md border bg-background p-0.5" role="group" aria-label="Take off">
                    <Button
                        type="button"
                        size="sm"
                        variant={kind === "amount" ? "secondary" : "ghost"}
                        aria-pressed={kind === "amount"}
                        aria-label="Dollars off"
                        className="h-7 min-w-9 px-2.5 max-md:min-w-11"
                        onClick={() => choose("amount")}
                    >
                        $
                    </Button>
                    <Button
                        type="button"
                        size="sm"
                        variant={kind === "percent" ? "secondary" : "ghost"}
                        aria-pressed={kind === "percent"}
                        aria-label="Percent off"
                        className="h-7 min-w-9 px-2.5 max-md:min-w-11"
                        onClick={() => choose("percent")}
                    >
                        %
                    </Button>
                </div>
                <div className="relative w-32">
                    {kind === "amount" ? (
                        <span
                            aria-hidden="true"
                            className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-sm text-muted-foreground"
                        >
                            $
                        </span>
                    ) : null}
                    <Input
                        ref={focusOnOpen}
                        id={inputId}
                        inputMode="decimal"
                        autoComplete="off"
                        value={text}
                        placeholder={kind === "amount" ? "0.00" : "0"}
                        onChange={(e) => setText(e.target.value)}
                        onKeyDown={(e) => {
                            if (e.key === "Enter") {
                                e.preventDefault();
                                apply();
                            }
                        }}
                        aria-label={kind === "amount" ? `Dollars off ${name}` : `Percent off ${name}`}
                        aria-invalid={reading.ok ? undefined : Boolean(reading.error)}
                        aria-describedby={`${id}-hint`}
                        className={cn("h-8 bg-background tabular-nums", kind === "amount" ? "pl-6" : "pr-7")}
                    />
                    {kind === "percent" ? (
                        <span
                            aria-hidden="true"
                            className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-sm text-muted-foreground"
                        >
                            %
                        </span>
                    ) : null}
                </div>
                <Button type="button" size="sm" disabled={!reading.ok} onClick={apply}>
                    Apply
                </Button>
                <Button type="button" size="sm" variant="ghost" onClick={onCancel}>
                    Cancel
                </Button>
            </div>
            <p
                id={`${id}-hint`}
                aria-live="polite"
                className={cn("text-xs", !reading.ok && reading.error ? "text-destructive" : "text-muted-foreground")}
            >
                {lineDiscountHint(reading, kind, gross, money)}
            </p>
        </div>
    );
}
