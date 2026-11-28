import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { SpecFile } from "@/lib/types";
import messages from "../../../../../messages/en/context.json";

vi.mock("@/components/app-shell", () => ({
  AppShell: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/repo-not-found", () => ({
  RepoNotFound: () => <div>repo not found</div>,
}));

const activeRepo = { id: "r1", full_name: "acme/payments-api" };
vi.mock("@/lib/repo-context", () => ({
  useActiveRepo: () => ({ activeRepo, reposLoaded: true }),
}));

// Hooks are mocked per-test via these mutable holders.
let filesResult: { data?: SpecFile[]; isLoading: boolean; isError: boolean; refetch: () => void };
let fileResult: { data?: SpecFile; isLoading: boolean; isError: boolean; refetch: () => void };

vi.mock("@/lib/hooks/core", () => ({
  useContextFiles: () => filesResult,
  useContextFile: () => fileResult,
}));

import { ContextView } from "./ContextView";

afterEach(cleanup);
beforeEach(() => {
  filesResult = { data: [], isLoading: false, isError: false, refetch: vi.fn() };
  fileResult = { data: undefined, isLoading: false, isError: false, refetch: vi.fn() };
});

function renderView() {
  return render(
    <NextIntlClientProvider locale="en" messages={{ context: messages, common: {} }}>
      <ContextView />
    </NextIntlClientProvider>,
  );
}

describe("ContextView (Project Context page)", () => {
  it("renders the empty state when the reader returns no documents (AC-8)", () => {
    filesResult = { data: [], isLoading: false, isError: false, refetch: vi.fn() };
    renderView();

    expect(screen.getByText(messages.empty.title)).toBeInTheDocument();
    expect(screen.getByText(messages.empty.body)).toBeInTheDocument();
    // The document list is not rendered.
    expect(screen.queryByText(messages.listTitle)).not.toBeInTheDocument();
  });

  it("lists each document labelled with its search root, then previews the selected one (AC-6/AC-7)", () => {
    filesResult = {
      data: [
        { path: "specs/auth.md", size: 1200, updated_at: "2026-08-01T00:00:00Z" },
        { path: "docs/architecture.md", size: 4000, updated_at: "2026-08-01T00:00:00Z" },
      ],
      isLoading: false,
      isError: false,
      refetch: vi.fn(),
    };
    fileResult = {
      data: { path: "specs/auth.md", content: "# Auth invariant\n\nAll tokens **expire**." },
      isLoading: false,
      isError: false,
      refetch: vi.fn(),
    };
    renderView();

    // Each document is listed with its search root as a label.
    expect(screen.getByText("specs/auth.md")).toBeInTheDocument();
    expect(screen.getByText("docs/architecture.md")).toBeInTheDocument();
    expect(screen.getByText("specs")).toBeInTheDocument();
    expect(screen.getByText("docs")).toBeInTheDocument();

    // Before a selection, the preview shows the select prompt.
    expect(screen.getByText(messages.selectPrompt.title)).toBeInTheDocument();

    // Selecting a document renders its markdown content.
    fireEvent.click(screen.getByText("specs/auth.md"));
    expect(screen.getByText("Auth invariant")).toBeInTheDocument();
    expect(screen.getByText("expire")).toBeInTheDocument();
  });
});
