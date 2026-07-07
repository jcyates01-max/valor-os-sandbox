import { useEffect, useRef, useState } from "react";

export type AddressSuggestion = {
  formatted: string;
  address_line1: string;
  city: string;
  state: string;
  postal_code: string;
};

type Props = {
  id: string;
  value: string;
  onChange: (value: string) => void;
  onSelect: (s: AddressSuggestion) => void;
  className?: string;
};

export function AddressAutocomplete({ id, value, onChange, onSelect, className }: Props) {
  const [suggestions, setSuggestions] = useState<AddressSuggestion[]>([]);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const containerRef = useRef<HTMLDivElement>(null);
  const suppressRef = useRef(false);

  useEffect(() => {
    if (suppressRef.current) {
      suppressRef.current = false;
      return;
    }
    const text = value.trim();
    if (text.length < 3) {
      setSuggestions([]);
      setOpen(false);
      return;
    }
    const t = setTimeout(async () => {
      try {
        const response = await fetch(
          `/api/address-autocomplete?text=${encodeURIComponent(text)}`,
        );
        if (!response.ok) throw new Error("Address autocomplete unavailable");
        const body = await response.json();
        const results = Array.isArray(body) ? (body as AddressSuggestion[]) : [];
        setSuggestions(results);
        setOpen(results.length > 0);
        setActive(-1);
      } catch {
        setSuggestions([]);
        setOpen(false);
      }
    }, 300);
    return () => clearTimeout(t);
  }, [value]);


  useEffect(() => {
    function onDoc(e: MouseEvent) {
      if (!containerRef.current) return;
      if (!containerRef.current.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, []);

  function pick(s: AddressSuggestion) {
    suppressRef.current = true;
    onSelect(s);
    setOpen(false);
    setSuggestions([]);
  }

  return (
    <div ref={containerRef} className="relative">
      <input
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onFocus={() => suggestions.length > 0 && setOpen(true)}
        onKeyDown={(e) => {
          if (!open || suggestions.length === 0) return;
          if (e.key === "ArrowDown") {
            e.preventDefault();
            setActive((i) => (i + 1) % suggestions.length);
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            setActive((i) => (i <= 0 ? suggestions.length - 1 : i - 1));
          } else if (e.key === "Enter" && active >= 0) {
            e.preventDefault();
            pick(suggestions[active]);
          } else if (e.key === "Escape") {
            setOpen(false);
          }
        }}
        autoComplete="off"
        className={className}
      />
      {open && suggestions.length > 0 && (
        <ul className="absolute z-50 mt-1 max-h-64 w-full overflow-auto rounded-md border border-border bg-popover text-popover-foreground shadow-md">
          {suggestions.map((s, i) => (
            <li key={`${s.formatted}-${i}`}>
              <button
                type="button"
                onMouseDown={(e) => {
                  e.preventDefault();
                  pick(s);
                }}
                onMouseEnter={() => setActive(i)}
                className={`block w-full cursor-pointer px-3 py-2 text-left text-sm ${
                  i === active ? "bg-accent text-accent-foreground" : ""
                }`}
              >
                {s.formatted}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
