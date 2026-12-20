"use client";

import { createContext, useContext, useState, type ReactNode } from "react";
import { ChevronDown, Lock } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { isShown, personLabel, showingChips, type Showing } from "@/lib/account-home/showing";
import type { HomePerson } from "@/lib/account-home/tiles";
import { cn } from "@/lib/utils";

type ShowingState = { showing: Showing; choose: (showing: Showing) => void; show: (showing: Showing) => void };

const ShowingContext = createContext<ShowingState>({ showing: null, choose: () => undefined, show: () => undefined });

const EVERYONE = "everyone";

function focusChip(showing: Showing) {
  const want = showing ?? EVERYONE;
  const chips = [...document.querySelectorAll<HTMLElement>("[data-showing-chip]")];
  (chips.find((c) => c.dataset.showingChip === want) ?? chips.find((c) => c.dataset.showingChip === "more"))?.focus();
}

export function ShowingProvider({ children }: { children: ReactNode }) {
  const [showing, choose] = useState<Showing>(null);
  const show = (next: Showing) => {
    choose(next);
    focusChip(next);
  };
  return <ShowingContext.Provider value={{ showing, choose, show }}>{children}</ShowingContext.Provider>;
}

export function useShowing(): ShowingState {
  return useContext(ShowingContext);
}

export function ShownFor({ showing, children }: { showing: readonly Showing[]; children: ReactNode }) {
  const current = useShowing().showing;
  return (
    <div data-shown-for={showing.map((s) => s ?? "everyone").join(" ")} className={isShown(showing, current) ? "contents" : "hidden"}>
      {children}
    </div>
  );
}

const TONES = [
  "border-blue-400/70 text-blue-700 dark:text-blue-300",
  "border-amber-400/70 text-amber-700 dark:text-amber-300",
  "border-emerald-400/70 text-emerald-700 dark:text-emerald-300",
  "border-rose-400/70 text-rose-700 dark:text-rose-300",
  "border-violet-400/70 text-violet-700 dark:text-violet-300",
  "border-yellow-500/70 text-yellow-700 dark:text-yellow-300",
] as const;

export function toneOf(people: readonly Pick<HomePerson, "key">[], key: string): string {
  const at = people.findIndex((p) => p.key === key);
  return TONES[(at < 0 ? 0 : at) % TONES.length]!;
}

export function PersonAvatar({ label, tone, className }: { label: string; tone: string; className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn("grid size-7 shrink-0 place-items-center rounded-full border-2 bg-background text-xs font-semibold", tone, className)}
    >
      {label.slice(0, 1).toUpperCase()}
    </span>
  );
}

function AvatarStack({ people }: { people: readonly Pick<HomePerson, "key" | "name">[] }) {
  return (
    <span className="flex shrink-0 -space-x-2" aria-hidden="true">
      {people.slice(0, 3).map((p) => (
        <PersonAvatar key={p.key} label={personLabel(p)} tone={toneOf(people, p.key)} className="size-6 text-[0.6rem]" />
      ))}
    </span>
  );
}

const CHIP = "inline-flex min-h-11 shrink-0 items-center gap-2 rounded-full border py-1 pl-1.5 pr-4 text-sm font-medium lg:min-h-10";
const chipLook = (pressed: boolean) => (pressed ? "border-foreground/40 bg-muted text-foreground" : "bg-card text-muted-foreground hover:text-foreground");

export function ShowingRow({ people, className }: { people: readonly Pick<HomePerson, "key" | "name">[]; className?: string }) {
  const { showing, choose } = useShowing();
  const chips = showingChips(people);
  if (!chips) return null;
  const inMore = chips.more.find((c) => c.key === showing) ?? null;
  return (
    <div
      data-section="showing"
      className={cn(
        "sticky top-[var(--home-bar)] z-20 -mx-4 bg-background/95 px-4 py-2 backdrop-blur supports-[backdrop-filter]:bg-background/80 sm:-mx-6 sm:px-6 lg:mx-0 lg:px-0",
        className,
      )}
    >
      <div className="flex items-center gap-3">
        <span id="home-showing-label" className="shrink-0 text-sm text-muted-foreground max-lg:sr-only">
          Showing
        </span>
        <div
          role="group"
          aria-labelledby="home-showing-label"
          className="-mx-4 flex min-w-0 flex-1 gap-2 overflow-x-auto px-4 [mask-image:linear-gradient(to_right,black_85%,transparent)] lg:mx-0 lg:flex-none lg:overflow-visible lg:px-0 lg:[mask-image:none]"
        >
          <button
            type="button"
            data-showing-chip={EVERYONE}
            aria-pressed={showing === null}
            onClick={() => choose(null)}
            className={cn(CHIP, chipLook(showing === null))}
          >
            <AvatarStack people={people} />
            Everyone
          </button>
          {chips.chips.map((c) => (
            <button
              key={c.key}
              type="button"
              data-showing-chip={c.key}
              aria-pressed={showing === c.key}
              onClick={() => choose(c.key)}
              className={cn(CHIP, chipLook(showing === c.key))}
            >
              <PersonAvatar label={c.label} tone={toneOf(people, c.key)} />
              {c.label}
            </button>
          ))}
          {chips.more.length ? (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button type="button" data-showing-chip="more" className={cn(CHIP, !inMore && "pl-4", chipLook(inMore !== null))}>
                  {inMore ? <PersonAvatar label={inMore.label} tone={toneOf(people, inMore.key)} /> : null}
                  {inMore ? inMore.label : `${chips.more.length} more`}
                  <ChevronDown className="size-4" aria-hidden="true" />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start">
                <DropdownMenuRadioGroup value={showing ?? ""} onValueChange={(key) => choose(key)}>
                  {chips.more.map((c) => (
                    <DropdownMenuRadioItem key={c.key} value={c.key} className="min-h-11 md:min-h-9">
                      <PersonAvatar label={c.label} tone={toneOf(people, c.key)} className="size-6 text-[0.6rem]" />
                      {c.label}
                    </DropdownMenuRadioItem>
                  ))}
                </DropdownMenuRadioGroup>
              </DropdownMenuContent>
            </DropdownMenu>
          ) : null}
        </div>
        <p className="ml-auto flex shrink-0 items-center gap-1.5 text-sm text-muted-foreground max-lg:hidden">
          <Lock className="size-3.5" aria-hidden="true" />
          Points, orders and settings are for the whole account.
        </p>
      </div>
    </div>
  );
}

export function WholeAccountNote({ className }: { className?: string }) {
  return (
    <p className={cn("flex items-center gap-1.5 text-xs text-muted-foreground lg:hidden", className)}>
      <Lock className="size-3.5" aria-hidden="true" />
      Points, orders and settings are for the whole account.
    </p>
  );
}

export function ShowEveryone({ className }: { className?: string }) {
  const { show } = useShowing();
  return (
    <button
      type="button"
      onClick={() => show(null)}
      className={cn("inline-flex min-h-11 items-center gap-1 text-sm font-medium text-brand-ink md:min-h-8", className)}
    >
      Show everyone
    </button>
  );
}
