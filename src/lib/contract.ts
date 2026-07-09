// =============================================================================
// contract.ts — Valor contract fee math (FROZEN module)
// -----------------------------------------------------------------------------
// Pure, deterministic, dependency-free. Computes the fee lines that print on
// the Cost Plus and Cost Plus + Management contracts, and validates the draw
// schedule. Treat this file the same way as takeoff.ts / pricing.ts: it does
// the math, it is unit-tested (contract_test.ts), and no AI tool edits it
// after it is vendored. It imports NOTHING and is imported by the app layer.
//
// ⚠️ UNIT CONVENTION — DIFFERENT FROM pricing.ts ⚠️
// pricing.ts uses decimal fractions (0.30 = 30%). THIS module uses
// WHOLE-NUMBER PERCENTS (9 = 9%), matching the DB columns that feed it
// (business_settings.overhead_pct, contracts.overhead_pct, contracts.profit_pct).
// Never pass a pricing.ts-style fraction into this module.
//
// THE INVARIANT (the legally important property):
//   costAmount + overheadAmount + profitAmount === grandTotal   (exactly)
// Overhead is rounded to cents first; profit is computed as the exact
// remainder — so the three numbers printed on a contract always sum to the
// grand total to the penny. All money math is done in integer cents to avoid
// floating-point drift.
//
// SNAPSHOT RULE (schema): overheadPct is passed IN by the app from the
// contract row's own snapshot (which was copied from business_settings at
// creation). This module never knows about "current" rates — changing the
// business setting can never affect the math of an existing contract.
// =============================================================================

// ----- Types -----------------------------------------------------------------

/** Inputs for the Cost Plus / Cost Plus + Management fee lines.
 *  All amounts in dollars; overheadPct is a whole-number percent (9 = 9%). */
export interface ContractFeeInput {
  costAmount: number;   // estimated true (pre-markup) cost — must be > 0
  grandTotal: number;   // the estimate's grand total (cost + all markup)
  overheadPct: number;  // snapshot from the contract row (NOT business_settings)
}

export interface ContractFees {
  overheadAmount: number;   // round2(costAmount × overheadPct / 100)
  profitAmount: number;     // (grandTotal − costAmount) − overheadAmount  [exact remainder]
  profitPct: number;        // profitAmount / costAmount × 100, rounded to 2dp — display only
  totalMarkupPct: number;   // (grandTotal − costAmount) / costAmount × 100, rounded to 2dp — display only
  profitIsNegative: boolean; // convenience flag: the UI should warn, never block
}

/** One draw row (mirrors contract_draws). amount null = not yet entered. */
export interface DrawRow {
  label: string;
  amount: number | null;
}

export interface DrawValidation {
  drawSum: number;          // sum of entered amounts (null treated as 0)
  difference: number;       // grandTotal − drawSum (positive = under-allocated)
  isBalanced: boolean;      // difference is exactly $0.00
  emptyAmountCount: number; // rows with null/undefined amount — UI should flag
}

// ----- Cents helpers (internal) ----------------------------------------------
// Money in integer cents; Math.round is safe here because inputs are already
// dollar figures with at most 2dp plus tiny float noise (e.g. 0.1 + 0.2).

function toCents(dollars: number): number {
  return Math.round(dollars * 100);
}

function fromCents(cents: number): number {
  return cents / 100;
}

/** Round to 2 decimals (display percentages). Half away from zero. */
export function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

// ----- Fee computation --------------------------------------------------------

/**
 * Compute the Cost Plus fee lines. On a plain Cost Plus contract profitAmount
 * is the "Profit & Management" fee; on Cost Plus + Management it is the
 * "Profit" fee (management is a separate hourly rate, agreed per contract —
 * not computed here because it is not derived from cost).
 *
 * Throws on non-positive or non-finite costAmount: a cost-plus contract
 * without a positive cost is a data error the app must surface, not paper over.
 */
export function computeContractFees(input: ContractFeeInput): ContractFees {
  const { costAmount, grandTotal, overheadPct } = input;

  if (!Number.isFinite(costAmount) || costAmount <= 0) {
    throw new Error(`contract fees: costAmount must be a positive number (got ${costAmount})`);
  }
  if (!Number.isFinite(grandTotal)) {
    throw new Error(`contract fees: grandTotal must be a finite number (got ${grandTotal})`);
  }
  if (!Number.isFinite(overheadPct) || overheadPct < 0) {
    throw new Error(`contract fees: overheadPct must be a non-negative percent (got ${overheadPct})`);
  }

  const costCents = toCents(costAmount);
  const totalCents = toCents(grandTotal);

  // Overhead rounds to cents FIRST; profit is the exact remainder so the
  // invariant cost + overhead + profit === grandTotal holds to the penny.
  const overheadCents = Math.round((costCents * overheadPct) / 100);
  const markupCents = totalCents - costCents;
  const profitCents = markupCents - overheadCents;

  return {
    overheadAmount: fromCents(overheadCents),
    profitAmount: fromCents(profitCents),
    profitPct: round2((profitCents / costCents) * 100),
    totalMarkupPct: round2((markupCents / costCents) * 100),
    profitIsNegative: profitCents < 0,
  };
}

// ----- Draw schedule ------------------------------------------------------------

/**
 * Validate a free-form draw schedule against the contract's grand total.
 * Rows with a null amount count as $0 and are reported in emptyAmountCount.
 * Balanced means the draws sum to the grand total EXACTLY (to the cent) —
 * the UI warns on imbalance; it never blocks (owner may have a reason).
 */
export function validateDraws(draws: DrawRow[], grandTotal: number): DrawValidation {
  if (!Number.isFinite(grandTotal)) {
    throw new Error(`draw validation: grandTotal must be a finite number (got ${grandTotal})`);
  }

  let sumCents = 0;
  let empty = 0;
  for (const d of draws) {
    if (d.amount === null || d.amount === undefined) {
      empty++;
    } else {
      sumCents += toCents(d.amount);
    }
  }

  const diffCents = toCents(grandTotal) - sumCents;
  return {
    drawSum: fromCents(sumCents),
    difference: fromCents(diffCents),
    isBalanced: diffCents === 0,
    emptyAmountCount: empty,
  };
}

/**
 * Seed the ODK default draw schedule: 50% deposit / 50% at completion.
 * Penny-safe on odd cents — the DEPOSIT gets the extra cent, so the two rows
 * always sum to grandTotal exactly. Labels match the owner's standing terms
 * ("50% Deposit / 50% Construction Completion").
 */
export function seedFiftyFifty(grandTotal: number): DrawRow[] {
  if (!Number.isFinite(grandTotal) || grandTotal < 0) {
    throw new Error(`draw seed: grandTotal must be a non-negative number (got ${grandTotal})`);
  }
  const totalCents = toCents(grandTotal);
  const finalCents = Math.floor(totalCents / 2);
  const depositCents = totalCents - finalCents; // deposit carries the odd cent

  return [
    { label: "Deposit at contract signing (50%)", amount: fromCents(depositCents) },
    { label: "Final payment at construction completion (50%)", amount: fromCents(finalCents) },
  ];
}
