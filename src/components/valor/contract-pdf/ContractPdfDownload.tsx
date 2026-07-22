import { useState } from "react";
import { FileDown } from "lucide-react";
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
import {
  ContractDocument,
  type ContractDrawLine,
} from "./ContractDocument";

const CONTRACT_TYPE_LABEL: Record<ContractType, string> = {
  lump_sum: "Lump Sum",
  cost_plus: "Cost Plus",
  cost_plus_management: "Cost Plus + Management",
};

export type ContractGenerateInputs = {
  contractId: string;
  customerId: string;
  customerName: string;
  estimateId: string;
  estimateJobType: string | null;
  contractType: ContractType;
  contract: {
    execution_date: string | null;
    owner1_name: string | null;
    owner2_name: string | null;
    owner_mailing_address: string | null;
    property_address: string | null;
    strap_number: string | null;
    county: string | null;
    estimate_title: string | null;
    estimate_date: string | null;
    scope_description: string | null;
    grand_total: number | null;
    cost_amount: number | null;
    overhead_pct: number | null;
    overhead_amount: number | null;
    profit_amount: number | null;
    profit_pct: number | null;
    management_hourly_rate: number | null;
    include_completion_terms: boolean | null;
    include_notary: boolean | null;
    completion_days: number | null;
    start_date: string | null;
  };
  draws: ContractDrawLine[];
};

type MissingItem = string;

export function validateContractInputs(inputs: ContractGenerateInputs): MissingItem[] {
  return validate(inputs);
}

function validate(inputs: ContractGenerateInputs): MissingItem[] {
  const c = inputs.contract;
  const miss: MissingItem[] = [];
  const need = (v: unknown, label: string) => {
    if (v == null || (typeof v === "string" && v.trim() === "")) {
      miss.push(label);
    }
  };
  need(c.execution_date, "Execution date");
  need(c.owner1_name, "Owner 1 name");
  need(c.owner_mailing_address, "Owner mailing address");
  need(c.property_address, "Property address");
  need(c.county, "County");
  need(c.estimate_title, "Estimate title");
  need(c.estimate_date, "Estimate date");
  if (c.grand_total == null) miss.push("Grand total");
  if (inputs.contractType !== "lump_sum") {
    if (c.cost_amount == null) miss.push("Cost amount");
    if (c.overhead_pct == null) miss.push("Overhead %");
    if (c.overhead_amount == null) miss.push("Overhead amount");
    if (c.profit_amount == null) miss.push("Profit amount");
    if (c.profit_pct == null) miss.push("Profit %");
  }
  if (inputs.contractType === "cost_plus_management") {
    if (c.management_hourly_rate == null) miss.push("Management hourly rate");
  }
  return miss;
}

function deriveScopeHeading(jobType: string | null): string | null {
  if (!jobType) return null;
  if (/ODK/i.test(jobType)) return "outdoor kitchen and related improvements";
  if (/Fireplace/i.test(jobType))
    return "outdoor fireplace and related improvements";
  return null;
}

function monthYear(iso: string | null): string {
  const d = iso ? new Date(iso) : new Date();
  return d.toLocaleDateString("en-US", { month: "long", year: "numeric" });
}

async function pickUniqueFilename(
  customerId: string,
  baseName: string,
): Promise<string> {
  const base = baseName.replace(/\.pdf$/i, "");
  const res = await supabase
    .from("customer_files")
    .select("file_name")
    .eq("customer_id", customerId)
    .eq("file_type", "contract");
  const existing = new Set(
    (res.data ?? []).map((r: { file_name: string | null }) => r.file_name),
  );
  let candidate = `${base}.pdf`;
  if (!existing.has(candidate)) return candidate;
  let n = 2;
  while (existing.has(`${base}_${n}.pdf`)) n++;
  return `${base}_${n}.pdf`;
}

export function ContractPdfDownload(
  props: ContractGenerateInputs & { onGenerated?: () => void },
) {
  const [state, setState] = useState<"idle" | "loading" | "error">("idle");
  const [missing, setMissing] = useState<MissingItem[] | null>(null);
  const [err, setErr] = useState<string | null>(null);

  async function handleClick() {
    if (state === "loading") return;
    setMissing(null);
    setErr(null);
    const missItems = validate(props);
    if (missItems.length > 0) {
      setMissing(missItems);
      return;
    }
    setState("loading");
    try {
      registerPdfFonts();
      await Promise.all([
        Font.load({ fontFamily: "DM Sans" } as never).catch(() => undefined),
        Font.load({ fontFamily: "Plus Jakarta Sans" } as never).catch(
          () => undefined,
        ),
      ]);

      const c = props.contract;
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
        scopeHeading: deriveScopeHeading(props.estimateJobType),
        scopeDescription: c.scope_description,
        grandTotal: Number(c.grand_total),
        costAmount: c.cost_amount == null ? null : Number(c.cost_amount),
        overheadAmount:
          c.overhead_amount == null ? null : Number(c.overhead_amount),
        overheadPct: c.overhead_pct == null ? null : Number(c.overhead_pct),
        profitAmount:
          c.profit_amount == null ? null : Number(c.profit_amount),
        profitPct: c.profit_pct == null ? null : Number(c.profit_pct),
        managementHourlyRate:
          c.management_hourly_rate == null
            ? null
            : Number(c.management_hourly_rate),
        includeCompletionTerms: !!c.include_completion_terms,
        includeCompletionTerms: !!c.include_completion_terms,
        completionDays: c.completion_days,
        startDate: c.start_date,
        includeNotary: !!c.include_notary,
      };

      const blocks = assembleContract(props.contractType, fill);
      const doc = (
        <ContractDocument
          blocks={blocks}
          draws={props.draws}
          grandTotal={Number(c.grand_total)}
        />
      );
      const blob = await pdf(doc).toBlob();

      const rawName = `${props.customerName} | ${CONTRACT_TYPE_LABEL[props.contractType]} Contract | ${monthYear(c.execution_date)}`;
      const baseFilename = estimatePdfFilename(rawName);
      const filename = await pickUniqueFilename(props.customerId, baseFilename);

      // Trigger download
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);

      // Upload to storage
      const key = `${props.customerId}/contract/${crypto.randomUUID()}-${filename}`;
      const up = await supabase.storage
        .from("customer-files")
        .upload(key, blob, { contentType: "application/pdf", upsert: false });
      if (up.error) throw up.error;

      // Insert customer_files row
      const ins = await supabase.from("customer_files").insert({
        customer_id: props.customerId,
        estimate_id: props.estimateId,
        contract_id: props.contractId,
        file_type: "contract",
        storage_path: key,
        file_name: filename,
        mime_type: "application/pdf",
        size_bytes: blob.size,
      });
      if (ins.error) {
        await supabase.storage.from("customer-files").remove([key]);
        throw ins.error;
      }

      // Stamp generated_at on the contract
      await supabase
        .from("contracts")
        .update({ generated_at: new Date().toISOString() })
        .eq("id", props.contractId);

      setState("idle");
      props.onGenerated?.();
    } catch (e) {
      console.error("[ContractPdfDownload] failed", e);
      setErr((e as { message?: string }).message ?? "Generation failed");
      setState("error");
    }
  }

  const label =
    state === "loading"
      ? "Generating…"
      : state === "error"
        ? "Try again"
        : "Generate PDF";

  return (
    <div className="flex flex-col items-end gap-2">
      <button
        type="button"
        onClick={handleClick}
        disabled={state === "loading"}
        className={actionButtonClasses("primary")}
      >
        <FileDown className="h-4 w-4" />
        {label}
      </button>
      {missing && missing.length > 0 && (
        <div className="w-full max-w-md rounded-[4px] border border-amber-300 bg-amber-50 px-3 py-2 text-[12px] text-amber-900">
          <div className="font-semibold mb-1">
            Cannot generate — missing required fields:
          </div>
          <ul className="list-disc pl-5">
            {missing.map((m) => (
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
