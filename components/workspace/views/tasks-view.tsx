"use client";

import React, { useMemo, useState } from "react";
import {
  CheckSquare,
  Edit3,
  FolderKanban,
  Plus,
  Repeat,
  Share2,
  Trash2,
  UserCheck,
} from "lucide-react";
import {
  formatRelativeDue,
  fromDateTimeLocalValue,
  nowInZone,
  parseIsoInZone,
} from "../date-utils";
import {
  RECURRENCE_LABELS,
  ROLE_LABELS,
  TASK_PRIORITY_LABELS,
  canWriteWorkspace,
  readStringData,
  type EntryKind,
  type RecordDraftFields,
  type WorkspaceEntry,
  type WorkspaceInfo,
  type WorkspaceMember,
} from "../types";
import { EmptyState, ScopeBadge, StatusBadge } from "../ui-primitives";

type TaskBucket = "today" | "upcoming" | "overdue" | "all" | "done";

export function TasksView({
  activeWorkspace,
  currentUserId,
  records,
  projects,
  members,
  timezone,
  railToggleSlot,
  onOpenCreate,
  onCreateInlineTask,
  onToggleTask,
  onInspectEntry,
  onEditEntry,
  onShareEntry,
  onDeleteEntry,
}: {
  activeWorkspace: WorkspaceInfo;
  currentUserId: string;
  records: WorkspaceEntry[];
  projects: WorkspaceEntry[];
  members: WorkspaceMember[];
  timezone: string;
  railToggleSlot?: React.ReactNode;
  onOpenCreate: (kind?: EntryKind) => void;
  onCreateInlineTask: (fields: RecordDraftFields) => Promise<void>;
  onToggleTask: (task: WorkspaceEntry) => Promise<void>;
  onInspectEntry: (entry: WorkspaceEntry) => void;
  onEditEntry: (entry: WorkspaceEntry) => void;
  onShareEntry: (entry: WorkspaceEntry) => void;
  onDeleteEntry: (entry: WorkspaceEntry) => void;
}) {
  const [bucket, setBucket] = useState<TaskBucket>("all");
  const [projectFilter, setProjectFilter] = useState<string>("");
  const [assigneeFilter, setAssigneeFilter] = useState<string>("");
  const [priorityFilter, setPriorityFilter] = useState<string>("");
  const [searchQuery, setSearchQuery] = useState<string>("");

  // Quick Inline Task Composer
  const [newTitle, setNewTitle] = useState("");
  const [newPriority, setNewPriority] = useState("medium");
  const [newDueLocal, setNewDueLocal] = useState("");
  const [newProjectId, setNewProjectId] = useState("");
  const [newAssigneeId, setNewAssigneeId] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const canWrite = canWriteWorkspace(activeWorkspace);
  const isTeam = activeWorkspace.type === "team";

  const projectMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const p of projects) map.set(p.id, p.title);
    return map;
  }, [projects]);

  const memberMap = useMemo(() => {
    const map = new Map<string, WorkspaceMember>();
    for (const m of members) map.set(m.user_id, m);
    return map;
  }, [members]);

  const allTasks = useMemo(() => records.filter((r) => r.kind === "task"), [records]);

  const filteredTasks = useMemo(() => {
    const now = nowInZone(timezone);
    const todayStart = now.startOf("day");
    const todayEnd = now.endOf("day");
    const q = searchQuery.trim().toLocaleLowerCase("tr");

    return allTasks
      .filter((task) => {
        if (bucket === "done") {
          if (task.status !== "done") return false;
        } else if (bucket !== "all") {
          if (task.status === "done") return false;
          const dueDt = parseIsoInZone(task.due_at, timezone);
          if (bucket === "today") {
            if (!dueDt || dueDt.toMillis() < todayStart.toMillis() || dueDt.toMillis() > todayEnd.toMillis()) {
              return false;
            }
          } else if (bucket === "upcoming") {
            if (!dueDt || dueDt.toMillis() <= todayEnd.toMillis()) return false;
          } else if (bucket === "overdue") {
            if (!dueDt || dueDt.toMillis() >= now.toMillis()) return false;
          }
        }

        if (projectFilter && task.project_id !== projectFilter) return false;
        if (priorityFilter && readStringData(task.data, "priority", "medium") !== priorityFilter) {
          return false;
        }
        if (assigneeFilter === "__mine__" && task.assignee_user_id !== currentUserId) return false;
        if (assigneeFilter === "__unassigned__" && task.assignee_user_id !== null) return false;
        if (
          assigneeFilter &&
          assigneeFilter !== "__mine__" &&
          assigneeFilter !== "__unassigned__" &&
          task.assignee_user_id !== assigneeFilter
        ) {
          return false;
        }

        if (
          q &&
          !task.title.toLocaleLowerCase("tr").includes(q) &&
          !task.body.toLocaleLowerCase("tr").includes(q)
        ) {
          return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (a.status !== b.status) return a.status === "done" ? 1 : -1;
        const da = a.due_at ? Date.parse(a.due_at) : Number.MAX_SAFE_INTEGER;
        const db = b.due_at ? Date.parse(b.due_at) : Number.MAX_SAFE_INTEGER;
        return da - db;
      });
  }, [
    allTasks,
    bucket,
    projectFilter,
    priorityFilter,
    assigneeFilter,
    currentUserId,
    searchQuery,
    timezone,
  ]);

  const counts = useMemo(() => {
    const now = nowInZone(timezone);
    const todayStart = now.startOf("day");
    const todayEnd = now.endOf("day");
    let openCount = 0;
    let todayCount = 0;
    let overdueCount = 0;
    let doneCount = 0;
    for (const t of allTasks) {
      if (t.status === "done") {
        doneCount += 1;
        continue;
      }
      openCount += 1;
      const due = parseIsoInZone(t.due_at, timezone);
      if (due) {
        if (due.toMillis() < now.toMillis()) overdueCount += 1;
        if (due.toMillis() >= todayStart.toMillis() && due.toMillis() <= todayEnd.toMillis()) {
          todayCount += 1;
        }
      }
    }
    return { openCount, todayCount, overdueCount, doneCount };
  }, [allTasks, timezone]);

  async function handleInlineAdd(event: React.FormEvent) {
    event.preventDefault();
    const clean = newTitle.trim();
    if (!clean || submitting || !canWrite) return;
    setSubmitting(true);
    try {
      await onCreateInlineTask({
        kind: "task",
        title: clean,
        body: "",
        status: "open",
        starts_at: null,
        ends_at: null,
        due_at: fromDateTimeLocalValue(newDueLocal, timezone),
        timezone,
        url: null,
        project_id: newProjectId || null,
        assignee_user_id: isTeam && newAssigneeId ? newAssigneeId : null,
        data: { priority: newPriority, recurrence: "none" },
      });
      setNewTitle("");
      setNewDueLocal("");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="flex flex-col gap-5">
      <header className="wog-page-header">
        <div>
          <h1 className="wog-page-title">Görevler</h1>
          <div className="flex flex-wrap items-center gap-2 mt-1.5">
            <ScopeBadge workspace={activeWorkspace} showRole />
            <span className="text-sm" style={{ color: "var(--muted)" }}>
              {counts.openCount} açık · {counts.doneCount} tamamlanan
            </span>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {canWrite && (
            <button
              type="button"
              className="glass-btn glass-btn-primary"
              onClick={() => onOpenCreate("task")}
            >
              <Plus size={16} /> Detaylı görev
            </button>
          )}
          {railToggleSlot}
        </div>
      </header>

      {/* Fast Inline Task Composer */}
      {canWrite && (
        <form
          onSubmit={handleInlineAdd}
          className="glass-panel p-4 flex flex-col gap-3"
          aria-label="Hızlı görev oluşturucu"
        >
          <div className="flex flex-col sm:flex-row gap-2.5">
            <input
              type="text"
              className="glass-input flex-1"
              maxLength={180}
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              placeholder={
                isTeam
                  ? `${activeWorkspace.name} ekibi için ortak görev ekle…`
                  : "Yeni kişisel görev ekle…"
              }
              aria-label="Yeni görev başlığı"
            />
            <button
              type="submit"
              className="glass-btn glass-btn-primary shrink-0"
              disabled={submitting || !newTitle.trim()}
            >
              <Plus size={16} /> {submitting ? "Ekleniyor…" : "Görevi ekle"}
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
            <select
              className="glass-select text-sm"
              style={{ minHeight: 36, padding: "5px 10px" }}
              value={newPriority}
              onChange={(e) => setNewPriority(e.target.value)}
              aria-label="Öncelik seç"
            >
              <option value="high">Öncelik: Yüksek</option>
              <option value="medium">Öncelik: Orta</option>
              <option value="low">Öncelik: Normal</option>
            </select>

            <input
              type="datetime-local"
              className="glass-input text-sm"
              style={{ minHeight: 36, padding: "5px 10px" }}
              value={newDueLocal}
              onChange={(e) => setNewDueLocal(e.target.value)}
              aria-label="Termin zamanı"
            />

            {projects.length > 0 && (
              <select
                className="glass-select text-sm"
                style={{ minHeight: 36, padding: "5px 10px" }}
                value={newProjectId}
                onChange={(e) => setNewProjectId(e.target.value)}
                aria-label="Proje seç"
              >
                <option value="">Proje yok</option>
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    Proje: {p.title}
                  </option>
                ))}
              </select>
            )}

            {isTeam && (
              <select
                className="glass-select text-sm"
                style={{ minHeight: 36, padding: "5px 10px" }}
                value={newAssigneeId}
                onChange={(e) => setNewAssigneeId(e.target.value)}
                aria-label="Ekip üyesine ata"
              >
                <option value="">Atanan üye: Yok</option>
                {members.map((m) => (
                  <option key={m.user_id} value={m.user_id}>
                    Ata: {m.display_name} ({ROLE_LABELS[m.role]})
                  </option>
                ))}
              </select>
            )}
          </div>
        </form>
      )}

      {/* Filter Bar */}
      <section className="glass-panel p-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="glass-segmented" role="tablist" aria-label="Görev zaman filtresi">
          {(
            [
              { id: "all", label: `Tümü (${allTasks.length})` },
              { id: "today", label: `Bugün (${counts.todayCount})` },
              { id: "upcoming", label: "Yakında" },
              { id: "overdue", label: `Geciken (${counts.overdueCount})` },
              { id: "done", label: `Tamamlanan (${counts.doneCount})` },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={bucket === tab.id}
              className="glass-segment-btn"
              onClick={() => setBucket(tab.id)}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            type="search"
            className="glass-input text-sm"
            style={{ width: 170, minHeight: 36, padding: "5px 11px" }}
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Görev ara…"
            aria-label="Görevlerde ara"
          />

          <select
            className="glass-select text-sm"
            style={{ width: "auto", minHeight: 36, padding: "5px 10px" }}
            value={priorityFilter}
            onChange={(e) => setPriorityFilter(e.target.value)}
            aria-label="Öncelik filtresi"
          >
            <option value="">Tüm öncelikler</option>
            <option value="high">Yüksek öncelik</option>
            <option value="medium">Orta öncelik</option>
            <option value="low">Normal</option>
          </select>

          {projects.length > 0 && (
            <select
              className="glass-select text-sm"
              style={{ width: "auto", minHeight: 36, padding: "5px 10px" }}
              value={projectFilter}
              onChange={(e) => setProjectFilter(e.target.value)}
              aria-label="Proje filtresi"
            >
              <option value="">Tüm projeler</option>
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.title}
                </option>
              ))}
            </select>
          )}

          {isTeam && (
            <select
              className="glass-select text-sm"
              style={{ width: "auto", minHeight: 36, padding: "5px 10px" }}
              value={assigneeFilter}
              onChange={(e) => setAssigneeFilter(e.target.value)}
              aria-label="Atanan üye filtresi"
            >
              <option value="">Tüm üyeler</option>
              <option value="__mine__">Bana atananlar</option>
              <option value="__unassigned__">Atamasız</option>
              {members.map((m) => (
                <option key={m.user_id} value={m.user_id}>
                  {m.display_name}
                </option>
              ))}
            </select>
          )}
        </div>
      </section>

      {/* Task List */}
      <section className="glass-panel wog-section-card" aria-label="Görev listesi">
        {filteredTasks.length === 0 ? (
          <EmptyState
            icon={<CheckSquare size={22} />}
            title="Bu filtreyle eşleşen görev yok"
            description="Yeni bir görev oluşturabilir veya filtre seçimini temizleyebilirsiniz."
            actionLabel={canWrite ? "Yeni görev oluştur" : undefined}
            onAction={canWrite ? () => onOpenCreate("task") : undefined}
          />
        ) : (
          <div className="ws-list">
            {filteredTasks.map((task) => {
              const isDone = task.status === "done";
              const prio = readStringData(task.data, "priority", "medium");
              const prioMeta = TASK_PRIORITY_LABELS[prio];
              const recurrence = readStringData(task.data, "recurrence", "none");
              const dueInfo = task.due_at ? formatRelativeDue(task.due_at, timezone) : null;
              const projName = task.project_id ? projectMap.get(task.project_id) : undefined;
              const assignee = task.assignee_user_id
                ? memberMap.get(task.assignee_user_id)
                : undefined;

              return (
                <div
                  key={task.id}
                  className={`glass-card ws-item-row ${isDone ? "opacity-65" : ""}`}
                >
                  <div className="ws-item-main">
                    <input
                      type="checkbox"
                      className="wog-checkbox"
                      checked={isDone}
                      disabled={!canWrite}
                      aria-label={`${task.title} durumunu değiştir`}
                      onChange={() => void onToggleTask(task)}
                    />
                    <div className="min-w-0 flex-1">
                      <button
                        type="button"
                        className="text-left bg-transparent border-0 p-0 cursor-pointer"
                        onClick={() => onInspectEntry(task)}
                      >
                        <div
                          className="ws-item-title"
                          style={isDone ? { textDecoration: "line-through" } : undefined}
                        >
                          {task.title}
                        </div>
                      </button>
                      <div className="ws-item-meta">
                        {dueInfo && (
                          <span
                            className="tabular-nums"
                            style={
                              !isDone && dueInfo.overdue
                                ? { color: "var(--error)", fontWeight: 600 }
                                : undefined
                            }
                          >
                            {dueInfo.text}
                          </span>
                        )}
                        {projName && (
                          <span className="inline-flex items-center gap-1">
                            <FolderKanban size={12} /> {projName}
                          </span>
                        )}
                        {assignee && (
                          <span className="inline-flex items-center gap-1">
                            <UserCheck size={12} /> {assignee.display_name} ({ROLE_LABELS[assignee.role]})
                          </span>
                        )}
                        {recurrence !== "none" && RECURRENCE_LABELS[recurrence] && (
                          <span className="inline-flex items-center gap-1">
                            <Repeat size={11} /> {RECURRENCE_LABELS[recurrence]}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    {prioMeta && prio !== "low" && (
                      <StatusBadge label={prioMeta.label} tone={prioMeta.tone} icon={null} />
                    )}
                    {canWrite && (
                      <button
                        type="button"
                        className="glass-btn glass-btn-sm"
                        onClick={() => onEditEntry(task)}
                        aria-label={`${task.title} düzenle`}
                      >
                        <Edit3 size={13} />
                      </button>
                    )}
                    <button
                      type="button"
                      className="glass-btn glass-btn-sm"
                      onClick={() => onShareEntry(task)}
                      aria-label={`${task.title} başka alana kopyala`}
                    >
                      <Share2 size={13} />
                    </button>
                    {canWrite && (
                      <button
                        type="button"
                        className="glass-btn glass-btn-danger glass-btn-sm"
                        onClick={() => onDeleteEntry(task)}
                        aria-label={`${task.title} sil`}
                      >
                        <Trash2 size={13} />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
