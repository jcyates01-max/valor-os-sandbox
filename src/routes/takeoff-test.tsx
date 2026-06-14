import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { calculateTakeoff, STONE_CORNER_COVERAGE_SF } from "@/lib/takeoff";
import { priceLineItems, priceStone, priceTile, type PricedLine } from "@/lib/pricing";
import { supabase } from "@/integrations/supabase/client";
import { AuthGate } from "@/components/AuthGate";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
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
];

function fmtMoney(n: number | null | undefined) {
  if (n == null) return "—";
  return `$${n.toFixed(2)}`;
}
function fmtPct(n: number | null | undefined) {
  if (n == null) return "—";
  return `${Math.round(n * 100)}%`;
}

function TakeoffTestPage() {
  const [estimates, setEstimates] = useState<EstimateRef[]>([]);
  const [selectedEstimateId, setSelectedEstimateId] = useState<string>("");

  const [height, setHeight] = useState(36);
  const [depth, setDepth] = useState(24);
  const [width, setWidth] = useState(72);
  const [uprights, setUprights] = useState(4);
  const [returns, setReturns] = useState(3);
  const [widthCount, setWidthCount] = useState(2);
  const [linearToFinish, setLinearToFinish] = useState(120);
  const [cornerCount, setCornerCount] = useState(2);
  const [stoneChecked, setStoneChecked] = useState(true);
  const [tileFinish, setTileFinish] = useState<"none" | "normal" | "large_format">("none");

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

  const handleComputeAndSave = async () => {
    setError(null);
    if (!selectedEstimateId) {
      setError("Please pick an estimate.");
      return;
    }
    setSaving(true);
    setSavedRows(null);
    try {
      const input = {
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
          stone: stoneChecked,
          normalTile: tileFinish === "normal",
          largeFormatTile: tileFinish === "large_format",
        },
      };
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
      const allLines = [...priced.lines, ...stoneLines, ...tileLines];



      const selectedEstimate = estimates.find((e) => e.id === selectedEstimateId);
      const takeoffName = selectedEstimate?.name ?? "Takeoff";

      const { data: job, error: jobErr } = await supabase
        .from("jobs")
        .insert({
          estimate_id: selectedEstimateId,
          version_number: 1,
          takeoff_name: takeoffName,
          finish_stone: stoneChecked,
          finish_normal_tile: tileFinish === "normal",
          finish_large_format_tile: tileFinish === "large_format",
        })
        .select()
        .single();
      if (jobErr) throw jobErr;
      if (!job) throw new Error("Job insert returned no row.");

      const rows = allLines.map((line) => ({
        job_id: job.id,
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
        .eq("job_id", job.id)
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
          <div className="flex items-center gap-2">
            <Checkbox
              id="stone"
              checked={stoneChecked}
              onCheckedChange={(c) => setStoneChecked(c === true)}
            />
            <Label htmlFor="stone">Stone finish</Label>
          </div>
          <div className="space-y-1">
            <Label>Kitchen finish tile</Label>
            <Select value={tileFinish} onValueChange={(v) => setTileFinish(v as "none" | "normal" | "large_format")}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">None</SelectItem>
                <SelectItem value="normal">Normal tile</SelectItem>
                <SelectItem value="large_format">Large-format tile</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <Button onClick={handleComputeAndSave} disabled={saving || !selectedEstimateId}>
            {saving ? "Saving…" : "Compute & Save"}
          </Button>
          {error && <p className="text-sm text-destructive">{error}</p>}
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
