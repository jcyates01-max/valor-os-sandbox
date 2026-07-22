import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import {
  deriveCustomerProgress,
  type CustomerProgress,
  type CustomerProgressInput,
} from "@/lib/customerProgress";

export type CustomerBucket =
  | "New Lead"
  | "Design Process"
  | "Signed Job"
  | "Active Project"
  | "Completed"
  | "Archive";

export const CUSTOMER_BUCKETS: CustomerBucket[] = [
  "New Lead",
  "Design Process",
  "Signed Job",
  "Active Project",
  "Completed",
  "Archive",
];

const STAGE_KEY_TO_BUCKET: Record<string, CustomerBucket> = {
  new_lead: "New Lead",
  design_process: "Design Process",
  signed_job: "Signed Job",
  active_project: "Active Project",
};

export function bucketFromProgress(
  progress: CustomerProgress | null | undefined,
  archived: boolean,
): CustomerBucket {
  if (archived) return "Archive";
  if (!progress) return "New Lead";
  if (progress.completedJob) return "Completed";
  const current = progress.stages.find((s) => s.state === "current");
  if (current) return STAGE_KEY_TO_BUCKET[current.key] ?? "New Lead";
  // Everything complete but completedJob false — treat as Active Project.
  return "Active Project";
}

export type BucketCustomerInput = {
  id: string;
  full_name: string | null;
  email: string | null;
  phone: string | null;
  address_line1: string | null;
  city: string | null;
};

type EstimateRow = { customer_id: string; id: string; status: string | null; job_type: string | null };
type ContractRow = { customer_id: string; id: string; status: string | null };
type FileRow = { customer_id: string; file_type: string | null };

export function useCustomersProgress(
  customers: BucketCustomerInput[] | null,
): Map<string, CustomerProgress> {
  const [map, setMap] = useState<Map<string, CustomerProgress>>(new Map());
  const ids = (customers ?? []).map((c) => c.id).join(",");

  useEffect(() => {
    if (!customers || customers.length === 0) {
      setMap(new Map());
      return;
    }
    const idList = customers.map((c) => c.id);
    let cancelled = false;
    (async () => {
      const [estRes, conRes, fileRes] = await Promise.all([
        supabase
          .from("estimates")
          .select("customer_id, id, status, job_type")
          .in("customer_id", idList),
        supabase
          .from("contracts")
          .select("customer_id, id, status")
          .in("customer_id", idList),
        supabase
          .from("customer_files")
          .select("customer_id, file_type")
          .in("customer_id", idList),
      ]);
      if (cancelled) return;

      const estByCustomer = new Map<string, EstimateRow[]>();
      for (const r of (estRes.data ?? []) as EstimateRow[]) {
        const arr = estByCustomer.get(r.customer_id) ?? [];
        arr.push(r);
        estByCustomer.set(r.customer_id, arr);
      }
      const conByCustomer = new Map<string, ContractRow[]>();
      for (const r of (conRes.data ?? []) as ContractRow[]) {
        const arr = conByCustomer.get(r.customer_id) ?? [];
        arr.push(r);
        conByCustomer.set(r.customer_id, arr);
      }
      const filesByCustomer = new Map<
        string,
        CustomerProgressInput["fileCounts"]
      >();
      for (const r of (fileRes.data ?? []) as FileRow[]) {
        const counts =
          filesByCustomer.get(r.customer_id) ?? {
            site_picture: 0,
            frameplan: 0,
            render: 0,
            final_esign: 0,
          };
        const ft = r.file_type;
        if (ft && ft in counts) {
          (counts as Record<string, number>)[ft]++;
        }
        filesByCustomer.set(r.customer_id, counts);
      }

      const out = new Map<string, CustomerProgress>();
      for (const c of customers) {
        const progress = deriveCustomerProgress({
          customer: {
            full_name: c.full_name,
            email: c.email,
            phone: c.phone,
            address_line1: c.address_line1,
            city: c.city,
          },
          estimates: (estByCustomer.get(c.id) ?? []).map((e) => ({
            id: e.id,
            status: e.status,
            job_type: e.job_type,
          })),
          contracts: (conByCustomer.get(c.id) ?? []).map((k) => ({
            id: k.id,
            status: k.status,
          })),
          fileCounts:
            filesByCustomer.get(c.id) ?? {
              site_picture: 0,
              frameplan: 0,
              render: 0,
              final_esign: 0,
            },
        });
        out.set(c.id, progress);
      }
      setMap(out);
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ids]);

  return map;
}
