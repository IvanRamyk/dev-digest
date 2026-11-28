import type { CSSProperties } from "react";

/** Co-located styles for the Project Context page view. */
export const s = {
  page: { display: "flex", flexDirection: "column", height: "100%", minHeight: 0 } satisfies CSSProperties,
  header: { marginBottom: 16 } satisfies CSSProperties,
  h1: { fontSize: 20, fontWeight: 700 } satisfies CSSProperties,
  subtitle: { fontSize: 13, color: "var(--text-muted)", marginTop: 4 } satisfies CSSProperties,

  split: { display: "flex", gap: 16, flex: 1, minHeight: 0 } satisfies CSSProperties,

  // ---- left: document list ----
  list: {
    width: 320,
    flexShrink: 0,
    display: "flex",
    flexDirection: "column",
    minHeight: 0,
    border: "1px solid var(--border)",
    borderRadius: 8,
    background: "var(--bg-elevated)",
    overflow: "hidden",
  } satisfies CSSProperties,
  listHead: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    padding: "12px 14px",
    borderBottom: "1px solid var(--border)",
  } satisfies CSSProperties,
  listTitle: { fontSize: 13, fontWeight: 600 } satisfies CSSProperties,
  listCount: { fontSize: 12, color: "var(--text-muted)" } satisfies CSSProperties,
  listScroll: { overflow: "auto", padding: 8, display: "flex", flexDirection: "column", gap: 4 } satisfies CSSProperties,
  docBtn: (active: boolean): CSSProperties => ({
    display: "flex",
    flexDirection: "column",
    gap: 3,
    alignItems: "flex-start",
    textAlign: "left",
    padding: "8px 10px",
    borderRadius: 6,
    border: "1px solid " + (active ? "var(--accent)" : "transparent"),
    background: active ? "var(--bg-hover)" : "transparent",
    cursor: "pointer",
    width: "100%",
  }),
  docPath: { fontSize: 13, color: "var(--text-primary)", wordBreak: "break-all" } satisfies CSSProperties,
  docRoot: {
    fontSize: 10,
    fontWeight: 700,
    letterSpacing: 0.4,
    textTransform: "uppercase",
    color: "var(--text-muted)",
  } satisfies CSSProperties,

  // ---- right: preview pane ----
  preview: {
    flex: 1,
    minWidth: 0,
    display: "flex",
    flexDirection: "column",
    minHeight: 0,
    border: "1px solid var(--border)",
    borderRadius: 8,
    background: "var(--bg-elevated)",
    overflow: "hidden",
  } satisfies CSSProperties,
  previewHead: {
    display: "flex",
    alignItems: "center",
    gap: 8,
    padding: "12px 16px",
    borderBottom: "1px solid var(--border)",
  } satisfies CSSProperties,
  previewIcon: { color: "var(--text-muted)" } satisfies CSSProperties,
  previewPath: { fontSize: 13, fontWeight: 600 } satisfies CSSProperties,
  previewBody: { padding: 20, overflow: "auto", fontSize: 14 } satisfies CSSProperties,
} as const;
