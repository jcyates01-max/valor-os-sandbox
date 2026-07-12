// =============================================================================
// contract_test.ts — tripwire for the contract fee math (run like the others).
// Run with your TS test runner (e.g. `npx tsx contract_test.ts`).
// =============================================================================
import {
  computeContractFees,
  validateDraws,
  seedFiftyFifty,
  solveTotalFromMarkup,
  solveMarkupFromTotal,
  effectiveMarkupPct,
  round2,
  type DrawRow,
  type NegotiationBucket,
} from "./contract";

let pass = 0;
let fail = 0;
function eq(label: string, got: unknown, want: unknown): void {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  console.log(`${ok ? "PASS" : "FAIL"}  ${label}${ok ? "" : `\n       got  ${JSON.stringify(got)}\n       want ${JSON.stringify(want)}`}`);
  ok ? pass++ : fail++;
}
function throws(label: string, fn: () => unknown): void {
  let threw = false;
  try { fn(); } catch { threw = true; }
  console.log(`${threw ? "PASS" : "FAIL"}  ${label}${threw ? "" : "\n       expected a throw, got none"}`);
  threw ? pass++ : fail++;
}

// ----- C1: the template's own example shape — 9% overhead, 18% P&M ------------
// cost $100,000, grand total $127,000 (27% total markup):
//   overhead = 9% × 100,000 = 9,000
//   P&M      = 27,000 − 9,000 = 18,000  → 18%   (matches the Cost Plus doc)
const c1 = computeContractFees({ costAmount: 100000, grandTotal: 127000, overheadPct: 9 });
eq("C1 overhead amount", c1.overheadAmount, 9000);
eq("C1 profit (P&M) amount", c1.profitAmount, 18000);
eq("C1 profit pct", c1.profitPct, 18);
eq("C1 total markup pct", c1.totalMarkupPct, 27);
eq("C1 not negative", c1.profitIsNegative, false);

// ----- C2: THE INVARIANT on ugly numbers — three lines sum to total exactly ----
const c2cost = 43217.83;
const c2total = 55555.55;
const c2 = computeContractFees({ costAmount: c2cost, grandTotal: c2total, overheadPct: 9 });
// overhead = round2(43217.83 × 0.09) = round2(3889.6047) = 3889.60
eq("C2 overhead rounds to cents", c2.overheadAmount, 3889.6);
eq("C2 invariant: cost + overhead + profit === grandTotal",
  round2(c2cost + c2.overheadAmount + c2.profitAmount), c2total);

// ----- C3: negative profit computes (and flags) — never throws -----------------
// cost $10,000, total $10,500 → markup $500, overhead $900, profit −$400.
const c3 = computeContractFees({ costAmount: 10000, grandTotal: 10500, overheadPct: 9 });
eq("C3 negative profit amount", c3.profitAmount, -400);
eq("C3 negative flag set", c3.profitIsNegative, true);
eq("C3 invariant still holds", round2(10000 + c3.overheadAmount + c3.profitAmount), 10500);

// ----- C4: guards — bad cost / totals throw loudly ------------------------------
throws("C4 zero cost throws", () => computeContractFees({ costAmount: 0, grandTotal: 1000, overheadPct: 9 }));
throws("C4 negative cost throws", () => computeContractFees({ costAmount: -5, grandTotal: 1000, overheadPct: 9 }));
throws("C4 NaN total throws", () => computeContractFees({ costAmount: 1000, grandTotal: NaN, overheadPct: 9 }));
throws("C4 negative pct throws", () => computeContractFees({ costAmount: 1000, grandTotal: 1200, overheadPct: -1 }));

// ----- C5: overheadPct is configurable, not baked at 9 --------------------------
// Same job at a future 10% setting: overhead 10,000; P&M 17,000 → 17%.
const c5 = computeContractFees({ costAmount: 100000, grandTotal: 127000, overheadPct: 10 });
eq("C5 overhead at 10%", c5.overheadAmount, 10000);
eq("C5 profit at 10% overhead", c5.profitAmount, 17000);
eq("C5 profit pct at 10% overhead", c5.profitPct, 17);

// ----- C6: float-noise resistance (cents math) ----------------------------------
// 9% of $110.10 = $9.909 → $9.91; and 0.1+0.2-style inputs don't drift.
const c6 = computeContractFees({ costAmount: 110.1, grandTotal: 143.13, overheadPct: 9 });
eq("C6 overhead half-up to cents", c6.overheadAmount, 9.91);
eq("C6 invariant on cents", round2(110.1 + c6.overheadAmount + c6.profitAmount), 143.13);

// ----- C7: display pct rounding --------------------------------------------------
// cost 30,000, total 39,999 → markup 9,999 (33.33%), overhead 2,700,
// profit 7,299 → 24.33%.
const c7 = computeContractFees({ costAmount: 30000, grandTotal: 39999, overheadPct: 9 });
eq("C7 profit pct 2dp", c7.profitPct, 24.33);
eq("C7 markup pct 2dp", c7.totalMarkupPct, 33.33);

// ----- C8: draw validation — balanced 50/50 (the Maisano-shaped $47,480) ---------
const c8rows: DrawRow[] = [
  { label: "Deposit", amount: 23740 },
  { label: "Completion", amount: 23740 },
];
const c8 = validateDraws(c8rows, 47480);
eq("C8 draw sum", c8.drawSum, 47480);
eq("C8 difference", c8.difference, 0);
eq("C8 balanced", c8.isBalanced, true);
eq("C8 no empty rows", c8.emptyAmountCount, 0);

// ----- C9: draw validation — unbalanced + a not-yet-entered row ------------------
const c9rows: DrawRow[] = [
  { label: "Deposit at contract", amount: 20000 },
  { label: "Framing complete", amount: null },
  { label: "Project complete", amount: 20000 },
];
const c9 = validateDraws(c9rows, 47480);
eq("C9 sum ignores null", c9.drawSum, 40000);
eq("C9 under-allocated difference", c9.difference, 7480);
eq("C9 not balanced", c9.isBalanced, false);
eq("C9 empty rows counted", c9.emptyAmountCount, 1);
throws("C9 NaN grand total throws", () => validateDraws(c9rows, NaN));

// ----- C10: 50/50 seed — even split and odd-cent split both sum exactly ----------
const c10even = seedFiftyFifty(47480);
eq("C10 even deposit", c10even[0].amount, 23740);
eq("C10 even final", c10even[1].amount, 23740);
const c10odd = seedFiftyFifty(100.01);
eq("C10 odd deposit carries the cent", c10odd[0].amount, 50.01);
eq("C10 odd final", c10odd[1].amount, 50);
eq("C10 odd sums exactly",
  round2((c10odd[0].amount ?? 0) + (c10odd[1].amount ?? 0)), 100.01);
eq("C10 labels are the standing ODK terms", c10even.map((d) => d.label), [
  "Deposit at contract signing (50%)",
  "Final payment at construction completion (50%)",
]);
throws("C10 negative total throws", () => seedFiftyFifty(-1));

// ----- S1: Cost Plus direction — override % -> total (appliances locked) ---------
// Appliances priced $1,400 (locked). Non-appliance cost $9,000 at 25%:
//   total = 1,400 + 9,000 × 1.25 = 12,650
const bucket: NegotiationBucket = { appliancePriceTotal: 1400, nonApplianceCost: 9000 };
eq("S1 total from 25% override", solveTotalFromMarkup(bucket, 25), 12650);
eq("S1 total at 0% override", solveTotalFromMarkup(bucket, 0), 10400);

// ----- S2: Lump Sum direction — total -> override %, exact round trip ------------
eq("S2 markup from clean total", solveMarkupFromTotal(bucket, 12650), 25);
// Ugly negotiated price round-trips to the cent through full precision:
const s2m = solveMarkupFromTotal({ appliancePriceTotal: 6234.56, nonApplianceCost: 28901.23 }, 45000);
eq("S2 ugly target round-trips",
  solveTotalFromMarkup({ appliancePriceTotal: 6234.56, nonApplianceCost: 28901.23 }, s2m), 45000);

// ----- S3: effective markup ≠ override when appliances carry their own margin ----
// Whole-job cost $10,000 (incl. appliance cost $1,000); customer pays $12,650:
//   effective = 12,650 / 10,000 − 1 = 26.5%  (override was 25 — appliances lifted it)
eq("S3 effective markup", effectiveMarkupPct(10000, 12650), 26.5);

// ----- S4: the Maisano-shaped Lump Sum negotiation --------------------------------
// Cost $34,000 total ($4,000 appliances at cost, $30,000 else); appliances price
// out at $5,200 (locked). Josh types the final price $47,480:
const s4bucket: NegotiationBucket = { appliancePriceTotal: 5200, nonApplianceCost: 30000 };
const s4m = solveMarkupFromTotal(s4bucket, 47480);
eq("S4 solved override recovers the price", solveTotalFromMarkup(s4bucket, s4m), 47480);
eq("S4 effective markup display", effectiveMarkupPct(34000, 47480), 39.65);
eq("S4 override exceeds effective (locked bucket drags)", s4m > 39.65, true);

// ----- S5: no-appliance job degrades to plain markup -------------------------------
const s5 = { appliancePriceTotal: 0, nonApplianceCost: 20000 };
eq("S5 total is pure markup", solveTotalFromMarkup(s5, 30), 26000);
eq("S5 markup from total", solveMarkupFromTotal(s5, 26000), 30);

// ----- S6: guards ------------------------------------------------------------------
throws("S6 negative appliance bucket throws", () => solveTotalFromMarkup({ appliancePriceTotal: -1, nonApplianceCost: 100 }, 25));
throws("S6 zero non-appliance cost throws on inverse solve", () => solveMarkupFromTotal({ appliancePriceTotal: 500, nonApplianceCost: 0 }, 1000));
throws("S6 NaN override throws", () => solveTotalFromMarkup(bucket, NaN));
throws("S6 NaN target throws", () => solveMarkupFromTotal(bucket, NaN));
throws("S6 zero cost throws on effective markup", () => effectiveMarkupPct(0, 1000));
// Below-appliance-price target computes a deeply negative override (UI warns, math doesn't block):
eq("S6 negative override computes", solveMarkupFromTotal(bucket, 1000) < -100, true);

// ----- summary -------------------------------------------------------------------
console.log(`\n${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
