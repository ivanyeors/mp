"use client";

import { useEffect, useState, useSyncExternalStore } from "react";

import { createExploreSound, moodFor } from "@/lib/explore/sound";
import type { StarCatchSnapshot } from "@/lib/star-catch/store";

export function useExploreSound(phase: StarCatchSnapshot["phase"], sunElevation: number) {
  const [sound] = useState(() => createExploreSound());
  const on = useSyncExternalStore(sound.subscribe, sound.isOn, () => false);
  const mood = moodFor(phase, sunElevation);
  const pageMood = moodFor("hidden", sunElevation);

  useEffect(() => {
    const seen = () => sound.setVisible(document.visibilityState === "visible");
    document.addEventListener("visibilitychange", seen);
    return () => {
      document.removeEventListener("visibilitychange", seen);
      sound.dispose();
    };
  }, [sound]);
  useEffect(() => {
    if (phase === "invited") sound.prepare("game");
    if (phase === "playing") sound.prepare(pageMood);
  }, [sound, phase, pageMood]);
  useEffect(() => sound.want(mood), [sound, mood]);

  return { on, toggle: () => sound.toggle(), unlock: sound.unlock, available: sound.has(mood) };
}

export type ExploreSound = ReturnType<typeof useExploreSound>;
