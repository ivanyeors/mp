import type { StarCatchSnapshot } from "@/lib/star-catch/store";

export type Mood = "morning" | "evening" | "game";
export type Track = { src: string; seconds: number };
export type Tracks = Record<Mood, Track | null>;

export const TRACKS: Tracks = {
  morning: { src: "/audio/explore/morning.mp3", seconds: 117.8181875 },
  evening: { src: "/audio/explore/evening.mp3", seconds: 123.15790625 },
  game: { src: "/audio/explore/game.mp3", seconds: 120 },
};

export const SOUND_KEY = "mp-explore-sound";
export const FADE_S = 2;
const LOOP_FROM_S = 0.25;
const DECODE_RATE = 32000;
const ROUND = new Set<StarCatchSnapshot["phase"]>(["starting", "playing", "finishing"]);

export function moodFor(phase: StarCatchSnapshot["phase"], sunElevation: number): Mood {
  if (ROUND.has(phase)) return "game";
  return sunElevation >= 0 ? "morning" : "evening";
}

async function fetchTrack(src: string): Promise<AudioBuffer> {
  const res = await fetch(src);
  if (!res.ok) throw new Error(`${src}: ${res.status}`);
  return new OfflineAudioContext(2, 1, DECODE_RATE).decodeAudioData(await res.arrayBuffer());
}

export function createExploreSound(tracks: Tracks = TRACKS) {
  const listeners = new Set<() => void>();
  const loaded = new Map<Mood, Promise<AudioBuffer | null>>();
  let on: boolean | null = null;
  let ctx: AudioContext | null = null;
  let wanted: Mood | null = null;
  let playing: { mood: Mood; gain: GainNode; source: AudioBufferSourceNode } | null = null;

  const wantsSound = () => {
    if (on === null) {
      try {
        on = window.localStorage.getItem(SOUND_KEY) !== "off";
      } catch {
        on = true;
      }
    }
    return on;
  };

  const load = (mood: Mood): Promise<AudioBuffer | null> => {
    const track = tracks[mood];
    if (!track || typeof OfflineAudioContext === "undefined") return Promise.resolve(null);
    let buffer = loaded.get(mood);
    if (!buffer) {
      buffer = fetchTrack(track.src).catch(() => {
        loaded.delete(mood);
        return null;
      });
      loaded.set(mood, buffer);
    }
    return buffer;
  };

  const target = (): Mood | null => (ctx && wanted && wantsSound() && tracks[wanted] ? wanted : null);

  const fadeOut = () => {
    if (!playing || !ctx) return;
    const { gain, source } = playing;
    playing = null;
    gain.gain.cancelScheduledValues(ctx.currentTime);
    gain.gain.setTargetAtTime(0, ctx.currentTime, FADE_S / 4);
    source.stop(ctx.currentTime + FADE_S * 1.5);
  };

  const apply = async () => {
    const mood = target();
    if (playing?.mood === mood) return;
    fadeOut();
    if (!mood) return;
    const buffer = await load(mood);
    if (!buffer || !ctx || target() !== mood || playing) return;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0, ctx.currentTime);
    gain.gain.setTargetAtTime(1, ctx.currentTime, FADE_S / 4);
    gain.connect(ctx.destination);
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    source.loopStart = LOOP_FROM_S;
    source.loopEnd = LOOP_FROM_S + tracks[mood]!.seconds;
    source.onended = () => gain.disconnect();
    source.connect(gain);
    source.start(0, LOOP_FROM_S);
    playing = { mood, gain, source };
  };

  const emit = () => {
    for (const l of [...listeners]) l();
  };
  const isOn = () => ctx !== null && wantsSound();
  const resume = () => void ctx?.resume().catch(() => undefined);

  return {
    isOn,
    has: (mood: Mood) => tracks[mood] !== null,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    unlock() {
      if (!wantsSound() || typeof AudioContext === "undefined") return;
      ctx ??= new AudioContext();
      emit();
      resume();
      void apply();
    },
    want(mood: Mood) {
      wanted = mood;
      void apply();
    },
    prepare(mood: Mood) {
      if (wantsSound()) void load(mood);
    },
    toggle() {
      on = !isOn();
      try {
        window.localStorage.setItem(SOUND_KEY, on ? "on" : "off");
      } catch {}
      emit();
      if (on) this.unlock();
      else fadeOut();
    },
    setVisible(visible: boolean) {
      if (visible) resume();
      else void ctx?.suspend().catch(() => undefined);
    },
    dispose() {
      playing = null;
      wanted = null;
      void ctx?.close().catch(() => undefined);
      ctx = null;
    },
  };
}
