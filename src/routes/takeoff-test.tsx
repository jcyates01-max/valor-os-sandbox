import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { calculateTakeoff, STONE_CORNER_COVERAGE_SF } from "@/lib/takeoff";
import { priceLineItems, priceStone, priceTile, priceBacksplash, priceSchluter, priceCabinetry, type PricedLine } from "@/lib/pricing";
import { supabase } from "@/integrations/supabase/client";
import { getJobPath } from "@/lib/job-type";
import { AuthGate } from "@/components/AuthGate";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

export const Route = createFileRoute("/takeoff-test")({
  component: () => (
    <AuthGate>
      <TakeoffTestPage />
    </AuthGate>
  ),
});

type EstimateRef = { id: string; name: string };
type PricedRow = {
  description: string | null;
  quantity: number | null;
  unit: string | null;
  unit_cost: number | null;
  margin_pct: number | null;
  line_total: number | null;
  sort_order: number | null;
};

const MATERIAL_NAMES = [
  "Aluminum 2x2 stick",
  "Aluminum 2x3 stick",
  "Durock backer sheet",
  "Schluter strip",
];

function fmtMoney(n: number | null | undefined) {
  if (n == null) return "—";
  return `$${n.toFixed(2)}`;
}
function fmtPct(n: number | null | undefined) {
  if (n == null) return "—";
  return `${Math.round(n * 100)}%`;
}

type CabCatRow = { id: string; product_name: string; brand: string | null; price_per_lf: number };

function TakeoffTestPage() {
  const [estimates, setEstimates] = useState<EstimateRef[]>([]);
  const [selectedEstimateId, setSelectedEstimateId] = useState<string>("");
  const [jobType, setJobType] = useState<"framed_finished" | "hdpe_composite" | "blank" | null>(null);
  const [cabCat, setCabCat] = useState<CabCatRow[]>([]);
  const [selectedCabinetryId, setSelectedCabinetryId] = useState<string>("");
  const [totalLinearFeet, setTotalLinearFeet] = useState<string>("");

  const [height, setHeight] = useState(36);
  const [depth, setDepth] = useState(24);
  const [width, setWidth] = useState(72);
  const [uprights, setUprights] = useState(4);
  const [returns, setReturns] = useState(3);
  const [widthCount, setWidthCount] = useState(2);
  const [linearToFinish, setLinearToFinish] = useState(120);
  const [cornerCount, setCornerCount] = useState(2);
  const [finish, setFinish] = useState<"stone" | "normal" | "large_format">("normal");

  const [backsplashType, setBacksplashType] = useState<"none" | "A" | "B" | "C" | "D">("none");
  const [backsplashHeight, setBacksplashHeight] = useState(18);
  const [totalWidth, setTotalWidth] = useState(120);
  const [grillWidth, setGrillWidth] = useState(36);
  const [grillHeight, setGrillHeight] = useState(18);
  const [ceilingHeight, setCeilingHeight] = useState(96);

  const [schluterSticks, setSchluterSticks] = useState<string>("");



  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedRows, setSavedRows] = useState<PricedRow[] | null>(null);

  useEffect(() => {
    void (async () => {
      const { data, error } = await supabase
        .from("estimates")
        .select("id, name")
        .order("created_at", { ascending: false });
      if (error) {
        setError(error.message);
        return;
      }
      setEstimates((data ?? []) as EstimateRef[]);
    })();
  }, []);

  useEffect(() => {
    if (!selectedEstimateId) {
      setJobType(null);
      return;
    }
    void (async () => {
      const { data: est, error: estErr } = await supabase
        .from("estimates")
        .select("job_type")
        .eq("id", selectedEstimateId)
        .single();
      if (estErr) {
        setError(estErr.message);
        return;
      }
      const jt = getJobPath(est?.job_type as string | null);
      setJobType(jt);
      if (jt === "hdpe_composite") {
        const { data: cc, error: ccErr } = await supabase
          .from("cabinetry_catalog")
          .select("id, product_name, brand, price_per_lf")
          .eq("is_active", true);
        if (ccErr) {
          setError(ccErr.message);
          return;
        }
        setCabCat((cc ?? []) as CabCatRow[]);
      }
    })();
  }, [selectedEstimateId]);

  const computeAndSaveHdpe = async () => {
    const chosen = cabCat.find((c) => c.id === selectedCabinetryId);
    if (!chosen) throw new Error("Please pick a cabinetry product.");
    const lf = Number(totalLinearFeet);
    if (!lf || lf <= 0) throw new Error("Please enter total linear feet.");

    const selectedEstimate = estimates.find((e) => e.id === selectedEstimateId);
    const takeoffName = selectedEstimate?.name ?? "Takeoff";

    const { data: current, error: currentErr } = await supabase
      .from("jobs")
      .select("id")
      .eq("estimate_id", selectedEstimateId)
      .eq("is_current_version", true)
      .maybeSingle();
    if (currentErr) throw new Error("jobs read failed: " + currentErr.message);

    let jobId: string;
    if (!current) {
      const { data: job, error: jobErr } = await supabase
        .from("jobs")
        .insert({
          estimate_id: selectedEstimateId,
          version_number: 1,
          is_current_version: true,
          takeoff_name: takeoffName,
        })
        .select("id")
        .single();
      if (jobErr) throw new Error("jobs insert failed: " + jobErr.message);
      if (!job) throw new Error("Job insert returned no row.");
      jobId = job.id as string;
    } else {
      jobId = current.id as string;
      const { error: updErr } = await supabase
        .from("jobs")
        .update({ takeoff_name: takeoffName })
        .eq("id", jobId);
      if (updErr) throw new Error("jobs update failed: " + updErr.message);
    }

    // Refresh hdpe_job_inputs (1:1 with job)
    const { error: hDelErr } = await supabase
      .from("hdpe_job_inputs")
      .delete()
      .eq("job_id", jobId);
    if (hDelErr) throw new Error("hdpe_job_inputs delete failed: " + hDelErr.message);
    const { error: hInsErr } = await supabase.from("hdpe_job_inputs").insert({
      job_id: jobId,
      cabinetry_catalog_id: chosen.id,
      total_linear_feet: lf,
      price_per_lf_snapshot: chosen.price_per_lf,
    });
    if (hInsErr) throw new Error("hdpe_job_inputs insert failed: " + hInsErr.message);

    const allLines = priceCabinetry(lf, Number(chosen.price_per_lf), chosen.product_name);

    const { error: liDelErr } = await supabase
      .from("line_items")
      .delete()
      .eq("job_id", jobId)
      .eq("line_source", "computed");
    if (liDelErr) throw new Error("line_items delete failed: " + liDelErr.message);

    const rows = allLines.map((line) => ({
      job_id: jobId,
      line_source: "computed",
      section: line.section,
      sort_order: line.sortOrder,
      description: line.description,
      quantity: line.quantity,
      unit: line.unit,
      unit_cost: line.unitCost,
      margin_pct: line.marginPct,
      line_total: line.lineTotal,
      calc_reference: line.calcReference,
      material_id: null,
    }));
    const { error: liErr } = await supabase.from("line_items").insert(rows);
    if (liErr) throw liErr;

    const { data: read, error: readErr } = await supabase
      .from("line_items")
      .select("description, quantity, unit, unit_cost, margin_pct, line_total, sort_order")
      .eq("job_id", jobId)
      .order("sort_order");
    if (readErr) throw readErr;
    setSavedRows((read ?? []) as PricedRow[]);
  };

  const handleComputeAndSave = async () => {
    setError(null);
    if (!selectedEstimateId) {
      setError("Please pick an estimate.");
      return;
    }
    setSaving(true);
    setSavedRows(null);
    try {
      // Read estimate job_type to branch
      const { data: est, error: estErr } = await supabase
        .from("estimates")
        .select("job_type")
        .eq("id", selectedEstimateId)
        .single();
      if (estErr) throw new Error("estimates read failed: " + estErr.message);
      const currentJobType = est?.job_type as "framed_finished" | "hdpe_composite";

      if (currentJobType === "hdpe_composite") {
        await computeAndSaveHdpe();
        return;
      }

      const input: Parameters<typeof calculateTakeoff>[0] = {
        cabinets: [
          {
            kind: "2x2" as const,
            height: Number(height),
            depth: Number(depth),
            width: Number(width),
            uprights: Number(uprights),
            returns: Number(returns),
            widthCount: Number(widthCount),
            linearToFinish: Number(linearToFinish),
            cornerCount: Number(cornerCount),
          },
        ],
        finishes: {
          stone: finish === "stone" ? true : undefined,
          normalTile: finish === "normal" ? true : undefined,
          largeFormatTile: finish === "large_format" ? true : undefined,
        },
      };
      if (backsplashType !== "none") {
        input.backsplash = {
          type: backsplashType,
          backsplashHeight: Number(backsplashHeight),
          totalWidth: Number(totalWidth),
          grillWidth: Number(grillWidth),
          grillHeight: Number(grillHeight),
          ceilingHeight: Number(ceilingHeight),
        };
      }
      const schluterVal = schluterSticks.trim() === "" ? null : Number(schluterSticks);
      if (schluterVal != null && !Number.isNaN(schluterVal) && schluterVal > 0) {
        input.manual = { ...(input.manual ?? {}), schluterSticks: schluterVal };
      }
      const result = calculateTakeoff(input);

      // Read prices + ids for clean-core materials
      const { data: mats, error: matsErr } = await supabase
        .from("materials")
        .select("id, name")
        .in("name", MATERIAL_NAMES);
      if (matsErr) throw new Error("materials read failed: " + matsErr.message);
      if (!mats || mats.length === 0) throw new Error("No clean-core materials found.");

      const matIds = mats.map((m) => m.id);
      const { data: prc, error: prcErr } = await supabase
        .from("material_prices")
        .select("material_id, unit_cost")
        .eq("is_current", true)
        .in("material_id", matIds);
      if (prcErr) throw prcErr;

      const priceByMaterialId = new Map<string, number>(
        (prc ?? []).map((p) => [p.material_id as string, Number(p.unit_cost)]),
      );
      const prices: Record<string, number> = {};
      const idByName: Record<string, string> = {};
      for (const m of mats) {
        idByName[m.name as string] = m.id as string;
        const price = priceByMaterialId.get(m.id as string);
        if (price != null) prices[m.name as string] = price;
      }

      // v1 PLACEHOLDER — replace when Josh's real markups are seeded
      const markups = { systemDefaultPct: 0.3 };
      const priced = priceLineItems(result, { prices, markups });

      // Stone pricing
      let stoneLines: PricedLine[] = [];
      const idByNameAll: Record<string, string> = { ...idByName };
      if (result.stoneFlatsSf != null || result.stoneCorners != null) {
        const { data: stoneCat, error: stoneErr } = await supabase
          .from("stone_catalog")
          .select("kind, price_per_sf, material_id");
        if (stoneErr) throw stoneErr;
        const flatsCat = (stoneCat ?? []).find((s) => s.kind === "flats");
        const cornersCat = (stoneCat ?? []).find((s) => s.kind === "corners");
        if (!flatsCat || !cornersCat) throw new Error("Stone catalog missing flats/corners.");
        stoneLines = priceStone(
          result,
          {
            flatsPricePerSf: Number(flatsCat.price_per_sf),
            cornerPricePerSf: Number(cornersCat.price_per_sf),
            cornerCoverageSf: STONE_CORNER_COVERAGE_SF,
          },
          markups,
        );
        idByNameAll["Stone flats"] = flatsCat.material_id as string;
        idByNameAll["Stone corners"] = cornersCat.material_id as string;
      }

      // Tile pricing (kitchen finish — normal XOR large-format)
      let tileLines: PricedLine[] = [];
      if (result.normalTileSf != null || result.largeFormatTileSf != null) {
        const { data: tileCat, error: tileErr } = await supabase
          .from("tile_catalog")
          .select("tile_type, price_per_sf");
        if (tileErr) throw new Error("tile_catalog read failed: " + tileErr.message);
        const normalTile = tileCat?.find((t) => t.tile_type === "normal");
        const lfTile = tileCat?.find((t) => t.tile_type === "large_format");
        if (!normalTile || !lfTile)
          throw new Error("tile_catalog missing rows: " + JSON.stringify(tileCat));

        const { data: allMats, error: allMatsErr } = await supabase
          .from("materials")
          .select("id, name");
        if (allMatsErr) throw new Error("materials read failed: " + allMatsErr.message);
        const materialIdByName = Object.fromEntries(
          (allMats ?? []).map((m) => [m.name as string, m.id as string]),
        );

        tileLines = priceTile(
          result,
          {
            normalPricePerSf: Number(normalTile.price_per_sf),
            largeFormatPricePerSf: Number(lfTile.price_per_sf),
          },
          markups,
        );
        console.log("tileLines", tileLines);
        if (materialIdByName["Normal tile"])
          idByNameAll["Normal tile"] = materialIdByName["Normal tile"];
        if (materialIdByName["Large-format tile"])
          idByNameAll["Large-format tile"] = materialIdByName["Large-format tile"];
      }

      // Backsplash pricing
      let backsplashLines: PricedLine[] = [];
      if (result.backsplash) {
        const { data: bsCat, error: bsErr } = await supabase
          .from("backsplash_catalog")
          .select("material, price_per_sf");
        if (bsErr) throw new Error("backsplash_catalog read failed: " + bsErr.message);
        const rate = (m: string) =>
          Number((bsCat ?? []).find((r) => r.material === m)?.price_per_sf);
        const bsRates = {
          tilePerSf: rate("tile"),
          granitePerSf: rate("granite"),
          stonePerSf: rate("stone"),
        };
        backsplashLines = priceBacksplash(result.backsplash, bsRates, markups);
      }

      let schluterLines: PricedLine[] = [];
      if (result.schluterSticks) {
        schluterLines = priceSchluter(result.schluterSticks, prices["Schluter strip"], markups);
      }
      const allLines = [...priced.lines, ...stoneLines, ...tileLines, ...backsplashLines, ...schluterLines];



      const selectedEstimate = estimates.find((e) => e.id === selectedEstimateId);
      const takeoffName = selectedEstimate?.name ?? "Takeoff";

      const jobInputs = {
        takeoff_name: takeoffName,
        finish_stone: finish === "stone",
        finish_normal_tile: finish === "normal",
        finish_large_format_tile: finish === "large_format",
      };

      const { data: current, error: currentErr } = await supabase
        .from("jobs")
        .select("id")
        .eq("estimate_id", selectedEstimateId)
        .eq("is_current_version", true)
        .maybeSingle();
      if (currentErr) throw new Error("jobs read failed: " + currentErr.message);

      let jobId: string;
      if (!current) {
        const { data: job, error: jobErr } = await supabase
          .from("jobs")
          .insert({
            estimate_id: selectedEstimateId,
            version_number: 1,
            is_current_version: true,
            ...jobInputs,
          })
          .select("id")
          .single();
        if (jobErr) throw new Error("jobs insert failed: " + jobErr.message);
        if (!job) throw new Error("Job insert returned no row.");
        jobId = job.id as string;
      } else {
        jobId = current.id as string;
        const { error: updErr } = await supabase
          .from("jobs")
          .update(jobInputs)
          .eq("id", jobId);
        if (updErr) throw new Error("jobs update failed: " + updErr.message);
      }

      // Refresh job_backsplashes (1:1 with job)
      const { error: bsDelErr } = await supabase
        .from("job_backsplashes")
        .delete()
        .eq("job_id", jobId);
      if (bsDelErr) throw new Error("job_backsplashes delete failed: " + bsDelErr.message);
      if (backsplashType !== "none") {
        const { error: bsInsErr } = await supabase.from("job_backsplashes").insert({
          job_id: jobId,
          type: backsplashType,
          backsplash_height: Number(backsplashHeight),
          total_width: Number(totalWidth),
          grill_width: Number(grillWidth),
          grill_height: Number(grillHeight),
          ceiling_height: Number(ceilingHeight),
        });
        if (bsInsErr) throw new Error("job_backsplashes insert failed: " + bsInsErr.message);
      }

      // Refresh job_manual_inputs (1:1 with job)
      const { error: miDelErr } = await supabase
        .from("job_manual_inputs")
        .delete()
        .eq("job_id", jobId);
      if (miDelErr) throw new Error("job_manual_inputs delete failed: " + miDelErr.message);
      if (schluterVal != null && !Number.isNaN(schluterVal) && schluterVal > 0) {
        const { error: miInsErr } = await supabase.from("job_manual_inputs").insert({
          job_id: jobId,
          schluter_sticks: schluterVal,
        });
        if (miInsErr) throw new Error("job_manual_inputs insert failed: " + miInsErr.message);
      }


      // Replace computed outputs only — leave manual lines intact
      const { error: trDelErr } = await supabase
        .from("takeoff_results")
        .delete()
        .eq("job_id", jobId);
      if (trDelErr) throw new Error("takeoff_results delete failed: " + trDelErr.message);
      const { error: liDelErr } = await supabase
        .from("line_items")
        .delete()
        .eq("job_id", jobId)
        .eq("line_source", "computed");
      if (liDelErr) throw new Error("line_items delete failed: " + liDelErr.message);

      const rows = allLines.map((line) => ({
        job_id: jobId,
        line_source: "computed",
        section: line.section,
        sort_order: line.sortOrder,
        description: line.description,
        quantity: line.quantity,
        unit: line.unit,
        unit_cost: line.unitCost,
        margin_pct: line.marginPct,
        line_total: line.lineTotal,
        calc_reference: line.calcReference,
        material_id: idByNameAll[line.materialName] ?? null,
      }));


      const { error: liErr } = await supabase.from("line_items").insert(rows);
      if (liErr) throw liErr;

      const { data: read, error: readErr } = await supabase
        .from("line_items")
        .select("description, quantity, unit, unit_cost, margin_pct, line_total, sort_order")
        .eq("job_id", jobId)
        .order("sort_order");
      if (readErr) throw readErr;

      setSavedRows((read ?? []) as PricedRow[]);
    } catch (e) {
      console.error("Compute & Save failed:", e);
      const err = e as { message?: string };
      setError(err?.message ?? JSON.stringify(e));
    } finally {
      setSaving(false);
    }
  };

  const fields: Array<[string, number, (n: number) => void]> = [
    ["Height", height, setHeight],
    ["Depth", depth, setDepth],
    ["Width", width, setWidth],
    ["Uprights", uprights, setUprights],
    ["Returns", returns, setReturns],
    ["Width members", widthCount, setWidthCount],
    ["Linear to finish", linearToFinish, setLinearToFinish],
    ["Corners", cornerCount, setCornerCount],
  ];

  const grandTotal = savedRows
    ? savedRows.reduce((s, r) => s + (Number(r.line_total) || 0), 0)
    : 0;

  return (
    <div className="mx-auto max-w-3xl p-6 space-y-6">
      <h1 className="text-2xl font-semibold">Takeoff Sandbox — 2x2 Cabinet</h1>

      <Card>
        <CardHeader>
          <CardTitle>Estimate</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="space-y-1">
            <Label>Estimate (required)</Label>
            <Select value={selectedEstimateId} onValueChange={setSelectedEstimateId}>
              <SelectTrigger>
                <SelectValue placeholder="Pick an estimate…" />
              </SelectTrigger>
              <SelectContent>
                {estimates.map((e) => (
                  <SelectItem key={e.id} value={e.id}>
                    {e.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Inputs</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {jobType === "hdpe_composite" ? (
            <>
              <div className="space-y-1">
                <Label>Cabinetry product</Label>
                <Select value={selectedCabinetryId} onValueChange={setSelectedCabinetryId}>
                  <SelectTrigger>
                    <SelectValue placeholder="Pick a cabinetry product…" />
                  </SelectTrigger>
                  <SelectContent>
                    {cabCat.map((c) => (
                      <SelectItem key={c.id} value={c.id}>
                        {`${c.brand ?? ""} — ${c.product_name} ($${Number(c.price_per_lf)}/LF)`.replace(/^ — /, "")}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label>Total linear feet</Label>
                <Input
                  type="number"
                  value={totalLinearFeet}
                  onChange={(e) => setTotalLinearFeet(e.target.value)}
                />
              </div>
              <Button
                onClick={handleComputeAndSave}
                disabled={saving || !selectedEstimateId || !selectedCabinetryId}
              >
                {saving ? "Saving…" : "Compute & Save"}
              </Button>
              {error && <p className="text-sm text-destructive">{error}</p>}
            </>
          ) : (
            <></>
          )}
          {jobType !== "hdpe_composite" && (
          <>

          <div className="grid grid-cols-2 gap-4">
            {fields.map(([label, value, setter]) => (
              <div key={label} className="space-y-1">
                <Label>{label}</Label>
                <Input
                  type="number"
                  value={value}
                  onChange={(e) => setter(Number(e.target.value))}
                />
              </div>
            ))}
          </div>
          <div className="space-y-1">
            <Label>Kitchen finish</Label>
            <Select value={finish} onValueChange={(v) => setFinish(v as "stone" | "normal" | "large_format")}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="stone">Stone</SelectItem>
                <SelectItem value="normal">Normal tile</SelectItem>
                <SelectItem value="large_format">Large-format tile</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1">
            <Label>Backsplash</Label>
            <Select
              value={backsplashType}
              onValueChange={(v) => setBacksplashType(v as "none" | "A" | "B" | "C" | "D")}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">None</SelectItem>
                <SelectItem value="A">A — Granite</SelectItem>
                <SelectItem value="B">B — Full tile</SelectItem>
                <SelectItem value="C">C — Tile + accent behind grill</SelectItem>
                <SelectItem value="D">D — Stone wall + granite behind grill</SelectItem>
              </SelectContent>
            </Select>
          </div>
          {backsplashType !== "none" && (
            <div className="grid grid-cols-2 gap-4">
              {([
                ["Backsplash height", backsplashHeight, setBacksplashHeight],
                ["Total width", totalWidth, setTotalWidth],
                ["Grill width", grillWidth, setGrillWidth],
                ["Grill height", grillHeight, setGrillHeight],
                ["Ceiling height", ceilingHeight, setCeilingHeight],
              ] as Array<[string, number, (n: number) => void]>).map(([label, value, setter]) => (
                <div key={label} className="space-y-1">
                  <Label>{label}</Label>
                  <Input
                    type="number"
                    value={value}
                    onChange={(e) => setter(Number(e.target.value))}
                  />
                </div>
              ))}
            </div>
          )}
          <div className="space-y-1">
            <Label>Schluter strips (optional)</Label>
            <Input
              type="number"
              placeholder="blank = none"
              value={schluterSticks}
              onChange={(e) => setSchluterSticks(e.target.value)}
            />
          </div>
          <Button onClick={handleComputeAndSave} disabled={saving || !selectedEstimateId}>
            {saving ? "Saving…" : "Compute & Save"}
          </Button>
          {error && <p className="text-sm text-destructive">{error}</p>}
          </>
          )}
        </CardContent>
      </Card>

      {savedRows && (
        <Card>
          <CardHeader>
            <CardTitle>Priced line items</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            {savedRows.length === 0 ? (
              <p className="text-sm text-muted-foreground">No line items saved.</p>
            ) : (
              <>
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Description</TableHead>
                      <TableHead className="text-right">Qty</TableHead>
                      <TableHead>Unit</TableHead>
                      <TableHead className="text-right">Unit cost</TableHead>
                      <TableHead className="text-right">Margin</TableHead>
                      <TableHead className="text-right">Line total</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {savedRows.map((r, i) => (
                      <TableRow key={i}>
                        <TableCell>{r.description}</TableCell>
                        <TableCell className="text-right font-mono">{r.quantity}</TableCell>
                        <TableCell>{r.unit}</TableCell>
                        <TableCell className="text-right font-mono">
                          {fmtMoney(r.unit_cost)}
                        </TableCell>
                        <TableCell className="text-right font-mono">
                          {fmtPct(r.margin_pct)}
                        </TableCell>
                        <TableCell className="text-right font-mono">
                          {fmtMoney(r.line_total)}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
                <div className="flex justify-end text-base font-semibold">
                  Grand total: {fmtMoney(grandTotal)}
                </div>
              </>
            )}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
