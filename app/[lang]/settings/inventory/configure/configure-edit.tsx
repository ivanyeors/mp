"use client";

import { createContext, useContext, type ReactNode } from "react";

const ConfigureEdit = createContext(false);

export function ConfigureEditProvider({ canEdit, children }: { canEdit: boolean; children: ReactNode }) {
  return <ConfigureEdit.Provider value={canEdit}>{children}</ConfigureEdit.Provider>;
}

export const useConfigureEdit = () => useContext(ConfigureEdit);
