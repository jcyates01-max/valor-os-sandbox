import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState, type FormEvent } from "react";
import { ArrowLeft, Plus } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { AuthGate } from "@/components/AuthGate";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "sonner";
import { deriveCustomerPipelineStage } from "@/lib/customer-stage";
import { StagePill } from "@/components/valor/StagePill";
import { ActionButton, ActionLink } from "@/components/valor/ActionButton";

export const Route = createFileRoute("/customers/$customerId/notes")({
  head: () => ({ meta: [{ title: "Notes & Activity — Valor Estimator" }] }),
  component: () => (
    <AuthGate>
      <NotesPage />
    </AuthGate>
  ),
});

type Customer = {
  id: string;
  full_name: string | null;
  estimates: { status: string | null }[] | null;
};
type Interaction = {
  id: string;
  body: string | null;
  kind: string | null;
  occurred_at: string | null;
};

const KIND_OPTIONS = [
  { value: "phone", label: "Phone" },
  { value: "site_visit", label: "Site visit" },
  { value: "text", label: "Text" },
  { value: "other", label: "Other" },
];

function todayISO() {
  return new Date().toISOString().slice(0, 10);
}

function NotesPage() {
  const { customerId } = Route.useParams();
  const [customer, setCustomer] = useState<Customer | null>(null);
  const [notes, setNotes] = useState<Interaction[]>([]);
  const [loading, setLoading] = useState(true);

  const [body, setBody] = useState("");
  const [kind, setKind] = useState<string>("");
  const [occurredAt, setOccurredAt] = useState<string>(todayISO());
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      const [c, i] = await Promise.all([
        supabase
          .from("customers")
          .select("id, full_name, estimates(status)")
          .eq("id", customerId)
          .maybeSingle(),
        supabase
          .from("interactions")
          .select("id, body, kind, occurred_at")
          .eq("customer_id", customerId)
          .order("occurred_at", { ascending: false }),
      ]);
      if (cancelled) return;
      if (c.error) toast.error(c.error.message);
      else setCustomer(c.data as Customer | null);
      if (i.error) toast.error(i.error.message);
      else setNotes((i.data ?? []) as Interaction[]);
      setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [customerId]);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (!body.trim()) {
      toast.error("Note body is required.");
      return;
    }
    setSaving(true);
    try {
      const payload: Record<string, unknown> = {
        customer_id: customerId,
        body: body.trim(),
      };
      if (kind) payload.kind = kind;
      if (occurredAt) payload.occurred_at = occurredAt;

      const { data, error } = await supabase
        .from("interactions")
        .insert(payload)
        .select("id, body, kind, occurred_at")
        .single();
      if (error) throw error;
      setNotes((prev) => [data as Interaction, ...prev]);
      setBody("");
      setKind("");
      setOccurredAt(todayISO());
      toast.success("Note added");
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.error("Failed to add note", err);
      toast.error(`Failed to add note: ${msg}`);
    } finally {
      setSaving(false);
    }
  }

  return (
    <main className="mx-auto max-w-2xl px-6 py-8">
      <div className="mb-4">
        <ActionLink
          to="/customers/$customerId"
          params={{ customerId }}
          variant="secondary"
        >
          <ArrowLeft className="h-4 w-4" strokeWidth={3} />
          Back to overview
        </ActionLink>
      </div>
      <h2
        className="mt-6 mb-4 flex items-center justify-center gap-3 text-center font-display text-2xl font-bold"
        style={{ color: "#111111", fontWeight: 700 }}
      >
        <span>Notes & Activity — {customer?.full_name ?? "Customer"}</span>
        <StagePill label={deriveCustomerPipelineStage(customer?.estimates ?? null)} />
      </h2>
      <hr className="mb-6 border-0 border-t border-border" />

      <section className="mb-6 space-y-4 rounded-md border border-border bg-card p-5">
        <h2 className="font-display text-sm font-bold uppercase tracking-wide text-muted-foreground">
          Add a note
        </h2>
        <form onSubmit={onSubmit} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="body">Note</Label>
            <Textarea
              id="body"
              required
              rows={4}
              value={body}
              onChange={(e) => setBody(e.target.value)}
              placeholder="What happened?"
            />
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="kind">Kind (optional)</Label>
              <Select value={kind} onValueChange={setKind}>
                <SelectTrigger id="kind">
                  <SelectValue placeholder="Select…" />
                </SelectTrigger>
                <SelectContent>
                  {KIND_OPTIONS.map((o) => (
                    <SelectItem key={o.value} value={o.value}>
                      {o.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="occurred_at">Date</Label>
              <Input
                id="occurred_at"
                type="date"
                value={occurredAt}
                onChange={(e) => setOccurredAt(e.target.value)}
              />
            </div>
          </div>
          <ActionButton type="submit" variant="primary" disabled={saving}>
            <Plus className="h-4 w-4" />
            {saving ? "Saving…" : "Add Note"}
          </ActionButton>
        </form>
      </section>

      <section className="space-y-3">
        <h2 className="font-display text-sm font-bold uppercase tracking-wide text-muted-foreground">
          Notes
        </h2>
        {loading ? (
          <p className="text-sm text-muted-foreground">Loading…</p>
        ) : notes.length === 0 ? (
          <p className="rounded-md border border-dashed border-border p-6 text-center text-sm text-muted-foreground">
            No notes yet — add the first one.
          </p>
        ) : (
          <ul className="space-y-3">
            {notes.map((n) => {
              const label = KIND_OPTIONS.find((o) => o.value === n.kind)?.label ?? n.kind;
              const date = n.occurred_at
                ? new Date(n.occurred_at).toLocaleDateString()
                : null;
              return (
                <li
                  key={n.id}
                  className="rounded-md border border-border bg-card p-4"
                >
                  <div className="mb-2 flex items-center gap-2 text-xs text-muted-foreground">
                    {date && <span>{date}</span>}
                    {date && label && <span>•</span>}
                    {label && (
                      <span className="rounded-sm bg-muted px-1.5 py-0.5 font-medium uppercase tracking-wide">
                        {label}
                      </span>
                    )}
                  </div>
                  <p className="whitespace-pre-line text-sm text-foreground">{n.body}</p>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <div className="mt-8">
        <Link
          to="/customers/$customerId"
          params={{ customerId }}
          className="text-sm text-primary hover:underline"
        >
          ← Back to {customer?.full_name ?? "customer"}
        </Link>
      </div>
    </main>
  );
}
