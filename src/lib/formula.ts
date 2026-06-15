// =============================================================================
// formula.ts — safe arithmetic evaluator for number inputs (takeoff cells).
// Lets a user type e.g. "120 + 36 - 18" into a number field; on blur it
// evaluates to a number. Pure, DEPENDENCY-FREE, NO eval / Function.
// Supports: + - * / ( ), decimals, and unary minus/plus.
// =============================================================================

export type FormulaResult =
  | { ok: true; value: number | null }   // value === null means a blank field
  | { ok: false; error: string };

export interface FormulaOptions {
  integer?: boolean;   // round to a whole number (count fields: uprights, corners…)
  min?: number;        // reject results below this (use 0 for physical quantities)
  decimals?: number;   // decimal places for non-integer results (default 4)
}

const ALLOWED = /^[0-9.\s+\-*/()]*$/;

export function evaluateFormula(raw: string, opts: FormulaOptions = {}): FormulaResult {
  const { integer = false, min, decimals = 4 } = opts;
  const text = (raw ?? "").trim();
  if (text === "") return { ok: true, value: null };           // blank = not provided
  if (!ALLOWED.test(text)) {
    return { ok: false, error: "Only numbers and + − × ÷ ( ) are allowed" };
  }
  let value: number;
  try {
    value = evalRpn(toRpn(tokenize(text)));
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
  if (!Number.isFinite(value)) return { ok: false, error: "That doesn't evaluate to a number" };

  let out = integer ? Math.round(value) : roundTo(value, decimals);
  if (out === 0) out = 0;                                       // normalize -0
  if (typeof min === "number" && out < min) {
    return { ok: false, error: min === 0 ? "Value can't be negative" : `Value can't be below ${min}` };
  }
  return { ok: true, value: out };
}

type Token =
  | { t: "num"; v: number }
  | { t: "op"; v: "+" | "-" | "*" | "/" }
  | { t: "lp" }
  | { t: "rp" }
  | { t: "u-" };

function tokenize(s: string): Token[] {
  const out: Token[] = [];
  const isDigit = (c: string) => c >= "0" && c <= "9";
  const prevIsValue = () => {
    const p = out[out.length - 1];
    return !!p && (p.t === "num" || p.t === "rp");
  };
  let i = 0;
  while (i < s.length) {
    const c = s[i];
    if (c === " " || c === "\t" || c === "\n") { i++; continue; }
    if (isDigit(c) || c === ".") {
      let j = i, dots = 0;
      while (j < s.length && (isDigit(s[j]) || s[j] === ".")) { if (s[j] === ".") dots++; j++; }
      const numStr = s.slice(i, j);
      if (dots > 1 || numStr === ".") throw new Error("Check the number format");
      out.push({ t: "num", v: parseFloat(numStr) });
      i = j; continue;
    }
    if (c === "(") { out.push({ t: "lp" }); i++; continue; }
    if (c === ")") { out.push({ t: "rp" }); i++; continue; }
    if (c === "+" || c === "-" || c === "*" || c === "/") {
      if (!prevIsValue()) {                 // unary position
        if (c === "-") out.push({ t: "u-" });
        // unary '+' is a no-op; '*' or '/' here are malformed
        else if (c === "*" || c === "/") throw new Error("Check the expression");
        i++; continue;
      }
      out.push({ t: "op", v: c as "+" | "-" | "*" | "/" });
      i++; continue;
    }
    throw new Error("Unexpected character");
  }
  return out;
}

const PREC: Record<string, number> = { "+": 1, "-": 1, "*": 2, "/": 2 };

function toRpn(tokens: Token[]): Token[] {
  const out: Token[] = [];
  const stack: Token[] = [];
  for (const tk of tokens) {
    if (tk.t === "num") out.push(tk);
    else if (tk.t === "u-") stack.push(tk);
    else if (tk.t === "op") {
      while (stack.length) {
        const top = stack[stack.length - 1];
        if (top.t === "u-") { out.push(stack.pop()!); continue; }
        if (top.t === "op" && PREC[top.v] >= PREC[tk.v]) { out.push(stack.pop()!); continue; }
        break;
      }
      stack.push(tk);
    } else if (tk.t === "lp") stack.push(tk);
    else { // rp
      let found = false;
      while (stack.length) {
        const top = stack.pop()!;
        if (top.t === "lp") { found = true; break; }
        out.push(top);
      }
      if (!found) throw new Error("Mismatched parentheses");
    }
  }
  while (stack.length) {
    const top = stack.pop()!;
    if (top.t === "lp") throw new Error("Mismatched parentheses");
    out.push(top);
  }
  return out;
}

function evalRpn(rpn: Token[]): number {
  const st: number[] = [];
  for (const tk of rpn) {
    if (tk.t === "num") st.push(tk.v);
    else if (tk.t === "u-") {
      if (st.length < 1) throw new Error("Incomplete expression");
      st.push(-st.pop()!);
    } else if (tk.t === "op") {
      if (st.length < 2) throw new Error("Incomplete expression");
      const b = st.pop()!, a = st.pop()!;
      let r: number;
      switch (tk.v) {
        case "+": r = a + b; break;
        case "-": r = a - b; break;
        case "*": r = a * b; break;
        default:
          if (b === 0) throw new Error("Division by zero");
          r = a / b; break;
      }
      st.push(r);
    }
  }
  if (st.length !== 1) throw new Error("Incomplete expression");
  return st[0];
}

function roundTo(n: number, dp: number): number {
  const f = Math.pow(10, dp);
  return Math.round((n + Number.EPSILON) * f) / f;
}
