import type { ReactElement } from "react";
import { Check, Circle, Clock } from "lucide-react";
import { cn } from "@/lib/utils";
import type {
  CustomerProgress,
  ItemKey,
  ItemState,
  ProgressItem,
  ProgressStage,
  StageState,
} from "@/lib/customerProgress";

const STAGE_CHIP_BASE =
  "flex items-center gap-1 rounded-full border px-1.5 py-0.5 text-[10px] font-medium whitespace-nowrap transition-colors";

const CLICKABLE_ITEMS: ReadonlySet<ItemKey> = new Set([
  "customer_info",
  "site_photos",
  "frameplans",
  "renders",
  "estimates",
  "contract",
  "final_esign",
]);

function ItemChip({
  item,
  stageState,
  selected,
  onSelect,
}: {
  item: ProgressItem;
  stageState: StageState;
  selected: boolean;
  onSelect?: (key: ItemKey) => void;
}) {
  const state: ItemState = item.state;
  const onComplete = stageState === "complete";
  const clickable = CLICKABLE_ITEMS.has(item.key) && !!onSelect;

  let classes: string;
  let icon: ReactElement;

  if (state === "complete") {
    classes = onComplete
      ? "border-white/40 bg-white/15 text-white"
      : "border-emerald-600/30 bg-emerald-50 text-emerald-800";
    icon = (
      <span
        className={cn(
          "flex h-3 w-3 items-center justify-center rounded-full",
          onComplete ? "bg-white text-emerald-700" : "bg-emerald-600 text-white",
        )}
      >
        <Check className="h-2 w-2" strokeWidth={3} />
      </span>
    );
  } else if (state === "required-incomplete") {
    classes = "border-foreground/40 bg-transparent text-foreground";
    icon = <Circle className="h-2.5 w-2.5 text-foreground/60" strokeWidth={2} />;
  } else if (state === "coming") {
    classes = "border-dashed border-muted-foreground/40 bg-transparent text-muted-foreground";
    icon = <Clock className="h-2.5 w-2.5" strokeWidth={2} />;
  } else {
    classes = "border-transparent bg-muted/60 text-muted-foreground";
    icon = <Circle className="h-2.5 w-2.5 text-muted-foreground/50" strokeWidth={2} />;
  }

  const selectedClasses = selected
    ? onComplete
      ? "ring-2 ring-white ring-offset-1 ring-offset-emerald-600 shadow"
      : "ring-2 ring-primary ring-offset-1 ring-offset-background shadow"
    : "";

  const content = (
    <>
      {icon}
      <span>{item.label}</span>
      {state === "coming" && (
        <span className="ml-0.5 text-[8px] uppercase tracking-wide opacity-70">soon</span>
      )}
    </>
  );

  if (clickable) {
    return (
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onSelect?.(item.key);
        }}
        className={cn(STAGE_CHIP_BASE, classes, selectedClasses, "hover:brightness-110 cursor-pointer")}
        aria-pressed={selected}
      >
        {content}
      </button>
    );
  }
  return <span className={cn(STAGE_CHIP_BASE, classes, "cursor-default")}>{content}</span>;
}

const CHEVRON_CLIP =
  "polygon(0 0, calc(100% - 14px) 0, 100% 50%, calc(100% - 14px) 100%, 0 100%, 14px 50%)";
const CHEVRON_CLIP_FIRST =
  "polygon(0 0, calc(100% - 14px) 0, 100% 50%, calc(100% - 14px) 100%, 0 100%)";

function StageBlock({
  stage,
  index,
  forceComplete,
  selectedKey,
  onSelect,
}: {
  stage: ProgressStage;
  index: number;
  forceComplete: boolean;
  selectedKey: ItemKey | null;
  onSelect?: (key: ItemKey) => void;
}) {
  const state: StageState = forceComplete ? "complete" : stage.state;

  const bg =
    state === "complete"
      ? "bg-emerald-600 text-white"
      : state === "current"
        ? "bg-primary/10 text-foreground ring-2 ring-inset ring-primary"
        : "bg-muted text-muted-foreground";

  const titleColor =
    state === "complete"
      ? "text-white"
      : state === "current"
        ? "text-primary"
        : "text-muted-foreground";

  return (
    <div
      className={cn("relative min-w-0 flex-1 px-3 py-2.5", bg)}
      style={{
        clipPath: index === 0 ? CHEVRON_CLIP_FIRST : CHEVRON_CLIP,
        paddingLeft: index === 0 ? "0.75rem" : "1.25rem",
        paddingRight: "1.5rem",
      }}
    >
      <div
        className={cn(
          "mb-1.5 font-display text-[10px] font-bold uppercase tracking-wide",
          titleColor,
        )}
      >
        {stage.label}
      </div>
      <div className="flex flex-wrap gap-1">
        {stage.items.map((item) => (
          <ItemChip
            key={item.key}
            item={item}
            stageState={state}
            selected={selectedKey === item.key}
            onSelect={onSelect}
          />
        ))}
      </div>
    </div>
  );
}

export function CustomerPipelineStrip({
  progress,
  selectedKey,
  onSelect,
}: {
  progress: CustomerProgress;
  selectedKey?: ItemKey | null;
  onSelect?: (key: ItemKey) => void;
}) {
  const { stages, completedJob } = progress;

  return (
    <section className="mt-6">
      <div className="overflow-x-auto md:overflow-visible">
        <div className="flex items-stretch gap-0.5 min-w-[720px] md:min-w-0">
          {stages.map((stage, idx) => (
            <StageBlock
              key={stage.key}
              stage={stage}
              index={idx}
              forceComplete={completedJob}
              selectedKey={selectedKey ?? null}
              onSelect={onSelect}
            />
          ))}
          {completedJob && (
            <div className="flex items-center">
              <span className="ml-2 inline-flex items-center gap-1 rounded-full bg-emerald-600 px-3 py-1 text-xs font-semibold text-white">
                <Check className="h-3.5 w-3.5" strokeWidth={3} />
                Complete
              </span>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
