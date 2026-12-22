"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  Copy,
  ExternalLink,
  Lock,
  Share2,
  Users,
} from "lucide-react";
import {
  WorkspaceApiError,
  createWorkspaceRecord,
  fetchWorkspaceMembers,
  updateWorkspaceRecord,
} from "./api-client";
import {
  defaultEventSlot,
  fromDateTimeLocalValue,
  shiftIsoByMinutes,
  toDateTimeLocalValue,
  todayIsoDate,
} from "./date-utils";
import {
  APPLICATION_STATES,
  APPLICATION_STATUS_META,
  CAPTURE_PLATFORMS,
  ENTRY_KINDS,
  KIND_LABELS,
  OPPORTUNITY_STATUS_META,
  POST_SUBMIT_APPLICATION_STATES,
  RECURRENCE_LABELS,
  ROLE_LABELS,
  canWriteWorkspace,
  readStringArrayData,
  readStringData,
  type EntryKind,
  type RecordDraftFields,
  type WorkspaceEntry,
  type WorkspaceInfo,
  type WorkspaceMember,
} from "./types";
import { ModalDialog, ScopeBadge } from "./ui-primitives";

function normalizeWebUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (/^[a-z0-9.-]+\.[a-z]{2,}(\/.*)?$/i.test(trimmed)) {
    return `https://${trimmed}`;
  }
  return trimmed;
}

function defaultStatusForKind(kind: EntryKind): string {
  switch (kind) {
    case "task":
      return "open";
    case "application":
      return "drafting";
    case "opportunity":
      return "discovered";
    default:
      return "active";
  }
}

type RecordEditorModalProps = {
  open: boolean;
  mode: "create" | "edit";
  initialKind?: EntryKind;
  entry?: WorkspaceEntry | null;
  activeWorkspace: WorkspaceInfo;
  workspaces: WorkspaceInfo[];
  projects: WorkspaceEntry[];
  activeMembers: WorkspaceMember[];
  timezone: string;
  defaultDateIso?: string;
  defaultProjectId?: string | null;
  onClose: () => void;
  onSaved: (record: WorkspaceEntry, targetWorkspaceId: string, action: "created" | "updated") => void;
  onOpenExisting?: (recordId: string) => void;
  onStaleRefresh?: (workspaceId: string) => void;
};

export function RecordEditorModal(props: RecordEditorModalProps) {
  if (!props.open) return null;

  const formKey =
    props.mode === "edit" && props.entry
      ? `edit-${props.entry.id}-${props.entry.revision}`
      : `create-${props.initialKind ?? "task"}-${props.activeWorkspace.id}-${props.defaultDateIso ?? ""}-${props.defaultProjectId ?? ""}`;

  return <RecordEditorFormInner key={formKey} {...props} />;
}

function RecordEditorFormInner({
  open,
  mode,
  initialKind = "task",
  entry,
  activeWorkspace,
  workspaces,
  projects,
  activeMembers,
  timezone,
  defaultDateIso,
  defaultProjectId,
  onClose,
  onSaved,
  onOpenExisting,
  onStaleRefresh,
}: RecordEditorModalProps) {
  const isEdit = mode === "edit" && Boolean(entry);
  const startKind: EntryKind = isEdit && entry ? entry.kind : initialKind;
  const baseDate = defaultDateIso ?? todayIsoDate(timezone);
  const initialSlot = defaultEventSlot(baseDate, 14, timezone);

  const [targetWorkspaceId, setTargetWorkspaceId] = useState<string>(() => {
    if (isEdit && entry) return entry.workspace_id;
    return canWriteWorkspace(activeWorkspace)
      ? activeWorkspace.id
      : workspaces.find((w) => canWriteWorkspace(w))?.id ?? activeWorkspace.id;
  });
  const [kind, setKind] = useState<EntryKind>(startKind);
  const [title, setTitle] = useState<string>(() => (isEdit && entry ? entry.title : ""));
  const [body, setBody] = useState<string>(() => (isEdit && entry ? entry.body : ""));
  const [status, setStatus] = useState<string>(() =>
    isEdit && entry ? entry.status || defaultStatusForKind(entry.kind) : defaultStatusForKind(startKind)
  );
  const [startsLocal, setStartsLocal] = useState<string>(() => {
    if (isEdit && entry) return toDateTimeLocalValue(entry.starts_at, timezone);
    return startKind === "event" ? toDateTimeLocalValue(initialSlot.starts_at, timezone) : "";
  });
  const [endsLocal, setEndsLocal] = useState<string>(() => {
    if (isEdit && entry) return toDateTimeLocalValue(entry.ends_at, timezone);
    return startKind === "event" ? toDateTimeLocalValue(initialSlot.ends_at, timezone) : "";
  });
  const [dueLocal, setDueLocal] = useState<string>(() =>
    isEdit && entry ? toDateTimeLocalValue(entry.due_at, timezone) : ""
  );
  const [urlInput, setUrlInput] = useState<string>(() => (isEdit && entry ? entry.url ?? "" : ""));
  const [projectId, setProjectId] = useState<string>(() =>
    isEdit && entry ? entry.project_id ?? "" : defaultProjectId ?? ""
  );
  const [assigneeId, setAssigneeId] = useState<string>(() =>
    isEdit && entry ? entry.assignee_user_id ?? "" : ""
  );

  // Structured data fields
  const [priority, setPriority] = useState<string>(() =>
    isEdit && entry ? readStringData(entry.data, "priority", "medium") : "medium"
  );
  const [recurrence, setRecurrence] = useState<string>(() =>
    isEdit && entry ? readStringData(entry.data, "recurrence", "none") : "none"
  );
  const [locationText, setLocationText] = useState<string>(() =>
    isEdit && entry ? readStringData(entry.data, "location", "") : ""
  );
  const [folder, setFolder] = useState<string>(() =>
    isEdit && entry ? readStringData(entry.data, "folder", "") : ""
  );
  const [tagsInput, setTagsInput] = useState<string>(() =>
    isEdit && entry ? readStringArrayData(entry.data, "tags").join(", ") : ""
  );
  const [platform, setPlatform] = useState<string>(() =>
    isEdit && entry ? readStringData(entry.data, "platform", "web") : "web"
  );
  const [repoLicense, setRepoLicense] = useState<string>(() =>
    isEdit && entry ? readStringData(entry.data, "repo_license", "") : ""
  );
  const [repoStars, setRepoStars] = useState<string>(() =>
    isEdit && entry ? readStringData(entry.data, "repo_stars", "") : ""
  );
  const [repoActivity, setRepoActivity] = useState<string>(() =>
    isEdit && entry ? readStringData(entry.data, "repo_activity", "") : ""
  );
  const [nextStep, setNextStep] = useState<string>(() =>
    isEdit && entry ? readStringData(entry.data, "next_step", "") : ""
  );
  const [sourcePlatform, setSourcePlatform] = useState<string>(() =>
    isEdit && entry ? readStringData(entry.data, "source_platform", "Manuel") : "Manuel"
  );
  const [category, setCategory] = useState<string>(() =>
    isEdit && entry ? readStringData(entry.data, "category", "Program") : "Program"
  );
  const [eligibility, setEligibility] = useState<string>(() =>
    isEdit && entry ? readStringData(entry.data, "eligibility", "") : ""
  );

  // Cross-workspace member lookup cache
  const [fetchedMembersMap, setFetchedMembersMap] = useState<Record<string, WorkspaceMember[]>>({});

  // Server validation / confirmation states
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string>("");
  const [needsSubmitConfirm, setNeedsSubmitConfirm] = useState(false);
  const [needsOverlapConfirm, setNeedsOverlapConfirm] = useState(false);
  const [duplicateId, setDuplicateId] = useState<string | null>(null);

  const selectedWorkspace = useMemo(
    () => workspaces.find((w) => w.id === targetWorkspaceId) ?? activeWorkspace,
    [workspaces, targetWorkspaceId, activeWorkspace]
  );

  const availableMembers =
    targetWorkspaceId === activeWorkspace.id
      ? activeMembers
      : fetchedMembersMap[targetWorkspaceId] ?? [];

  const availableProjects = useMemo(
    () => projects.filter((p) => p.workspace_id === targetWorkspaceId),
    [projects, targetWorkspaceId]
  );

  useEffect(() => {
    if (
      targetWorkspaceId === activeWorkspace.id ||
      selectedWorkspace.type !== "team" ||
      fetchedMembersMap[targetWorkspaceId] !== undefined
    ) {
      return;
    }
    const controller = new AbortController();
    fetchWorkspaceMembers(targetWorkspaceId, controller.signal)
      .then((res) => {
        if (!controller.signal.aborted) {
          setFetchedMembersMap((prev) => ({ ...prev, [targetWorkspaceId]: res.members }));
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setFetchedMembersMap((prev) => ({ ...prev, [targetWorkspaceId]: [] }));
        }
      });
    return () => controller.abort();
  }, [targetWorkspaceId, activeWorkspace.id, selectedWorkspace.type, fetchedMembersMap]);

  function handleKindChange(nextKind: EntryKind) {
    setKind(nextKind);
    setStatus(defaultStatusForKind(nextKind));
    setNeedsSubmitConfirm(false);
    setNeedsOverlapConfirm(false);
    setErrorMsg("");
    if (nextKind === "event" && !startsLocal) {
      const slot = defaultEventSlot(defaultDateIso ?? todayIsoDate(timezone), 14, timezone);
      setStartsLocal(toDateTimeLocalValue(slot.starts_at, timezone));
      setEndsLocal(toDateTimeLocalValue(slot.ends_at, timezone));
    }
  }

  function buildPayload(): RecordDraftFields | null {
    const cleanTitle = title.trim();
    if (!cleanTitle) {
      setErrorMsg("Lütfen bir başlık girin.");
      return null;
    }

    const normalizedUrl = normalizeWebUrl(urlInput);
    if (normalizedUrl && !/^https?:\/\/.+/i.test(normalizedUrl)) {
      setErrorMsg("Bağlantı http:// veya https:// ile başlamalıdır.");
      return null;
    }

    const startsIso = kind === "event" ? fromDateTimeLocalValue(startsLocal, timezone) : null;
    const endsIso = kind === "event" ? fromDateTimeLocalValue(endsLocal, timezone) : null;
    if (kind === "event") {
      if (!startsIso || !endsIso) {
        setErrorMsg("Etkinlik için başlangıç ve bitiş zamanı seçin.");
        return null;
      }
      if (Date.parse(endsIso) <= Date.parse(startsIso)) {
        setErrorMsg("Bitiş saati başlangıç saatinden sonra olmalıdır.");
        return null;
      }
    }

    const dueIso =
      kind === "task" || kind === "application" || kind === "opportunity"
        ? fromDateTimeLocalValue(dueLocal, timezone)
        : null;

    const tags = tagsInput
      .split(",")
      .map((item) => item.trim())
      .filter((item) => item.length > 0);

    const existingData = isEdit && entry ? { ...entry.data } : {};
    const nextData: Record<string, unknown> = { ...existingData };

    if (tags.length > 0) nextData.tags = tags;
    else delete nextData.tags;

    if (kind === "task") {
      nextData.priority = priority;
      nextData.recurrence = recurrence;
    } else if (kind === "event") {
      if (locationText.trim()) nextData.location = locationText.trim();
      else delete nextData.location;
    } else if (kind === "note") {
      if (folder.trim()) nextData.folder = folder.trim();
      else delete nextData.folder;
    } else if (kind === "capture") {
      nextData.platform = platform;
      nextData.priority = priority;
      if (platform === "github") {
        if (repoLicense.trim()) nextData.repo_license = repoLicense.trim();
        if (repoStars.trim()) nextData.repo_stars = repoStars.trim();
        if (repoActivity.trim()) nextData.repo_activity = repoActivity.trim();
      }
    } else if (kind === "application") {
      nextData.source_platform = sourcePlatform;
      if (nextStep.trim()) nextData.next_step = nextStep.trim();
      else delete nextData.next_step;
    } else if (kind === "opportunity") {
      nextData.category = category;
      nextData.source_label = sourcePlatform;
      if (eligibility.trim()) nextData.eligibility = eligibility.trim();
      else delete nextData.eligibility;
    }

    return {
      kind,
      title: cleanTitle,
      body,
      status,
      starts_at: startsIso,
      ends_at: endsIso,
      due_at: dueIso,
      timezone,
      url: normalizedUrl,
      project_id: projectId || null,
      assignee_user_id: selectedWorkspace.type === "team" && assigneeId ? assigneeId : null,
      data: nextData,
    };
  }

  async function submitRecord(options?: { confirmed?: boolean; allow_overlap?: boolean }) {
    if (!canWriteWorkspace(selectedWorkspace)) {
      setErrorMsg("İzleyici rolünde olduğunuz çalışma alanına kayıt eklenemez.");
      return;
    }
    const fields = buildPayload();
    if (!fields) return;

    setBusy(true);
    setErrorMsg("");
    setDuplicateId(null);

    try {
      if (isEdit && entry) {
        const res = await updateWorkspaceRecord({
          workspace_id: entry.workspace_id,
          id: entry.id,
          revision: entry.revision,
          fields,
          confirmed: options?.confirmed,
          allow_overlap: options?.allow_overlap,
        });
        onSaved(res.record, entry.workspace_id, "updated");
        onClose();
      } else {
        const res = await createWorkspaceRecord({
          workspace_id: targetWorkspaceId,
          fields,
          confirmed: options?.confirmed,
          allow_overlap: options?.allow_overlap,
        });
        onSaved(res.record, targetWorkspaceId, "created");
        onClose();
      }
    } catch (err) {
      if (err instanceof WorkspaceApiError) {
        if (err.code === "needs_confirmation") {
          setNeedsSubmitConfirm(true);
          setErrorMsg(err.message);
          return;
        }
        if (err.code === "conflict") {
          setNeedsOverlapConfirm(true);
          setErrorMsg(err.message);
          return;
        }
        if (err.code === "duplicate") {
          setDuplicateId(err.recordId ?? null);
          setErrorMsg(err.message || "Bu kayıt zaten mevcut, tekrar oluşturulmadı.");
          return;
        }
        if (err.code === "stale") {
          setErrorMsg("Kayıt başka bir oturumda güncellendi. Veriler yenilendi.");
          onStaleRefresh?.(targetWorkspaceId);
          return;
        }
        setErrorMsg(err.message);
      } else {
        setErrorMsg("Kayıt sunucuya iletilemedi. Bağlantınızı kontrol edin.");
      }
    } finally {
      setBusy(false);
    }
  }

  function shiftEventOneHour() {
    const startIso = fromDateTimeLocalValue(startsLocal, timezone);
    const endIso = fromDateTimeLocalValue(endsLocal, timezone);
    const shiftedStart = shiftIsoByMinutes(startIso, 60);
    const shiftedEnd = shiftIsoByMinutes(endIso, 60);
    if (shiftedStart && shiftedEnd) {
      setStartsLocal(toDateTimeLocalValue(shiftedStart, timezone));
      setEndsLocal(toDateTimeLocalValue(shiftedEnd, timezone));
      setNeedsOverlapConfirm(false);
      setErrorMsg("Etkinlik saati 1 saat ileri kaydırıldı. Kontrol edip kaydedebilirsiniz.");
    }
  }

  const isPostSubmitSelection =
    kind === "application" && POST_SUBMIT_APPLICATION_STATES.has(status);

  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      title={isEdit ? `${KIND_LABELS[kind]} Düzenle` : `Yeni ${KIND_LABELS[kind]} Oluştur`}
      subtitle="Hedef çalışma alanı, izinler ve çakışma kuralları sunucuda doğrulanır."
      maxWidth={640}
    >
      <form
        className="wog-form"
        onSubmit={(event) => {
          event.preventDefault();
          void submitRecord();
        }}
      >
        {/* Kind Selector & Target Scope */}
        <div className="flex flex-col gap-3">
          {!isEdit ? (
            <div className="glass-segmented" role="tablist" aria-label="Kayıt türü">
              {ENTRY_KINDS.map((itemKind) => (
                <button
                  key={itemKind}
                  type="button"
                  role="tab"
                  aria-selected={kind === itemKind}
                  className="glass-segment-btn"
                  onClick={() => handleKindChange(itemKind)}
                >
                  {KIND_LABELS[itemKind]}
                </button>
              ))}
            </div>
          ) : (
            <div className="flex items-center justify-between gap-2">
              <ScopeBadge workspace={selectedWorkspace} showRole />
              {entry && (
                <span className="text-xs tabular-nums" style={{ color: "var(--muted)" }}>
                  Sürüm #{entry.revision}
                </span>
              )}
            </div>
          )}

          {!isEdit && (
            <label className="glass-field">
              <span>Hedef çalışma alanı (Kapsam)</span>
              <select
                className="glass-select"
                value={targetWorkspaceId}
                onChange={(e) => {
                  setTargetWorkspaceId(e.target.value);
                  setProjectId("");
                  setAssigneeId("");
                }}
              >
                {workspaces.map((ws) => (
                  <option key={ws.id} value={ws.id} disabled={ws.role === "viewer"}>
                    {ws.type === "personal"
                      ? `${ws.name} (Özel — Yalnızca siz)`
                      : `${ws.name} (Ekip · ${ROLE_LABELS[ws.role]})${
                          ws.role === "viewer" ? " — Salt okunur" : ""
                        }`}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>

        {/* Title */}
        <label className="glass-field">
          <span>{kind === "application" ? "Program / Başvuru adı" : "Başlık"}</span>
          <input
            type="text"
            className="glass-input"
            required
            maxLength={180}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder={
              kind === "event"
                ? "Örn: Ekip ürün değerlendirme toplantısı"
                : kind === "task"
                  ? "Örn: Başvuru niyet mektubunu tamamla"
                  : kind === "application"
                    ? "Örn: Yaratıcı Projeler Bursu"
                    : "Başlık girin…"
            }
          />
        </label>

        {/* Event Fields */}
        {kind === "event" && (
          <>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="glass-field">
                <span>Başlangıç ({timezone})</span>
                <input
                  type="datetime-local"
                  className="glass-input"
                  required
                  value={startsLocal}
                  onChange={(e) => {
                    setStartsLocal(e.target.value);
                    setNeedsOverlapConfirm(false);
                  }}
                />
              </label>
              <label className="glass-field">
                <span>Bitiş ({timezone})</span>
                <input
                  type="datetime-local"
                  className="glass-input"
                  required
                  value={endsLocal}
                  onChange={(e) => {
                    setEndsLocal(e.target.value);
                    setNeedsOverlapConfirm(false);
                  }}
                />
              </label>
            </div>
            <label className="glass-field">
              <span>Konum veya toplantı bağlantısı (isteğe bağlı)</span>
              <input
                type="text"
                className="glass-input"
                maxLength={160}
                value={locationText}
                onChange={(e) => setLocationText(e.target.value)}
                placeholder="Örn: Stüdyo Odası veya çevrimiçi bağlantı"
              />
            </label>
          </>
        )}

        {/* Task Fields */}
        {kind === "task" && (
          <>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <label className="glass-field">
                <span>Durum</span>
                <select
                  className="glass-select"
                  value={status}
                  onChange={(e) => setStatus(e.target.value)}
                >
                  <option value="open">Açık</option>
                  <option value="done">Tamamlandı</option>
                </select>
              </label>
              <label className="glass-field">
                <span>Öncelik</span>
                <select
                  className="glass-select"
                  value={priority}
                  onChange={(e) => setPriority(e.target.value)}
                >
                  <option value="high">Yüksek</option>
                  <option value="medium">Orta</option>
                  <option value="low">Normal</option>
                </select>
              </label>
              <label className="glass-field">
                <span>Tekrar</span>
                <select
                  className="glass-select"
                  value={recurrence}
                  onChange={(e) => setRecurrence(e.target.value)}
                >
                  {Object.entries(RECURRENCE_LABELS).map(([val, label]) => (
                    <option key={val} value={val}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="glass-field">
                <span>Son tarih (Termin)</span>
                <input
                  type="datetime-local"
                  className="glass-input"
                  value={dueLocal}
                  onChange={(e) => setDueLocal(e.target.value)}
                />
              </label>
              {selectedWorkspace.type === "team" && (
                <label className="glass-field">
                  <span>Atanan ekip üyesi</span>
                  <select
                    className="glass-select"
                    value={assigneeId}
                    onChange={(e) => setAssigneeId(e.target.value)}
                  >
                    <option value="">Atamasız</option>
                    {availableMembers.map((member) => (
                      <option key={member.user_id} value={member.user_id}>
                        {member.display_name} ({ROLE_LABELS[member.role]})
                      </option>
                    ))}
                  </select>
                </label>
              )}
            </div>
          </>
        )}

        {/* Note Fields */}
        {kind === "note" && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="glass-field">
              <span>Klasör / Grup</span>
              <input
                type="text"
                className="glass-input"
                maxLength={60}
                value={folder}
                onChange={(e) => setFolder(e.target.value)}
                placeholder="Örn: Ürün, Araştırma, Toplantı"
              />
            </label>
            <label className="glass-field">
              <span>Etiketler (virgülle ayırın)</span>
              <input
                type="text"
                className="glass-input"
                maxLength={140}
                value={tagsInput}
                onChange={(e) => setTagsInput(e.target.value)}
                placeholder="mimari, fikir, yol-haritası"
              />
            </label>
          </div>
        )}

        {/* Capture / Inbox Fields */}
        {kind === "capture" && (
          <>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="glass-field">
                <span>Kaynak / Platform</span>
                <select
                  className="glass-select"
                  value={platform}
                  onChange={(e) => setPlatform(e.target.value)}
                >
                  {CAPTURE_PLATFORMS.map((p) => (
                    <option key={p.value} value={p.value}>
                      {p.label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="glass-field">
                <span>Bağlantı (URL)</span>
                <input
                  type="url"
                  className="glass-input"
                  value={urlInput}
                  onChange={(e) => setUrlInput(e.target.value)}
                  placeholder="https://…"
                />
              </label>
            </div>
            {platform === "github" && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <label className="glass-field">
                  <span>Lisans</span>
                  <input
                    type="text"
                    className="glass-input"
                    value={repoLicense}
                    onChange={(e) => setRepoLicense(e.target.value)}
                    placeholder="MIT / Apache-2.0"
                  />
                </label>
                <label className="glass-field">
                  <span>Yıldız / Olgunluk</span>
                  <input
                    type="text"
                    className="glass-input"
                    value={repoStars}
                    onChange={(e) => setRepoStars(e.target.value)}
                    placeholder="Örn: 14.2k"
                  />
                </label>
                <label className="glass-field">
                  <span>Son aktivite</span>
                  <input
                    type="text"
                    className="glass-input"
                    value={repoActivity}
                    onChange={(e) => setRepoActivity(e.target.value)}
                    placeholder="Örn: Aktif • Bu hafta"
                  />
                </label>
              </div>
            )}
            <label className="glass-field">
              <span>Etiketler (virgülle ayırın)</span>
              <input
                type="text"
                className="glass-input"
                value={tagsInput}
                onChange={(e) => setTagsInput(e.target.value)}
                placeholder="ui, pwa, referans"
              />
            </label>
          </>
        )}

        {/* Project Fields */}
        {kind === "project" && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="glass-field">
              <span>Proje durumu</span>
              <select
                className="glass-select"
                value={status}
                onChange={(e) => setStatus(e.target.value)}
              >
                <option value="active">Aktif</option>
                <option value="archived">Arşivlendi</option>
              </select>
            </label>
            <label className="glass-field">
              <span>Kod deposu / Bağlantı (URL)</span>
              <input
                type="url"
                className="glass-input"
                value={urlInput}
                onChange={(e) => setUrlInput(e.target.value)}
                placeholder="https://github.com/…"
              />
            </label>
          </div>
        )}

        {/* Application Fields */}
        {kind === "application" && (
          <>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="glass-field">
                <span>Başvuru durumu</span>
                <select
                  className="glass-select"
                  value={status}
                  onChange={(e) => {
                    setStatus(e.target.value);
                    setNeedsSubmitConfirm(false);
                  }}
                >
                  {APPLICATION_STATES.map((st) => (
                    <option key={st} value={st}>
                      {APPLICATION_STATUS_META[st].label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="glass-field">
                <span>Son başvuru tarihi</span>
                <input
                  type="datetime-local"
                  className="glass-input"
                  value={dueLocal}
                  onChange={(e) => setDueLocal(e.target.value)}
                />
              </label>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="glass-field">
                <span>Kaynak / Köken</span>
                <select
                  className="glass-select"
                  value={sourcePlatform}
                  onChange={(e) => setSourcePlatform(e.target.value)}
                >
                  <option value="Manuel">Manuel kayıt</option>
                  <option value="ChatGPT">ChatGPT Arşivi</option>
                  <option value="Claude">Claude Arşivi</option>
                  <option value="Gemini">Gemini Arşivi</option>
                  <option value="E-posta">E-posta / Çağrı</option>
                </select>
              </label>
              <label className="glass-field">
                <span>Başvuru sayfası (URL)</span>
                <input
                  type="url"
                  className="glass-input"
                  value={urlInput}
                  onChange={(e) => setUrlInput(e.target.value)}
                  placeholder="https://…"
                />
              </label>
            </div>
            <label className="glass-field">
              <span>Sonraki adım</span>
              <input
                type="text"
                className="glass-input"
                maxLength={160}
                value={nextStep}
                onChange={(e) => setNextStep(e.target.value)}
                placeholder="Örn: Referans mektubunu yükle, sonuç tarihini takip et"
              />
            </label>
            {isPostSubmitSelection && !needsSubmitConfirm && (
              <div className="wog-callout surface-tint-attention flex items-start gap-2.5">
                <AlertTriangle size={17} className="shrink-0 mt-0.5" aria-hidden="true" />
                <span>
                  Gönderim sonrası durum seçtiniz. Taslak aşamasındaki kayıtları yanlışlıkla{" "}
                  <strong>Başvuruldu</strong> olarak işaretlememek için sunucu doğrulama onayı
                  isteyecektir.
                </span>
              </div>
            )}
          </>
        )}

        {/* Opportunity Fields */}
        {kind === "opportunity" && (
          <>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <label className="glass-field">
                <span>Aşama</span>
                <select
                  className="glass-select"
                  value={status}
                  onChange={(e) => setStatus(e.target.value)}
                >
                  {Object.entries(OPPORTUNITY_STATUS_META).map(([val, meta]) => (
                    <option key={val} value={val}>
                      {meta.label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="glass-field">
                <span>Kategori</span>
                <select
                  className="glass-select"
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                >
                  <option value="Program">Program / Fellowship</option>
                  <option value="Burs">Burs / Hibe</option>
                  <option value="Hackathon">Hackathon / Yarışma</option>
                  <option value="Çağrı">Açık Çağrı</option>
                </select>
              </label>
              <label className="glass-field">
                <span>Son tarih</span>
                <input
                  type="datetime-local"
                  className="glass-input"
                  value={dueLocal}
                  onChange={(e) => setDueLocal(e.target.value)}
                />
              </label>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="glass-field">
                <span>Uygunluk özeti</span>
                <input
                  type="text"
                  className="glass-input"
                  maxLength={160}
                  value={eligibility}
                  onChange={(e) => setEligibility(e.target.value)}
                  placeholder="Örn: Erken aşama ürün ekipleri, portfolyo şartı"
                />
              </label>
              <label className="glass-field">
                <span>Çağrı bağlantısı (URL)</span>
                <input
                  type="url"
                  className="glass-input"
                  value={urlInput}
                  onChange={(e) => setUrlInput(e.target.value)}
                  placeholder="https://…"
                />
              </label>
            </div>
          </>
        )}

        {/* Linked Project */}
        {kind !== "project" && availableProjects.length > 0 && (
          <label className="glass-field">
            <span>İlişkili proje ({selectedWorkspace.name})</span>
            <select
              className="glass-select"
              value={projectId}
              onChange={(e) => setProjectId(e.target.value)}
            >
              <option value="">Proje seçilmedi</option>
              {availableProjects.map((proj) => (
                <option key={proj.id} value={proj.id}>
                  {proj.title}
                </option>
              ))}
            </select>
          </label>
        )}

        {/* Body / Description */}
        <label className="glass-field">
          <span>
            {kind === "note"
              ? "Not içeriği (Markdown destekli)"
              : kind === "capture"
                ? "Özet ve değerlendirme notu"
                : "Açıklama / Detaylar"}
          </span>
          <textarea
            className="glass-textarea"
            rows={kind === "note" ? 6 : 3}
            value={body}
            onChange={(e) => setBody(e.target.value)}
            placeholder={
              kind === "note"
                ? "# Başlık\nÖnemli kararları ve bağlantıları buraya yazın…"
                : "Kısa not veya bağlam ekleyin…"
            }
          />
        </label>

        {/* Server Confirmation & Conflict Resolution Cards */}
        {needsSubmitConfirm && (
          <div className="wog-callout surface-tint-attention flex flex-col gap-3" role="alert">
            <div className="flex items-start gap-2.5">
              <CheckCircle2 size={18} className="shrink-0 mt-0.5" />
              <div>
                <strong className="block">Başvuru gönderimini doğrulayın</strong>
                <span>
                  Bu başvurunun resmi formunu veya gönderimini tamamladığınızı onaylıyor musunuz?
                </span>
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                className="glass-btn glass-btn-primary glass-btn-sm"
                disabled={busy}
                onClick={() => void submitRecord({ confirmed: true })}
              >
                Gönderimi doğrula ve kaydet
              </button>
              <button
                type="button"
                className="glass-btn glass-btn-sm"
                disabled={busy}
                onClick={() => {
                  setStatus("ready");
                  setNeedsSubmitConfirm(false);
                  setErrorMsg("");
                }}
              >
                Gönderime hazır (taslak) olarak tut
              </button>
            </div>
          </div>
        )}

        {needsOverlapConfirm && (
          <div className="wog-callout surface-tint-attention flex flex-col gap-3" role="alert">
            <div className="flex items-start gap-2.5">
              <CalendarClock size={18} className="shrink-0 mt-0.5" />
              <div>
                <strong className="block">Takvim çakışması tespit edildi</strong>
                <span>
                  Seçilen saat aralığında bu çalışma alanı takviminde başka bir etkinlik bulunuyor.
                  Mevcut etkinlik otomatik taşınmaz.
                </span>
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                className="glass-btn glass-btn-sm"
                disabled={busy}
                onClick={shiftEventOneHour}
              >
                +1 saat ileri öner
              </button>
              <button
                type="button"
                className="glass-btn glass-btn-primary glass-btn-sm"
                disabled={busy}
                onClick={() => void submitRecord({ allow_overlap: true })}
              >
                Çakışmaya rağmen kaydet
              </button>
            </div>
          </div>
        )}

        {errorMsg && !needsSubmitConfirm && !needsOverlapConfirm && (
          <div className="wog-callout surface-tint-danger flex flex-col gap-2" role="alert">
            <span>{errorMsg}</span>
            {duplicateId && onOpenExisting && (
              <div>
                <button
                  type="button"
                  className="glass-btn glass-btn-sm"
                  onClick={() => {
                    onOpenExisting(duplicateId);
                    onClose();
                  }}
                >
                  <ExternalLink size={14} /> Mevcut kaydı aç
                </button>
              </div>
            )}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
          <button type="button" className="glass-btn" onClick={onClose} disabled={busy}>
            İptal
          </button>
          <button
            type="submit"
            className="glass-btn glass-btn-primary"
            disabled={busy || !canWriteWorkspace(selectedWorkspace)}
          >
            {busy ? "Kaydediliyor…" : isEdit ? "Değişiklikleri kaydet" : "Kaydı oluştur"}
          </button>
        </div>
      </form>
    </ModalDialog>
  );
}

type ShareCopyModalProps = {
  open: boolean;
  entry: WorkspaceEntry | null;
  sourceWorkspace: WorkspaceInfo;
  workspaces: WorkspaceInfo[];
  timezone: string;
  onClose: () => void;
  onCopied: (newRecord: WorkspaceEntry, targetWorkspace: WorkspaceInfo) => void;
};

export function ShareCopyModal(props: ShareCopyModalProps) {
  if (!props.open || !props.entry) return null;
  return (
    <ShareCopyFormInner
      key={`${props.entry.id}-${props.sourceWorkspace.id}`}
      {...props}
      entry={props.entry}
    />
  );
}

function ShareCopyFormInner({
  open,
  entry,
  sourceWorkspace,
  workspaces,
  timezone,
  onClose,
  onCopied,
}: Omit<ShareCopyModalProps, "entry"> & { entry: WorkspaceEntry }) {
  const targets = useMemo(
    () =>
      workspaces.filter(
        (ws) => ws.id !== sourceWorkspace.id && canWriteWorkspace(ws)
      ),
    [workspaces, sourceWorkspace.id]
  );

  const [targetId, setTargetId] = useState<string>(() => targets[0]?.id ?? "");
  const [shareTitle, setShareTitle] = useState<string>(() => entry.title);
  const [shareBody, setShareBody] = useState<string>(() => entry.body);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");

  const targetWorkspace = targets.find((t) => t.id === targetId) ?? targets[0];

  async function handleCopy(event: React.FormEvent) {
    event.preventDefault();
    if (!targetWorkspace) return;
    setBusy(true);
    setErrorMsg("");
    try {
      const sanitizedData: Record<string, unknown> = {};
      const tags = readStringArrayData(entry.data, "tags");
      if (tags.length > 0) sanitizedData.tags = tags;
      if (entry.kind === "capture") {
        sanitizedData.platform = readStringData(entry.data, "platform", "web");
      }
      sanitizedData.shared_from_scope =
        sourceWorkspace.type === "personal" ? "personal_excerpt" : sourceWorkspace.name;

      const res = await createWorkspaceRecord({
        workspace_id: targetWorkspace.id,
        fields: {
          kind: entry.kind,
          title: shareTitle.trim() || entry.title,
          body: shareBody,
          status:
            entry.kind === "application" && POST_SUBMIT_APPLICATION_STATES.has(entry.status)
              ? "ready"
              : entry.status,
          starts_at: entry.starts_at,
          ends_at: entry.ends_at,
          due_at: entry.due_at,
          timezone,
          url: entry.url,
          project_id: null,
          assignee_user_id: null,
          data: sanitizedData,
        },
      });
      onCopied(res.record, targetWorkspace);
      onClose();
    } catch (err) {
      setErrorMsg(
        err instanceof WorkspaceApiError
          ? err.message
          : "Kayıt hedef alana kopyalanamadı."
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      title="Başka Çalışma Alanına Kopyala"
      subtitle="Yalnızca aşağıda önizlediğiniz başlık ve metin hedef alana aktarılır; özel sohbet geçmişi veya kişisel hafıza paylaşılmaz."
      maxWidth={540}
    >
      {targets.length === 0 ? (
        <div className="wog-callout flex items-center gap-2.5">
          <Users size={18} />
          <span>
            Yazma yetkinizin olduğu başka bir çalışma alanı bulunmuyor. Önce Ekipler sayfasından
            bir ekip alanı oluşturabilirsiniz.
          </span>
        </div>
      ) : (
        <form className="wog-form" onSubmit={handleCopy}>
          <div className="wog-callout flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-medium">
              <Lock size={13} /> Kaynak: {sourceWorkspace.name}
            </span>
            <Share2 size={14} />
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold">
              <Users size={13} /> Hedef: {targetWorkspace?.name ?? "Seçin"}
            </span>
          </div>

          <label className="glass-field">
            <span>Hedef çalışma alanı</span>
            <select
              className="glass-select"
              value={targetWorkspace?.id ?? ""}
              onChange={(e) => setTargetId(e.target.value)}
            >
              {targets.map((ws) => (
                <option key={ws.id} value={ws.id}>
                  {ws.name} ({ws.type === "personal" ? "Kişisel" : `Ekip · ${ROLE_LABELS[ws.role]}`})
                </option>
              ))}
            </select>
          </label>

          <label className="glass-field">
            <span>Paylaşılacak başlık</span>
            <input
              type="text"
              className="glass-input"
              required
              maxLength={180}
              value={shareTitle}
              onChange={(e) => setShareTitle(e.target.value)}
            />
          </label>

          <label className="glass-field">
            <span>Paylaşılacak içerik (Özel kısımları buradan sadeleştirebilirsiniz)</span>
            <textarea
              className="glass-textarea"
              rows={4}
              value={shareBody}
              onChange={(e) => setShareBody(e.target.value)}
            />
          </label>

          {errorMsg && (
            <div className="wog-callout surface-tint-danger" role="alert">
              {errorMsg}
            </div>
          )}

          <div className="flex justify-end gap-2">
            <button type="button" className="glass-btn" onClick={onClose} disabled={busy}>
              Vazgeç
            </button>
            <button type="submit" className="glass-btn glass-btn-primary" disabled={busy}>
              <Copy size={15} /> {busy ? "Kopyalanıyor…" : "Seçili alana kopyala"}
            </button>
          </div>
        </form>
      )}
    </ModalDialog>
  );
}
