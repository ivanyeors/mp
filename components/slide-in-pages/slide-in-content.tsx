"use client";

import * as React from "react";

import type { SlideInSectionRow } from "@/lib/slide-in-pages/sections";

export type ProvidedRow = Pick<SlideInSectionRow, "page" | "slug" | "section_type" | "position" | "visible" | "content">;

const SlideInRowsContext = React.createContext<readonly ProvidedRow[]>([]);

export function SlideInContentProvider({
  rows,
  children,
}: {
  rows: readonly ProvidedRow[];
  children: React.ReactNode;
}) {
  return <SlideInRowsContext.Provider value={rows}>{children}</SlideInRowsContext.Provider>;
}

export function useProvidedSlideInRows(): readonly ProvidedRow[] {
  return React.useContext(SlideInRowsContext);
}
