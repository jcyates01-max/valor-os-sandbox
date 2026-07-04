import { useEffect, useState, type ComponentType } from "react";
import type { PdfLine } from "./InternalDocument";

type Props = { estimateId: string; lines: PdfLine[] };

export function EstimatePdfViewsLoader(props: Props) {
  const [Comp, setComp] = useState<ComponentType<Props> | null>(null);

  useEffect(() => {
    let cancelled = false;
    import("./EstimatePdfViews").then((m) => {
      if (!cancelled) setComp(() => m.EstimatePdfViews);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  if (!Comp) {
    return (
      <section className="mt-8 rounded-md border border-border bg-card p-5">
        <div className="h-[800px] w-full rounded border border-border bg-muted" />
      </section>
    );
  }
  return <Comp {...props} />;
}
