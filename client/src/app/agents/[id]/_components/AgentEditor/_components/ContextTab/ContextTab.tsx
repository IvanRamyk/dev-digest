/* Agent Context tab — attach/reorder/filter project-context documents for this
   agent and show a live token total. All list/attach UI lives in the shared
   ContextAttacher; this tab only owns persistence (paths only, no version bump —
   AC-13, enforced server-side). */
"use client";

import React from "react";
import type { Agent } from "@devdigest/shared";
import { ContextAttacher } from "@/components/context-attacher";
import { useSetAgentContext } from "@/lib/hooks/agents";

export function ContextTab({ agent }: { agent: Agent }) {
  const setContext = useSetAgentContext();
  const attached = agent.context_files ?? [];
  return (
    <ContextAttacher
      attached={attached}
      onChange={(contextFiles) => setContext.mutate({ id: agent.id, contextFiles })}
    />
  );
}
