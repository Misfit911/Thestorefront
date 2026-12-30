"use client";

import { createContext, useContext, type ReactNode } from "react";

export type StudioSummary = {
  shop: {
    id: string;
    name: string;
    plan: string;
    logo: string;
    currency?: string;
    timezone?: string;
    industry?: string;
  };
  staff: { fullName: string; role: string };
  capacity: { message: string };
};

const StudioSummaryContext = createContext<StudioSummary | null>(null);

export function StudioSummaryProvider({ value, children }: { value: StudioSummary; children: ReactNode }) {
  return <StudioSummaryContext.Provider value={value}>{children}</StudioSummaryContext.Provider>;
}

export function useStudioSummary() {
  return useContext(StudioSummaryContext);
}
