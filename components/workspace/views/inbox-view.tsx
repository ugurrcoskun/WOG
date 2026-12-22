"use client";

import React, { useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  Archive,
  Bookmark,
  Check,
  CheckSquare,
  Compass,
  Edit3,
  ExternalLink,
  GitBranch,
  Globe,
  MessageCircle,
  Plus,
  Share2,
  Star,
  Tag,
  Trash2,
} from "lucide-react";
import { WhatsAppLinksPanel } from "./whatsapp-links-panel";
import { formatShortDate } from "../date-utils";
import {
  CAPTURE_PLATFORMS,
  canWriteWorkspace,
  readBooleanData,
  readStringArrayData,
  readStringData,
  type EntryKind,
  type RecordDraftFields,
  type WorkspaceEntry,
  type WorkspaceInfo,
} from "../types";
import { EmptyState, ScopeBadge, StatusBadge } from "../ui-primitives";

function extractHostname(url: string | null): string {
  if (!url) return "Not / Metin";
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

export function InboxView({
  activeWorkspace,
  workspaces,
  records,
  timezone,
  railToggleSlot,
  onOpenCreate,
  onQuickCreateCapture,
  onPatchCaptureData,
  onConvertCapture,
  onInspectEntry,
  onEditEntry,
  onShareEntry,
  onDeleteEntry,
  onRefreshWorkspace,
}: {
  activeWorkspace: WorkspaceInfo;
  workspaces: WorkspaceInfo[];
  records: WorkspaceEntry[];
  timezone: string;
  railToggleSlot?: React.ReactNode;
  onOpenCreate: (kind?: EntryKind) => void;
  onQuickCreateCapture: (fields: RecordDraftFields) => Promise<void>;
  onPatchCaptureData: (capture: WorkspaceEntry, nextData: Record<string, unknown>) => Promise<void>;
  onConvertCapture: (capture: WorkspaceEntry, targetKind: "task" | "opportunity" | "note") => Promise<void>;
  onInspectEntry: (entry: WorkspaceEntry) => void;
  onEditEntry: (entry: WorkspaceEntry) => void;
  onShareEntry: (entry: WorkspaceEntry) => void;
  onDeleteEntry: (entry: WorkspaceEntry) => void;
  onRefreshWorkspace: (workspaceId: string, notice?: string) => Promise<void>;
}) {
  const searchParams = useSearchParams();
  const canWrite = canWriteWorkspace(activeWorkspace);
  const hasWritableWorkspace = workspaces.some((ws) => canWriteWorkspace(ws));
  const [platformFilter, setPlatformFilter] = useState<string>("all");
  const [stateFilter, setStateFilter] = useState<"active" | "unread" | "archived">("active");
  const [compareGithub, setCompareGithub] = useState(false);
  const [whatsappOpen, setWhatsappOpen] = useState(() => searchParams.get("whatsapp") === "1");
  const [searchQuery, setSearchQuery] = useState("");

  // Quick URL / Bookmark Capture Bar
  const [quickTitle, setQuickTitle] = useState("");
  const [quickUrl, setQuickUrl] = useState("");
  const [quickPlatform, setQuickPlatform] = useState("web");
  const [busy, setBusy] = useState(false);

  const captures = useMemo(
    () =>
      records
        .filter((r) => r.kind === "capture")
        .sort((a, b) => Date.parse(b.updated_at) - Date.parse(a.updated_at)),
    [records]
  );

  const githubCaptures = useMemo(
    () =>
      captures.filter(
        (c) =>
          readStringData(c.data, "platform") === "github" ||
          (c.url ?? "").toLowerCase().includes("github.com")
      ),
    [captures]
  );

  const filteredCaptures = useMemo(() => {
    const q = searchQuery.trim().toLocaleLowerCase("tr");
    return captures.filter((item) => {
      const isArchived = readBooleanData(item.data, "archived", false);
      const isRead = readBooleanData(item.data, "read", false);
      if (stateFilter === "archived" && !isArchived) return false;
      if (stateFilter === "active" && isArchived) return false;
      if (stateFilter === "unread" && (isArchived || isRead)) return false;

      const plat =
        readStringData(item.data, "platform") ||
        ((item.url ?? "").includes("github.com") ? "github" : "web");
      if (platformFilter !== "all" && plat !== platformFilter) return false;

      if (q) {
        const tags = readStringArrayData(item.data, "tags").join(" ").toLocaleLowerCase("tr");
        if (
          !item.title.toLocaleLowerCase("tr").includes(q) &&
          !item.body.toLocaleLowerCase("tr").includes(q) &&
          !(item.url ?? "").toLocaleLowerCase("tr").includes(q) &&
          !tags.includes(q)
        ) {
          return false;
        }
      }
      return true;
    });
  }, [captures, stateFilter, platformFilter, searchQuery]);

  async function handleQuickCapture(event: React.FormEvent) {
    event.preventDefault();
    const rawUrl = quickUrl.trim();
    const normalizedUrl =
      rawUrl && !/^https?:\/\//i.test(rawUrl) ? `https://${rawUrl}` : rawUrl || null;
    const derivedTitle =
      quickTitle.trim() || (normalizedUrl ? extractHostname(normalizedUrl) : "");
    if (!derivedTitle || busy || !canWrite) return;

    const detectedPlatform =
      normalizedUrl && normalizedUrl.toLowerCase().includes("github.com")
        ? "github"
        : quickPlatform;

    setBusy(true);
    try {
      await onQuickCreateCapture({
        kind: "capture",
        title: derivedTitle,
        body: "",
        status: "active",
        starts_at: null,
        ends_at: null,
        due_at: null,
        timezone,
        url: normalizedUrl,
        project_id: null,
        assignee_user_id: null,
        data: { platform: detectedPlatform, read: false, archived: false },
      });
      setQuickTitle("");
      setQuickUrl("");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-5">
      <header className="wog-page-header">
        <div>
          <h1 className="wog-page-title">Kayıtlar</h1>
          <div className="flex flex-wrap items-center gap-2 mt-1.5">
            <ScopeBadge workspace={activeWorkspace} showRole />
            <span className="text-sm" style={{ color: "var(--muted)" }}>
              Bağlantılar, araştırma kaynakları ve GitHub depo incelemeleri
            </span>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {hasWritableWorkspace && (
            <button
              type="button"
              aria-pressed={whatsappOpen}
              className="glass-btn"
              onClick={() => setWhatsappOpen((prev) => !prev)}
            >
              <MessageCircle size={15} /> WhatsApp linkleri
            </button>
          )}
          {githubCaptures.length > 0 && (
            <button
              type="button"
              aria-pressed={compareGithub}
              className="glass-btn"
              onClick={() => setCompareGithub((prev) => !prev)}
            >
              <GitBranch size={15} /> GitHub Karşılaştır ({githubCaptures.length})
            </button>
          )}
          {canWrite && (
            <button
              type="button"
              className="glass-btn glass-btn-primary"
              onClick={() => onOpenCreate("capture")}
            >
              <Plus size={16} /> Detaylı kayıt
            </button>
          )}
          {railToggleSlot}
        </div>
      </header>

      {/* WhatsApp Daily Community Link Extractor */}
      {whatsappOpen && hasWritableWorkspace && (
        <WhatsAppLinksPanel
          workspaces={workspaces}
          activeWorkspace={activeWorkspace}
          onClose={() => setWhatsappOpen(false)}
          onCommitted={async (workspaceId, msg) => {
            await onRefreshWorkspace(workspaceId, msg);
          }}
        />
      )}

      {/* Quick Link / Snippet Save Bar */}
      {canWrite && (
        <form
          onSubmit={handleQuickCapture}
          className="glass-panel p-4 grid grid-cols-1 md:grid-cols-[1fr_1.1fr_auto_auto] gap-2.5 items-center"
          aria-label="Hızlı bağlantı kaydet"
        >
          <input
            type="text"
            className="glass-input text-sm"
            value={quickTitle}
            onChange={(e) => setQuickTitle(e.target.value)}
            placeholder="Başlık veya kısa kaynak adı…"
            aria-label="Kayıt başlığı"
          />
          <input
            type="text"
            className="glass-input text-sm"
            value={quickUrl}
            onChange={(e) => setQuickUrl(e.target.value)}
            placeholder="https://github.com/… veya makale URL'si"
            aria-label="Kaynak URL"
          />
          <select
            className="glass-select text-sm"
            value={quickPlatform}
            onChange={(e) => setQuickPlatform(e.target.value)}
            aria-label="Kaynak platformu"
          >
            {CAPTURE_PLATFORMS.map((p) => (
              <option key={p.value} value={p.value}>
                {p.label}
              </option>
            ))}
          </select>
          <button
            type="submit"
            className="glass-btn glass-btn-primary"
            disabled={busy || (!quickTitle.trim() && !quickUrl.trim())}
          >
            <Plus size={15} /> {busy ? "Kaydediliyor…" : "Hızlı kaydet"}
          </button>
        </form>
      )}

      {/* GitHub Repository Comparison Panel */}
      {compareGithub && githubCaptures.length > 0 && (
        <section className="glass-panel wog-section-card" aria-label="GitHub depo karşılaştırma tablosu">
          <div className="wog-section-head">
            <h2 className="wog-section-title">
              <GitBranch size={18} style={{ color: "var(--action)" }} />
              <span>GitHub Depo Karşılaştırması (Lisans · Aktivite · Kaynak)</span>
            </h2>
          </div>
          <div className="wog-table-wrap">
            <table className="wog-table">
              <thead>
                <tr>
                  <th>Depo</th>
                  <th>Lisans</th>
                  <th>Yıldız / Olgunluk</th>
                  <th>Aktivite</th>
                  <th>Değerlendirme Özeti</th>
                  <th>Kaynak</th>
                </tr>
              </thead>
              <tbody>
                {githubCaptures.map((repo) => (
                  <tr key={repo.id} onClick={() => onInspectEntry(repo)}>
                    <td className="font-semibold">{repo.title}</td>
                    <td>{readStringData(repo.data, "repo_license", "Belirtilmedi")}</td>
                    <td className="tabular-nums">
                      <span className="inline-flex items-center gap-1">
                        <Star size={13} /> {readStringData(repo.data, "repo_stars", "—")}
                      </span>
                    </td>
                    <td>{readStringData(repo.data, "repo_activity", formatShortDate(repo.updated_at, timezone))}</td>
                    <td className="max-w-[240px] truncate">{repo.body || "—"}</td>
                    <td>
                      {repo.url ? (
                        <a
                          href={repo.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 font-medium"
                          style={{ color: "var(--action)" }}
                          onClick={(e) => e.stopPropagation()}
                        >
                          GitHub <ExternalLink size={13} />
                        </a>
                      ) : (
                        "—"
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Filter Bar */}
      <section className="glass-panel p-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="glass-segmented" role="tablist" aria-label="Okuma durumu">
            {(
              [
                { id: "active", label: "Kuyruk" },
                { id: "unread", label: "Okunmamış" },
                { id: "archived", label: "Arşiv" },
              ] as const
            ).map((st) => (
              <button
                key={st.id}
                type="button"
                role="tab"
                aria-selected={stateFilter === st.id}
                className="glass-segment-btn"
                onClick={() => setStateFilter(st.id)}
              >
                {st.label}
              </button>
            ))}
          </div>

          <select
            className="glass-select text-sm"
            style={{ width: "auto", minHeight: 36, padding: "5px 10px" }}
            value={platformFilter}
            onChange={(e) => setPlatformFilter(e.target.value)}
            aria-label="Platform filtresi"
          >
            <option value="all">Tüm platformlar</option>
            {CAPTURE_PLATFORMS.map((p) => (
              <option key={p.value} value={p.value}>
                {p.label}
              </option>
            ))}
          </select>
        </div>

        <input
          type="search"
          className="glass-input text-sm"
          style={{ width: 210, minHeight: 36, padding: "5px 12px" }}
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Başlık, domain veya etiket…"
          aria-label="Kayıtlarda ara"
        />
      </section>

      {/* Capture List */}
      <section className="glass-panel wog-section-card" aria-label="Kaydedilen öğeler">
        {filteredCaptures.length === 0 ? (
          <EmptyState
            icon={<Bookmark size={22} />}
            title="Bu görünümde kayıt bulunmuyor"
            description="İncelemek istediğiniz bağlantıları, GitHub depolarını veya makaleleri buraya ekleyin ve tek adımda göreve veya fırsata dönüştürün."
            actionLabel={canWrite ? "Bağlantı ekle" : undefined}
            onAction={canWrite ? () => onOpenCreate("capture") : undefined}
          />
        ) : (
          <div className="ws-list">
            {filteredCaptures.map((item) => {
              const isRead = readBooleanData(item.data, "read", false);
              const isArchived = readBooleanData(item.data, "archived", false);
              const tags = readStringArrayData(item.data, "tags");
              const plat = readStringData(item.data, "platform", "web");
              const host = extractHostname(item.url);

              return (
                <div key={item.id} className="glass-card p-3.5 flex flex-col gap-2.5">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="flex items-start gap-3 min-w-0 flex-1">
                      <span className="mt-0.5 shrink-0" style={{ color: "var(--action)" }} aria-hidden="true">
                        {plat === "github" ? <GitBranch size={17} /> : <Globe size={17} />}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            className="text-left bg-transparent border-0 p-0 cursor-pointer"
                            onClick={() => onInspectEntry(item)}
                          >
                            <strong className="text-sm font-semibold">{item.title}</strong>
                          </button>
                          <StatusBadge
                            label={isArchived ? "Arşivde" : isRead ? "İncelendi" : "Yeni"}
                            tone={isArchived ? "neutral" : isRead ? "positive" : "info"}
                            icon={null}
                          />
                        </div>
                        {item.body && (
                          <p className="m-0 mt-1 text-xs leading-relaxed" style={{ color: "var(--ink-secondary)" }}>
                            {item.body}
                          </p>
                        )}
                        <div className="ws-item-meta mt-1.5">
                          <span>{host}</span>
                          <span>• {formatShortDate(item.updated_at, timezone)}</span>
                          {tags.map((t) => (
                            <span key={t} className="inline-flex items-center gap-0.5">
                              <Tag size={11} /> {t}
                            </span>
                          ))}
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      {item.url && (
                        <a
                          href={item.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="glass-btn glass-btn-sm"
                        >
                          Aç <ExternalLink size={13} />
                        </a>
                      )}
                      {canWrite && (
                        <>
                          <button
                            type="button"
                            className="glass-btn glass-btn-sm"
                            onClick={() =>
                              void onPatchCaptureData(item, { ...item.data, read: !isRead })
                            }
                            title={isRead ? "Okunmadı işaretle" : "İncelendi işaretle"}
                          >
                            <Check size={13} /> {isRead ? "Okundu" : "İncele"}
                          </button>
                          <button
                            type="button"
                            className="glass-btn glass-btn-sm"
                            onClick={() =>
                              void onPatchCaptureData(item, { ...item.data, archived: !isArchived })
                            }
                            title={isArchived ? "Arşivden çıkar" : "Arşive kaldır"}
                          >
                            <Archive size={13} />
                          </button>
                          <button
                            type="button"
                            className="glass-btn glass-btn-sm"
                            onClick={() => onEditEntry(item)}
                            aria-label="Kaydı düzenle"
                          >
                            <Edit3 size={13} />
                          </button>
                        </>
                      )}
                      <button
                        type="button"
                        className="glass-btn glass-btn-sm"
                        onClick={() => onShareEntry(item)}
                        aria-label="Başka alana kopyala"
                      >
                        <Share2 size={13} />
                      </button>
                      {canWrite && (
                        <button
                          type="button"
                          className="glass-btn glass-btn-danger glass-btn-sm"
                          onClick={() => onDeleteEntry(item)}
                          aria-label="Kaydı sil"
                        >
                          <Trash2 size={13} />
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Actionable Conversion Bar */}
                  {canWrite && (
                    <div
                      className="flex flex-wrap items-center gap-2 pt-2"
                      style={{ borderTop: "1px solid var(--divider)" }}
                    >
                      <span className="text-[11px] font-medium" style={{ color: "var(--muted)" }}>
                        Dönüştür:
                      </span>
                      <button
                        type="button"
                        className="glass-btn glass-btn-ghost glass-btn-sm"
                        style={{ minHeight: 28, padding: "3px 9px", fontSize: "0.75rem" }}
                        onClick={() => void onConvertCapture(item, "task")}
                      >
                        <CheckSquare size={12} /> Görev oluştur
                      </button>
                      <button
                        type="button"
                        className="glass-btn glass-btn-ghost glass-btn-sm"
                        style={{ minHeight: 28, padding: "3px 9px", fontSize: "0.75rem" }}
                        onClick={() => void onConvertCapture(item, "opportunity")}
                      >
                        <Compass size={12} /> Fırsat adayı yap
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
