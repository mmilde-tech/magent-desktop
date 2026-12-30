import { ChevronDown } from "lucide-react";
import { useState } from "react";
import type { PlanStep } from "../hooks/useBridge";
import { cn } from "../lib/utils";

/** Filled blue circle with a white checkmark. */
function DoneIcon() {
  return (
    <svg viewBox="0 0 20 20" className="plan-step-icon plan-step-check" aria-hidden="true">
      <circle cx="10" cy="10" r="9" fill="currentColor" />
      <path
        d="M6.2 10.3l2.6 2.6 5-5.4"
        fill="none"
        stroke="#fff"
        strokeWidth="1.8"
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

/** The open circle with a brighter arc spinning around it — CSS only, still for reduced motion. */
function ActiveIcon() {
  return (
    <svg viewBox="0 0 20 20" className="plan-step-icon plan-step-active" aria-hidden="true">
      <circle cx="10" cy="10" r="8.25" fill="none" stroke="currentColor" strokeWidth="1.5" opacity="0.35" />
      <circle
        cx="10"
        cy="10"
        r="8.25"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeDasharray="14 38"
      />
    </svg>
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
  const [open, setOpen] = useState(true);
  if (!steps.length) return null;
  const activeIndex = live ? steps.findIndex((s) => !s.done) : -1;
  const doneCount = steps.filter((s) => s.done).length;
  // Folded: the step being worked on (or the next open one) stays visible on the head line.
  const focus = steps[activeIndex >= 0 ? activeIndex : steps.findIndex((s) => !s.done)];

  return (
    <div className="plan-card" role="list" aria-label={`${title}: ${doneCount} of ${steps.length} done`}>
      <button
        type="button"
        className="plan-card-head plan-card-toggle"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        title={open ? "Collapse plan" : "Expand plan"}
      >
        <span className="flex min-w-0 items-center gap-1.5">
          <ChevronDown className={cn("h-3.5 w-3.5 shrink-0 transition-transform", !open && "-rotate-90")} aria-hidden />
          <span className="shrink-0">{title}</span>
          {!open && focus && (
            <span className="plan-card-focus truncate">
              · {focus.text}
            </span>
          )}
        </span>
        <span className="shrink-0 tabular-nums">
          {doneCount}/{steps.length}
        </span>
      </button>
      {open && steps.map((step, i) => {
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
