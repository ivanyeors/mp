import type { EngineInputs } from "./types";

export function inputsFromBolsterHeight(heightCm: number): EngineInputs {
  return { height_cm: heightCm };
}
