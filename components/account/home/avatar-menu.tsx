"use client";

import Link from "next/link";
import { CalendarDays, ClipboardList, LogOut, MapPin, ShoppingCart } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

export type AvatarMenuLinks = { results: string; orders: string; bookings: string; addresses: string; signOut: string };

const SIGN_OUT_FORM = "account-home-sign-out";

export function AvatarMenu({ initials, name, links }: { initials: string; name: string; links: AvatarMenuLinks }) {
  const items = [
    { href: links.results, label: "Results", Icon: ClipboardList },
    { href: links.orders, label: "Orders", Icon: ShoppingCart },
    { href: links.bookings, label: "Bookings", Icon: CalendarDays },
    { href: links.addresses, label: "Addresses", Icon: MapPin },
  ];
  return (
    <>
      <form id={SIGN_OUT_FORM} action={links.signOut} method="post" hidden />
      <DropdownMenu>
        <DropdownMenuTrigger
          aria-label="Account menu"
          className="flex size-11 shrink-0 items-center justify-center rounded-full border bg-muted text-xs font-semibold md:size-9"
        >
          {initials}
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-52">
          <DropdownMenuLabel className="truncate">{name}</DropdownMenuLabel>
          <DropdownMenuSeparator />
          {items.map(({ href, label, Icon }) => (
            <DropdownMenuItem key={href} asChild className="min-h-11 md:min-h-8">
              <Link href={href}>
                <Icon aria-hidden="true" />
                {label}
              </Link>
            </DropdownMenuItem>
          ))}
          <DropdownMenuSeparator />
          <DropdownMenuItem asChild className="min-h-11 md:min-h-8">
            <button type="submit" form={SIGN_OUT_FORM} className="w-full">
              <LogOut aria-hidden="true" />
              Sign out
            </button>
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </>
  );
}
