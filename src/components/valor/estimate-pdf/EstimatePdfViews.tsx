import { useEffect, useState } from "react";
import { Download } from "lucide-react";
import { PDFViewer, PDFDownloadLink } from "@react-pdf/renderer";
import { supabase } from "@/integrations/supabase/client";
import { actionButtonClasses } from "@/components/valor/ActionButton";
import { InternalDocument, type PdfCustomer, type PdfLine } from "./InternalDocument";

type ViewKey = "internal";
const VIEWS: { key: ViewKey; label: string }[] = [{ key: "internal", label: "Internal" }];

function sanitize(name: string): string {
  return name.replace(/[\\/:*?"<>|]+/g, "").replace(/\s+/g, " ").trim() || "Estimate";
}

export function EstimatePdfViews({
  estimateId,
  lines,
}: {
  estimateId: string;
  lines: PdfLine[];
}) {
  const [active, setActive] = useState<ViewKey>("internal");
  const [estimateName, setEstimateName] = useState<string>("Estimate");
  const [customer, setCustomer] = useState<PdfCustomer>(null);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const { data } = await supabase
        .from("estimates")
        .select(
          "name, customers(full_name, address_line1, address_line2, city, state, postal_code)",
        )
        .eq("id", estimateId)
        .maybeSingle();
      if (cancelled || !data) return;
      setEstimateName((data.name as string | null) ?? "Estimate");
      setCustomer((data.customers as unknown as PdfCustomer) ?? null);
    })();
    return () => {
      cancelled = true;
    };
  }, [estimateId]);

  const doc = (
    <InternalDocument
      estimateName={estimateName}
      customer={customer}
      lines={lines}
      date={new Date()}
    />
  );
  const filename = `${sanitize(estimateName)} - Internal.pdf`;

  return (
    <section className="mt-8 rounded-md border border-border bg-card p-5">
      <div className="mb-4 flex items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          {VIEWS.map((v) => {
            const selected = v.key === active;
            return (
              <button
                key={v.key}
                type="button"
                onClick={() => setActive(v.key)}
                className={actionButtonClasses(selected ? "primary" : "secondary")}
              >
                {v.label}
              </button>
            );
          })}
        </div>
        {mounted && (
          <PDFDownloadLink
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
        )}
      </div>

      {mounted ? (
        <div className="h-[800px] w-full overflow-hidden rounded border border-border bg-muted">
          <PDFViewer width="100%" height="100%" showToolbar={false}>
            {doc}
          </PDFViewer>
        </div>
      ) : (
        <div className="h-[800px] w-full rounded border border-border bg-muted" />
      )}
    </section>
  );
}
