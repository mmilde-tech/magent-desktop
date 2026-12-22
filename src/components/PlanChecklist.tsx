import type { PlanStep } from "../hooks/useBridge";
import { cn } from "../lib/utils";

function DoneIcon() {
  return (
    <svg viewBox="0 0 20 20" className="plan-step-icon" aria-hidden="true">
      <circle cx="10" cy="10" r="8.25" fill="none" stroke="currentColor" strokeWidth="1.5" />
      <path
        d="M6.4 10.3l2.4 2.4 4.8-5"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function OpenIcon() {
  return (
    <svg viewBox="0 0 20 20" className="plan-step-icon" aria-hidden="true">
      <circle cx="10" cy="10" r="8.25" fill="none" stroke="currentColor" strokeWidth="1.5" />
    </svg>
  );
}

/** Four dots pulsing in turn — CSS only, paused for reduced motion. */
function ActiveIcon() {
  return (
    <span className="plan-step-icon plan-step-active" aria-hidden="true">
      <i />
      <i />
      <i />
      <i />
    </span>
  );
}

/**
 * The agent's update_plan checklist. `live` marks the first open step as in progress
 * while the turn runs; the copy saved in the chat after the turn shows no active step.
 */
export function PlanChecklist({
  title,
  steps,
  live = false,
}: {
  title: string;
  steps: PlanStep[];
  live?: boolean;
}) {
  if (!steps.length) return null;
  const activeIndex = live ? steps.findIndex((s) => !s.done) : -1;
  const doneCount = steps.filter((s) => s.done).length;

  return (
    <div className="plan-card" role="list" aria-label={`${title}: ${doneCount} of ${steps.length} done`}>
      <div className="plan-card-head">
        <span>{title}</span>
        <span className="tabular-nums">
          {doneCount}/{steps.length}
        </span>
      </div>
      {steps.map((step, i) => {
        const active = i === activeIndex;
        return (
          <div
            key={`${i}:${step.text}`}
            role="listitem"
            className={cn(
              "plan-step",
              step.done && "plan-step-done",
              active && "plan-step-current",
            )}
          >
            {step.done ? <DoneIcon /> : active ? <ActiveIcon /> : <OpenIcon />}
            <span className="plan-step-text">{step.text}</span>
          </div>
        );
      })}
    </div>
  );
}
