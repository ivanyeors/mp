"use client";

import { Volume2, VolumeX } from "lucide-react";
import type { KeyboardEvent } from "react";

import { COPY } from "@/components/explore/star-catch/copy";
import type { ExploreSound } from "@/hooks/use-explore-sound";

export function SoundButton({ sound, onKeyDown }: { sound: Pick<ExploreSound, "on" | "toggle">; onKeyDown?(e: KeyboardEvent<HTMLElement>): void }) {
  const Icon = sound.on ? Volume2 : VolumeX;
  return (
    <button
      type="button"
      data-part="sound"
      onClick={sound.toggle}
      onKeyDown={onKeyDown}
      aria-label={COPY.hud.sound}
      aria-pressed={sound.on}
      className="fixed bottom-[calc(env(safe-area-inset-bottom)+12px)] right-[calc(env(safe-area-inset-right)+12px)] z-30 flex size-11 touch-manipulation items-center justify-center rounded-full bg-[#0d1b33]/45 text-white hover:bg-[#0d1b33]/60 [body:has([data-visit-notice])_&]:bottom-[calc(max(var(--safe-bottom),var(--app-dock-clearance))+10rem)] md:[body:has([data-visit-notice])_&]:bottom-[calc(var(--safe-bottom)+7rem)]"
    >
      <Icon className="size-5" aria-hidden="true" />
    </button>
  );
}
