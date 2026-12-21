"use client";

import { createContext, useContext, type ReactNode } from "react";

const CanUploadMedia = createContext(false);

export function MediaUploadProvider({ canUpload, children }: { canUpload: boolean; children: ReactNode }) {
  return <CanUploadMedia.Provider value={canUpload}>{children}</CanUploadMedia.Provider>;
}

export function useCanUploadMedia(): boolean {
  return useContext(CanUploadMedia);
}
