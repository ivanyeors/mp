"use client";

import { Particles } from "@/components/ui/particles";
import { DotPattern } from "@/components/ui/shadcn-io/dot-pattern";

export function MakerBackdrop() {
  return (
    <>
      <Particles
        className="absolute inset-0 z-[1]"
        quantity={100}
        ease={80}
        staticity={50}
        color="#ffffff"
        size={0.8}
      />

      <DotPattern
        dotSize={3}
        gap={32}
        baseColor="#3992C3"
        activeColor="#3992C3"
        proximity={80}
        shockRadius={250}
        className="absolute inset-0 opacity-60 z-[2]"
      />
    </>
  );
}
