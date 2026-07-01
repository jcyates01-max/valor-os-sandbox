// Project types (the 8 business values stored VERBATIM in estimates.job_type)
// and the derived "path" the app branches on for UI/compute.

export const JOB_TYPES = [
  "ODK HDPE",
  "ODK Composite",
  "ODK Aluminum",
  "FP Gas",
  "FP Electric",
  "Remodel",
  "T&G Ceiling",
  "Other",
] as const;

export type JobType = (typeof JOB_TYPES)[number];

export const DEFAULT_JOB_TYPE: JobType = "ODK Aluminum";

export type JobPath = "framed_finished" | "hdpe_composite" | "blank";

// The derivation. This is the ONLY place string comparisons live.
// Also normalizes legacy stored values (framed_finished / hdpe_composite)
// so old rows continue to route correctly.
export function getJobPath(jobType: string | null | undefined): JobPath {
  switch (jobType) {
    case "ODK Aluminum":
    case "FP Gas":
    case "framed_finished":
      return "framed_finished";
    case "ODK HDPE":
    case "ODK Composite":
    case "hdpe_composite":
      return "hdpe_composite";
    case "FP Electric":
    case "Remodel":
    case "T&G Ceiling":
    case "Other":
      return "blank";
    default:
      // Unknown / null → safest default is the previous framed behavior.
      return "framed_finished";
  }
}

// Friendly display label. Stored strings ARE user-facing, so labels mostly
// echo the value; kept as a map for legacy values.
export const JOB_TYPE_LABEL: Record<string, string> = {
  "ODK HDPE": "ODK HDPE",
  "ODK Composite": "ODK Composite",
  "ODK Aluminum": "ODK Aluminum",
  "FP Gas": "FP Gas",
  "FP Electric": "FP Electric",
  Remodel: "Remodel",
  "T&G Ceiling": "T&G Ceiling",
  Other: "Other",
  // legacy
  framed_finished: "ODK Aluminum",
  hdpe_composite: "ODK HDPE",
};

// Match a cabinetry_catalog row by job type. Used by the HDPE path to
// derive the catalog id from the project type (no user selector).
export function pickHdpeCatalogId(
  jobType: string | null | undefined,
  cabCat: Array<{ id: string; product_name: string }>,
): string | null {
  if (!cabCat.length) return null;
  if (jobType === "ODK HDPE" || jobType === "hdpe_composite") {
    const hdpe = cabCat.find((c) => /^hdpe$/i.test(c.product_name.trim()));
    if (hdpe) return hdpe.id;
    return cabCat.find((c) => /hdpe/i.test(c.product_name))?.id ?? null;
  }
  if (jobType === "ODK Composite") {
    return (
      cabCat.find((c) => /composite|wood/i.test(c.product_name))?.id ?? null
    );
  }
  return null;
}
