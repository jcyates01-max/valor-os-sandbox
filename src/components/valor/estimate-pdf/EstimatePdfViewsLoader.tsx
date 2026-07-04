import { useEffect, useState, type ComponentType } from "react";
import type { Props, ViewKey } from "./EstimatePdfViews";
import type { PdfCustomer, PdfLine } from "./InternalDocument";
import type { AppliancesById, VendorKey } from "./vendorFilters";

export type LoaderProps = {
  view: ViewKey;
  estimateName: string;
  customer: PdfCustomer;
  lines: PdfLine[];
  appliances: AppliancesById;
  vendorNotes: Record<VendorKey, string | null>;
};

export function EstimatePdfDownloadLoader(props: LoaderProps) {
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
