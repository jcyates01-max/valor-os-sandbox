import { useEffect, useRef, useState } from "react";
import { evaluateFormula, type FormulaOptions } from "@/lib/formula";

export interface FormulaNumberInputProps {
  label?: string;
  value: number | null;
  /** When percent=true, parent value is a percent number (e.g. 10 means 10%). */
  opts?: FormulaOptions;
  suffix?: string;
  placeholder?: string;
  ariaLabel?: string;
  onCommit: (v: number | null) => void;
}

/**
 * FormulaNumberInput — text input that accepts arithmetic expressions
 * (e.g. "120 + 36 - 18") and evaluates safely on blur / Enter via
 * evaluateFormula. Keeps the raw expression in component state for the
 * session so refocusing shows what the user typed.
 */
export function FormulaNumberInput({
  label,
  value,
  opts,
  suffix,
  placeholder,
  ariaLabel,
  onCommit,
}: FormulaNumberInputProps) {
  const [text, setText] = useState<string>(value == null ? "" : String(value));
  const [error, setError] = useState<string | null>(null);
  const [focused, setFocused] = useState(false);
  const lastCommittedValue = useRef<number | null>(value);

  // Sync text from parent only when value changed externally (not from our own commit)
  // and the field is not focused.
  useEffect(() => {
    if (focused) return;
    if (value === lastCommittedValue.current) return;
    lastCommittedValue.current = value;
    setText(value == null ? "" : String(value));
    setError(null);
  }, [value, focused]);

  const commit = () => {
    const result = evaluateFormula(text, opts);
    if (result.ok) {
      setError(null);
      const v = result.value;
      lastCommittedValue.current = v;
      setText(v == null ? "" : String(v));
      onCommit(v);
    } else {
      setError(result.error);
    }
  };

  const errored = error != null;
  const showEq =
    !focused &&
    !errored &&
    !suffix &&
    text.trim() !== "" &&
    /[+\-*/()]/.test(text);

  return (
    <div className="flex flex-col gap-1.5">
      {label && (
        <label className="font-sans font-semibold uppercase tracking-[0.5px] text-[12px] text-[#5a6060]">
          {label}
        </label>
      )}
      <div className="relative">
        <input
          type="text"
          inputMode="decimal"
          autoComplete="off"
          spellCheck={false}
          value={text}
          placeholder={placeholder}
          aria-label={ariaLabel ?? label}
          aria-invalid={errored || undefined}
          onChange={(e) => {
            setText(e.target.value);
            if (error) setError(null);
          }}
          onFocus={() => setFocused(true)}
          onBlur={() => {
            setFocused(false);
            commit();
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              (e.currentTarget as HTMLInputElement).blur();
            }
          }}
          className={
            "h-9 w-full rounded-[4px] border bg-white px-3 text-[14px] tabular-nums " +
            (suffix ? "pr-7 " : showEq ? "pr-7 " : "") +
            (errored
              ? "border-[#d64545] focus-visible:border-[#d64545]"
              : "border-[var(--brand-border)]")
          }
          style={
            errored
              ? { boxShadow: "0 0 0 3px rgba(214,69,69,0.18)" }
              : undefined
          }
        />
        {suffix && (
          <span
            aria-hidden
            className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-[13px] text-[var(--brand-muted)]"
          >
            {suffix}
          </span>
        )}
        {showEq && (
          <span
            aria-hidden
            title="Type math here"
            className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-[12px] text-[var(--brand-muted)]/60 font-mono"
          >
            =
          </span>
        )}
      </div>
      {errored && (
        <p className="text-[12px] text-[#d64545]">{error}</p>
      )}
    </div>
  );
}
