import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { calculateTakeoff } from "@/lib/takeoff";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

export const Route = createFileRoute("/takeoff-test")({
  component: TakeoffTestPage,
});

type Result = ReturnType<typeof calculateTakeoff>;

function TakeoffTestPage() {
  const [height, setHeight] = useState(36);
  const [depth, setDepth] = useState(24);
  const [width, setWidth] = useState(72);
  const [uprights, setUprights] = useState(4);
  const [returns, setReturns] = useState(3);
  const [widthCount, setWidthCount] = useState(2);
  const [linearToFinish, setLinearToFinish] = useState(120);
  const [cornerCount, setCornerCount] = useState(2);
  const [stoneChecked, setStoneChecked] = useState(true);
  const [result, setResult] = useState<Result | null>(null);

  const handleCalculate = () => {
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
    setResult(calculateTakeoff(input));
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
          <Button onClick={handleCalculate}>Calculate</Button>
        </CardContent>
      </Card>

      {result && (
        <Card>
          <CardHeader>
            <CardTitle>Result</CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="space-y-2 text-sm">
              <li className="flex justify-between border-b pb-1">
                <span>Aluminum 2x2 sticks</span>
                <span className="font-mono">{result.aluminum2x2Sticks}</span>
              </li>
              <li className="flex justify-between border-b pb-1">
                <span>Aluminum 2x3 sticks</span>
                <span className="font-mono">{result.aluminum2x3Sticks}</span>
              </li>
              <li className="flex justify-between border-b pb-1">
                <span>Durock sheets</span>
                <span className="font-mono">{result.durockSheets}</span>
              </li>
              {result.stoneFlatsSf !== undefined && (
                <li className="flex justify-between border-b pb-1">
                  <span>Stone flats (SF)</span>
                  <span className="font-mono">{result.stoneFlatsSf}</span>
                </li>
              )}
              {result.stoneCorners !== undefined && (
                <li className="flex justify-between border-b pb-1">
                  <span>Stone corners</span>
                  <span className="font-mono">{result.stoneCorners}</span>
                </li>
              )}
            </ul>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
