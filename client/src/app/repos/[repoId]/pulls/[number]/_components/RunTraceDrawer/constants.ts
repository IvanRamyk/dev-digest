/** Constants for the Run Trace + Live Log drawer (A5). */

/** Drawer width (px). */
export const DRAWER_WIDTH = 720;

/** Live-log stream viewport height (px). */
export const LOG_HEIGHT = 420;

/** Tab keys (Trace / Live log). */
export const TABS = ["trace", "log"] as const;
export type TraceTab = (typeof TABS)[number];

/** Prompt-assembly block accent colours (by leg). */
export const PROMPT_COLORS = {
  system: "var(--text-muted)",
  skills: "var(--accent)",
  memory: "var(--warn)",
  repoMap: "var(--accent)",
  specs: "var(--text-secondary)",
  callers: "var(--warn)",
  user: "var(--ok)",
} as const;

/** Outcome colour for each `specs_read` row's status (read/missing/dropped).
    The status label text carries the meaning as well, so colour is not the only
    signal (a11y). */
export const SPEC_STATUS_COLOR: Record<"read" | "missing" | "dropped", string> = {
  read: "var(--ok)",
  missing: "var(--warn)",
  dropped: "var(--text-muted)",
};
