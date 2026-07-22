import { estimateStatusLabel } from "@/lib/customer-stage";

const CLASSES: Record<string, string> = {
  draft: "bg-gray-100 text-gray-800",
  sent: "bg-blue-100 text-blue-800",
  approved: "bg-emerald-100 text-emerald-800",
  scheduled: "bg-indigo-100 text-indigo-800",
  completed: "bg-teal-100 text-teal-800",
  archived: "bg-amber-100 text-amber-900",
  lost: "bg-rose-100 text-rose-800",
};

export function EstimateStatusBadge({
  status,
  size = "md",
}: {
  status: string | null | undefined;
  size?: "sm" | "md";
}) {
  const s = String(status ?? "draft").toLowerCase();
  const cls = CLASSES[s] ?? "bg-gray-100 text-gray-800";
  const sz =
    size === "sm"
      ? "px-1.5 py-0.5 text-[10px]"
      : "px-2 py-0.5 text-[11px]";
  return (
    <span
      className={`inline-flex items-center rounded-full font-semibold uppercase tracking-wide ${sz} ${cls}`}
    >
      {estimateStatusLabel(s)}
    </span>
  );
}
