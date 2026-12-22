#!/usr/bin/env node
// Make a track for the Explore page from an MP3 the Handpan shore generator saved ("One loop").
//
//   node scripts/explore-track.mjs <morning|evening|game> <saved.mp3>
//
// An MP3 starts and ends with the encoder's padding, heard as a gap on every
// repeat. This cuts it, then writes the loop with its own last half second
// before it and first half second after it, so lib/explore/sound.ts can repeat
// any window as long as the loop. Prints the line for TRACKS. Needs ffmpeg.

import { execFileSync } from "node:child_process";
import { mkdirSync, statSync } from "node:fs";

const [mood, file] = process.argv.slice(2);
if (!["morning", "evening", "game"].includes(mood) || !file) {
  console.error("Usage: node scripts/explore-track.mjs <morning|evening|game> <saved.mp3>");
  process.exit(2);
}

const RATE = 32000;
const ENCODER_DELAY = 1105;
const WRAP = RATE / 2;
const raw = execFileSync("ffmpeg", ["-v", "error", "-i", file, "-f", "f32le", "-ac", "2", "-ar", String(RATE), "-"], { maxBuffer: 2 ** 30 });
const pcm = new Float32Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length));
let end = pcm.length / 2;
while (end > 0 && Math.abs(pcm[end * 2 - 2]) < 1e-3 && Math.abs(pcm[end * 2 - 1]) < 1e-3) end -= 1;

// The generator's loop is a whole number of 24-step phrases at a whole tempo, and no two such lengths are near each other.
const heard = end - ENCODER_DELAY;
let samples = 0;
for (let bpm = 30; bpm <= 72; bpm += 1) {
  const phrase = ((24 * 60) / bpm / 4) * RATE;
  const n = Math.round(Math.round(heard / phrase) * phrase);
  if (Math.abs(n - heard) < Math.abs(samples - heard)) samples = n;
}
if (samples < WRAP * 4 || Math.abs(samples - heard) > 500) throw new Error(`${file} is not one loop saved by the generator`);
const seconds = samples / RATE;
const from = ENCODER_DELAY * 2;
const loop = pcm.subarray(from, from + samples * 2);

const wrapped = new Float32Array(loop.length + WRAP * 4);
wrapped.set(loop.subarray(-WRAP * 2));
wrapped.set(loop, WRAP * 2);
wrapped.set(loop.subarray(0, WRAP * 2), WRAP * 2 + loop.length);
const out = `public/audio/explore/${mood}.mp3`;
mkdirSync("public/audio/explore", { recursive: true });
execFileSync("ffmpeg", ["-v", "error", "-y", "-f", "f32le", "-ar", String(RATE), "-ac", "2", "-i", "-", "-c:a", "libmp3lame", "-b:a", "128k", "-map_metadata", "-1", out], { input: Buffer.from(wrapped.buffer) });
console.log(`${out}, ${(statSync(out).size / 1048576).toFixed(1)} MB. In lib/explore/sound.ts:`);
console.log(`  ${mood}: { src: "/audio/explore/${mood}.mp3", seconds: ${seconds} },`);
