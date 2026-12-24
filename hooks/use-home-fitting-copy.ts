"use client";

import * as React from "react";

import { DEFAULT_HOME_FITTING_TERMS, fillHomeFittingCopy, type HomeFittingTerms } from "@/lib/home-fitting/terms";
import { useI18n } from "@/lib/i18n/use-i18n";

const TermsFromServer = React.createContext<HomeFittingTerms>(DEFAULT_HOME_FITTING_TERMS);

export function HomeFittingTermsProvider({ terms, children }: { terms: HomeFittingTerms; children: React.ReactNode }) {
  return React.createElement(TermsFromServer.Provider, { value: terms }, children);
}

export function useHomeFittingCopyFill(): <T>(copy: T) => T {
  const terms = React.useContext(TermsFromServer);
  const { phrases } = useI18n().m.slides.homeFitting;
  return React.useCallback(<T,>(copy: T) => fillHomeFittingCopy(copy, terms, phrases), [terms, phrases]);
}
