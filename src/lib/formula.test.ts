import { evaluateFormula } from "./formula";

let pass = 0, fail = 0;
function check(label: string, raw: string, opts: any, want: any) {
  const got = evaluateFormula(raw, opts);
  // compare on ok+value, or ok=false (error text not asserted exactly)
  let ok: boolean;
  if (want === "ERR") ok = got.ok === false;
  else ok = got.ok === true && (got as any).value === want;
  console.log(`${ok ? "PASS" : "FAIL"}  ${label}${ok ? "" : `  got ${JSON.stringify(got)} want ${JSON.stringify(want)}`}`);
  ok ? pass++ : fail++;
}

// blanks
check("empty -> null", "", {}, null);
check("spaces -> null", "   ", {}, null);
// bare numbers
check("bare int", "156", {}, 156);
check("bare decimal", "48.75", {}, 48.75);
check("leading dot", ".5", {}, 0.5);
check("trailing dot", "5.", {}, 5);
// addition/subtraction (the core takeoff use case)
check("add", "120 + 36", {}, 156);
check("add/sub chain", "120 + 36 - 18", {}, 138);
check("whitespace heavy", "  48.5  +  1.25 ", {}, 49.75);
// precedence + parens
check("precedence", "2 + 3 * 4", {}, 14);
check("parens", "(2 + 3) * 4", {}, 20);
check("mult", "10 * 3", {}, 30);
// division + precision
check("divide", "100 / 8", {}, 12.5);
check("sixteenth", "1/16", {}, 0.0625);
check("float noise cleaned", "0.1 + 0.2", {}, 0.3);
// unary
check("unary minus", "-5 + 10", {}, 5);
check("minus after op", "10 + -3", {}, 7);
check("unary plus tolerated", "12 ++ 3", {}, 15);
check("unary in parens", "(-5 + 10)", {}, 5);
// integer fields (counts)
check("integer round down", "10 / 3", { integer: true }, 3);
check("integer round up", "7 / 2", { integer: true }, 4);
check("integer plain", "3", { integer: true }, 3);
// min guard (physical quantities can't be negative)
check("negative blocked", "10 - 20", { min: 0 }, "ERR");
check("negative allowed without min", "10 - 20", {}, -10);
check("zero ok with min0", "20 - 20", { min: 0 }, 0);
// errors / safety
check("division by zero", "5 / 0", {}, "ERR");
check("dangling op", "12 +", {}, "ERR");
check("empty parens", "()", {}, "ERR");
check("bad number", "2..3", {}, "ERR");
check("letters rejected", "alert(1)", {}, "ERR");
check("semicolon rejected", "1;2", {}, "ERR");
check("caret rejected", "2 ^ 3", {}, "ERR");
check("mismatched paren", "(2 + 3", {}, "ERR");
check("lone operator", "*", {}, "ERR");
// decimals option
check("custom decimals", "100/3", { decimals: 2 }, 33.33);

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
