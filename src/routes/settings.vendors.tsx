import { createFileRoute } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Check, Copy, Link2, Pencil, Plus, RefreshCw, Star, X } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { ActionButton } from "@/components/valor/ActionButton";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";

export const Route = createFileRoute("/settings/vendors")({
  head: () => ({
    meta: [
      { title: "Vendor Settings — Valor Estimator" },
      {
        name: "description",
        content:
          "Manage vendor contacts and their read-only portal links for Valor Construction.",
      },
      { property: "og:title", content: "Vendor Settings — Valor Estimator" },
      {
        property: "og:description",
        content: "Manage vendor contacts and their read-only portal links.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: VendorSettings,
});

type Vendor = {
  id: string;
  name: string | null;
  email: string | null;
  trade: string;
  is_favorite: boolean | null;
};

type VendorLink = {
  id: string;
  vendor_id: string;
  token: string;
  created_at: string | null;
  expires_at: string | null;
  revoked_at: string | null;
  last_viewed_at: string | null;
  view_count: number | null;
};

const TRADE_ORDER = ["granite", "hdpe", "plumbing", "electric", "gas"] as const;

const TRADE_LABELS: Record<string, string> = {
  granite: "Granite",
  hdpe: "HDPE Cabinetry",
  plumbing: "Plumbing",
  electric: "Electric",
  gas: "Gas",
};

function fmtDate(iso: string | null): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

function relative(iso: string | null): string {
  if (!iso) return "Never";
  const then = new Date(iso).getTime();
  const diff = Date.now() - then;
  const mins = Math.round(diff / 60000);
  if (mins < 1) return "Just now";
  if (mins < 60) return `${mins} minute${mins === 1 ? "" : "s"} ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours} hour${hours === 1 ? "" : "s"} ago`;
  const days = Math.round(hours / 24);
  if (days < 30) return `${days} day${days === 1 ? "" : "s"} ago`;
  const months = Math.round(days / 30);
  if (months < 12) return `${months} month${months === 1 ? "" : "s"} ago`;
  const years = Math.round(months / 12);
  return `${years} year${years === 1 ? "" : "s"} ago`;
}

function VendorSettings() {
  const [vendors, setVendors] = useState<Vendor[] | null>(null);
  const [links, setLinks] = useState<VendorLink[]>([]);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const [v, l] = await Promise.all([
      supabase.from("vendors").select("id, name, email, trade, is_favorite"),
      supabase
        .from("vendor_links")
        .select(
          "id, vendor_id, token, created_at, expires_at, revoked_at, last_viewed_at, view_count",
        )
        .is("revoked_at", null),
    ]);
    if (v.error) {
      setError(v.error.message);
      return;
    }
    if (l.error) {
      setError(l.error.message);
      return;
    }
    setVendors((v.data ?? []) as Vendor[]);
    setLinks((l.data ?? []) as VendorLink[]);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const grouped = useMemo(() => {
    const list = vendors ?? [];
    const extras = Array.from(
      new Set(list.map((v) => v.trade).filter((t) => !TRADE_ORDER.includes(t as never))),
    ).sort();
    return [...TRADE_ORDER, ...extras].map((trade) => ({
      trade,
      vendors: list
        .filter((v) => v.trade === trade)
        .sort((a, b) => {
          if (!!a.is_favorite !== !!b.is_favorite) return a.is_favorite ? -1 : 1;
          return (a.name ?? "").localeCompare(b.name ?? "");
        }),
    }));
  }, [vendors]);

  async function setFavorite(vendor: Vendor) {
    setError(null);
    const siblings = (vendors ?? []).filter(
      (v) => v.trade === vendor.trade && v.id !== vendor.id && v.is_favorite,
    );
    for (const s of siblings) {
      const { error: e } = await supabase
        .from("vendors")
        .update({ is_favorite: false })
        .eq("id", s.id);
      if (e) {
        setError(e.message);
        return;
      }
    }
    const { error: e2 } = await supabase
      .from("vendors")
      .update({ is_favorite: !vendor.is_favorite })
      .eq("id", vendor.id);
    if (e2) {
      setError(e2.message);
      return;
    }
    await load();
  }

  return (
    <section>
      <h2
        className="mb-1 font-display text-xl font-bold"
        style={{ color: "#111111", fontWeight: 700 }}
      >
        Vendors
      </h2>
      <p className="mb-6 text-sm text-muted-foreground">
        Multiple vendors per trade. Star one favorite per trade. Trade assignment is fixed
        at creation and cannot be changed here.
      </p>

      {error && (
        <p className="mb-4 rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">
          {error}
        </p>
      )}

      {vendors === null && !error && (
        <p className="text-sm text-muted-foreground">Loading…</p>
      )}

      <div className="space-y-8">
        {grouped.map((group) => (
          <div key={group.trade}>
            <h3 className="mb-3 font-display text-sm font-semibold uppercase tracking-wide text-foreground">
              {TRADE_LABELS[group.trade] ?? group.trade}
            </h3>
            <div className="space-y-4">
              {group.vendors.map((vendor) => (
                <VendorCard
                  key={vendor.id}
                  vendor={vendor}
                  link={links.find((l) => l.vendor_id === vendor.id) ?? null}
                  onChanged={load}
                  onError={setError}
                  onToggleFavorite={() => setFavorite(vendor)}
                />
              ))}
              <AddVendorCard trade={group.trade} onChanged={load} onError={setError} />
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

function AddVendorCard({
  trade,
  onChanged,
  onError,
}: {
  trade: string;
  onChanged: () => Promise<void>;
  onError: (m: string | null) => void;
}) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [saving, setSaving] = useState(false);

  async function create() {
    setSaving(true);
    onError(null);
    const { error } = await supabase.from("vendors").insert({
      name: name.trim() || null,
      email: email.trim() || null,
      trade,
      is_favorite: false,
    });
    setSaving(false);
    if (error) {
      onError(error.message);
      return;
    }
    setName("");
    setEmail("");
    setOpen(false);
    await onChanged();
  }

  if (!open) {
    return (
      <ActionButton variant="secondary" onClick={() => setOpen(true)}>
        <Plus className="h-3.5 w-3.5" />
        Add vendor
      </ActionButton>
    );
  }

  return (
    <div className="rounded-md border border-dashed border-border bg-background p-5">
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1">
          <label className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
            Name
          </label>
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
          />
        </div>
        <div className="space-y-1">
          <label className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
            Email
          </label>
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
          />
        </div>
      </div>
      <p className="mt-3 text-xs text-muted-foreground">
        Trade: {TRADE_LABELS[trade] ?? trade} (fixed)
      </p>
      <div className="mt-4 flex items-center gap-2">
        <ActionButton
          variant="primary"
          disabled={saving || (!name.trim() && !email.trim())}
          onClick={create}
        >
          <Check className="h-3.5 w-3.5" />
          {saving ? "Adding…" : "Add vendor"}
        </ActionButton>
        <ActionButton
          variant="secondary"
          disabled={saving}
          onClick={() => {
            setName("");
            setEmail("");
            setOpen(false);
          }}
        >
          <X className="h-3.5 w-3.5" />
          Cancel
        </ActionButton>
      </div>
    </div>
  );
}

function VendorCard({
  vendor,
  link,
  onChanged,
  onError,
  onToggleFavorite,
}: {
  vendor: Vendor;
  link: VendorLink | null;
  onChanged: () => Promise<void>;
  onError: (m: string | null) => void;
  onToggleFavorite: () => void | Promise<void>;
}) {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(vendor.name ?? "");
  const [email, setEmail] = useState(vendor.email ?? "");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setName(vendor.name ?? "");
    setEmail(vendor.email ?? "");
  }, [vendor.name, vendor.email]);

  async function save() {
    setSaving(true);
    onError(null);
    const { error } = await supabase
      .from("vendors")
      .update({ name: name.trim() || null, email: email.trim() || null })
      .eq("id", vendor.id);
    setSaving(false);
    if (error) {
      onError(error.message);
      return;
    }
    setEditing(false);
    await onChanged();
  }

  return (
    <div className="rounded-md border border-border bg-background p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        {editing ? (
          <div className="grid w-full max-w-md gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <label className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                Name
              </label>
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
              />
            </div>
            <div className="space-y-1">
              <label className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                Email
              </label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
              />
            </div>
          </div>
        ) : (
          <div>
            <div className="flex items-center gap-2">
              <div className="font-display text-base font-semibold text-foreground">
                {vendor.name ?? "—"}
              </div>
              {vendor.is_favorite && (
                <span className="text-[11px] font-semibold uppercase tracking-wider text-primary">
                  Favorite
                </span>
              )}
            </div>
            <div className="text-sm text-muted-foreground">{vendor.email ?? "—"}</div>
          </div>
        )}

        <div className="flex items-center gap-2">
          <button
            type="button"
            aria-label={vendor.is_favorite ? "Unstar vendor" : "Star vendor"}
            aria-pressed={!!vendor.is_favorite}
            onClick={() => void onToggleFavorite()}
            className="inline-flex h-[30px] w-[30px] items-center justify-center rounded-md border border-border text-muted-foreground transition-colors hover:text-primary"
          >
            <Star
              className={
                vendor.is_favorite
                  ? "h-4 w-4 fill-primary text-primary"
                  : "h-4 w-4"
              }
            />
          </button>

          {editing ? (
            <>
              <ActionButton variant="primary" disabled={saving} onClick={save}>
                <Check className="h-3.5 w-3.5" />
                {saving ? "Saving…" : "Save"}
              </ActionButton>
              <ActionButton
                variant="secondary"
                disabled={saving}
                onClick={() => {
                  setName(vendor.name ?? "");
                  setEmail(vendor.email ?? "");
                  setEditing(false);
                }}
              >
                <X className="h-3.5 w-3.5" />
                Cancel
              </ActionButton>
            </>
          ) : (
            <ActionButton variant="secondary" onClick={() => setEditing(true)}>
              <Pencil className="h-3.5 w-3.5" />
              Edit
            </ActionButton>
          )}
        </div>
      </div>

      <PortalLinkCard
        vendorId={vendor.id}
        link={link}
        onChanged={onChanged}
        onError={onError}
      />
    </div>
  );
}

function PortalLinkCard({
  vendorId,
  link,
  onChanged,
  onError,
}: {
  vendorId: string;
  link: VendorLink | null;
  onChanged: () => Promise<void>;
  onError: (m: string | null) => void;
}) {
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState<null | "extend" | "rotate">(null);

  const url =
    link && typeof window !== "undefined"
      ? `${window.location.origin}/vendor/${link.token}`
      : link
        ? `/vendor/${link.token}`
        : "";

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      onError("Could not copy to clipboard.");
    }
  }

  async function extend() {
    if (!link) return;
    setBusy(true);
    onError(null);
    const next = new Date(Date.now() + 90 * 24 * 60 * 60 * 1000).toISOString();
    const { error } = await supabase
      .from("vendor_links")
      .update({ expires_at: next })
      .eq("id", link.id);
    setBusy(false);
    setConfirm(null);
    if (error) {
      onError(error.message);
      return;
    }
    await onChanged();
  }

  async function rotate() {
    setBusy(true);
    onError(null);
    if (link) {
      const revoke = await supabase
        .from("vendor_links")
        .update({ revoked_at: new Date().toISOString() })
        .eq("id", link.id);
      if (revoke.error) {
        setBusy(false);
        setConfirm(null);
        onError(revoke.error.message);
        return;
      }
    }
    const { error } = await supabase
      .from("vendor_links")
      .insert({ vendor_id: vendorId });
    setBusy(false);
    setConfirm(null);
    if (error) {
      onError(error.message);
      return;
    }
    await onChanged();
  }

  return (
    <div className="mt-4 rounded-md border border-border bg-muted/30 p-4">
      <div className="mb-3 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
        <Link2 className="h-3.5 w-3.5" />
        Portal link
      </div>

      {!link ? (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-muted-foreground">
            No link yet — created automatically on first send.
          </p>
          <ActionButton
            variant="primary"
            disabled={busy}
            onClick={() => setConfirm("rotate")}
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Create link now
          </ActionButton>
        </div>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <code className="min-w-0 flex-1 overflow-x-auto whitespace-nowrap rounded-md border border-border bg-background px-3 py-2 text-xs text-foreground">
              {url}
            </code>
            <ActionButton variant="secondary" onClick={copy}>
              <Copy className="h-3.5 w-3.5" />
              {copied ? "Copied" : "Copy"}
            </ActionButton>
          </div>

          <dl className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[
              { label: "Created", value: fmtDate(link.created_at) },
              { label: "Expires", value: fmtDate(link.expires_at) },
              { label: "Last viewed", value: relative(link.last_viewed_at) },
              { label: "Views", value: String(link.view_count ?? 0) },
            ].map((m) => (
              <div key={m.label}>
                <dt className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  {m.label}
                </dt>
                <dd className="text-sm text-foreground">{m.value}</dd>
              </div>
            ))}
          </dl>

          <div className="mt-4 flex flex-wrap items-center gap-2">
            <ActionButton
              variant="secondary"
              disabled={busy}
              onClick={() => setConfirm("extend")}
            >
              Extend 90 days
            </ActionButton>
            <ActionButton
              variant="secondary"
              disabled={busy}
              onClick={() => setConfirm("rotate")}
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Rotate link
            </ActionButton>
          </div>
        </>
      )}

      <p className="mt-3 text-xs text-muted-foreground">
        Anyone with this link can view this vendor's dashboard.
      </p>

      <AlertDialog
        open={confirm !== null}
        onOpenChange={(o) => {
          if (!o) setConfirm(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {confirm === "extend" ? "Extend this link 90 days?" : "Rotate this link?"}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {confirm === "extend"
                ? "The portal link's expiry date will be set to 90 days from now."
                : "The old link stops working immediately — anyone holding it loses access. Send the vendor the new link after rotating."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              disabled={busy}
              onClick={(e) => {
                e.preventDefault();
                if (confirm === "extend") void extend();
                else void rotate();
              }}
            >
              {busy ? "Working…" : confirm === "extend" ? "Extend" : "Rotate"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
