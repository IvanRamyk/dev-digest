/* Skill Project-context section — attach/reorder/filter project-context
   documents for this skill and show a live token total. Reuses the shared
   ContextAttacher; this tab only owns persistence (paths only, no version bump —
   AC-13, enforced server-side). */
"use client";

import React from "react";
import type { Skill } from "@devdigest/shared";
import { ContextAttacher } from "@/components/context-attacher";
import { useSetSkillContext } from "@/lib/hooks/skills";

export function ContextTab({ skill }: { skill: Skill }) {
  const setContext = useSetSkillContext();
  const attached = skill.context_files ?? [];
  return (
    <ContextAttacher
      attached={attached}
      onChange={(contextFiles) => setContext.mutate({ id: skill.id, contextFiles })}
    />
  );
}
