"use client";

import { createContext, useContext, type ReactNode } from "react";

const PageCanEdit = createContext(false);

export function PageCanEditProvider({ canEdit, children }: { canEdit: boolean; children: ReactNode }) {
  return <PageCanEdit.Provider value={canEdit}>{children}</PageCanEdit.Provider>;
}

export function usePageCanEdit(): boolean {
  return useContext(PageCanEdit);
}
