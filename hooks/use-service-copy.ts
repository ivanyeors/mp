"use client";

import * as React from "react";

import { DEFAULT_SERVICE_COPY_VALUES, type ServiceCopyValues } from "@/lib/pricing/service-copy";

let pending: Promise<ServiceCopyValues | null> | null = null;

function fetchOnce(): Promise<ServiceCopyValues | null> {
  pending ??= fetch("/api/service-fees")
    .then((r) => (r.ok ? r.json() : null))
    .then((d) => (d?.ok ? (d.copy as ServiceCopyValues) : null))
    .catch(() => null);
  return pending;
}

const ServerServiceCopy = React.createContext<ServiceCopyValues | null>(null);

export function ServiceCopyProvider({ values, children }: { values: ServiceCopyValues; children: React.ReactNode }) {
  return React.createElement(ServerServiceCopy.Provider, { value: values }, children);
}

export function useServiceCopy(): ServiceCopyValues {
  const fromServer = React.useContext(ServerServiceCopy);
  const [values, setValues] = React.useState<ServiceCopyValues>(DEFAULT_SERVICE_COPY_VALUES);
  React.useEffect(() => {
    if (fromServer) return;
    let alive = true;
    void fetchOnce().then((v) => {
      if (alive && v) setValues(v);
    });
    return () => {
      alive = false;
    };
  }, [fromServer]);
  return fromServer ?? values;
}
