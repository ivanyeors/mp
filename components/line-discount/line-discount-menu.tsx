"use client";

import { BadgePercent, MoreVertical, X } from "lucide-react";
import { useRef, type PointerEvent } from "react";

import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { lineDiscountLabel, lineDiscountOff, round2, type LineDiscount } from "@/lib/staff-orders/shared";
import { cn } from "cn";

const ignorePressButtonMakesFromEnter = (e: PointerEvent) => {
    if (!e.nativeEvent.isTrusted) e.preventDefault();
};

export function LineDiscountMenu({
    menuId,
    inputId,
    name,
    discounted,
    onEdit,
    onRemove,
    className,
}: {
    menuId: string;
    inputId: string;
    name: string;
    discounted: boolean;
    onEdit: () => void;
    onRemove: () => void;
    className?: string;
}) {
    const editorOpening = useRef(false);
    return (
        <DropdownMenu>
            <DropdownMenuTrigger asChild onPointerDown={ignorePressButtonMakesFromEnter}>
                <Button
                    id={menuId}
                    type="button"
                    size="icon"
                    variant="ghost"
                    className={cn("h-8 w-8", className)}
                    aria-label={`More for ${name}`}
                >
                    <MoreVertical className="h-4 w-4" />
                </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent
                align="end"
                className="w-48"
                onCloseAutoFocus={(e) => {
                    if (!editorOpening.current) return;
                    editorOpening.current = false;
                    e.preventDefault();
                    const field = document.getElementById(inputId);
                    if (field instanceof HTMLInputElement) {
                        field.focus();
                        field.select();
                    }
                }}
            >
                <DropdownMenuItem
                    className="max-md:min-h-11"
                    onSelect={() => {
                        editorOpening.current = true;
                        onEdit();
                    }}
                >
                    <BadgePercent className="h-4 w-4" />
                    {discounted ? "Change discount…" : "Add discount…"}
                </DropdownMenuItem>
                {discounted ? (
                    <DropdownMenuItem className="max-md:min-h-11" onSelect={onRemove}>
                        <X className="h-4 w-4" />
                        Remove discount
                    </DropdownMenuItem>
                ) : null}
            </DropdownMenuContent>
        </DropdownMenu>
    );
}

export function LineDiscountNote({
    gross,
    discount,
    money,
}: {
    gross: number;
    discount: LineDiscount | undefined;
    money: (n: number) => string;
}) {
    if (!discount) return null;
    return lineDiscountOff(gross, discount) === null ? (
        <span className="text-destructive"> · {lineDiscountLabel(discount, money)} is more than this line</span>
    ) : (
        <span className="font-medium text-green-700 dark:text-green-400"> · <span className="whitespace-nowrap">{lineDiscountLabel(discount, money)}</span></span>
    );
}

export function DiscountedLinePrice({
    gross,
    discount,
    money,
}: {
    gross: number;
    discount: LineDiscount | undefined;
    money: (n: number) => string;
}) {
    const off = discount ? lineDiscountOff(gross, discount) : null;
    if (off === null) return <span className="text-base font-semibold">{money(gross)}</span>;
    const net = round2(gross - off);
    return (
        <>
            <s className="block text-xs text-muted-foreground">{money(gross)}</s>
            <span className="block text-base font-semibold">{net <= 0 ? "Free" : money(net)}</span>
        </>
    );
}
