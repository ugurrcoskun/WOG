"use client";

import React, { useMemo, useState } from "react";
import {
  Award,
  Bookmark,
  Calendar,
  CheckSquare,
  Edit3,
  ExternalLink,
  FileText,
  FolderKanban,
  Plus,
  Share2,
  Trash2,
} from "lucide-react";
import { formatRelativeDue, formatShortDate, formatTimeRange } from "../date-utils";
import {
  KIND_LABELS,
  canWriteWorkspace,
  getEntryStatusDisplay,
  type EntryKind,
  type WorkspaceEntry,
  type WorkspaceInfo,
} from "../types";
import { EmptyState, ScopeBadge, StatusBadge } from "../ui-primitives";

type ProjectChildTab = "all" | "tasks" | "notes" | "captures" | "applications" | "events";

export function ProjectsView({
  activeWorkspace,
  records,
  timezone,
  railToggleSlot,
  onOpenCreate,
  onToggleTask,
  onInspectEntry,
  onEditEntry,
  onShareEntry,
  onDeleteEntry,
}: {
  activeWorkspace: WorkspaceInfo;
  records: WorkspaceEntry[];
  timezone: string;
  railToggleSlot?: React.ReactNode;
  onOpenCreate: (kind?: EntryKind, defaultDateIso?: string, defaultProjectId?: string) => void;
  onToggleTask: (task: WorkspaceEntry) => Promise<void>;
  onInspectEntry: (entry: WorkspaceEntry) => void;
  onEditEntry: (entry: WorkspaceEntry) => void;
  onShareEntry: (entry: WorkspaceEntry) => void;
  onDeleteEntry: (entry: WorkspaceEntry) => void;
}) {
  const canWrite = canWriteWorkspace(activeWorkspace);
  const [statusFilter, setStatusFilter] = useState<"active" | "archived" | "all">("active");
  const [childTab, setChildTab] = useState<ProjectChildTab>("all");

  const projects = useMemo(
    () =>
      records
        .filter((r) => r.kind === "project")
        .sort((a, b) => Date.parse(b.updated_at) - Date.parse(a.updated_at)),
    [records]
  );

  const visibleProjects = useMemo(() => {
    if (statusFilter === "all") return projects;
    if (statusFilter === "archived") return projects.filter((p) => p.status === "archived");
    return projects.filter((p) => p.status !== "archived");
  }, [projects, statusFilter]);

  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(
    projects[0]?.id ?? null
  );

  const activeProject = useMemo(
    () =>
      projects.find((p) => p.id === selectedProjectId) ?? visibleProjects[0] ?? null,
    [projects, visibleProjects, selectedProjectId]
  );

  const linkedRecords = useMemo(() => {
    if (!activeProject) return [];
    return records.filter((r) => r.project_id === activeProject.id && r.kind !== "project");
  }, [records, activeProject]);

  const filteredChildren = useMemo(() => {
    return linkedRecords.filter((item) => {
      if (childTab === "tasks") return item.kind === "task";
      if (childTab === "notes") return item.kind === "note";
      if (childTab === "captures") return item.kind === "capture";
      if (childTab === "applications") {
        return item.kind === "application" || item.kind === "opportunity";
      }
      if (childTab === "events") return item.kind === "event";
      return true;
    });
  }, [linkedRecords, childTab]);

  return (
    <div className="flex flex-col gap-5">
      <header className="wog-page-header">
        <div>
          <h1 className="wog-page-title">Projeler</h1>
          <div className="flex flex-wrap items-center gap-2 mt-1.5">
            <ScopeBadge workspace={activeWorkspace} showRole />
            <span className="text-sm" style={{ color: "var(--muted)" }}>
              Görev, not, depo, fırsat ve başvuruların proje bazlı çalışma merkezi
            </span>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <div className="glass-segmented" role="tablist" aria-label="Proje durumu">
            {(
              [
                { id: "active", label: "Aktif" },
                { id: "archived", label: "Arşiv" },
                { id: "all", label: "Tümü" },
              ] as const
            ).map((st) => (
              <button
                key={st.id}
                type="button"
                role="tab"
                aria-selected={statusFilter === st.id}
                className="glass-segment-btn"
                onClick={() => setStatusFilter(st.id)}
              >
                {st.label}
              </button>
            ))}
          </div>
          {canWrite && (
            <button
              type="button"
              className="glass-btn glass-btn-primary"
              onClick={() => onOpenCreate("project")}
            >
              <Plus size={16} /> Yeni proje
            </button>
          )}
          {railToggleSlot}
        </div>
      </header>

      {projects.length === 0 ? (
        <section className="glass-panel p-6">
          <EmptyState
            icon={<FolderKanban size={22} />}
            title="Henüz proje tanımlanmadı"
            description="Bir proje oluşturarak görevleri, toplantıları, Markdown notlarını ve program başvurularını tek çatı altında bağlayabilirsiniz."
            actionLabel={canWrite ? "İlk projeyi oluştur" : undefined}
            onAction={canWrite ? () => onOpenCreate("project") : undefined}
          />
        </section>
      ) : (
        <div className="wog-bento-grid wog-split-detail items-start">
          {/* Left Project List */}
          <section className="glass-panel p-4 flex flex-col gap-2.5" aria-label="Proje listesi">
            {visibleProjects.length === 0 ? (
              <p className="m-0 py-6 text-center text-sm" style={{ color: "var(--muted)" }}>
                Bu filtrede proje bulunmuyor.
              </p>
            ) : (
              visibleProjects.map((project) => {
                const count = records.filter((r) => r.project_id === project.id).length;
                const selected = project.id === activeProject?.id;
                const st = getEntryStatusDisplay(project);
                return (
                  <button
                    key={project.id}
                    type="button"
                    onClick={() => setSelectedProjectId(project.id)}
                    className={`glass-card glass-card-interactive p-3.5 text-left flex flex-col gap-2 ${
                      selected ? "surface-tint-team" : ""
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <strong className="text-sm font-bold leading-snug">{project.title}</strong>
                      <StatusBadge label={st.label} tone={st.tone} icon={null} />
                    </div>
                    {project.body && (
                      <p className="m-0 text-xs line-clamp-2" style={{ color: "var(--muted)" }}>
                        {project.body}
                      </p>
                    )}
                    <div className="flex items-center justify-between text-[11px]" style={{ color: "var(--muted)" }}>
                      <span>{count} bağlı kayıt</span>
                      <span>{formatShortDate(project.updated_at, timezone)}</span>
                    </div>
                  </button>
                );
              })
            )}
          </section>

          {/* Right Project Hub Detail */}
          {activeProject && (
            <section className="glass-panel p-5 flex flex-col gap-4" aria-label="Proje detayları">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="m-0 text-xl font-bold">{activeProject.title}</h2>
                    <StatusBadge
                      label={getEntryStatusDisplay(activeProject).label}
                      tone={getEntryStatusDisplay(activeProject).tone}
                    />
                  </div>
                  {activeProject.body && (
                    <p className="m-0 mt-1.5 text-sm leading-relaxed" style={{ color: "var(--ink-secondary)" }}>
                      {activeProject.body}
                    </p>
                  )}
                  {activeProject.url && (
                    <a
                      href={activeProject.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 text-xs font-semibold mt-2"
                      style={{ color: "var(--action)" }}
                    >
                      Depo / Proje bağlantısı <ExternalLink size={13} />
                    </a>
                  )}
                </div>

                <div className="flex items-center gap-1.5">
                  {canWrite && (
                    <button
                      type="button"
                      className="glass-btn glass-btn-sm"
                      onClick={() => onEditEntry(activeProject)}
                    >
                      <Edit3 size={14} /> Düzenle
                    </button>
                  )}
                  <button
                    type="button"
                    className="glass-btn glass-btn-sm"
                    onClick={() => onShareEntry(activeProject)}
                  >
                    <Share2 size={14} />
                  </button>
                  {canWrite && (
                    <button
                      type="button"
                      className="glass-btn glass-btn-danger glass-btn-sm"
                      onClick={() => onDeleteEntry(activeProject)}
                      aria-label="Projeyi sil"
                    >
                      <Trash2 size={14} />
                    </button>
                  )}
                </div>
              </div>

              {/* Quick Add into Project */}
              {canWrite && (
                <div className="flex flex-wrap items-center gap-2 pt-2" style={{ borderTop: "1px solid var(--divider)" }}>
                  <span className="text-xs font-semibold" style={{ color: "var(--muted)" }}>
                    Bu projeye ekle:
                  </span>
                  <button
                    type="button"
                    className="glass-btn glass-btn-sm"
                    onClick={() => onOpenCreate("task", undefined, activeProject.id)}
                  >
                    <CheckSquare size={13} /> Görev
                  </button>
                  <button
                    type="button"
                    className="glass-btn glass-btn-sm"
                    onClick={() => onOpenCreate("note", undefined, activeProject.id)}
                  >
                    <FileText size={13} /> Not
                  </button>
                  <button
                    type="button"
                    className="glass-btn glass-btn-sm"
                    onClick={() => onOpenCreate("capture", undefined, activeProject.id)}
                  >
                    <Bookmark size={13} /> Depo / Kayıt
                  </button>
                  <button
                    type="button"
                    className="glass-btn glass-btn-sm"
                    onClick={() => onOpenCreate("application", undefined, activeProject.id)}
                  >
                    <Award size={13} /> Başvuru
                  </button>
                  <button
                    type="button"
                    className="glass-btn glass-btn-sm"
                    onClick={() => onOpenCreate("event", undefined, activeProject.id)}
                  >
                    <Calendar size={13} /> Etkinlik
                  </button>
                </div>
              )}

              {/* Child Entity Filter Tabs */}
              <div className="glass-segmented" role="tablist" aria-label="Projeye bağlı kayıt türleri">
                {(
                  [
                    { id: "all", label: `Tümü (${linkedRecords.length})` },
                    { id: "tasks", label: "Görevler" },
                    { id: "notes", label: "Notlar" },
                    { id: "captures", label: "Kaynaklar" },
                    { id: "applications", label: "Başvurular & Fırsatlar" },
                    { id: "events", label: "Toplantılar" },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={childTab === tab.id}
                    className="glass-segment-btn"
                    onClick={() => setChildTab(tab.id)}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              {/* Linked Records List */}
              {filteredChildren.length === 0 ? (
                <div className="glass-card p-6 text-center text-sm" style={{ color: "var(--muted)" }}>
                  Bu sekmede projeye bağlı kayıt bulunmuyor. Yukarıdaki düğmelerle yeni öğe
                  bağlayabilirsiniz.
                </div>
              ) : (
                <div className="ws-list">
                  {filteredChildren.map((child) => {
                    const st = getEntryStatusDisplay(child);
                    return (
                      <div key={child.id} className="glass-card ws-item-row">
                        <div className="ws-item-main">
                          {child.kind === "task" && (
                            <input
                              type="checkbox"
                              className="wog-checkbox"
                              checked={child.status === "done"}
                              disabled={!canWrite}
                              onChange={() => void onToggleTask(child)}
                              aria-label={`${child.title} tamamla`}
                            />
                          )}
                          <button
                            type="button"
                            className="text-left bg-transparent border-0 p-0 cursor-pointer flex-1 min-w-0"
                            onClick={() => onInspectEntry(child)}
                          >
                            <div className="ws-item-title">{child.title}</div>
                            <div className="ws-item-meta">
                              <span>{KIND_LABELS[child.kind]}</span>
                              {child.kind === "event" && (
                                <span className="tabular-nums">
                                  • {formatTimeRange(child.starts_at, child.ends_at, timezone)}
                                </span>
                              )}
                              {child.due_at && (
                                <span className="tabular-nums">
                                  • {formatRelativeDue(child.due_at, timezone).text}
                                </span>
                              )}
                            </div>
                          </button>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <StatusBadge label={st.label} tone={st.tone} icon={null} />
                          {canWrite && (
                            <button
                              type="button"
                              className="glass-btn glass-btn-sm"
                              onClick={() => onEditEntry(child)}
                              aria-label="Kaydı düzenle"
                            >
                              <Edit3 size={13} />
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          )}
        </div>
      )}
    </div>
  );
}
