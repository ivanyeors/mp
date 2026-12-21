"use client";

import type { CalloutPool } from "./bridge";
import { TAP_SLOTS, WORD_SLOTS } from "./bridge";

export function Callouts({ pool }: { pool: CalloutPool }) {
  return (
    <div aria-hidden="true" className="pointer-events-none fixed inset-0 z-30 select-none overflow-hidden">
      {Array.from({ length: TAP_SLOTS }, (_, i) => (
        <span
          key={`t${i}`}
          ref={pool.putAt("taps", i)}
          data-callout="tap"
          className="absolute whitespace-nowrap text-xl font-extrabold text-[#e8f6ff] [text-shadow:0_1px_10px_rgba(6,10,36,0.75)] data-[gold=1]:text-[#ffd45c]"
          style={{ opacity: 0, left: 0, top: 0, transform: "translate(-50%, -50%)" }}
        />
      ))}
      <span
        ref={pool.put("mash")}
        data-callout="mash"
        className="absolute whitespace-nowrap text-base font-bold text-[#c9fff8] [text-shadow:0_1px_8px_rgba(6,10,36,0.75)]"
        style={{ opacity: 0, left: 0, top: 0, transform: "translate(-50%, -50%)" }}
      />
      <span
        ref={pool.put("count")}
        data-callout="count"
        className="absolute whitespace-nowrap text-xs font-semibold tabular-nums text-[#c9fff8]/80 [text-shadow:0_1px_6px_rgba(6,10,36,0.85)]"
        style={{ opacity: 0, left: 0, top: 0, transform: "translate(-50%, -50%)" }}
      />
      {Array.from({ length: WORD_SLOTS }, (_, i) => (
        <span
          key={`w${i}`}
          ref={pool.putAt("words", i)}
          data-callout="word"
          className="absolute whitespace-nowrap rounded-full bg-[rgba(13,27,51,0.72)] px-3 py-1 text-base font-semibold text-white shadow-[0_6px_20px_-8px_rgba(0,0,0,0.6)]"
          style={{ opacity: 0, left: 0, top: 0, transform: "translate(-50%, -50%)" }}
        />
      ))}
    </div>
  );
}
