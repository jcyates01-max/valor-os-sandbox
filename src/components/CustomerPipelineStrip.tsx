import { useEffect, useState, type ReactElement } from "react";
import { Check, Circle, Clock } from "lucide-react";
import { cn } from "@/lib/utils";
import type {
  CustomerProgress,
  ItemKey,
  ItemState,
  ProgressItem,
  ProgressStage,
  StageKey,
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

const SHORT_STAGE_LABEL: Record<StageKey, string> = {
  new_lead: "Lead",
  design_process: "Design",
  signed_job: "Signed",
  active_project: "Project",
};

function stageForItem(stages: ProgressStage[], key: ItemKey | null): StageKey | null {
  if (!key) return null;
  for (const s of stages) {
    if (s.items.some((i) => i.key === key)) return s.key;
  }
  return null;
}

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
          "mb-1.5 flex items-center gap-1 font-display text-[10px] font-bold uppercase tracking-wide",
          titleColor,
        )}
      >
        <span className="truncate">{stage.label}</span>
        {state === "complete" && (
          <Check className="h-3 w-3 shrink-0" strokeWidth={3} aria-hidden />
        )}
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

function MobileStepper({
  stages,
  forceComplete,
  selectedKey,
  onSelect,
  expandedStage,
  onExpandStage,
}: {
  stages: ProgressStage[];
  forceComplete: boolean;
  selectedKey: ItemKey | null;
  onSelect?: (key: ItemKey) => void;
  expandedStage: StageKey | null;
  onExpandStage: (k: StageKey) => void;
}) {
  const activeStage = stages.find((s) => s.key === expandedStage) ?? null;
  const activeState: StageState = activeStage
    ? forceComplete
      ? "complete"
      : activeStage.state
    : "future";

  return (
    <div className="md:hidden">
      <div className="flex w-full items-stretch gap-1">
        {stages.map((s) => {
          const state: StageState = forceComplete ? "complete" : s.state;
          const isExpanded = expandedStage === s.key;
          const bg =
            state === "complete"
              ? "bg-emerald-600 text-white border-emerald-700"
              : state === "current"
                ? "bg-primary/10 text-foreground border-primary"
                : "bg-muted text-muted-foreground border-border";
          return (
            <button
              key={s.key}
              type="button"
              onClick={() => onExpandStage(s.key)}
              className={cn(
                "min-w-0 flex-1 rounded-md border px-2 py-1.5 text-[10px] font-semibold uppercase tracking-wide truncate flex items-center justify-center gap-1",
                bg,
                isExpanded && "ring-2 ring-offset-1 ring-offset-background ring-primary",
              )}
            >
              <span className="truncate">{SHORT_STAGE_LABEL[s.key]}</span>
              {state === "complete" && (
                <Check className="h-3 w-3 shrink-0" strokeWidth={3} aria-hidden />
              )}
            </button>
          );
        })}
      </div>
      {activeStage && (
        <div
          className={cn(
            "mt-2 rounded-md border p-2",
            activeState === "complete"
              ? "bg-emerald-600 text-white border-emerald-700"
              : activeState === "current"
                ? "bg-primary/5 border-primary/40"
                : "bg-muted/40 border-border",
          )}
        >
          <div className="flex flex-col gap-1.5">
            {activeStage.items.map((item) => (
              <ItemChip
                key={item.key}
                item={item}
                stageState={activeState}
                selected={selectedKey === item.key}
                onSelect={onSelect}
              />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

export function CustomerPipelineStrip({
  progress,
  selectedKey,
  onSelect,
  expandedStage,
  onExpandStage,
}: {
  progress: CustomerProgress;
  selectedKey?: ItemKey | null;
  onSelect?: (key: ItemKey) => void;
  expandedStage?: StageKey | null;
  onExpandStage?: (k: StageKey) => void;
}) {
  const { stages, completedJob } = progress;

  // Fallback local state for mobile expansion if parent didn't provide.
  const derived = stageForItem(stages, selectedKey ?? null) ?? stages[0]?.key ?? null;
  const [localExpanded, setLocalExpanded] = useState<StageKey | null>(derived);
  useEffect(() => {
    if (expandedStage === undefined) {
      const s = stageForItem(stages, selectedKey ?? null);
      if (s) setLocalExpanded(s);
    }
  }, [selectedKey, stages, expandedStage]);

  const currentExpanded = expandedStage !== undefined ? expandedStage : localExpanded;
  const handleExpand = (k: StageKey) => {
    if (onExpandStage) onExpandStage(k);
    else setLocalExpanded(k);
  };

  return (
    <section className="mt-6">
      {/* Desktop / md+ chevrons */}
      <div className="hidden md:block">
        <div className="flex items-stretch gap-0.5">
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

      {/* Mobile stepper */}
      <MobileStepper
        stages={stages}
        forceComplete={completedJob}
        selectedKey={selectedKey ?? null}
        onSelect={onSelect}
        expandedStage={currentExpanded}
        onExpandStage={handleExpand}
      />
      {completedJob && (
        <div className="mt-2 md:hidden">
          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-600 px-3 py-1 text-xs font-semibold text-white">
            <Check className="h-3.5 w-3.5" strokeWidth={3} />
            Complete
          </span>
        </div>
      )}
    </section>
  );
}
