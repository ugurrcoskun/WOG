"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  Check,
  Clock,
  Eye,
  FileText,
  Folder,
  FolderKanban,
  History,
  Mic,
  PenLine,
  Plus,
  Save,
  Share2,
  Tag,
  Trash2,
} from "lucide-react";
import { formatShortDate, formatTime } from "../date-utils";
import {
  buildScopedHref,
  canWriteWorkspace,
  readNoteHistory,
  readStringArrayData,
  readStringData,
  type EntryKind,
  type NoteRevisionEntry,
  type WorkspaceEntry,
  type WorkspaceInfo,
} from "../types";
import { EmptyState, ScopeBadge, StatusBadge } from "../ui-primitives";

function SafeMarkdownPreview({ content }: { content: string }) {
  const lines = content.split("\n");
  if (!content.trim()) {
    return (
      <p className="m-0 text-sm" style={{ color: "var(--muted)" }}>
        Bu notta henüz içerik yok. Düzenleyici sekmesinden yazmaya başlayabilirsiniz.
      </p>
    );
  }

  return (
    <div className="flex flex-col gap-2.5 text-sm leading-relaxed">
      {lines.map((line, index) => {
        const trimmed = line.trim();
        if (!trimmed) return <div key={index} className="h-1.5" />;
        if (trimmed.startsWith("### ")) {
          return (
            <h4 key={index} className="m-0 text-base font-bold mt-2">
              {trimmed.slice(4)}
            </h4>
          );
        }
        if (trimmed.startsWith("## ")) {
          return (
            <h3 key={index} className="m-0 text-lg font-bold mt-2">
              {trimmed.slice(3)}
            </h3>
          );
        }
        if (trimmed.startsWith("# ")) {
          return (
            <h2 key={index} className="m-0 text-xl font-bold mt-2">
              {trimmed.slice(2)}
            </h2>
          );
        }
        if (trimmed.startsWith("- ") || trimmed.startsWith("* ")) {
          return (
            <div key={index} className="flex items-start gap-2 pl-2">
              <span aria-hidden="true">•</span>
              <span>{trimmed.slice(2)}</span>
            </div>
          );
        }
        if (trimmed.startsWith("> ")) {
          return (
            <blockquote key={index} className="m-0 glass-card p-3 italic">
              {trimmed.slice(2)}
            </blockquote>
          );
        }
        return (
          <p key={index} className="m-0 whitespace-pre-wrap">
            {line}
          </p>
        );
      })}
    </div>
  );
}

export function NotesView({
  activeWorkspace,
  records,
  projects,
  timezone,
  railToggleSlot,
  onOpenCreate,
  onSaveNote,
  onShareEntry,
  onDeleteEntry,
}: {
  activeWorkspace: WorkspaceInfo;
  records: WorkspaceEntry[];
  projects: WorkspaceEntry[];
  timezone: string;
  railToggleSlot?: React.ReactNode;
  onOpenCreate: (kind?: EntryKind) => void;
  onSaveNote: (
    note: WorkspaceEntry,
    updates: {
      title: string;
      body: string;
      folder: string;
      tags: string[];
      project_id: string | null;
      history: NoteRevisionEntry[];
    }
  ) => Promise<WorkspaceEntry | null>;
  onShareEntry: (entry: WorkspaceEntry) => void;
  onDeleteEntry: (entry: WorkspaceEntry) => void;
}) {
  const canWrite = canWriteWorkspace(activeWorkspace);
  const notes = useMemo(
    () =>
      records
        .filter((r) => r.kind === "note")
        .sort((a, b) => Date.parse(b.updated_at) - Date.parse(a.updated_at)),
    [records]
  );

  const [selectedId, setSelectedId] = useState<string | null>(notes[0]?.id ?? null);
  const [mobileEditorOpen, setMobileEditorOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [folderFilter, setFolderFilter] = useState("");

  const folders = useMemo(() => {
    const set = new Set<string>();
    for (const n of notes) {
      const f = readStringData(n.data, "folder");
      if (f) set.add(f);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, "tr"));
  }, [notes]);

  const filteredNotes = useMemo(() => {
    const q = searchQuery.trim().toLocaleLowerCase("tr");
    return notes.filter((n) => {
      if (folderFilter && readStringData(n.data, "folder") !== folderFilter) return false;
      if (q) {
        const tags = readStringArrayData(n.data, "tags").join(" ").toLocaleLowerCase("tr");
        if (
          !n.title.toLocaleLowerCase("tr").includes(q) &&
          !n.body.toLocaleLowerCase("tr").includes(q) &&
          !tags.includes(q)
        ) {
          return false;
        }
      }
      return true;
    });
  }, [notes, folderFilter, searchQuery]);

  const activeNote = useMemo(
    () => notes.find((n) => n.id === selectedId) ?? filteredNotes[0] ?? null,
    [notes, filteredNotes, selectedId]
  );

  return (
    <div className="flex flex-col gap-5">
      <header className="wog-page-header">
        <div>
          <h1 className="wog-page-title">Notlar</h1>
          <div className="flex flex-wrap items-center gap-2 mt-1.5">
            <ScopeBadge workspace={activeWorkspace} showRole />
            <span className="text-sm" style={{ color: "var(--muted)" }}>
              {notes.length} kayıtlı not
            </span>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {canWrite && (
            <button
              type="button"
              className="glass-btn glass-btn-primary"
              onClick={() => onOpenCreate("note")}
            >
              <Plus size={16} /> Yeni not
            </button>
          )}
          {railToggleSlot}
        </div>
      </header>

      {notes.length === 0 ? (
        <section className="glass-panel p-6">
          <EmptyState
            icon={<FileText size={22} />}
            title="Bu çalışma alanında henüz not yok"
            description="Toplantı notlarını, proje kararlarını ve Markdown belgelerinizi otomatik kayıt desteğiyle oluşturun."
            actionLabel={canWrite ? "İlk notu oluştur" : undefined}
            onAction={canWrite ? () => onOpenCreate("note") : undefined}
          />
        </section>
      ) : (
        <div className="wog-bento-grid wog-split-detail items-start">
          {/* Left Column: Search, Folder Filter & Note List */}
          <section
            className={`glass-panel p-4 flex-col gap-3 ${
              mobileEditorOpen ? "hidden md:flex" : "flex"
            }`}
            aria-label="Not listesi"
          >
            <input
              type="search"
              className="glass-input text-sm"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Not başlığı, içerik veya etiket ara…"
              aria-label="Notlarda ara"
            />

            {folders.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  aria-pressed={folderFilter === ""}
                  className="glass-btn glass-btn-sm"
                  onClick={() => setFolderFilter("")}
                >
                  Tümü
                </button>
                {folders.map((f) => (
                  <button
                    key={f}
                    type="button"
                    aria-pressed={folderFilter === f}
                    className="glass-btn glass-btn-sm"
                    onClick={() => setFolderFilter(f)}
                  >
                    <Folder size={12} /> {f}
                  </button>
                ))}
              </div>
            )}

            <div className="ws-list max-h-[68dvh] overflow-y-auto pr-1">
              {filteredNotes.length === 0 ? (
                <p className="m-0 py-6 text-center text-sm" style={{ color: "var(--muted)" }}>
                  Aramanızla eşleşen not bulunamadı.
                </p>
              ) : (
                filteredNotes.map((note) => {
                  const selected = note.id === activeNote?.id;
                  const folderName = readStringData(note.data, "folder");
                  const tags = readStringArrayData(note.data, "tags");
                  return (
                    <button
                      key={note.id}
                      type="button"
                      onClick={() => {
                        setSelectedId(note.id);
                        setMobileEditorOpen(true);
                      }}
                      className={`glass-card glass-card-interactive p-3.5 text-left flex flex-col gap-1.5 ${
                        selected ? "surface-tint-team" : ""
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <strong className="text-sm font-semibold leading-snug">{note.title}</strong>
                        <span className="text-[11px] tabular-nums shrink-0" style={{ color: "var(--muted)" }}>
                          #{note.revision}
                        </span>
                      </div>
                      {note.body && (
                        <p className="m-0 text-xs line-clamp-2" style={{ color: "var(--muted)" }}>
                          {note.body}
                        </p>
                      )}
                      <div className="flex flex-wrap items-center gap-2 text-[11px]" style={{ color: "var(--muted)" }}>
                        <span>{formatShortDate(note.updated_at, timezone)}</span>
                        {folderName && (
                          <span className="inline-flex items-center gap-1">
                            <Folder size={11} /> {folderName}
                          </span>
                        )}
                        {tags.slice(0, 2).map((t) => (
                          <span key={t} className="inline-flex items-center gap-0.5">
                            <Tag size={10} /> {t}
                          </span>
                        ))}
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </section>

          {/* Keyed Note Editor Pane resets cleanly per note ID without effect cascades */}
          {activeNote && (
            <NoteEditorPane
              key={activeNote.id}
              activeNote={activeNote}
              activeWorkspace={activeWorkspace}
              canWrite={canWrite}
              projects={projects}
              timezone={timezone}
              mobileEditorOpen={mobileEditorOpen}
              onCloseMobileEditor={() => setMobileEditorOpen(false)}
              onSaveNote={onSaveNote}
              onShareEntry={onShareEntry}
              onDeleteEntry={onDeleteEntry}
            />
          )}
        </div>
      )}
    </div>
  );
}

function NoteEditorPane({
  activeNote,
  activeWorkspace,
  canWrite,
  projects,
  timezone,
  mobileEditorOpen,
  onCloseMobileEditor,
  onSaveNote,
  onShareEntry,
  onDeleteEntry,
}: {
  activeNote: WorkspaceEntry;
  activeWorkspace: WorkspaceInfo;
  canWrite: boolean;
  projects: WorkspaceEntry[];
  timezone: string;
  mobileEditorOpen: boolean;
  onCloseMobileEditor: () => void;
  onSaveNote: (
    note: WorkspaceEntry,
    updates: {
      title: string;
      body: string;
      folder: string;
      tags: string[];
      project_id: string | null;
      history: NoteRevisionEntry[];
    }
  ) => Promise<WorkspaceEntry | null>;
  onShareEntry: (entry: WorkspaceEntry) => void;
  onDeleteEntry: (entry: WorkspaceEntry) => void;
}) {
  const [editorTab, setEditorTab] = useState<"write" | "preview" | "history">("write");
  const [draftTitle, setDraftTitle] = useState<string>(() => activeNote.title);
  const [draftBody, setDraftBody] = useState<string>(() => activeNote.body);
  const [draftFolder, setDraftFolder] = useState<string>(() =>
    readStringData(activeNote.data, "folder", "")
  );
  const [draftTags, setDraftTags] = useState<string>(() =>
    readStringArrayData(activeNote.data, "tags").join(", ")
  );
  const [draftProjectId, setDraftProjectId] = useState<string>(() => activeNote.project_id ?? "");
  const [dirty, setDirty] = useState(false);
  const [saveState, setSaveState] = useState<"idle" | "saving" | "saved" | "error">("idle");

  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latestNoteRef = useRef<WorkspaceEntry>(activeNote);
  useEffect(() => {
    latestNoteRef.current = activeNote;
  }, [activeNote]);

  async function commitNoteSave() {
    const current = latestNoteRef.current;
    if (!canWrite || !draftTitle.trim()) return;
    setSaveState("saving");
    const parsedTags = draftTags
      .split(",")
      .map((t) => t.trim())
      .filter(Boolean);
    const prevHistory = readNoteHistory(current.data);
    const nextSnapshot: NoteRevisionEntry = {
      saved_at: new Date().toISOString(),
      revision: current.revision,
      preview: current.body.slice(0, 140),
    };
    const nextHistory =
      current.body !== draftBody
        ? [nextSnapshot, ...prevHistory].slice(0, 8)
        : prevHistory;

    const updated = await onSaveNote(current, {
      title: draftTitle.trim(),
      body: draftBody,
      folder: draftFolder.trim(),
      tags: parsedTags,
      project_id: draftProjectId || null,
      history: nextHistory,
    });

    if (updated) {
      setDirty(false);
      setSaveState("saved");
    } else {
      setSaveState("error");
    }
  }

  useEffect(() => {
    if (!dirty || !canWrite) return;
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => {
      void commitNoteSave();
    }, 1500);
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  });

  const noteHistory = readNoteHistory(activeNote.data);
  const sourceTranscript = readStringData(activeNote.data, "source_transcript");

  return (
    <section
      className={`glass-panel p-5 flex-col gap-4 ${
        mobileEditorOpen ? "flex" : "hidden md:flex"
      }`}
      aria-label="Not düzenleyici"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <button
            type="button"
            className="glass-btn glass-btn-sm md:hidden"
            onClick={onCloseMobileEditor}
          >
            <ArrowLeft size={14} /> Liste
          </button>
          <div className="glass-segmented" role="tablist" aria-label="Not görünüm modu">
            <button
              type="button"
              role="tab"
              aria-selected={editorTab === "write"}
              className="glass-segment-btn"
              onClick={() => setEditorTab("write")}
            >
              <PenLine size={13} /> Düzenle
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={editorTab === "preview"}
              className="glass-segment-btn"
              onClick={() => setEditorTab("preview")}
            >
              <Eye size={13} /> Önizleme
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={editorTab === "history"}
              className="glass-segment-btn"
              onClick={() => setEditorTab("history")}
            >
              <History size={13} /> Geçmiş ({noteHistory.length})
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {saveState === "saving" && (
            <StatusBadge label="Otomatik kaydediliyor…" tone="info" />
          )}
          {saveState === "saved" && !dirty && (
            <StatusBadge
              label={`Kaydedildi · Sürüm #${activeNote.revision}`}
              tone="positive"
              icon={<Check size={12} />}
            />
          )}
          {dirty && saveState !== "saving" && (
            <StatusBadge label="Değişiklik var" tone="attention" icon={<Clock size={12} />} />
          )}
          {saveState === "error" && (
            <StatusBadge label="Kaydetme hatası" tone="danger" />
          )}

          {canWrite && (
            <button
              type="button"
              className="glass-btn glass-btn-primary glass-btn-sm"
              disabled={saveState === "saving" || !draftTitle.trim()}
              onClick={() => void commitNoteSave()}
            >
              <Save size={14} /> Kaydet
            </button>
          )}
          <Link
            href={buildScopedHref("/documents", activeWorkspace.id, {
              record: activeNote.id,
              from: "notes",
            })}
            className="glass-btn glass-btn-sm"
          >
            <FileText size={14} /> Belgeler
          </Link>
          <button
            type="button"
            className="glass-btn glass-btn-sm"
            onClick={() => onShareEntry(activeNote)}
            title="Başka çalışma alanına kopyala"
          >
            <Share2 size={14} /> Kopyala
          </button>
          {canWrite && (
            <button
              type="button"
              className="glass-btn glass-btn-danger glass-btn-sm"
              onClick={() => onDeleteEntry(activeNote)}
              aria-label="Notu sil"
            >
              <Trash2 size={14} />
            </button>
          )}
        </div>
      </div>

      {sourceTranscript && (
        <div className="glass-card p-3 text-xs flex items-start gap-2">
          <Mic size={14} style={{ color: "var(--action)" }} className="shrink-0 mt-0.5" />
          <div>
            <strong>Sesli kayıt transkriptinden üretildi:</strong> {sourceTranscript}
          </div>
        </div>
      )}

      {editorTab === "write" && (
        <div className="flex flex-col gap-3">
          <input
            type="text"
            className="glass-input text-lg font-bold"
            readOnly={!canWrite}
            maxLength={180}
            value={draftTitle}
            onChange={(e) => {
              setDraftTitle(e.target.value);
              setDirty(true);
            }}
            placeholder="Not başlığı…"
            aria-label="Not başlığı"
          />

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <input
              type="text"
              className="glass-input text-xs"
              style={{ minHeight: 36 }}
              readOnly={!canWrite}
              value={draftFolder}
              onChange={(e) => {
                setDraftFolder(e.target.value);
                setDirty(true);
              }}
              placeholder="Klasör (Örn: Ürün)"
              aria-label="Not klasörü"
            />
            <input
              type="text"
              className="glass-input text-xs"
              style={{ minHeight: 36 }}
              readOnly={!canWrite}
              value={draftTags}
              onChange={(e) => {
                setDraftTags(e.target.value);
                setDirty(true);
              }}
              placeholder="Etiketler (virgülle)"
              aria-label="Not etiketleri"
            />
            <select
              className="glass-select text-xs"
              style={{ minHeight: 36 }}
              disabled={!canWrite}
              value={draftProjectId}
              onChange={(e) => {
                setDraftProjectId(e.target.value);
                setDirty(true);
              }}
              aria-label="İlişkili proje"
            >
              <option value="">
                {projects.length > 0 ? "İlişkili proje seç…" : "Proje yok"}
              </option>
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.title}
                </option>
              ))}
            </select>
          </div>

          <textarea
            className="glass-textarea font-mono text-sm"
            style={{ minHeight: "42dvh" }}
            readOnly={!canWrite}
            value={draftBody}
            onChange={(e) => {
              setDraftBody(e.target.value);
              setDirty(true);
            }}
            placeholder="# Markdown Notu&#10;- Maddeler, bağlantılar ve toplantı kararları…"
            aria-label="Markdown not içeriği"
          />
        </div>
      )}

      {editorTab === "preview" && (
        <div className="glass-card p-5 min-h-[42dvh]">
          <h2 className="m-0 mb-3 text-xl font-bold">{draftTitle}</h2>
          {draftProjectId && (
            <div className="mb-3">
              <span className="status-pill status-info">
                <FolderKanban size={12} />
                {projects.find((p) => p.id === draftProjectId)?.title ?? "Proje"}
              </span>
            </div>
          )}
          <SafeMarkdownPreview content={draftBody} />
        </div>
      )}

      {editorTab === "history" && (
        <div className="flex flex-col gap-2.5 min-h-[32dvh]">
          <div className="glass-card p-3.5 flex items-center justify-between">
            <div>
              <strong className="text-sm">Güncel Sürüm #{activeNote.revision}</strong>
              <div className="text-xs" style={{ color: "var(--muted)" }}>
                Son kayıt: {formatShortDate(activeNote.updated_at, timezone)}{" "}
                {formatTime(activeNote.updated_at, timezone)}
              </div>
            </div>
            <StatusBadge label="Aktif" tone="positive" icon={null} />
          </div>

          {noteHistory.length === 0 ? (
            <p className="m-0 text-sm py-4" style={{ color: "var(--muted)" }}>
              Henüz önceki sürüm özeti oluşmadı. Not üzerinde yaptığınız düzenlemeler
              kaydedildikçe burada listelenir.
            </p>
          ) : (
            noteHistory.map((item, idx) => (
              <div key={`${item.revision}-${idx}`} className="glass-card p-3.5 flex flex-col gap-1.5">
                <div className="flex items-center justify-between text-xs font-semibold">
                  <span>Sürüm #{item.revision}</span>
                  <span style={{ color: "var(--muted)" }}>
                    {formatShortDate(item.saved_at, timezone)} {formatTime(item.saved_at, timezone)}
                  </span>
                </div>
                <p className="m-0 text-xs" style={{ color: "var(--ink-secondary)" }}>
                  {item.preview || "(Boş içerik)"}
                </p>
                {canWrite && item.preview && (
                  <div>
                    <button
                      type="button"
                      className="glass-btn glass-btn-sm mt-1"
                      onClick={() => {
                        setDraftBody(item.preview);
                        setDirty(true);
                        setEditorTab("write");
                      }}
                    >
                      Önizlemeyi editöre yükle
                    </button>
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      )}
    </section>
  );
}
