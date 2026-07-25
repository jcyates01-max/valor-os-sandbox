import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { resetEditSession } from "@/lib/editSession";


export type StepSaver = () => Promise<boolean>;

type Ctx = {
  estimateId: string | null;
  setEstimateId: (id: string | null) => void;
  registerSaver: (fn: StepSaver | null) => void;
  runSave: () => Promise<boolean>;
  forkBanner: string | null;
  setForkBanner: (msg: string | null) => void;
};

const CreateEstimateContext = createContext<Ctx | null>(null);

export function CreateEstimateProvider({ children }: { children: ReactNode }) {
  const [estimateId, setEstimateId] = useState<string | null>(null);
  const [forkBanner, setForkBanner] = useState<string | null>(null);
  const saverRef = useRef<StepSaver | null>(null);

  // A new editing session: nothing is session-owned until built or forked here.
  useEffect(() => {
    resetEditSession();
    return () => resetEditSession();
  }, []);



  const registerSaver = useCallback((fn: StepSaver | null) => {
    saverRef.current = fn;
  }, []);

  const runSave = useCallback(async () => {
    if (!saverRef.current) return true;
    return saverRef.current();
  }, []);

  const value = useMemo<Ctx>(
    () => ({ estimateId, setEstimateId, registerSaver, runSave, forkBanner, setForkBanner }),
    [estimateId, registerSaver, runSave, forkBanner],
  );
  return <CreateEstimateContext.Provider value={value}>{children}</CreateEstimateContext.Provider>;
}


export function useCreateEstimate() {
  const ctx = useContext(CreateEstimateContext);
  if (!ctx) throw new Error("useCreateEstimate must be used inside CreateEstimateProvider");
  return ctx;
}
