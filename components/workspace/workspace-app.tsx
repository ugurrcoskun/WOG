"use client";

import React, { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { AlertCircle, Layers3, Lock } from "lucide-react";
import { useAppearance } from "@/components/extra/theme";
import {
  WorkspaceApiError,
  createWorkspaceRecord,
  deleteWorkspaceRecord,
  fetchWorkspaceBootstrap,
  fetchWorkspaceMembers,
  fetchWorkspaceRecords,
  updateWorkspaceRecord,
} from "./api-client";
import {
  DesktopRightRail,
  FloatingSidebar,
  MobileNavigationChrome,
  QuickCommandModal,
  RailToggleButton,
} from "./navigation-shell";
import { RecordEditorModal, ShareCopyModal } from "./record-modal";
import {
  KIND_LABELS,
  PARENT_ATTACHED_SECTIONS,
  PRIVATE_USER_SECTIONS,
  SECTION_HEADER_META,
  buildScopedHref,
  canWriteWorkspace,
  readStringData,
  type EntryKind,
  type NoteRevisionEntry,
  type RecordDraftFields,
  type StatusTone,
  type ToastMessage,
  type WorkspaceEntry,
  type WorkspaceInfo,
  type WorkspaceMember,
  type WorkspaceUser,
} from "./types";
import {
  ConfirmModal,
  ScopeBadge,
  ToastViewport,
  WorkspaceSkeleton,
} from "./ui-primitives";
import {
  ApplicationDetailInspector,
  ApplicationsView,
  OpportunitiesView,
} from "./views/applications-opportunities-view";
import { CalendarView } from "./views/calendar-view";
import { InboxView } from "./views/inbox-view";
import { NotesView } from "./views/notes-view";
import { ProjectsView } from "./views/projects-view";
import { SearchView } from "./views/search-view";
import { TasksView } from "./views/tasks-view";
import { TodayView } from "./views/today-view";
import { ApplicationArchiveOverview } from "./views/application-archive-overview";
import { WorkspacesView } from "./views/workspaces-view";

export type WorkspaceAppProps = {
  section: string;
  demo: boolean;
  children?: React.ReactNode;
};

function extractPathWorkspaceId(pathname: string | null): string | null {
  if (!pathname) return null;
  const match = /^\/workspaces\/([0-9a-fA-F-]{36})(?:\/members)?/.exec(pathname);
  return match?.[1] ?? null;
}

function WorkspaceAppInner({ section, demo, children }: WorkspaceAppProps) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const queryWorkspaceId = searchParams.get("workspace");
  const queryRecordId = searchParams.get("record");
  const pathWorkspaceId = useMemo(() => extractPathWorkspaceId(pathname), [pathname]);
  const initialSearchQ = searchParams.get("q") ?? "";
  const initialDateParam = searchParams.get("date");

  const normalizedSection = useMemo(() => {
    const clean = section.trim().toLowerCase();
    if (pathname?.endsWith("/members")) return "members";
    return clean || "today";
  }, [section, pathname]);

  // Core Identity & Workspace Scope State
  const [user, setUser] = useState<WorkspaceUser | null>(null);
  const [workspaces, setWorkspaces] = useState<WorkspaceInfo[]>([]);
  const [manualWorkspaceId, setManualWorkspaceId] = useState<string | null>(null);
  const [bootstrapLoading, setBootstrapLoading] = useState(true);
  const [authRequired, setAuthRequired] = useState(false);
  const [bootstrapError, setBootstrapError] = useState("");

  // Strictly Scoped Records & Members Cache (prevents stale cross-workspace flash)
  const [recordsByWorkspace, setRecordsByWorkspace] = useState<
    Record<string, WorkspaceEntry[]>
  >({});
  const [membersByWorkspace, setMembersByWorkspace] = useState<
    Record<string, WorkspaceMember[]>
  >({});
  const [recordsErrorByWorkspace, setRecordsErrorByWorkspace] = useState<
    Record<string, string>
  >({});

  // UI Chrome State
  const [railOpen, setRailOpen] = useState(true);
  const { resolvedMode: themeMode, toggle: toggleTheme } = useAppearance();
  const [commandOpen, setCommandOpen] = useState(false);
  const [inspectedEntryId, setInspectedEntryId] = useState<string | null>(null);
  const [selectedAppId, setSelectedAppId] = useState<string | null>(null);

  // Modals & Toasts
  const [editorState, setEditorState] = useState<{
    open: boolean;
    mode: "create" | "edit";
    kind: EntryKind;
    entry: WorkspaceEntry | null;
    defaultDateIso?: string;
    defaultProjectId?: string | null;
  }>({
    open: false,
    mode: "create",
    kind: "task",
    entry: null,
  });
  const [shareEntry, setShareEntry] = useState<WorkspaceEntry | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<WorkspaceEntry | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const pushToast = useCallback(
    (
      text: string,
      tone: StatusTone = "info",
      action?: { label: string; onClick: () => void }
    ) => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      setToasts((prev) => [
        ...prev.slice(-3),
        {
          id,
          text,
          tone,
          actionLabel: action?.label,
          onAction: action?.onClick,
        },
      ]);
      setTimeout(() => {
        setToasts((prev) => prev.filter((item) => item.id !== id));
      }, 4800);
    },
    []
  );

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  // Global Keyboard Shortcuts: Cmd/Ctrl+K (Search) & Cmd/Ctrl+Shift+Space (Quick Capture)
  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      const mod = event.metaKey || event.ctrlKey;
      if (mod && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setCommandOpen((prev) => !prev);
      } else if (mod && event.shiftKey && event.code === "Space") {
        event.preventDefault();
        setEditorState({
          open: true,
          mode: "create",
          kind: "capture",
          entry: null,
        });
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  // Bootstrap GET /api/workspace
  const refreshWorkspaces = useCallback(async (): Promise<WorkspaceInfo[]> => {
    const data = await fetchWorkspaceBootstrap();
    setUser(data.user);
    setWorkspaces(data.workspaces);
    setAuthRequired(false);
    setBootstrapError("");
    return data.workspaces;
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    fetchWorkspaceBootstrap(controller.signal)
      .then((data) => {
        if (controller.signal.aborted) return;
        setUser(data.user);
        setWorkspaces(data.workspaces);
        setAuthRequired(false);
        setBootstrapError("");
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        if (err instanceof WorkspaceApiError && err.status === 401) {
          setAuthRequired(true);
        } else {
          setBootstrapError(
            err instanceof WorkspaceApiError
              ? err.message
              : "Çalışma alanı bilgileri yüklenemedi."
          );
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setBootstrapLoading(false);
      });
    return () => controller.abort();
  }, []);

  const activeWorkspace = useMemo(() => {
    if (workspaces.length === 0) return null;
    const desiredId = manualWorkspaceId ?? queryWorkspaceId ?? pathWorkspaceId;
    return (
      (desiredId ? workspaces.find((w) => w.id === desiredId) : undefined) ??
      workspaces.find((w) => w.type === "personal") ??
      workspaces[0] ??
      null
    );
  }, [workspaces, manualWorkspaceId, queryWorkspaceId, pathWorkspaceId]);

  const activeWorkspaceId = activeWorkspace?.id ?? null;

  // Immediate Scope Switcher: hides old data immediately and updates URL ?workspace=<id>
  const handleSelectWorkspace = useCallback(
    (nextWorkspaceId: string) => {
      if (nextWorkspaceId === activeWorkspaceId) return;
      setInspectedEntryId(null);
      setSelectedAppId(null);
      setManualWorkspaceId(nextWorkspaceId);

      // Clear stale cache & error for target workspace so skeleton displays immediately
      setRecordsByWorkspace((prev) => {
        const copy = { ...prev };
        delete copy[nextWorkspaceId];
        return copy;
      });
      setRecordsErrorByWorkspace((prev) => {
        const copy = { ...prev };
        delete copy[nextWorkspaceId];
        return copy;
      });

      const targetPath =
        pathname?.startsWith("/workspaces/") && pathname.endsWith("/members")
          ? `/workspaces/${nextWorkspaceId}/members`
          : pathname || "/today";

      const params = new URLSearchParams(searchParams.toString());
      params.set("workspace", nextWorkspaceId);
      params.delete("record");
      router.replace(`${targetPath}?${params.toString()}`);
    },
    [activeWorkspaceId, pathname, router, searchParams]
  );

  // Fetch active workspace records & team members whenever activeWorkspaceId changes
  const reloadWorkspaceRecords = useCallback(async (wsId: string) => {
    setRecordsErrorByWorkspace((prev) => {
      const next = { ...prev };
      delete next[wsId];
      return next;
    });
    try {
      const rows = await fetchWorkspaceRecords(wsId);
      setRecordsByWorkspace((prev) => ({ ...prev, [wsId]: rows }));
    } catch (err) {
      setRecordsErrorByWorkspace((prev) => ({
        ...prev,
        [wsId]:
          err instanceof WorkspaceApiError
            ? err.message
            : "Bu çalışma alanının kayıtları yüklenemedi.",
      }));
    }
  }, []);

  useEffect(() => {
    if (!activeWorkspace) return;
    const wsId = activeWorkspace.id;
    const controller = new AbortController();

    fetchWorkspaceRecords(wsId, controller.signal)
      .then((rows) => {
        if (!controller.signal.aborted) {
          setRecordsByWorkspace((prev) => ({ ...prev, [wsId]: rows }));
          setRecordsErrorByWorkspace((prev) => {
            if (!prev[wsId]) return prev;
            const next = { ...prev };
            delete next[wsId];
            return next;
          });
        }
      })
      .catch((err) => {
        if (!controller.signal.aborted) {
          setRecordsErrorByWorkspace((prev) => ({
            ...prev,
            [wsId]:
              err instanceof WorkspaceApiError
                ? err.message
                : "Kayıtlar alınırken hata oluştu.",
          }));
        }
      });

    if (activeWorkspace.type === "team") {
      fetchWorkspaceMembers(wsId, controller.signal)
        .then((res) => {
          if (!controller.signal.aborted) {
            setMembersByWorkspace((prev) => ({ ...prev, [wsId]: res.members }));
          }
        })
        .catch(() => undefined);
    }

    return () => controller.abort();
  }, [activeWorkspace]);

  // Derived strictly-scoped records & members for current active workspace ONLY
  const activeRecords: WorkspaceEntry[] = useMemo(() => {
    if (!activeWorkspaceId) return [];
    return recordsByWorkspace[activeWorkspaceId] ?? [];
  }, [activeWorkspaceId, recordsByWorkspace]);

  const activeMembers: WorkspaceMember[] = useMemo(() => {
    if (!activeWorkspaceId) return [];
    return membersByWorkspace[activeWorkspaceId] ?? [];
  }, [activeWorkspaceId, membersByWorkspace]);

  const recordsError = activeWorkspaceId
    ? recordsErrorByWorkspace[activeWorkspaceId] ?? ""
    : "";

  const isScopeRecordsLoading = Boolean(
    activeWorkspaceId &&
      recordsByWorkspace[activeWorkspaceId] === undefined &&
      !recordsError
  );

  const activeProjects = useMemo(
    () => activeRecords.filter((r) => r.kind === "project" && r.status !== "archived"),
    [activeRecords]
  );

  const openTaskCount = useMemo(
    () => activeRecords.filter((r) => r.kind === "task" && r.status !== "done").length,
    [activeRecords]
  );

  const effectiveInspectedId = inspectedEntryId ?? queryRecordId;
  const effectiveSelectedAppId = selectedAppId ?? queryRecordId;

  const inspectedEntry = useMemo(
    () => activeRecords.find((r) => r.id === effectiveInspectedId) ?? null,
    [activeRecords, effectiveInspectedId]
  );

  const timezone = user?.timezone || "Europe/Istanbul";

  // Upsert helper into scoped cache after real server 200/201 response
  const upsertRecordInCache = useCallback((record: WorkspaceEntry) => {
    setRecordsByWorkspace((prev) => {
      const list = prev[record.workspace_id] ?? [];
      const idx = list.findIndex((item) => item.id === record.id);
      const nextList =
        idx >= 0
          ? list.map((item, i) => (i === idx ? record : item))
          : [record, ...list];
      return { ...prev, [record.workspace_id]: nextList };
    });
  }, []);

  // Mutation Handlers (Real Server Confirmation First — ZERO Fake Optimistic Success)
  const handleOpenCreate = useCallback(
    (kind?: EntryKind, defaultDateIso?: string, defaultProjectId?: string) => {
      const metaDefault = SECTION_HEADER_META[normalizedSection]?.defaultCreateKind ?? "task";
      setEditorState({
        open: true,
        mode: "create",
        kind: kind ?? metaDefault,
        entry: null,
        defaultDateIso,
        defaultProjectId: defaultProjectId ?? null,
      });
    },
    [normalizedSection]
  );

  const handleOpenEdit = useCallback((entry: WorkspaceEntry) => {
    setEditorState({
      open: true,
      mode: "edit",
      kind: entry.kind,
      entry,
    });
  }, []);

  const handleToggleTask = useCallback(
    async (task: WorkspaceEntry) => {
      const nextStatus = task.status === "done" ? "open" : "done";
      try {
        const res = await updateWorkspaceRecord({
          workspace_id: task.workspace_id,
          id: task.id,
          revision: task.revision,
          fields: { status: nextStatus },
        });
        upsertRecordInCache(res.record);
        pushToast(
          nextStatus === "done" ? "Görev tamamlandı olarak kaydedildi." : "Görev yeniden açıldı.",
          "positive"
        );
      } catch (err) {
        if (err instanceof WorkspaceApiError && err.code === "stale") {
          void reloadWorkspaceRecords(task.workspace_id);
        }
        pushToast(
          err instanceof WorkspaceApiError ? err.message : "Görev durumu güncellenemedi.",
          "danger"
        );
      }
    },
    [pushToast, reloadWorkspaceRecords, upsertRecordInCache]
  );

  const handleQuickCreateRecord = useCallback(
    async (fields: RecordDraftFields) => {
      if (!activeWorkspaceId) return;
      try {
        const res = await createWorkspaceRecord({
          workspace_id: activeWorkspaceId,
          fields,
        });
        upsertRecordInCache(res.record);
        pushToast(`${KIND_LABELS[fields.kind]} oluşturuldu.`, "positive");
      } catch (err) {
        pushToast(
          err instanceof WorkspaceApiError ? err.message : "Kayıt oluşturulamadı.",
          "danger"
        );
      }
    },
    [activeWorkspaceId, pushToast, upsertRecordInCache]
  );

  const handleSaveNote = useCallback(
    async (
      note: WorkspaceEntry,
      updates: {
        title: string;
        body: string;
        folder: string;
        tags: string[];
        project_id: string | null;
        history: NoteRevisionEntry[];
      }
    ): Promise<WorkspaceEntry | null> => {
      const nextData: Record<string, unknown> = {
        ...note.data,
        history: updates.history,
      };
      if (updates.folder) nextData.folder = updates.folder;
      else delete nextData.folder;
      if (updates.tags.length > 0) nextData.tags = updates.tags;
      else delete nextData.tags;

      try {
        const res = await updateWorkspaceRecord({
          workspace_id: note.workspace_id,
          id: note.id,
          revision: note.revision,
          fields: {
            title: updates.title,
            body: updates.body,
            project_id: updates.project_id,
            data: nextData,
          },
        });
        upsertRecordInCache(res.record);
        return res.record;
      } catch (err) {
        if (err instanceof WorkspaceApiError && err.code === "stale") {
          void reloadWorkspaceRecords(note.workspace_id);
        }
        pushToast(
          err instanceof WorkspaceApiError ? err.message : "Not kaydedilemedi.",
          "danger"
        );
        return null;
      }
    },
    [pushToast, reloadWorkspaceRecords, upsertRecordInCache]
  );

  const handlePatchCaptureData = useCallback(
    async (capture: WorkspaceEntry, nextData: Record<string, unknown>) => {
      try {
        const res = await updateWorkspaceRecord({
          workspace_id: capture.workspace_id,
          id: capture.id,
          revision: capture.revision,
          fields: { data: nextData },
        });
        upsertRecordInCache(res.record);
      } catch (err) {
        pushToast(
          err instanceof WorkspaceApiError ? err.message : "Kayıt güncellenemedi.",
          "danger"
        );
      }
    },
    [pushToast, upsertRecordInCache]
  );

  const handleConvertCapture = useCallback(
    async (capture: WorkspaceEntry, targetKind: "task" | "opportunity" | "note") => {
      if (!activeWorkspaceId) return;
      try {
        const res = await createWorkspaceRecord({
          workspace_id: activeWorkspaceId,
          fields: {
            kind: targetKind,
            title: capture.title,
            body: capture.body,
            status:
              targetKind === "task"
                ? "open"
                : targetKind === "opportunity"
                  ? "discovered"
                  : "active",
            starts_at: null,
            ends_at: null,
            due_at: null,
            timezone,
            url: capture.url,
            project_id: capture.project_id,
            assignee_user_id: null,
            data: { source_capture_id: capture.id },
          },
        });
        upsertRecordInCache(res.record);
        pushToast(
          `Kayıt "${KIND_LABELS[targetKind]}" olarak oluşturuldu.`,
          "positive"
        );
      } catch (err) {
        pushToast(
          err instanceof WorkspaceApiError ? err.message : "Dönüştürme başarısız oldu.",
          "danger"
        );
      }
    },
    [activeWorkspaceId, pushToast, timezone, upsertRecordInCache]
  );

  const handleUpdateApplication = useCallback(
    async (
      app: WorkspaceEntry,
      patch: { status?: string; data?: Record<string, unknown> },
      confirmed?: boolean
    ) => {
      try {
        const res = await updateWorkspaceRecord({
          workspace_id: app.workspace_id,
          id: app.id,
          revision: app.revision,
          fields: patch,
          confirmed,
        });
        upsertRecordInCache(res.record);
        pushToast("Başvuru kaydı güncellendi.", "positive");
        return true;
      } catch (err) {
        if (err instanceof WorkspaceApiError && err.code === "needs_confirmation") {
          throw err; // Handled by ApplicationDetailInspector confirmation UI
        }
        if (err instanceof WorkspaceApiError && err.code === "stale") {
          void reloadWorkspaceRecords(app.workspace_id);
        }
        pushToast(
          err instanceof WorkspaceApiError ? err.message : "Başvuru güncellenemedi.",
          "danger"
        );
        return false;
      }
    },
    [pushToast, reloadWorkspaceRecords, upsertRecordInCache]
  );

  const handleCreateFollowUpTask = useCallback(
    async (app: WorkspaceEntry, taskTitle: string) => {
      try {
        const res = await createWorkspaceRecord({
          workspace_id: app.workspace_id,
          fields: {
            kind: "task",
            title: taskTitle,
            body: `${app.title} başvurusu için takip adımı.`,
            status: "open",
            starts_at: null,
            ends_at: null,
            due_at: app.due_at,
            timezone,
            url: app.url,
            project_id: app.project_id,
            assignee_user_id: null,
            application_id: app.id,
            data: { priority: "high" },
          },
        });
        upsertRecordInCache(res.record);
        pushToast("Takip görevi oluşturuldu.", "positive");
        return true;
      } catch (err) {
        pushToast(
          err instanceof WorkspaceApiError ? err.message : "Takip görevi eklenemedi.",
          "danger"
        );
        return false;
      }
    },
    [pushToast, timezone, upsertRecordInCache]
  );

  const handleConvertOpportunityToApp = useCallback(
    async (opp: WorkspaceEntry) => {
      try {
        const created = await createWorkspaceRecord({
          workspace_id: opp.workspace_id,
          fields: {
            kind: "application",
            title: opp.title,
            body: opp.body,
            status: "drafting", // Never falsely "submitted" on conversion!
            starts_at: null,
            ends_at: null,
            due_at: opp.due_at,
            timezone,
            url: opp.url,
            project_id: opp.project_id,
            assignee_user_id: null,
            data: {
              source_platform: readStringData(opp.data, "source_label", "Fırsatlar"),
              opportunity_id: opp.id,
            },
          },
        });
        upsertRecordInCache(created.record);

        const updatedOpp = await updateWorkspaceRecord({
          workspace_id: opp.workspace_id,
          id: opp.id,
          revision: opp.revision,
          fields: {
            status: "converted",
            data: { ...opp.data, converted_application_id: created.record.id },
          },
        });
        upsertRecordInCache(updatedOpp.record);

        setSelectedAppId(created.record.id);
        pushToast("Fırsat taslak başvuruya dönüştürüldü.", "positive", {
          label: "Başvuruyu aç",
          onClick: () => router.push(buildScopedHref("/applications", opp.workspace_id)),
        });
      } catch (err) {
        pushToast(
          err instanceof WorkspaceApiError
            ? err.message
            : "Başvuruya dönüştürme tamamlanamadı.",
          "danger"
        );
      }
    },
    [pushToast, router, timezone, upsertRecordInCache]
  );

  const handleConfirmDelete = useCallback(async () => {
    if (!deleteTarget) return;
    setDeleteBusy(true);
    try {
      await deleteWorkspaceRecord({
        workspace_id: deleteTarget.workspace_id,
        id: deleteTarget.id,
        revision: deleteTarget.revision,
      });
      setRecordsByWorkspace((prev) => ({
        ...prev,
        [deleteTarget.workspace_id]: (prev[deleteTarget.workspace_id] ?? []).filter(
          (item) => item.id !== deleteTarget.id
        ),
      }));
      if (inspectedEntryId === deleteTarget.id) setInspectedEntryId(null);
      if (selectedAppId === deleteTarget.id) setSelectedAppId(null);
      setDeleteTarget(null);
      pushToast("Kayıt kalıcı olarak silindi.", "info");
    } catch (err) {
      if (err instanceof WorkspaceApiError && err.code === "stale") {
        void reloadWorkspaceRecords(deleteTarget.workspace_id);
      }
      pushToast(
        err instanceof WorkspaceApiError ? err.message : "Kayıt silinemedi.",
        "danger"
      );
    } finally {
      setDeleteBusy(false);
    }
  }, [deleteTarget, inspectedEntryId, pushToast, reloadWorkspaceRecords, selectedAppId]);

  const handleWorkspaceLeft = useCallback(
    (leftWorkspaceId: string) => {
      // Immediately purge revoked/left workspace cache
      setRecordsByWorkspace((prev) => {
        const next = { ...prev };
        delete next[leftWorkspaceId];
        return next;
      });
      setMembersByWorkspace((prev) => {
        const next = { ...prev };
        delete next[leftWorkspaceId];
        return next;
      });
      const personal = workspaces.find((w) => w.type === "personal");
      if (personal) {
        setManualWorkspaceId(personal.id);
        router.replace(buildScopedHref("/workspaces", personal.id));
      }
    },
    [router, workspaces]
  );

  const applications = useMemo(() => {
    if (normalizedSection !== "applications") return [];
    return activeRecords.filter(record => record.kind === "application").sort((a, b) => {
      const firstDue = a.due_at ? Date.parse(a.due_at) : Number.MAX_SAFE_INTEGER;
      const secondDue = b.due_at ? Date.parse(b.due_at) : Number.MAX_SAFE_INTEGER;
      return firstDue - secondDue;
    });
  }, [activeRecords, normalizedSection]);

  // Right Rail Custom Slot on Applications Page (matching references/desktop-applications.png)
  const applicationsRightRailSlot = useMemo(() => {
    if (normalizedSection !== "applications" || !activeWorkspace) return undefined;
    const activeApp = applications.find((a) => a.id === effectiveSelectedAppId) ?? applications[0];
    if (!activeApp) return undefined;
    const followUps = activeRecords.filter(
      (r) =>
        r.kind === "task" &&
        (r.application_id === activeApp.id || readStringData(r.data, "application_id") === activeApp.id ||
          (activeApp.project_id && r.project_id === activeApp.project_id))
    );
    return (
      <ApplicationDetailInspector
        key={activeApp.id}
        app={activeApp}
        canWrite={canWriteWorkspace(activeWorkspace)}
        timezone={timezone}
        followUpTasks={followUps}
        onUpdateApplication={handleUpdateApplication}
        onCreateFollowUpTask={handleCreateFollowUpTask}
        onToggleTask={handleToggleTask}
        onEditEntry={handleOpenEdit}
        onShareEntry={(entry) => setShareEntry(entry)}
        onDeleteEntry={(entry) => setDeleteTarget(entry)}
      />
    );
  }, [
    activeRecords,
    activeWorkspace,
    applications,
    effectiveSelectedAppId,
    handleCreateFollowUpTask,
    handleOpenEdit,
    handleToggleTask,
    handleUpdateApplication,
    normalizedSection,
    timezone,
  ]);

  // Unauthenticated Fallback State
  if (authRequired) {
    return (
      <main className="min-h-dvh flex items-center justify-center p-6">
        <section className="glass-panel p-8 max-w-md w-full flex flex-col items-center text-center gap-4">
          <div className="wog-wordmark">
            <Layers3 size={22} />
            <span>WOG</span>
          </div>
          <h1 className="m-0 text-xl font-bold">Çalışma alanına erişmek için oturum açın</h1>
          <p className="m-0 text-sm" style={{ color: "var(--muted)" }}>
            Kişisel alanınız ve ekip takvimleriniz kimlik doğrulaması ile korunmaktadır.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2.5 mt-1">
            <Link href="/login" className="glass-btn glass-btn-primary">
              Giriş sayfasına git
            </Link>
          </div>
        </section>
      </main>
    );
  }

  const railToggle = (
    <RailToggleButton railOpen={railOpen} onToggle={() => setRailOpen((prev) => !prev)} />
  );

  const isParentChildSection =
    children !== undefined || PARENT_ATTACHED_SECTIONS.has(normalizedSection);
  const headerMeta = SECTION_HEADER_META[normalizedSection] ?? {
    title: "WOG",
    subtitle: "Çalışma alanı",
  };

  return (
    <>
      <div className="wog-app-shell" data-section={normalizedSection}
        data-rail={railOpen && normalizedSection !== "archive" ? "open" : "closed"}>
        {/* Left Floating Glass Navigation (Desktop & Tablet >= 768px) */}
        <FloatingSidebar
          user={user}
          workspaces={workspaces}
          activeWorkspace={activeWorkspace}
          section={normalizedSection}
          demo={demo}
          openTaskCount={openTaskCount}
          themeMode={themeMode}
          onToggleTheme={toggleTheme}
          onSelectWorkspace={handleSelectWorkspace}
          onOpenSearch={() => setCommandOpen(true)}
          onOpenCreate={handleOpenCreate}
        />

        {/* Main Content Column */}
        <main className="wog-main-stage">
          {/* Mobile Header & Floating Bottom Dock (< 768px) */}
          <MobileNavigationChrome
            user={user}
            workspaces={workspaces}
            activeWorkspace={activeWorkspace}
            section={normalizedSection}
            demo={demo}
            themeMode={themeMode}
            onToggleTheme={toggleTheme}
            onSelectWorkspace={handleSelectWorkspace}
            onOpenSearch={() => setCommandOpen(true)}
            onOpenCreate={handleOpenCreate}
          />

          {/* Bootstrap Error Banner */}
          {bootstrapError && (
            <div className="wog-callout surface-tint-danger flex items-center justify-between gap-3" role="alert">
              <span className="inline-flex items-center gap-2">
                <AlertCircle size={17} /> {bootstrapError}
              </span>
              <button
                type="button"
                className="glass-btn glass-btn-sm"
                onClick={() => void refreshWorkspaces()}
              >
                Tekrar dene
              </button>
            </div>
          )}

          {/* Records Error Banner */}
          {recordsError && !isParentChildSection && (
            <div className="wog-callout surface-tint-danger flex items-center justify-between gap-3" role="alert">
              <span className="inline-flex items-center gap-2">
                <AlertCircle size={17} /> {recordsError}
              </span>
              {activeWorkspaceId && (
                <button
                  type="button"
                  className="glass-btn glass-btn-sm"
                  onClick={() => void reloadWorkspaceRecords(activeWorkspaceId)}
                >
                  Yenile
                </button>
              )}
            </div>
          )}

          {/* Parent-Attached Sections (/archive, /memory, /assistant, /voice, /settings, /integrations) */}
          {isParentChildSection ? (
            <div className="flex flex-col gap-5">
              <header className="wog-page-header">
                <div>
                  <h1 className="wog-page-title">{headerMeta.title}</h1>
                  {normalizedSection !== "archive" && <div className="flex flex-wrap items-center gap-2 mt-1.5">
                    {PRIVATE_USER_SECTIONS.has(normalizedSection) ? (
                      <span className="status-pill">
                        <Lock size={12} /> Kişisel hesap kapsamı (Ekiplere kapalı)
                      </span>
                    ) : (
                      <ScopeBadge workspace={activeWorkspace} showRole />
                    )}
                    <span className="text-sm" style={{ color: "var(--muted)" }}>
                      {headerMeta.subtitle}
                    </span>
                  </div>}
                </div>
                {normalizedSection !== "archive" && <div className="flex items-center gap-2">{railToggle}</div>}
              </header>

              <div className="min-w-0">{children}</div>
            </div>
          ) : bootstrapLoading || !user || !activeWorkspace || isScopeRecordsLoading ? (
            <WorkspaceSkeleton rows={5} />
          ) : normalizedSection === "today" ? (
            <TodayView
              user={user}
              activeWorkspace={activeWorkspace}
              records={activeRecords}
              members={activeMembers}
              timezone={timezone}
              railToggleSlot={railToggle}
              onOpenSearch={() => setCommandOpen(true)}
              onOpenCreate={handleOpenCreate}
              onInspectEntry={(entry) => {
                setInspectedEntryId(entry.id);
                setRailOpen(true);
              }}
              onEditEntry={handleOpenEdit}
              onToggleTask={handleToggleTask}
              onQuickCreateTask={async (taskTitle) => {
                await handleQuickCreateRecord({
                  kind: "task",
                  title: taskTitle,
                  body: "",
                  status: "open",
                  starts_at: null,
                  ends_at: null,
                  due_at: null,
                  timezone,
                  url: null,
                  project_id: null,
                  assignee_user_id: null,
                  data: { priority: "medium" },
                });
              }}
            />
          ) : normalizedSection === "calendar" ? (
            <CalendarView
              activeWorkspace={activeWorkspace}
              workspaces={workspaces}
              activeRecords={activeRecords}
              timezone={timezone}
              initialDateIso={initialDateParam}
              railToggleSlot={railToggle}
              onOpenCreate={handleOpenCreate}
              onInspectEntry={(entry) => {
                setInspectedEntryId(entry.id);
                setRailOpen(true);
              }}
              onEditEntry={handleOpenEdit}
              onDeleteEntry={(entry) => setDeleteTarget(entry)}
            />
          ) : normalizedSection === "tasks" ? (
            <TasksView
              activeWorkspace={activeWorkspace}
              currentUserId={user.id}
              records={activeRecords}
              projects={activeProjects}
              members={activeMembers}
              timezone={timezone}
              railToggleSlot={railToggle}
              onOpenCreate={handleOpenCreate}
              onCreateInlineTask={handleQuickCreateRecord}
              onToggleTask={handleToggleTask}
              onInspectEntry={(entry) => {
                setInspectedEntryId(entry.id);
                setRailOpen(true);
              }}
              onEditEntry={handleOpenEdit}
              onShareEntry={(entry) => setShareEntry(entry)}
              onDeleteEntry={(entry) => setDeleteTarget(entry)}
            />
          ) : normalizedSection === "notes" ? (
            <NotesView
              activeWorkspace={activeWorkspace}
              records={activeRecords}
              projects={activeProjects}
              timezone={timezone}
              railToggleSlot={railToggle}
              onOpenCreate={handleOpenCreate}
              onSaveNote={handleSaveNote}
              onShareEntry={(entry) => setShareEntry(entry)}
              onDeleteEntry={(entry) => setDeleteTarget(entry)}
            />
          ) : normalizedSection === "inbox" ? (
            <InboxView
              activeWorkspace={activeWorkspace}
              workspaces={workspaces}
              records={activeRecords}
              timezone={timezone}
              railToggleSlot={railToggle}
              onOpenCreate={handleOpenCreate}
              onQuickCreateCapture={handleQuickCreateRecord}
              onPatchCaptureData={handlePatchCaptureData}
              onConvertCapture={handleConvertCapture}
              onInspectEntry={(entry) => {
                setInspectedEntryId(entry.id);
                setRailOpen(true);
              }}
              onEditEntry={handleOpenEdit}
              onShareEntry={(entry) => setShareEntry(entry)}
              onDeleteEntry={(entry) => setDeleteTarget(entry)}
              onRefreshWorkspace={async (workspaceId, notice) => {
                await reloadWorkspaceRecords(workspaceId);
                if (notice) pushToast(notice, "positive");
              }}
            />
          ) : normalizedSection === "projects" ? (
            <ProjectsView
              activeWorkspace={activeWorkspace}
              records={activeRecords}
              timezone={timezone}
              railToggleSlot={railToggle}
              onOpenCreate={handleOpenCreate}
              onToggleTask={handleToggleTask}
              onInspectEntry={(entry) => {
                setInspectedEntryId(entry.id);
                setRailOpen(true);
              }}
              onEditEntry={handleOpenEdit}
              onShareEntry={(entry) => setShareEntry(entry)}
              onDeleteEntry={(entry) => setDeleteTarget(entry)}
            />
          ) : normalizedSection === "applications" ? (
            <ApplicationsView
              activeWorkspace={activeWorkspace}
              records={activeRecords}
              applications={applications}
              projects={activeProjects}
              timezone={timezone}
              selectedAppId={effectiveSelectedAppId}
              archiveOverview={<ApplicationArchiveOverview />}
              railToggleSlot={railToggle}
              onSelectAppId={(id) => {
                setSelectedAppId(id);
                setRailOpen(true);
                if (id === null && queryRecordId) {
                  router.replace(buildScopedHref("/applications", activeWorkspaceId), { scroll: false });
                }
              }}
              onOpenCreate={handleOpenCreate}
              onUpdateApplication={handleUpdateApplication}
              onCreateFollowUpTask={handleCreateFollowUpTask}
              onToggleTask={handleToggleTask}
              onEditEntry={handleOpenEdit}
              onShareEntry={(entry) => setShareEntry(entry)}
              onDeleteEntry={(entry) => setDeleteTarget(entry)}
            />
          ) : normalizedSection === "opportunities" ? (
            <OpportunitiesView
              activeWorkspace={activeWorkspace}
              records={activeRecords}
              timezone={timezone}
              railToggleSlot={railToggle}
              onOpenCreate={handleOpenCreate}
              onConvertToApplication={handleConvertOpportunityToApp}
              onInspectEntry={(entry) => {
                setInspectedEntryId(entry.id);
                setRailOpen(true);
              }}
              onEditEntry={handleOpenEdit}
              onShareEntry={(entry) => setShareEntry(entry)}
              onDeleteEntry={(entry) => setDeleteTarget(entry)}
            />
          ) : normalizedSection === "search" ? (
            <SearchView
              activeWorkspace={activeWorkspace}
              records={activeRecords}
              timezone={timezone}
              initialQuery={initialSearchQ}
              railToggleSlot={railToggle}
              onInspectEntry={(entry) => {
                setInspectedEntryId(entry.id);
                setRailOpen(true);
              }}
            />
          ) : normalizedSection === "workspaces" || normalizedSection === "members" ? (
            <WorkspacesView
              user={user}
              workspaces={workspaces}
              activeWorkspace={activeWorkspace}
              focusedTeamId={pathWorkspaceId ?? queryWorkspaceId}
              demo={demo}
              timezone={timezone}
              railToggleSlot={railToggle}
              onSelectWorkspace={handleSelectWorkspace}
              onRefreshWorkspaces={refreshWorkspaces}
              onWorkspaceLeft={handleWorkspaceLeft}
              onNotify={(text, tone) => pushToast(text, tone)}
            />
          ) : (
            <TodayView
              user={user}
              activeWorkspace={activeWorkspace}
              records={activeRecords}
              members={activeMembers}
              timezone={timezone}
              railToggleSlot={railToggle}
              onOpenSearch={() => setCommandOpen(true)}
              onOpenCreate={handleOpenCreate}
              onInspectEntry={(entry) => {
                setInspectedEntryId(entry.id);
                setRailOpen(true);
              }}
              onEditEntry={handleOpenEdit}
              onToggleTask={handleToggleTask}
              onQuickCreateTask={async (taskTitle) => {
                await handleQuickCreateRecord({
                  kind: "task",
                  title: taskTitle,
                  body: "",
                  status: "open",
                  starts_at: null,
                  ends_at: null,
                  due_at: null,
                  timezone,
                  url: null,
                  project_id: null,
                  assignee_user_id: null,
                  data: { priority: "medium" },
                });
              }}
            />
          )}
        </main>

        {/* Right Collapsible Assistant & Detail Inspector Rail (Desktop >= 1200px) */}
        <DesktopRightRail
          activeWorkspace={activeWorkspace}
          records={activeRecords}
          timezone={timezone}
          inspectedEntry={inspectedEntry}
          customDetailSlot={applicationsRightRailSlot}
          onClearInspected={() => setInspectedEntryId(null)}
          onEditEntry={handleOpenEdit}
          onShareEntry={(entry) => setShareEntry(entry)}
          onDeleteEntry={(entry) => setDeleteTarget(entry)}
          onCloseRail={() => setRailOpen(false)}
        />
      </div>

      {/* Create / Edit Record Modal */}
      {activeWorkspace && (
        <RecordEditorModal
          open={editorState.open}
          mode={editorState.mode}
          initialKind={editorState.kind}
          entry={editorState.entry}
          activeWorkspace={activeWorkspace}
          workspaces={workspaces}
          projects={activeProjects}
          activeMembers={activeMembers}
          timezone={timezone}
          defaultDateIso={editorState.defaultDateIso}
          defaultProjectId={editorState.defaultProjectId}
          onClose={() => setEditorState((prev) => ({ ...prev, open: false }))}
          onSaved={(record, targetWsId, action) => {
            upsertRecordInCache(record);
            if (record.kind === "application" && targetWsId === activeWorkspace.id) {
              setSelectedAppId(record.id);
            }
            const targetWsName =
              workspaces.find((w) => w.id === targetWsId)?.name ?? "çalışma alanı";
            pushToast(
              action === "created"
                ? `${KIND_LABELS[record.kind]} "${targetWsName}" alanına kaydedildi.`
                : `${KIND_LABELS[record.kind]} güncellendi.`,
              "positive"
            );
          }}
          onOpenExisting={(existingId) => {
            setInspectedEntryId(existingId);
            setRailOpen(true);
          }}
          onStaleRefresh={(wsId) => {
            void reloadWorkspaceRecords(wsId);
          }}
        />
      )}

      {/* Explicit Cross-Workspace Copy / Share Modal */}
      {activeWorkspace && (
        <ShareCopyModal
          open={shareEntry !== null}
          entry={shareEntry}
          sourceWorkspace={activeWorkspace}
          workspaces={workspaces}
          timezone={timezone}
          onClose={() => setShareEntry(null)}
          onCopied={(newRecord, targetWorkspace) => {
            upsertRecordInCache(newRecord);
            pushToast(
              `Kayıt "${targetWorkspace.name}" alanına kopyalandı.`,
              "positive",
              {
                label: "Hedef alana geç",
                onClick: () => handleSelectWorkspace(targetWorkspace.id),
              }
            );
          }}
        />
      )}

      {/* Delete Confirmation Modal */}
      <ConfirmModal
        open={deleteTarget !== null}
        title="Kaydı sil"
        description={
          deleteTarget
            ? `"${deleteTarget.title}" (${KIND_LABELS[deleteTarget.kind]}) kalıcı olarak silinecek. Bu işlem geri alınamaz.`
            : ""
        }
        confirmLabel="Kalıcı olarak sil"
        danger
        busy={deleteBusy}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => void handleConfirmDelete()}
      />

      {/* Quick Command & Search Overlay (Cmd/Ctrl+K) */}
      <QuickCommandModal
        open={commandOpen}
        records={activeRecords}
        activeWorkspace={activeWorkspace}
        onClose={() => setCommandOpen(false)}
        onSelectEntry={(entry) => {
          setInspectedEntryId(entry.id);
          if (entry.kind === "application") setSelectedAppId(entry.id);
          setRailOpen(true);
        }}
        onCreateKind={(k) => handleOpenCreate(k)}
      />

      {/* Live Toast Notifications */}
      <ToastViewport toasts={toasts} onDismiss={dismissToast} />
    </>
  );
}

function WorkspaceShellFallback() {
  return (
    <div className="p-6 max-w-6xl mx-auto">
      <WorkspaceSkeleton rows={5} />
    </div>
  );
}

export function WorkspaceApp(props: WorkspaceAppProps) {
  return (
    <Suspense fallback={<WorkspaceShellFallback />}>
      <WorkspaceAppInner {...props} />
    </Suspense>
  );
}

export default WorkspaceApp;
