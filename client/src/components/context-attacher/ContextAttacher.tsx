/* ContextAttacher — shared project-context attachment UI for the agent Context
   tab and the skill Project-context section. Browses the active repository's
   documents (from the metadata-only reader), attaches by path (checkbox),
   reorders the attached set, filters by path, previews rendered markdown, and
   shows a live token total that recomputes on toggle with no fetch. Persistence
   is the parent's job: it passes the current `attached` order and an `onChange`
   that writes it (agent vs skill differ only there). */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Checkbox, IconBtn, TextInput, Modal, Markdown, EmptyState, ErrorState, Skeleton, Icon } from "@devdigest/ui";
import { useActiveRepo } from "@/lib/repo-context";
import { useContextFiles, useContextFile } from "@/lib/hooks/core";
import type { SpecFile } from "@/lib/types";
import { CONTEXT_TOKEN_BUDGET } from "./constants";
import { estimateTokens, totalTokens, filterByPath, reorder, toggleAttached, searchRoot } from "./helpers";
import { s } from "./styles";

export function ContextAttacher({
  attached,
  onChange,
}: {
  attached: string[];
  onChange: (next: string[]) => void;
}) {
  const t = useTranslations("context");
  const { activeRepo, reposLoaded } = useActiveRepo();
  const repoId = activeRepo?.id ?? null;

  const { data: files, isLoading, isError, refetch } = useContextFiles(repoId);
  const [filter, setFilter] = React.useState("");
  const [previewPath, setPreviewPath] = React.useState<string | null>(null);
  const preview = useContextFile(repoId, previewPath);

  // No active repo to browse — nothing to attach from (§7 risk 1).
  if (reposLoaded && !activeRepo) {
    return (
      <div style={s.wrap}>
        <EmptyState icon="GitBranch" title={t("attach.noActiveRepo.title")} body={t("attach.noActiveRepo.body")} />
      </div>
    );
  }

  const docs = files ?? [];
  const byPath = new Map<string, SpecFile>(docs.map((d) => [d.path, d]));

  // Derived, never stored: the total recomputes from already-loaded sizes on
  // every toggle without a fetch (AC-17/18), and the filter narrows the browse
  // list per render (AC-14).
  const total = totalTokens(attached, byPath);
  const overBudget = total > CONTEXT_TOKEN_BUDGET;

  const attachedSet = new Set(attached);
  const unattached = filterByPath(
    docs.filter((d) => !attachedSet.has(d.path)),
    filter,
  );

  const toggle = (path: string) => onChange(toggleAttached(attached, path));
  const move = (index: number, dir: -1 | 1) => onChange(reorder(attached, index, index + dir));

  return (
    <div style={s.wrap}>
      <div style={s.header}>
        <h2 style={s.h2}>{t("attach.title")}</h2>
        <span style={s.count}>{t("attach.attachedCount", { count: attached.length })}</span>
        <span style={s.total(overBudget)}>
          {t("attach.tokenTotal", { count: total })}
          {overBudget && <span style={s.overBudget}>{t("attach.overBudget")}</span>}
        </span>
      </div>
      <div style={s.hint}>{t("attach.hint", { repo: activeRepo?.full_name ?? "" })}</div>

      <div style={s.filter}>
        <TextInput value={filter} onChange={setFilter} placeholder={t("attach.filterPlaceholder")} />
      </div>

      {isError ? (
        <ErrorState body={t("attach.loadError")} onRetry={() => refetch()} />
      ) : isLoading ? (
        <Skeleton height={160} />
      ) : docs.length === 0 ? (
        <EmptyState icon="FileText" title={t("attach.empty.title")} body={t("attach.empty.body")} />
      ) : (
        <div style={s.list}>
          {/* Attached documents, in order, with reorder controls. */}
          {attached.map((path, i) => {
            const doc = byPath.get(path);
            const root = searchRoot(path);
            return (
              <div key={path} style={s.row}>
                <Checkbox checked onChange={() => toggle(path)} />
                {root && <span style={s.root}>{root}</span>}
                <span className="mono" style={s.path} title={path}>
                  {path}
                </span>
                <span style={s.tokens}>{t("attach.tokenEst", { count: estimateTokens(doc?.size) })}</span>
                <IconBtn icon="Eye" label={t("attach.preview")} size={20} onClick={() => setPreviewPath(path)} />
                <div style={s.orderCol}>
                  <IconBtn icon="ArrowUp" label={t("attach.moveUp")} size={20} onClick={() => move(i, -1)} />
                  <IconBtn icon="ArrowDown" label={t("attach.moveDown")} size={20} onClick={() => move(i, 1)} />
                </div>
              </div>
            );
          })}

          {/* Unattached, filtered. */}
          {unattached.map((doc) => {
            const root = searchRoot(doc.path);
            return (
              <div key={doc.path} style={s.row}>
                <Checkbox checked={false} onChange={() => toggle(doc.path)} />
                {root && <span style={s.root}>{root}</span>}
                <span className="mono" style={s.path} title={doc.path}>
                  {doc.path}
                </span>
                <span style={s.tokens}>{t("attach.tokenEst", { count: estimateTokens(doc.size) })}</span>
                <IconBtn icon="Eye" label={t("attach.preview")} size={20} onClick={() => setPreviewPath(doc.path)} />
              </div>
            );
          })}

          {docs.length > 0 && attached.length === 0 && unattached.length === 0 && (
            <div style={s.empty}>{t("attach.noMatch", { query: filter })}</div>
          )}
        </div>
      )}

      {previewPath != null && (
        <Modal title={previewPath} width={760} onClose={() => setPreviewPath(null)}>
          <div style={s.previewBody}>
            {preview.isLoading ? (
              <Skeleton height={200} />
            ) : preview.isError ? (
              <ErrorState body={t("fileLoadError")} onRetry={() => preview.refetch()} />
            ) : (
              <Markdown>{preview.data?.content ?? ""}</Markdown>
            )}
          </div>
        </Modal>
      )}
    </div>
  );
}
