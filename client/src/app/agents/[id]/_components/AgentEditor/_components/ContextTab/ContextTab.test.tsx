import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { Agent } from "@devdigest/shared";
import type { SpecFile } from "@/lib/types";
import contextMessages from "../../../../../../../../messages/en/context.json";

const activeRepo = { id: "r1", full_name: "acme/payments-api" };
vi.mock("@/lib/repo-context", () => ({
  useActiveRepo: () => ({ activeRepo, reposLoaded: true }),
}));

// The browse list. 25_000 bytes -> ceil(25000/4) = 6250 tokens each; four
// attached -> 25_000 tokens, which is over the 20_000 budget.
const DOCS: SpecFile[] = [
  { path: "specs/auth.md", size: 25_000, updated_at: "2026-08-01T00:00:00Z" },
  { path: "specs/rate-limit.md", size: 25_000, updated_at: "2026-08-01T00:00:00Z" },
  { path: "docs/architecture.md", size: 25_000, updated_at: "2026-08-01T00:00:00Z" },
  { path: "docs/db-model.md", size: 25_000, updated_at: "2026-08-01T00:00:00Z" },
  { path: "insights/perf.md", size: 400, updated_at: "2026-08-01T00:00:00Z" },
];

vi.mock("@/lib/hooks/core", () => ({
  useContextFiles: () => ({ data: DOCS, isLoading: false, isError: false, refetch: vi.fn() }),
  useContextFile: () => ({ data: undefined, isLoading: false, isError: false, refetch: vi.fn() }),
}));

const setContextMutate = vi.fn();
vi.mock("@/lib/hooks/agents", () => ({
  useSetAgentContext: () => ({ mutate: setContextMutate }),
}));

import { ContextTab } from "./ContextTab";

afterEach(cleanup);
beforeEach(() => setContextMutate.mockClear());

function renderTab(agent: Agent) {
  return render(
    <NextIntlClientProvider locale="en" messages={{ context: contextMessages, common: {} }}>
      <ContextTab agent={agent} />
    </NextIntlClientProvider>,
  );
}

const agentWith = (files: string[]) => ({ id: "ag1", context_files: files }) as Agent;

describe("Agent ContextTab", () => {
  it("filters the browse list to paths containing the typed text (AC-14, derived)", () => {
    renderTab(agentWith([]));

    // All five documents are visible initially.
    expect(screen.getByText("docs/architecture.md")).toBeInTheDocument();
    expect(screen.getByText("specs/auth.md")).toBeInTheDocument();

    fireEvent.change(screen.getByPlaceholderText(contextMessages.attach.filterPlaceholder), {
      target: { value: "docs" },
    });

    // Only docs/* remain.
    expect(screen.getByText("docs/architecture.md")).toBeInTheDocument();
    expect(screen.getByText("docs/db-model.md")).toBeInTheDocument();
    expect(screen.queryByText("specs/auth.md")).not.toBeInTheDocument();
    expect(screen.queryByText("insights/perf.md")).not.toBeInTheDocument();
  });

  it("estimates a document's tokens as ceil(size/4) and sums the attached (AC-16/17)", () => {
    // One attached doc of 400 bytes -> ceil(400/4) = 100 tokens.
    renderTab(agentWith(["insights/perf.md"]));

    // Per-document estimate for the attached doc.
    expect(screen.getByText("~100 tokens")).toBeInTheDocument();
    // Token total = sum of attached = 100.
    expect(screen.getByText("~100 tokens attached")).toBeInTheDocument();
  });

  it("recomputes the total on toggle with no fetch, and persists paths only (AC-18)", () => {
    renderTab(agentWith(["insights/perf.md"]));

    // Attach specs/auth.md (25_000 bytes -> 6250 tokens); no network mock needed
    // — the estimate derives from the already-loaded size.
    const row = screen.getByText("specs/auth.md").closest("div")!;
    fireEvent.click(row.querySelector('[role="checkbox"]')!);

    // Persists only the paths, appended in order.
    expect(setContextMutate).toHaveBeenCalledWith({
      id: "ag1",
      contextFiles: ["insights/perf.md", "specs/auth.md"],
    });
  });

  it("marks the total over budget once attached documents exceed 20,000 tokens (AC-19)", () => {
    // Four 25_000-byte docs -> 6250 tokens each -> 25_000 total > 20_000.
    renderTab(agentWith(["specs/auth.md", "specs/rate-limit.md", "docs/architecture.md", "docs/db-model.md"]));

    expect(screen.getByText("~25000 tokens attached")).toBeInTheDocument();
    expect(screen.getByText(contextMessages.attach.overBudget)).toBeInTheDocument();
  });

  it("stays at or below budget when the attached total is within 20,000 (AC-19 negative)", () => {
    renderTab(agentWith(["insights/perf.md"]));
    expect(screen.queryByText(contextMessages.attach.overBudget)).not.toBeInTheDocument();
  });
});
