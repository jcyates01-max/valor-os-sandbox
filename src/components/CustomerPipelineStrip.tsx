import type { ReactElement } from "react";
import { Check, Circle, Clock } from "lucide-react";
import { cn } from "@/lib/utils";
import type {
  CustomerProgress,
  ItemState,
  ProgressItem,
  ProgressStage,
  StageState,
} from "@/lib/customerProgress";

const STAGE_CHIP_BASE =
  "flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-medium whitespace-nowrap";

function ItemChip({ item, stageState }: { item: ProgressItem; stageState: StageState }) {
  const state: ItemState = item.state;
  const onComplete = stageState === "complete";

  let classes: string;
  let icon: ReactElement;

  if (state === "complete") {
    classes = onComplete
      ? "border-white/40 bg-white/15 text-white"
      : "border-emerald-600/30 bg-emerald-50 text-emerald-800";
    icon = (
      <span
        className={cn(
          "flex h-3.5 w-3.5 items-center justify-center rounded-full",
          onComplete ? "bg-white text-emerald-700" : "bg-emerald-600 text-white",
        )}
      >
        <Check className="h-2.5 w-2.5" strokeWidth={3} />
      </span>
    );
  } else if (state === "required-incomplete") {
    classes = "border-foreground/40 bg-transparent text-foreground";
    icon = <Circle className="h-3 w-3 text-foreground/60" strokeWidth={2} />;
  } else if (state === "coming") {
    classes = "border-dashed border-muted-foreground/40 bg-transparent text-muted-foreground";
    icon = <Clock className="h-3 w-3" strokeWidth={2} />;
  } else {
    // optional-empty
    classes = "border-transparent bg-muted/60 text-muted-foreground";
    icon = <Circle className="h-3 w-3 text-muted-foreground/50" strokeWidth={2} />;
  }

  return (
    <span className={cn(STAGE_CHIP_BASE, classes)}>
      {icon}
      <span>{item.label}</span>
      {state === "coming" && (
        <span className="ml-0.5 text-[9px] uppercase tracking-wide opacity-70">soon</span>
      )}
    </span>
  );
}

const CHEVRON_CLIP =
  "polygon(0 0, calc(100% - 14px) 0, 100% 50%, calc(100% - 14px) 100%, 0 100%, 14px 50%)";
const CHEVRON_CLIP_FIRST =
  "polygon(0 0, calc(100% - 14px) 0, 100% 50%, calc(100% - 14px) 100%, 0 100%)";

function StageBlock({
  stage,
  index,
  forceComplete,
}: {
  stage: ProgressStage;
  index: number;
  forceComplete: boolean;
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
      className={cn("relative min-w-[200px] flex-1 px-5 py-3", bg)}
      style={{
        clipPath: index === 0 ? CHEVRON_CLIP_FIRST : CHEVRON_CLIP,
        paddingLeft: index === 0 ? "1.25rem" : "1.75rem",
        paddingRight: "1.75rem",
      }}
    >
      <div
        className={cn(
          "mb-2 font-display text-[11px] font-bold uppercase tracking-wide",
          titleColor,
        )}
      >
        {stage.label}
      </div>
      <div className="flex flex-wrap gap-1.5">
        {stage.items.map((item) => (
          <ItemChip key={item.key} item={item} stageState={state} />
        ))}
      </div>
    </div>
  );
}

export function CustomerPipelineStrip({ progress }: { progress: CustomerProgress }) {
  const { stages, completedJob } = progress;

  return (
    <section className="mt-6">
      <div className="overflow-x-auto">
        <div className="flex items-stretch gap-1 min-w-max">
          {stages.map((stage, idx) => (
            <StageBlock
              key={stage.key}
              stage={stage}
              index={idx}
              forceComplete={completedJob}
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
