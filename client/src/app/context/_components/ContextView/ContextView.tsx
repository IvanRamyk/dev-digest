/* ContextView — the Project Context page. Lists every markdown document the
   reader found in the active repo's clone (each labelled with its search root),
   and previews the selected document's rendered markdown. Attachment happens in
   the agent/skill editors, not here (spec Non-goals). */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { EmptyState, ErrorState, Markdown, Skeleton, Icon } from "@devdigest/ui";
import { AppShell } from "@/components/app-shell";
import { RepoNotFound } from "@/components/repo-not-found";
import { useActiveRepo } from "@/lib/repo-context";
import { useContextFiles, useContextFile } from "@/lib/hooks/core";
import { searchRoot } from "./helpers";
import { s } from "./styles";

export function ContextView() {
  const t = useTranslations("context");
  const { activeRepo, reposLoaded } = useActiveRepo();
  const repoId = activeRepo?.id ?? null;

  const { data: files, isLoading, isError, refetch } = useContextFiles(repoId);
  const [selected, setSelected] = React.useState<string | null>(null);
  const file = useContextFile(repoId, selected);

  const crumb = [{ label: t("crumbWorkspace") }, { label: t("title") }];

  if (reposLoaded && !activeRepo) {
    return (
      <AppShell crumb={crumb}>
        <RepoNotFound />
      </AppShell>
    );
  }

  const docs = files ?? [];

  return (
    <AppShell crumb={crumb}>
      <div style={s.page}>
        <div style={s.header}>
          <h1 style={s.h1}>{t("title")}</h1>
          <div style={s.subtitle}>
            {t("subtitle", { repo: activeRepo?.full_name ?? t("repoFallback") })}
          </div>
        </div>

        {isError ? (
          <ErrorState body={t("loadError")} onRetry={() => refetch()} />
        ) : isLoading ? (
          <div style={s.split}>
            <div style={s.list}>
              <Skeleton height={240} />
            </div>
          </div>
        ) : docs.length === 0 ? (
          <EmptyState icon="FileText" title={t("empty.title")} body={t("empty.body")} />
        ) : (
          <div style={s.split}>
            <div style={s.list}>
              <div style={s.listHead}>
                <span style={s.listTitle}>{t("listTitle")}</span>
                <span style={s.listCount}>{t("docCount", { count: docs.length })}</span>
              </div>
              <div style={s.listScroll}>
                {docs.map((doc) => {
                  const root = searchRoot(doc.path);
                  return (
                    <button
                      key={doc.path}
                      type="button"
                      style={s.docBtn(doc.path === selected)}
                      onClick={() => setSelected(doc.path)}
                    >
                      {root && <span style={s.docRoot}>{root}</span>}
                      <span style={s.docPath}>{doc.path}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div style={s.preview}>
              {selected == null ? (
                <div style={s.previewBody}>
                  <EmptyState
                    icon="FileText"
                    title={t("selectPrompt.title")}
                    body={t("selectPrompt.body")}
                  />
                </div>
              ) : (
                <>
                  <div style={s.previewHead}>
                    <Icon.FileText size={15} style={s.previewIcon} />
                    <span className="mono" style={s.previewPath}>
                      {selected}
                    </span>
                  </div>
                  <div style={s.previewBody}>
                    {file.isLoading ? (
                      <Skeleton height={200} />
                    ) : file.isError ? (
                      <ErrorState body={t("fileLoadError")} onRetry={() => file.refetch()} />
                    ) : (
                      <Markdown>{file.data?.content ?? ""}</Markdown>
                    )}
                  </div>
                </>
              )}
            </div>
          </div>
        )}
      </div>
    </AppShell>
  );
}
