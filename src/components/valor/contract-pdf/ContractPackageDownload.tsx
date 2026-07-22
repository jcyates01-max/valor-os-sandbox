import { useState } from "react";
import { Package } from "lucide-react";
import JSZip from "jszip";
import { pdf, Font } from "@react-pdf/renderer";
import { actionButtonClasses } from "@/components/valor/ActionButton";
import { supabase } from "@/integrations/supabase/client";
import { estimatePdfFilename } from "@/lib/utils";
import {
  assembleContract,
  type ContractFillData,
  type ContractType,
} from "@/lib/contract_content";
import { registerPdfFonts } from "../estimate-pdf/pdfFonts";
import { ContractDocument } from "./ContractDocument";
import { CustomerDocument } from "../estimate-pdf/CustomerDocument";
import { VendorDocument } from "../estimate-pdf/VendorDocument";
import {
  VENDOR_LABELS,
  vendorHasLines,
  type AppliancesById,
  type VendorKey,
} from "../estimate-pdf/vendorFilters";
import type { PdfCustomer, PdfLine } from "../estimate-pdf/InternalDocument";
import {
  validateContractInputs,
  type ContractGenerateInputs,
} from "./ContractPdfDownload";

const CONTRACT_TYPE_LABEL: Record<ContractType, string> = {
  lump_sum: "Lump Sum",
  cost_plus: "Cost Plus",
  cost_plus_management: "Cost Plus + Management",
};

const VENDOR_ORDER: VendorKey[] = ["granite", "plumbing", "electric", "gas"];

function sanitize(name: string): string {
  return (
    name.replace(/[\\/:*?"<>|]+/g, "").replace(/\s+/g, " ").trim() || "Estimate"
  );
}

function deriveScopeHeading(jobType: string | null): string | null {
  if (!jobType) return null;
  if (/ODK/i.test(jobType)) return "outdoor kitchen and related improvements";
  if (/Fireplace/i.test(jobType))
    return "outdoor fireplace and related improvements";
  return null;
}

async function fetchLatestContractPdf(contractId: string): Promise<{
  fileName: string;
  blob: Blob;
} | null> {
  const res = await supabase
    .from("customer_files")
    .select("file_name, storage_path")
    .eq("contract_id", contractId)
    .eq("file_type", "contract")
    .order("created_at", { ascending: false })
    .limit(1);
  const row = res.data?.[0] as
    | { file_name: string | null; storage_path: string }
    | undefined;
  if (!row) return null;
  const dl = await supabase.storage
    .from("customer-files")
    .download(row.storage_path);
  if (dl.error || !dl.data) return null;
  return {
    fileName: row.file_name ?? "contract.pdf",
    blob: dl.data,
  };
}

async function generateContractBlob(
  inputs: ContractGenerateInputs,
): Promise<{ fileName: string; blob: Blob }> {
  const c = inputs.contract;
  const fill: ContractFillData = {
    executionDate: c.execution_date!,
    owner1Name: c.owner1_name!,
    owner2Name: c.owner2_name,
    ownerMailingAddress: c.owner_mailing_address!,
    propertyAddress: c.property_address!,
    strapNumber: c.strap_number,
    county: c.county!,
    estimateTitle: c.estimate_title!,
    estimateDate: c.estimate_date!,
    scopeHeading: deriveScopeHeading(inputs.estimateJobType),
    scopeDescription: c.scope_description,
    grandTotal: Number(c.grand_total),
    costAmount: c.cost_amount == null ? null : Number(c.cost_amount),
    overheadAmount:
      c.overhead_amount == null ? null : Number(c.overhead_amount),
    overheadPct: c.overhead_pct == null ? null : Number(c.overhead_pct),
    profitAmount: c.profit_amount == null ? null : Number(c.profit_amount),
    profitPct: c.profit_pct == null ? null : Number(c.profit_pct),
    managementHourlyRate:
      c.management_hourly_rate == null
        ? null
        : Number(c.management_hourly_rate),
    includeCompletionTerms: !!c.include_completion_terms,
    completionDays: c.completion_days,
    startDate: c.start_date,
    includeNotary: !!(c as { include_notary?: boolean | null }).include_notary,
  };
  const blocks = assembleContract(inputs.contractType, fill);
  const doc = (
    <ContractDocument
      blocks={blocks}
      draws={inputs.draws}
      grandTotal={Number(c.grand_total)}
    />
  );
  const blob = await pdf(doc).toBlob();
  const monthYear = new Date(c.execution_date ?? Date.now()).toLocaleDateString(
    "en-US",
    { month: "long", year: "numeric" },
  );
  const rawName = `${inputs.customerName} | ${CONTRACT_TYPE_LABEL[inputs.contractType]} Contract | ${monthYear}`;
  return { fileName: estimatePdfFilename(rawName), blob };
}

type EstimateBundle = {
  estimateName: string;
  customer: PdfCustomer;
  lines: PdfLine[];
  appliances: AppliancesById;
  vendorNotes: Record<VendorKey, string | null>;
};

async function fetchEstimateBundle(
  estimateId: string,
): Promise<EstimateBundle> {
  const estRes = await supabase
    .from("estimates")
    .select(
      "id, name, customers(full_name, address_line1, address_line2, city, state, postal_code)",
    )
    .eq("id", estimateId)
    .maybeSingle();
  if (estRes.error) throw new Error(estRes.error.message);
  if (!estRes.data) throw new Error("Estimate not found.");
  const est = estRes.data as unknown as {
    name: string | null;
    customers: PdfCustomer;
  };

  const jobRes = await supabase
    .from("jobs")
    .select(
      "id, vendor_note_granite, vendor_note_plumbing, vendor_note_electric, vendor_note_gas",
    )
    .eq("estimate_id", estimateId)
    .eq("is_current_version", true)
    .maybeSingle();
  if (jobRes.error) throw new Error(jobRes.error.message);
  const jobRow = jobRes.data as {
    id: string;
    vendor_note_granite: string | null;
    vendor_note_plumbing: string | null;
    vendor_note_electric: string | null;
    vendor_note_gas: string | null;
  } | null;
  if (!jobRow) throw new Error("Current estimate version not found.");

  const vendorNotes: Record<VendorKey, string | null> = {
    granite: jobRow.vendor_note_granite,
    plumbing: jobRow.vendor_note_plumbing,
    electric: jobRow.vendor_note_electric,
    gas: jobRow.vendor_note_gas,
  };

  const liRes = await supabase
    .from("line_items")
    .select(
      "id, section, sort_order, description, display_label, quantity, unit, unit_cost, margin_pct, line_total, show_price, show_cost, calc_reference, line_source, model_number",
    )
    .eq("job_id", jobRow.id)
    .order("section")
    .order("sort_order");
  if (liRes.error) throw new Error(liRes.error.message);
  const lines = (liRes.data ?? []) as PdfLine[];

  const apRes = await supabase
    .from("job_appliances")
    .select("id, gas_type, needs_plumbing, category, item_name")
    .eq("job_id", jobRow.id);
  const appliances: AppliancesById = new Map();
  if (!apRes.error && apRes.data) {
    for (const r of apRes.data as Array<{
      id: string;
      gas_type: string | null;
      needs_plumbing: boolean | null;
      category: string | null;
      item_name: string | null;
    }>) {
      appliances.set(r.id, {
        gas_type: r.gas_type,
        needs_plumbing: r.needs_plumbing,
        category: r.category,
        item_name: r.item_name,
      });
    }
  }

  return {
    estimateName: est.name ?? "Estimate",
    customer: est.customers,
    lines,
    appliances,
    vendorNotes,
  };
}

async function fetchFrameplanBlob(
  fileId: string,
): Promise<{ fileName: string; blob: Blob } | null> {
  const res = await supabase
    .from("customer_files")
    .select("file_name, storage_path")
    .eq("id", fileId)
    .maybeSingle();
  const row = res.data as
    | { file_name: string | null; storage_path: string }
    | null;
  if (!row) return null;
  const dl = await supabase.storage
    .from("customer-files")
    .download(row.storage_path);
  if (dl.error || !dl.data) return null;
  return {
    fileName: row.file_name ?? row.storage_path.split("/").pop() ?? "frameplan.pdf",
    blob: dl.data,
  };
}

export type ContractPackageInputs = ContractGenerateInputs & {
  status: string | null;
  frameplanFileId: string | null;
};

export function ContractPackageDownload(props: ContractPackageInputs) {
  const [state, setState] = useState<"idle" | "loading" | "error">("idle");
  const [progress, setProgress] = useState<string>("");
  const [missing, setMissing] = useState<string[] | null>(null);
  const [warnings, setWarnings] = useState<string[] | null>(null);
  const [err, setErr] = useState<string | null>(null);

  async function handleClick() {
    if (state === "loading") return;
    setMissing(null);
    setWarnings(null);
    setErr(null);

    if ((props.status ?? "draft") === "draft") {
      const ok = window.confirm(
        "This contract is still a draft — package anyway?",
      );
      if (!ok) return;
    }

    const missItems = validateContractInputs(props);
    if (missItems.length > 0) {
      setMissing(missItems);
      return;
    }

    setState("loading");
    const failed: string[] = [];
    try {
      registerPdfFonts();
      await Promise.all([
        Font.load({ fontFamily: "DM Sans" } as never).catch(() => undefined),
        Font.load({ fontFamily: "Plus Jakarta Sans" } as never).catch(
          () => undefined,
        ),
      ]);

      const zip = new JSZip();

      // 1) Contract PDF (latest existing, else generate fresh)
      setProgress("Contract PDF…");
      try {
        const latest = await fetchLatestContractPdf(props.contractId);
        if (latest) {
          zip.file(latest.fileName, latest.blob);
        } else {
          const fresh = await generateContractBlob(props);
          zip.file(fresh.fileName, fresh.blob);
        }
      } catch (e) {
        console.error("[Package] contract failed", e);
        failed.push("Contract PDF");
      }

      // 2 & 3) Estimate + vendors
      setProgress("Estimate data…");
      let bundle: EstimateBundle | null = null;
      try {
        bundle = await fetchEstimateBundle(props.estimateId);
      } catch (e) {
        console.error("[Package] estimate bundle failed", e);
        failed.push("Customer estimate PDF");
      }

      if (bundle) {
        const date = new Date();
        const baseSanitized = sanitize(bundle.estimateName);

        setProgress("Customer estimate PDF…");
        try {
          const doc = (
            <CustomerDocument
              estimateName={bundle.estimateName}
              customer={bundle.customer}
              lines={bundle.lines}
              date={date}
            />
          );
          const blob = await pdf(doc).toBlob();
          zip.file(estimatePdfFilename(bundle.estimateName), blob);
        } catch (e) {
          console.error("[Package] customer estimate failed", e);
          failed.push("Customer estimate PDF");
        }

        for (const vendor of VENDOR_ORDER) {
          if (!vendorHasLines(vendor, bundle.lines, bundle.appliances)) continue;
          const label = VENDOR_LABELS[vendor];
          setProgress(`${label} estimate PDF…`);
          try {
            const doc = (
              <VendorDocument
                vendor={vendor}
                estimateName={bundle.estimateName}
                customer={bundle.customer}
                lines={bundle.lines}
                appliances={bundle.appliances}
                vendorNote={bundle.vendorNotes[vendor] ?? null}
                date={date}
              />
            );
            const blob = await pdf(doc).toBlob();
            zip.file(`${baseSanitized} - ${label}.pdf`, blob);
          } catch (e) {
            console.error(`[Package] vendor ${vendor} failed`, e);
            failed.push(`${label} estimate PDF`);
          }
        }
      }

      // 4) Frameplan
      if (props.frameplanFileId) {
        setProgress("Frameplan…");
        try {
          const fp = await fetchFrameplanBlob(props.frameplanFileId);
          if (fp) {
            zip.file(fp.fileName, fp.blob);
          } else {
            failed.push("Frameplan PDF");
          }
        } catch (e) {
          console.error("[Package] frameplan failed", e);
          failed.push("Frameplan PDF");
        }
      }

      setProgress("Building zip…");
      const zipBlob = await zip.generateAsync({ type: "blob" });
      const zipName = estimatePdfFilename(
        `${props.customerName} | ${CONTRACT_TYPE_LABEL[props.contractType]} Package`,
      ).replace(/\.pdf$/i, ".zip");

      if (failed.length > 0) {
        setWarnings(failed);
      }

      const url = URL.createObjectURL(zipBlob);
      const a = document.createElement("a");
      a.href = url;
      a.download = zipName;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);

      setProgress("");
      setState("idle");
    } catch (e) {
      console.error("[ContractPackageDownload] failed", e);
      setErr((e as { message?: string }).message ?? "Package failed");
      setProgress("");
      setState("error");
    }
  }

  const label =
    state === "loading"
      ? progress || "Preparing…"
      : state === "error"
        ? "Try again"
        : "Download Package (.zip)";

  return (
    <div className="flex flex-col items-end gap-2">
      <button
        type="button"
        onClick={handleClick}
        disabled={state === "loading"}
        className={actionButtonClasses("secondary")}
      >
        <Package className="h-4 w-4" />
        {label}
      </button>
      {missing && missing.length > 0 && (
        <div className="w-full max-w-md rounded-[4px] border border-amber-300 bg-amber-50 px-3 py-2 text-[12px] text-amber-900">
          <div className="font-semibold mb-1">
            Cannot package — missing required fields:
          </div>
          <ul className="list-disc pl-5">
            {missing.map((m) => (
              <li key={m}>{m}</li>
            ))}
          </ul>
        </div>
      )}
      {warnings && warnings.length > 0 && (
        <div className="w-full max-w-md rounded-[4px] border border-amber-300 bg-amber-50 px-3 py-2 text-[12px] text-amber-900">
          <div className="font-semibold mb-1">
            Package saved with missing item(s):
          </div>
          <ul className="list-disc pl-5">
            {warnings.map((m) => (
              <li key={m}>{m}</li>
            ))}
          </ul>
        </div>
      )}
      {err && (
        <div className="w-full max-w-md rounded-[4px] border border-red-300 bg-red-50 px-3 py-2 text-[12px] text-red-900">
          {err}
        </div>
      )}
    </div>
  );
}
