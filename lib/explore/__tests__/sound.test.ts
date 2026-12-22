// @vitest-environment jsdom
import { existsSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createExploreSound, FADE_S, moodFor, SOUND_KEY, TRACKS, type Tracks } from "../sound";

const ALL: Tracks = {
  morning: { src: "/m.mp3", seconds: 60 },
  evening: { src: "/e.mp3", seconds: 90 },
  game: { src: "/g.mp3", seconds: 120 },
};

type Source = { buffer: { src: string }; loop: boolean; loopStart: number; loopEnd: number; start: ReturnType<typeof vi.fn>; stop: ReturnType<typeof vi.fn>; gain: { setTargetAtTime: ReturnType<typeof vi.fn> } };
let sources: Source[];
let contexts: { resume: ReturnType<typeof vi.fn>; suspend: ReturnType<typeof vi.fn>; close: ReturnType<typeof vi.fn> }[];
let fetched: string[];
let fail: boolean;

beforeEach(() => {
  sources = [];
  contexts = [];
  fetched = [];
  fail = false;
  window.localStorage.clear();
  vi.stubGlobal("fetch", async (src: string) => {
    fetched.push(src);
    return { ok: !fail, status: fail ? 500 : 200, arrayBuffer: async () => ({ src }) };
  });
  vi.stubGlobal("OfflineAudioContext", class {
    decodeAudioData = async (data: unknown) => data;
  });
  vi.stubGlobal("AudioContext", class {
    currentTime = 10;
    destination = {};
    resume = vi.fn(async () => undefined);
    suspend = vi.fn(async () => undefined);
    close = vi.fn(async () => undefined);
    constructor() {
      contexts.push(this);
    }
    createGain() {
      return { gain: { setValueAtTime: vi.fn(), setTargetAtTime: vi.fn(), cancelScheduledValues: vi.fn() }, connect: vi.fn(), disconnect: vi.fn() };
    }
    createBufferSource() {
      const s = { start: vi.fn(), stop: vi.fn(), connect: (g: { gain: Source["gain"] }) => void (s.gain = g.gain) } as unknown as Source;
      sources.push(s);
      return s;
    }
  });
});
afterEach(() => vi.unstubAllGlobals());

const settle = () => new Promise((r) => setTimeout(r, 0));
const heard = () => sources.filter((s) => s.stop.mock.calls.length === 0).map((s) => s.buffer.src);

describe("moodFor", () => {
  it("is the game in a round, and follows the sun outside one", () => {
    for (const phase of ["starting", "playing", "finishing"] as const) expect(moodFor(phase, 40)).toBe("game");
    for (const phase of ["hidden", "invited", "result", "error", "board"] as const) {
      expect(moodFor(phase, 40)).toBe("morning");
      expect(moodFor(phase, -10)).toBe("evening");
    }
  });
});

describe("the tracks on the site", () => {
  it("each one that is set has its file", () => {
    for (const track of Object.values(TRACKS)) if (track) expect(existsSync(path.join("public", track.src))).toBe(true);
  });
});

describe("createExploreSound", () => {
  it("makes no sound before a tap, then loops the game's track and fades it in", async () => {
    const sound = createExploreSound(ALL);
    sound.want("game");
    await settle();
    expect(contexts).toHaveLength(0);
    expect(sound.isOn()).toBe(false);
    sound.unlock();
    await settle();
    expect(sound.isOn()).toBe(true);
    expect(heard()).toEqual(["/g.mp3"]);
    const s = sources[0]!;
    expect([s.loop, s.loopEnd - s.loopStart]).toEqual([true, 120]);
    expect(s.gain.setTargetAtTime).toHaveBeenLastCalledWith(1, 10, FADE_S / 4);
  });

  it("fades the page's track out and the game's in, and back again after the round", async () => {
    const sound = createExploreSound(ALL);
    sound.want("evening");
    sound.unlock();
    await settle();
    sound.want("game");
    await settle();
    expect(sources[0]!.gain.setTargetAtTime).toHaveBeenLastCalledWith(0, 10, FADE_S / 4);
    expect(sources[0]!.stop).toHaveBeenCalledWith(10 + FADE_S * 1.5);
    expect(heard()).toEqual(["/g.mp3"]);
    sound.want("evening");
    await settle();
    expect(heard()).toEqual(["/e.mp3"]);
    expect(fetched).toEqual(["/e.mp3", "/g.mp3"]);
  });

  it("goes silent after a round while the page has no track of its own", async () => {
    const sound = createExploreSound({ ...ALL, evening: null });
    sound.want("game");
    sound.unlock();
    await settle();
    sound.want("evening");
    await settle();
    expect(heard()).toEqual([]);
    expect(sources).toHaveLength(1);
  });

  it("a round left while its track is still loading never starts it", async () => {
    const sound = createExploreSound({ ...ALL, evening: null });
    sound.want("game");
    sound.unlock();
    sound.want("evening");
    await settle();
    expect(sources).toHaveLength(0);
  });

  it("off stops it, is remembered, and downloads nothing next time", async () => {
    const first = createExploreSound(ALL);
    first.want("game");
    first.unlock();
    await settle();
    first.toggle();
    expect(heard()).toEqual([]);
    expect(window.localStorage.getItem(SOUND_KEY)).toBe("off");
    fetched = [];
    const second = createExploreSound(ALL);
    second.prepare("game");
    second.want("game");
    second.unlock();
    await settle();
    expect(fetched).toEqual([]);
    expect(second.isOn()).toBe(false);
    second.toggle();
    await settle();
    expect(heard()).toEqual(["/g.mp3"]);
  });

  it("a track that fails to load is silent, and is tried again next round", async () => {
    fail = true;
    const sound = createExploreSound({ ...ALL, evening: null });
    sound.want("game");
    sound.unlock();
    await settle();
    expect(sources).toHaveLength(0);
    fail = false;
    sound.want("evening");
    sound.want("game");
    await settle();
    expect(heard()).toEqual(["/g.mp3"]);
  });

  it("pauses with the page and closes with it", async () => {
    const sound = createExploreSound(ALL);
    sound.want("game");
    sound.unlock();
    sound.setVisible(false);
    expect(contexts[0]!.suspend).toHaveBeenCalledTimes(1);
    sound.setVisible(true);
    expect(contexts[0]!.resume).toHaveBeenCalledTimes(2);
    sound.dispose();
    await settle();
    expect(contexts[0]!.close).toHaveBeenCalledTimes(1);
    expect(sources).toHaveLength(0);
  });
});
