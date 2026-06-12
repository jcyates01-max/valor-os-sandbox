import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { calculateTakeoff } from "@/lib/takeoff";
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
type LineItemRow = {
  section: string | null;
  description: string | null;
  quantity: number | null;
  unit: string | null;
  sort_order: number | null;
};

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

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedRows, setSavedRows] = useState<LineItemRow[] | null>(null);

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
        finishes: { stone: stoneChecked },
      };
      const result = calculateTakeoff(input);

      const selectedEstimate = estimates.find((e) => e.id === selectedEstimateId);
      const takeoffName = selectedEstimate?.name ?? "Takeoff";

      const { data: job, error: jobErr } = await supabase
        .from("jobs")
        .insert({
          estimate_id: selectedEstimateId,
          version_number: 1,
          takeoff_name: takeoffName,
          finish_stone: stoneChecked,
        })
        .select()
        .single();
      if (jobErr) throw jobErr;
      if (!job) throw new Error("Job insert returned no row.");

      const rows: Array<{
        job_id: string;
        line_source: string;
        section: string;
        sort_order: number;
        description: string;
        quantity: number;
        unit: string;
      }> = [];
      let order = 1;
      const push = (description: string, quantity: number | undefined, unit: string) => {
        if (quantity === undefined) return;
        rows.push({
          job_id: job.id,
          line_source: "computed",
          section: "materials",
          sort_order: order++,
          description,
          quantity,
          unit,
        });
      };
      push("Aluminum 2x2 sticks", result.aluminum2x2Sticks, "stick");
      push("Aluminum 2x3 sticks", result.aluminum2x3Sticks, "stick");
      push("Durock sheets", result.durockSheets, "sheet");
      push("Stone flats", result.stoneFlatsSf, "sf");
      push("Stone corners", result.stoneCorners, "count");

      const { error: liErr } = await supabase.from("line_items").insert(rows);
      if (liErr) throw liErr;

      const { data: read, error: readErr } = await supabase
        .from("line_items")
        .select("section, description, quantity, unit, sort_order")
        .eq("job_id", job.id)
        .order("sort_order");
      if (readErr) throw readErr;

      setSavedRows((read ?? []) as LineItemRow[]);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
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

  return (
    <div className="mx-auto max-w-2xl p-6 space-y-6">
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
          <Button onClick={handleComputeAndSave} disabled={saving || !selectedEstimateId}>
            {saving ? "Saving…" : "Compute & Save"}
          </Button>
          {error && <p className="text-sm text-destructive">{error}</p>}
        </CardContent>
      </Card>

      {savedRows && (
        <Card>
          <CardHeader>
            <CardTitle>Saved line items</CardTitle>
          </CardHeader>
          <CardContent>
            {savedRows.length === 0 ? (
              <p className="text-sm text-muted-foreground">No line items saved.</p>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Description</TableHead>
                    <TableHead className="text-right">Quantity</TableHead>
                    <TableHead>Unit</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {savedRows.map((r, i) => (
                    <TableRow key={i}>
                      <TableCell>{r.description}</TableCell>
                      <TableCell className="text-right font-mono">{r.quantity}</TableCell>
                      <TableCell>{r.unit}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
