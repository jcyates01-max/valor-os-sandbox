import { createContext, useContext, useMemo, useState, type ReactNode } from "react";

export type CreateEstimateState = {
  // placeholder for future form data
  setup: Record<string, unknown>;
  details: Record<string, unknown>;
};

type Ctx = {
  state: CreateEstimateState;
  patch: (partial: Partial<CreateEstimateState>) => void;
};

const CreateEstimateContext = createContext<Ctx | null>(null);

export function CreateEstimateProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<CreateEstimateState>({ setup: {}, details: {} });
  const value = useMemo<Ctx>(
    () => ({
      state,
      patch: (partial) => setState((s) => ({ ...s, ...partial })),
    }),
    [state],
  );
  return <CreateEstimateContext.Provider value={value}>{children}</CreateEstimateContext.Provider>;
}

export function useCreateEstimate() {
  const ctx = useContext(CreateEstimateContext);
  if (!ctx) throw new Error("useCreateEstimate must be used inside CreateEstimateProvider");
  return ctx;
}
