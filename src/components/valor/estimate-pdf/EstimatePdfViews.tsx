import { Download } from "lucide-react";
import { PDFDownloadLink } from "@react-pdf/renderer";
import { actionButtonClasses } from "@/components/valor/ActionButton";
import { InternalDocument, type PdfCustomer, type PdfLine } from "./InternalDocument";
import { CustomerDocument } from "./CustomerDocument";
import { VendorDocument } from "./VendorDocument";
import { VENDOR_LABELS, type AppliancesById, type VendorKey } from "./vendorFilters";

function sanitize(name: string): string {
  return name.replace(/[\\/:*?"<>|]+/g, "").replace(/\s+/g, " ").trim() || "Estimate";
}

export type ViewKey = "internal" | "customer" | VendorKey;

export type Props = {
  view: ViewKey;
  estimateName: string;
  customer: PdfCustomer;
  lines: PdfLine[];
  appliances: AppliancesById;
  vendorNotes: Record<VendorKey, string | null>;
};

export function EstimatePdfDownload({
  view,
  estimateName,
  customer,
  lines,
  appliances,
  vendorNotes,
}: Props) {
  const date = new Date();
  let doc;
  let suffix: string;
  if (view === "customer") {
    doc = (
      <CustomerDocument
        estimateName={estimateName}
        customer={customer}
        lines={lines}
        date={date}
      />
    );
    suffix = "Customer";
  } else if (view === "internal") {
    doc = (
      <InternalDocument
        estimateName={estimateName}
        customer={customer}
        lines={lines}
        date={date}
      />
    );
    suffix = "Internal";
  } else {
    doc = (
      <VendorDocument
        vendor={view}
        estimateName={estimateName}
        customer={customer}
        lines={lines}
        appliances={appliances}
        vendorNote={vendorNotes[view] ?? null}
        date={date}
      />
    );
    suffix = VENDOR_LABELS[view];
  }
  const filename = `${sanitize(estimateName)} - ${suffix}.pdf`;
  return (
    <PDFDownloadLink
      key={view}
      document={doc}
      fileName={filename}
      className={actionButtonClasses("primary")}
    >
      {({ loading }) => (
        <>
          <Download className="h-4 w-4" />
          {loading ? "Preparing…" : "Download"}
        </>
      )}
    </PDFDownloadLink>
  );
}
