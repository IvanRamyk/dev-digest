import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { RunTrace } from "@devdigest/shared";
import messages from "../../../../../../../../../../messages/en/runs.json";
import { TraceBody } from "./TraceBody";

afterEach(cleanup);

const BASE: RunTrace = {
  config: { agent: "Security", version: "1", provider: "openai", model: "gpt-4.1", pr: 482, source: "local" },
  stats: { duration_ms: 8200, tokens_in: 12000, tokens_out: 1500, cost_usd: 0.06, findings: 2, grounding: "2/2 passed" },
  prompt_assembly: { system: "You are a reviewer.", skills: null, memory: null, specs: null, user: "Review PR #482" },
  tool_calls: [],
  raw_output: "{}",
  memory_pulled: [],
  specs_read: [],
  log: [],
};

function renderTrace(trace: RunTrace) {
  return render(
    <NextIntlClientProvider locale="en" messages={{ runs: messages }}>
      <div data-theme="dark">
        <TraceBody trace={trace} findings={[]} />
      </div>
    </NextIntlClientProvider>,
  );
}

describe("TraceBody — Specs read rows (AC-32)", () => {
  it("renders a row per read/missing/dropped document with path, tokens and status", () => {
    renderTrace({
      ...BASE,
      specs_read: [
        { path: "specs/auth.md", tokens: 1200, status: "read" },
        { path: "docs/gone.md", tokens: 0, status: "missing" },
        { path: "insights/big.md", tokens: 9000, status: "dropped" },
      ],
    });

    // Each attached document's path is listed.
    expect(screen.getByText("specs/auth.md")).toBeInTheDocument();
    expect(screen.getByText("docs/gone.md")).toBeInTheDocument();
    expect(screen.getByText("insights/big.md")).toBeInTheDocument();

    // Token estimate per document.
    expect(screen.getByText("~1200 tokens")).toBeInTheDocument();
    expect(screen.getByText("~9000 tokens")).toBeInTheDocument();

    // Status label per document — the text, not colour, carries the outcome.
    expect(screen.getByText("read")).toBeInTheDocument();
    expect(screen.getByText("missing")).toBeInTheDocument();
    expect(screen.getByText("dropped")).toBeInTheDocument();
  });

  it("falls back to 'none' when no document was read for the run", () => {
    renderTrace({ ...BASE, specs_read: [] });
    expect(screen.getByText("none")).toBeInTheDocument();
  });
});
