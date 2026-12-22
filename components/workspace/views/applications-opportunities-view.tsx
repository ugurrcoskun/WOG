"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  Archive,
  Asterisk,
  Award,
  CheckCircle2,
  CheckSquare,
  ChevronRight,
  Compass,
  Edit3,
  ExternalLink,
  FileCheck2,
  FileText,
  Layers,
  MessageSquare,
  Plus,
  Search,
  Share2,
  Sparkle,
  Trash2,
} from "lucide-react";
import { Button } from "@/components/glass/button";
import { Card } from "@/components/glass/card";
import { SegmentedControl, SegmentedControlItem } from "@/components/glass/segmented-control";
import { WorkspaceApiError } from "../api-client";
import { formatRelativeDue, formatShortDate } from "../date-utils";
import {
  APPLICATION_STATES,
  APPLICATION_STATUS_META,
  OPPORTUNITY_STATUS_META,
  canWriteWorkspace,
  getEntryStatusDisplay,
  readApplicationAnswers,
  readApplicationDocs,
  readStringData,
  type ApplicationDocItem,
  type EntryKind,
  type WorkspaceEntry,
  type WorkspaceInfo,
} from "../types";
import { ApplicationAnswers, type UpdateApplication } from "./application-answers";
import MobileApplications, { ApplicationStatus } from "./mobile-applications";
import { EmptyState, ScopeBadge, StatusBadge } from "../ui-primitives";

const applicationFilters = [
  { id: "all", label: "Tümü" },
  { id: "submitted", label: "Başvuruldu" },
  { id: "preparing", label: "İncelenecek" },
] as const;
type AppFilterGroup = (typeof applicationFilters)[number]["id"];

function ApplicationSource({ name }: { name: string }) {
  const source = name.toLowerCase();
  const Icon = source === "gemini" ? Sparkle : source === "claude" ? Asterisk : MessageSquare;
  return <span className="wog-application-source"><Icon size={17} aria-hidden />{name}</span>;
}

export function ApplicationsView({
  activeWorkspace,
  records,
  applications,
  projects,
  timezone,
  selectedAppId,
  railToggleSlot,
  archiveOverview,
  onSelectAppId,
  onOpenCreate,
  onUpdateApplication,
  onCreateFollowUpTask,
  onToggleTask,
  onEditEntry,
  onShareEntry,
  onDeleteEntry,
}: {
  activeWorkspace: WorkspaceInfo;
  records: WorkspaceEntry[];
  applications: WorkspaceEntry[];
  projects: WorkspaceEntry[];
  timezone: string;
  selectedAppId: string | null;
  railToggleSlot?: React.ReactNode;
  archiveOverview?: React.ReactNode;
  onSelectAppId: (id: string | null) => void;
  onOpenCreate: (kind?: EntryKind) => void;
  onUpdateApplication: UpdateApplication;
  onCreateFollowUpTask: (app: WorkspaceEntry, taskTitle: string) => Promise<boolean>;
  onToggleTask: (task: WorkspaceEntry) => Promise<void>;
  onEditEntry: (entry: WorkspaceEntry) => void;
  onShareEntry: (entry: WorkspaceEntry) => void;
  onDeleteEntry: (entry: WorkspaceEntry) => void;
}) {
  const canWrite = canWriteWorkspace(activeWorkspace);
  const [filterGroup, setFilterGroup] = useState<AppFilterGroup>("all");
  const [searchQuery, setSearchQuery] = useState("");

  const projectMap = useMemo(() => {
    const m = new Map<string, string>();
    for (const p of projects) m.set(p.id, p.title);
    return m;
  }, [projects]);

  const filteredApps = useMemo(() => {
    const q = searchQuery.trim().toLocaleLowerCase("tr");
    return applications.filter((app) => {
      if (filterGroup === "preparing") {
        if (!["discovered", "researching", "drafting", "ready", "unknown"].includes(app.status)) {
          return false;
        }
      } else if (filterGroup === "submitted") {
        if (!["submitted", "awaiting_response", "interview"].includes(app.status)) {
          return false;
        }
      }

      if (
        q &&
        !app.title.toLocaleLowerCase("tr").includes(q) &&
        !app.body.toLocaleLowerCase("tr").includes(q) &&
        !readStringData(app.data, "source_platform").toLocaleLowerCase("tr").includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [applications, filterGroup, searchQuery]);

  const activeApp = useMemo(
    () =>
      applications.find((a) => a.id === selectedAppId) ?? applications[0] ?? null,
    [applications, selectedAppId]
  );

  const followUpTasks = useMemo(() => {
    if (!activeApp) return [];
    return records.filter(
      (r) =>
        r.kind === "task" &&
        (r.application_id === activeApp.id || readStringData(r.data, "application_id") === activeApp.id ||
          (activeApp.project_id && r.project_id === activeApp.project_id))
    );
  }, [records, activeApp]);

  return (
    <>
      <MobileApplications scope={activeWorkspace} applications={applications} projects={projectMap}
        tasks={records.filter(record=>record.kind==="task" && (record.application_id || readStringData(record.data,"application_id")))}
        selected={selectedAppId} canWrite={canWrite} onSelect={onSelectAppId} onCreate={()=>onOpenCreate("application")}
        onEdit={onEditEntry} onShare={onShareEntry} onDelete={onDeleteEntry} onUpdate={onUpdateApplication}
        onToggleTask={onToggleTask} onAddTask={onCreateFollowUpTask}/>
      <div className="wog-desktop-applications">
        <header className="wog-page-header wog-application-page-header">
          <h1 className="wog-page-title">Başvurular</h1>
          <div className="wog-application-toolbar">
            <label className="wog-application-search glass-liquid">
              <Search size={17} aria-hidden />
              <input type="search" value={searchQuery} onChange={event => setSearchQuery(event.target.value)}
                placeholder="Program ara…" aria-label="Başvurularda ara" />
            </label>
            {canWrite && (
              <Button type="button" variant="glass" onClick={() => onOpenCreate("application")}>
                <Plus className="size-4" /> Başvuru
              </Button>
            )}
            {railToggleSlot}
          </div>
        </header>

        <SegmentedControl className="wog-application-filter glass-liquid" aria-label="Başvuru aşaması filtresi"
          value={filterGroup} onValueChange={value => {
            if (applicationFilters.some(filter => filter.id === value)) setFilterGroup(value as AppFilterGroup);
          }}>
          {applicationFilters.map(filter => (
            <SegmentedControlItem key={filter.id} value={filter.id}>{filter.label}</SegmentedControlItem>
          ))}
        </SegmentedControl>

        <Card asChild elevation="flat" className="wog-application-table-pane">
          <section aria-label="Başvuru tablosu">
            {filteredApps.length === 0 ? (
              <div className="wog-application-empty">
                <p>Bu filtrede başvuru yok.</p>
                {canWrite && (
                  <Button variant="glass" onClick={() => onOpenCreate("application")}>Başvuru ekle</Button>
                )}
              </div>
            ) : (
              <div className="wog-table-wrap">
                <table className="wog-table wog-application-table">
                  <thead>
                    <tr>
                      <th scope="col">Program</th>
                      <th scope="col">Proje</th>
                      <th scope="col">Durum</th>
                      <th scope="col">Kaynak</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredApps.map(app => {
                      const project = app.project_id ? projectMap.get(app.project_id) : undefined;
                      const source = readStringData(app.data, "source_platform", "Manuel");
                      return (
                        <tr key={app.id} data-selected={app.id === activeApp?.id} onClick={() => onSelectAppId(app.id)}>
                          <td>
                            <button type="button" onClick={event => {
                              event.stopPropagation();
                              onSelectAppId(app.id);
                            }}>
                              {project ? <Layers size={19} aria-hidden /> : <Award size={19} aria-hidden />}
                              {app.title}
                            </button>
                          </td>
                          <td>{project || "—"}</td>
                          <td><ApplicationStatus record={app} /></td>
                          <td>
                            <span className="wog-application-source-cell">
                              <ApplicationSource name={source} />
                              <ChevronRight size={16} aria-hidden />
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </Card>

        {activeApp && (
          <Card asChild className="wog-application-detail-pane xl:hidden p-5" elevation="flat">
            <section aria-label="Seçili başvuru detayı">
              <ApplicationDetailInspector
                key={activeApp.id}
                app={activeApp}
                canWrite={canWrite}
                timezone={timezone}
                followUpTasks={followUpTasks}
                onUpdateApplication={onUpdateApplication}
                onCreateFollowUpTask={onCreateFollowUpTask}
                onToggleTask={onToggleTask}
                onEditEntry={onEditEntry}
                onShareEntry={onShareEntry}
                onDeleteEntry={onDeleteEntry}
              />
            </section>
          </Card>
        )}

        {activeWorkspace.type === "personal" && (archiveOverview ?? (
          <Card asChild size="sm" elevation="flat" className="wog-application-archive-link">
            <Link href="/archive">
              <Archive size={22} aria-hidden />
              <span><strong>Sohbet arşivi</strong><small>ChatGPT, Claude ve Gemini dışa aktarımları</small></span>
              <ChevronRight size={19} aria-hidden />
            </Link>
          </Card>
        ))}
      </div>
    </>
  );
}

function InspectorSection({ label, icon, preview, children }: {
  label: string;
  icon: React.ReactNode;
  preview?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <details className="wog-application-inspector-section">
      <summary>
        {icon}
        <span>{label}</span>
        <ChevronRight size={16} aria-hidden />
        {preview && <span className="wog-application-inspector-preview">{preview}</span>}
      </summary>
      <div className="wog-application-inspector-content">{children}</div>
    </details>
  );
}

export function ApplicationDetailInspector({
  app,
  canWrite,
  timezone,
  followUpTasks,
  onUpdateApplication,
  onCreateFollowUpTask,
  onToggleTask,
  onEditEntry,
  onShareEntry,
  onDeleteEntry,
}: {
  app: WorkspaceEntry;
  canWrite: boolean;
  timezone: string;
  followUpTasks: WorkspaceEntry[];
  onUpdateApplication: UpdateApplication;
  onCreateFollowUpTask: (app: WorkspaceEntry, taskTitle: string) => Promise<boolean>;
  onToggleTask: (task: WorkspaceEntry) => Promise<void>;
  onEditEntry: (entry: WorkspaceEntry) => void;
  onShareEntry: (entry: WorkspaceEntry) => void;
  onDeleteEntry: (entry: WorkspaceEntry) => void;
}) {
  const answers = useMemo(() => readApplicationAnswers(app.data), [app.data]);
  const docs = useMemo(() => readApplicationDocs(app.data), [app.data]);
  const sourcePlatform = readStringData(app.data, "source_platform", "Manuel");
  const sourceTitle = readStringData(app.data, "source_title");
  const nextStep = readStringData(app.data, "next_step");

  const [pendingConfirmStatus, setPendingConfirmStatus] = useState<string | null>(null);
  const [docName, setDocName] = useState("");
  const [followUpTitle, setFollowUpTitle] = useState("");
  const [busy, setBusy] = useState(false);

  async function handleStatusChange(nextStatus: string) {
    if (!canWrite || nextStatus === app.status) return;
    setBusy(true);
    try {
      if (await onUpdateApplication(app, { status: nextStatus }, false)) {
        setPendingConfirmStatus(null);
      }
    } catch (err) {
      if (err instanceof WorkspaceApiError && err.code === "needs_confirmation") {
        setPendingConfirmStatus(nextStatus);
      }
    } finally {
      setBusy(false);
    }
  }

  async function confirmSubmittedStatus() {
    if (!pendingConfirmStatus) return;
    setBusy(true);
    try {
      if (await onUpdateApplication(app, { status: pendingConfirmStatus }, true)) {
        setPendingConfirmStatus(null);
      }
    } finally {
      setBusy(false);
    }
  }

  async function addDoc(event: React.FormEvent) {
    event.preventDefault();
    if (!docName.trim() || !canWrite) return;
    const nextDoc: ApplicationDocItem = {
      id: `doc-${Date.now()}`,
      name: docName.trim(),
      note: "",
    };
    setBusy(true);
    try {
      if (await onUpdateApplication(app, {
        data: { ...app.data, documents: [...docs, nextDoc].map(doc => ({ key: doc.id, name: doc.name, note: doc.note })) },
      })) setDocName("");
    } finally {
      setBusy(false);
    }
  }

  async function removeDoc(id: string) {
    if (!canWrite) return;
    await onUpdateApplication(app, {
      data: { ...app.data, documents: docs.filter(doc => doc.id !== id).map(doc => ({ key: doc.id, name: doc.name, note: doc.note })) },
    });
  }

  async function submitFollowUp(event: React.FormEvent) {
    event.preventDefault();
    const clean = followUpTitle.trim() || `${app.title} — geri dönüşü kontrol et`;
    setBusy(true);
    try {
      if (await onCreateFollowUpTask(app, clean)) setFollowUpTitle("");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="wog-application-inspector">
      <header className="wog-application-inspector-head">
        <div className="min-w-0">
          <h3>{app.title}</h3>
          <div className="flex flex-wrap items-center gap-2 mt-1.5">
            {canWrite ? (
              <select
                className="wog-application-status wog-application-stage"
                aria-label="Aşama güncelle"
                disabled={busy}
                value={app.status}
                onChange={(event) => void handleStatusChange(event.target.value)}
              >
                {APPLICATION_STATES.map((status) => (
                  <option key={status} value={status}>
                    {status === "drafting" ? "Taslak" : APPLICATION_STATUS_META[status].label}
                  </option>
                ))}
              </select>
            ) : <ApplicationStatus record={app} />}
            {app.due_at && (
              <span className="text-xs tabular-nums" style={{ color: "var(--muted)" }}>
                Son: {formatShortDate(app.due_at, timezone)}
              </span>
            )}
          </div>
        </div>
        <div className="wog-application-inspector-actions">
          {canWrite && <Button variant="ghost" size="icon" onClick={() => onEditEntry(app)}
            aria-label="Başvuruyu düzenle"><Edit3 className="size-4" /></Button>}
          <Button variant="ghost" size="icon" onClick={() => onShareEntry(app)}
            aria-label="Başka alana kopyala"><Share2 className="size-4" /></Button>
          {canWrite && <Button variant="ghost" size="icon" onClick={() => onDeleteEntry(app)}
            aria-label="Başvuruyu sil"><Trash2 className="size-4" /></Button>}
        </div>
      </header>

      {pendingConfirmStatus && (
        <div className="wog-callout surface-tint-attention flex flex-col gap-2" role="alert">
          <div className="flex items-start gap-2 text-xs">
            <AlertTriangle size={15} className="shrink-0 mt-0.5" />
            <span>
              Bu başvuruyu gerçekten dış platformda gönderdiğinizi onaylıyor musunuz?
            </span>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              className="glass-btn glass-btn-primary glass-btn-sm"
              disabled={busy}
              onClick={() => void confirmSubmittedStatus()}
            >
              <CheckCircle2 size={13} /> Gönderimi doğrula
            </button>
            <button
              type="button"
              className="glass-btn glass-btn-sm"
              onClick={() => setPendingConfirmStatus(null)}
            >
              Vazgeç
            </button>
          </div>
        </div>
      )}

      <InspectorSection label="Form cevapları" icon={<FileText size={18} aria-hidden />}
        preview={answers.length > 0 ? `${answers.length} kayıtlı yanıt` : undefined}>
        <ApplicationAnswers app={app} canWrite={canWrite} onUpdate={onUpdateApplication} />
      </InspectorSection>

      <InspectorSection label="Belgeler" icon={<FileCheck2 size={18} aria-hidden />}
        preview={docs.length > 0 && docs.slice(0, 3).map(doc => (
          <span key={doc.id} className="wog-application-source"><FileText size={15} aria-hidden />{doc.name}</span>
        ))}>
        <Link
          href={`/documents?workspace=${encodeURIComponent(app.workspace_id)}&record=${encodeURIComponent(app.id)}&from=applications`}
          className="glass-btn glass-btn-sm w-fit"
        >
          Dosya yükle / yönet
        </Link>
        {docs.length > 0 && (
          <div className="flex flex-col gap-1.5">
            {docs.map((doc) => (
              <div key={doc.id} className="flex items-center justify-between text-xs py-1">
                <span className="inline-flex items-center gap-1.5 font-medium">
                  <FileText size={13} /> {doc.name}
                </span>
                {canWrite && (
                  <button
                    type="button"
                    className="bg-transparent border-0 p-0 cursor-pointer text-xs"
                    style={{ color: "var(--muted)" }}
                    onClick={() => void removeDoc(doc.id)}
                    aria-label={`${doc.name} belgesini kaldır`}
                  >
                    Kaldır
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
        {canWrite && (
          <form onSubmit={addDoc} className="flex items-center gap-1.5">
            <input
              type="text"
              className="glass-input text-xs"
              style={{ minHeight: 32, padding: "4px 10px" }}
              value={docName}
              onChange={(e) => setDocName(e.target.value)}
              placeholder="Örn: Özgeçmiş.pdf"
              aria-label="Belge adı ekle"
            />
            <button type="submit" className="glass-btn glass-btn-sm" disabled={busy || !docName.trim()}>
              Ekle
            </button>
          </form>
        )}
      </InspectorSection>

      <InspectorSection label="Kaynak" icon={<MessageSquare size={18} aria-hidden />}
        preview={sourceTitle || <ApplicationSource name={sourcePlatform} />}>
        <div className="text-xs" style={{ color: "var(--ink-secondary)" }}>
          Kaynak: <strong>{sourcePlatform}</strong>
        </div>
        {app.url && (
          <a
            href={app.url}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-xs font-semibold"
            style={{ color: "var(--action)" }}
          >
            Resmi başvuru sayfası <ExternalLink size={12} />
          </a>
        )}
        {app.body && (
          <p className="m-0 mt-1 text-xs whitespace-pre-wrap" style={{ color: "var(--muted)" }}>
            {app.body}
          </p>
        )}
      </InspectorSection>

      {(canWrite || followUpTasks.length > 0 || nextStep) && (
        <InspectorSection label="Takip görevi" icon={<CheckSquare size={18} aria-hidden />}
          preview={followUpTasks[0]?.title || nextStep}>
          {nextStep && <p className="m-0 text-xs">{nextStep}</p>}
          {followUpTasks.map((task) => (
            <label key={task.id} className="flex items-center gap-2 text-xs cursor-pointer">
              <input
                type="checkbox"
                className="wog-checkbox"
                checked={task.status === "done"}
                disabled={!canWrite}
                onChange={() => void onToggleTask(task)}
              />
              <span style={task.status === "done" ? { textDecoration: "line-through" } : undefined}>
                {task.title}
              </span>
            </label>
          ))}
          {canWrite && (
            <form onSubmit={submitFollowUp} className="flex items-center gap-1.5">
              <input
                type="text"
                className="glass-input text-xs"
                style={{ minHeight: 32, padding: "4px 10px" }}
                value={followUpTitle}
                onChange={(event) => setFollowUpTitle(event.target.value)}
                placeholder="Geri dönüşü kontrol et…"
                aria-label="Takip görevi başlığı"
              />
              <button type="submit" className="glass-btn glass-btn-sm" disabled={busy}>
                + Görev
              </button>
            </form>
          )}
        </InspectorSection>
      )}
    </div>
  );
}

export function OpportunitiesView({
  activeWorkspace,
  records,
  timezone,
  railToggleSlot,
  onOpenCreate,
  onConvertToApplication,
  onInspectEntry,
  onEditEntry,
  onShareEntry,
  onDeleteEntry,
}: {
  activeWorkspace: WorkspaceInfo;
  records: WorkspaceEntry[];
  timezone: string;
  railToggleSlot?: React.ReactNode;
  onOpenCreate: (kind?: EntryKind) => void;
  onConvertToApplication: (opportunity: WorkspaceEntry) => Promise<void>;
  onInspectEntry: (entry: WorkspaceEntry) => void;
  onEditEntry: (entry: WorkspaceEntry) => void;
  onShareEntry: (entry: WorkspaceEntry) => void;
  onDeleteEntry: (entry: WorkspaceEntry) => void;
}) {
  const canWrite = canWriteWorkspace(activeWorkspace);
  const [stageFilter, setStageFilter] = useState<string>("all");
  const [convertingId, setConvertingId] = useState<string | null>(null);

  const opportunities = useMemo(
    () =>
      records
        .filter((r) => r.kind === "opportunity")
        .sort((a, b) => {
          const da = a.due_at ? Date.parse(a.due_at) : Number.MAX_SAFE_INTEGER;
          const db = b.due_at ? Date.parse(b.due_at) : Number.MAX_SAFE_INTEGER;
          return da - db;
        }),
    [records]
  );

  const filtered = useMemo(() => {
    if (stageFilter === "all") return opportunities;
    return opportunities.filter((o) => o.status === stageFilter);
  }, [opportunities, stageFilter]);

  return (
    <div className="flex flex-col gap-5">
      <header className="wog-page-header">
        <div>
          <h1 className="wog-page-title">Fırsatlar</h1>
          <div className="flex flex-wrap items-center gap-2 mt-1.5">
            <ScopeBadge workspace={activeWorkspace} showRole />
            <span className="text-sm" style={{ color: "var(--muted)" }}>
              Keşfedilen açık çağrılar, uygunluk değerlendirmesi ve taslak başvuruya dönüştürme
            </span>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {canWrite && (
            <button
              type="button"
              className="glass-btn glass-btn-primary"
              onClick={() => onOpenCreate("opportunity")}
            >
              <Plus size={16} /> Fırsat ekle
            </button>
          )}
          {railToggleSlot}
        </div>
      </header>

      <div>
        <div className="glass-segmented" role="tablist" aria-label="Fırsat aşaması">
          <button
            type="button"
            role="tab"
            aria-selected={stageFilter === "all"}
            className="glass-segment-btn"
            onClick={() => setStageFilter("all")}
          >
            Tümü ({opportunities.length})
          </button>
          {Object.entries(OPPORTUNITY_STATUS_META).map(([key, meta]) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={stageFilter === key}
              className="glass-segment-btn"
              onClick={() => setStageFilter(key)}
            >
              {meta.label}
            </button>
          ))}
        </div>
      </div>

      <section className="glass-panel wog-section-card" aria-label="Fırsat listesi">
        {filtered.length === 0 ? (
          <EmptyState
            icon={<Compass size={22} />}
            title="Henüz fırsat kaydı bulunmuyor"
            description="İlgilendiğiniz burs, hibe, yarışma veya açık çağrıları kaydedin; uygun olanları tek tıkla Başvurular modülüne taşıyın."
            actionLabel={canWrite ? "Yeni fırsat ekle" : undefined}
            onAction={canWrite ? () => onOpenCreate("opportunity") : undefined}
          />
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            {filtered.map((opp) => {
              const st = getEntryStatusDisplay(opp);
              const category = readStringData(opp.data, "category", "Çağrı");
              const eligibility = readStringData(opp.data, "eligibility");
              const source = readStringData(opp.data, "source_label", "Manuel");
              const alreadyConverted = opp.status === "converted";

              return (
                <div key={opp.id} className="glass-card p-4 flex flex-col justify-between gap-3">
                  <div className="flex flex-col gap-2">
                    <div className="flex items-start justify-between gap-2">
                      <button
                        type="button"
                        className="text-left bg-transparent border-0 p-0 cursor-pointer"
                        onClick={() => onInspectEntry(opp)}
                      >
                        <strong className="text-base font-bold leading-snug">{opp.title}</strong>
                      </button>
                      <StatusBadge label={st.label} tone={st.tone} />
                    </div>

                    <div className="flex flex-wrap items-center gap-2 text-xs" style={{ color: "var(--muted)" }}>
                      <span>{category}</span>
                      <span>• Kaynak: {source}</span>
                      {opp.due_at && (
                        <span className="tabular-nums font-semibold" style={{ color: "var(--attention)" }}>
                          • {formatRelativeDue(opp.due_at, timezone).text}
                        </span>
                      )}
                    </div>

                    {eligibility && (
                      <div className="text-xs p-2.5 rounded-xl" style={{ background: "var(--glass-elevated)" }}>
                        <strong>Uygunluk:</strong> {eligibility}
                      </div>
                    )}

                    {opp.body && (
                      <p className="m-0 text-xs leading-relaxed" style={{ color: "var(--ink-secondary)" }}>
                        {opp.body}
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2" style={{ borderTop: "1px solid var(--divider)" }}>
                    <div className="flex items-center gap-1.5">
                      {opp.url && (
                        <a
                          href={opp.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="glass-btn glass-btn-sm"
                        >
                          Çağrı <ExternalLink size={13} />
                        </a>
                      )}
                      {canWrite && !alreadyConverted && (
                        <button
                          type="button"
                          className="glass-btn glass-btn-primary glass-btn-sm"
                          disabled={convertingId === opp.id}
                          onClick={async () => {
                            setConvertingId(opp.id);
                            try {
                              await onConvertToApplication(opp);
                            } finally {
                              setConvertingId(null);
                            }
                          }}
                        >
                          <Award size={13} />{" "}
                          {convertingId === opp.id ? "Dönüştürülüyor…" : "Başvuruya dönüştür"}
                        </button>
                      )}
                    </div>

                    <div className="flex items-center gap-1">
                      {canWrite && (
                        <button
                          type="button"
                          className="glass-btn glass-btn-sm"
                          onClick={() => onEditEntry(opp)}
                          aria-label="Fırsatı düzenle"
                        >
                          <Edit3 size={13} />
                        </button>
                      )}
                      <button
                        type="button"
                        className="glass-btn glass-btn-sm"
                        onClick={() => onShareEntry(opp)}
                        aria-label="Başka alana kopyala"
                      >
                        <Share2 size={13} />
                      </button>
                      {canWrite && (
                        <button
                          type="button"
                          className="glass-btn glass-btn-danger glass-btn-sm"
                          onClick={() => onDeleteEntry(opp)}
                          aria-label="Fırsatı sil"
                        >
                          <Trash2 size={13} />
                        </button>
                      )}
                    </div>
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
