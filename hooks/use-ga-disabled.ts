import * as React from "react";

export function useGaDisabled(measurementId: string | undefined, disabled: boolean) {
  React.useEffect(() => {
    if (!measurementId) return;
    (window as unknown as Record<string, boolean>)[`ga-disable-${measurementId}`] = disabled;
  }, [measurementId, disabled]);
}
