"use client";

import { useSyncExternalStore } from "react";

import type { MeasurementUnit } from "@/lib/results/measurement-units";

export const MEASUREMENT_UNIT_KEY = "results:measurement-unit";

const listeners = new Set<() => void>();
let unsaved: MeasurementUnit | null = null;

function stored(): MeasurementUnit {
  try {
    return window.localStorage.getItem(MEASUREMENT_UNIT_KEY) === "in" ? "in" : "cm";
  } catch {
    return "cm";
  }
}

function read(): MeasurementUnit {
  return unsaved ?? stored();
}

function subscribe(listener: () => void) {
  const onStorage = () => {
    unsaved = null;
    listener();
  };
  listeners.add(listener);
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

function write(unit: MeasurementUnit) {
  try {
    window.localStorage.setItem(MEASUREMENT_UNIT_KEY, unit);
    unsaved = null;
  } catch {
    unsaved = unit;
  }
  for (const listener of listeners) listener();
}

export function useMeasurementUnit(): [MeasurementUnit, (unit: MeasurementUnit) => void] {
  return [useSyncExternalStore(subscribe, read, () => "cm"), write];
}
