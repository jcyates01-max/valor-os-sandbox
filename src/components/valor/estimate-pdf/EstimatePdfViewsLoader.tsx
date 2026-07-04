import { useEffect, useState, type ComponentType } from "react";
import type { PdfCustomer, PdfLine } from "./InternalDocument";

type Props = {
  view: "internal" | "customer";
  estimateName: string;
  customer: PdfCustomer;
  lines: PdfLine[];
};

export function EstimatePdfDownloadLoader(props: Props) {
  const [Comp, setComp] = useState<ComponentType<Props> | null>(null);

  useEffect(() => {
    let cancelled = false;
    import("./EstimatePdfViews").then((m) => {
      if (!cancelled) setComp(() => m.EstimatePdfDownload);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  if (!Comp) return null;
  return <Comp {...props} />;
}
