import { Download } from "lucide-react";
import { PDFDownloadLink } from "@react-pdf/renderer";
import { actionButtonClasses } from "@/components/valor/ActionButton";
import { InternalDocument, type PdfCustomer, type PdfLine } from "./InternalDocument";
import { CustomerDocument } from "./CustomerDocument";

function sanitize(name: string): string {
  return name.replace(/[\\/:*?"<>|]+/g, "").replace(/\s+/g, " ").trim() || "Estimate";
}

type Props = {
  view: "internal" | "customer";
  estimateName: string;
  customer: PdfCustomer;
  lines: PdfLine[];
};

export function EstimatePdfDownload({ view, estimateName, customer, lines }: Props) {
  const doc =
    view === "customer" ? (
      <CustomerDocument
        estimateName={estimateName}
        customer={customer}
        lines={lines}
        date={new Date()}
      />
    ) : (
      <InternalDocument
        estimateName={estimateName}
        customer={customer}
        lines={lines}
        date={new Date()}
      />
    );
  const suffix = view === "customer" ? "Customer" : "Internal";
  const filename = `${sanitize(estimateName)} - ${suffix}.pdf`;
  return (
    <PDFDownloadLink
      // Key forces the link to regenerate the document when the view switches.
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
