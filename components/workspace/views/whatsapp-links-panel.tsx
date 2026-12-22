"use client";

import React, { useEffect, useMemo, useState, type FormEvent } from "react";
import {
  Check,
  ExternalLink,
  FileArchive,
  MessageCircle,
  Sparkles,
  Upload,
  X,
} from "lucide-react";
import { WogLiquidLens } from "@/components/ui/wog-liquid-lens";
import {
  ROLE_LABELS,
  canWriteWorkspace,
  type WorkspaceInfo,
} from "../types";
import { StatusBadge } from "../ui-primitives";
import type {
  ExtractedWhatsAppLink,
  WhatsAppDateRange,
} from "@/lib/whatsapp/links";

type ProviderOption = { provider: string; model: string };

type PreviewPayload = {
  groupName: string;
  totalMessages: number;
  matchedMessages: number;
  totalUrls: number;
  existingCount: number;
  items: ExtractedWhatsAppLink[];
  summary: string;
  summarySource: "local" | "ai";
  summaryNote?: string | null;
};

type CommitPayload = {
  created: number;
  duplicates: number;
  skipped: number;
  summaryNoteId: string | null;
};

const RANGE_OPTIONS: { value: WhatsAppDateRange; label: string }[] = [
  { value: "today", label: "Bugün" },
  { value: "24h", label: "Son 24 saat" },
  { value: "7d", label: "Son 7 gün" },
  { value: "all", label: "Tüm sohbet" },
];

const IMPORTANCE_LABEL = {
  high: { label: "Önemli", tone: "attention" as const },
  medium: { label: "Öne çıkan", tone: "info" as const },
  normal: { label: "Kaynak", tone: "neutral" as const },
};

export function WhatsAppLinksPanel({
  workspaces,
  activeWorkspace,
  onClose,
  onCommitted,
}: {
  workspaces: WorkspaceInfo[];
  activeWorkspace: WorkspaceInfo;
  onClose: () => void;
  onCommitted: (workspaceId: string, summary: string) => Promise<void> | void;
}) {
  const writableWorkspaces = useMemo(
    () => workspaces.filter((ws) => canWriteWorkspace(ws)),
    [workspaces]
  );

  const [targetWorkspaceId, setTargetWorkspaceId] = useState<string>(() =>
    canWriteWorkspace(activeWorkspace)
      ? activeWorkspace.id
      : writableWorkspaces[0]?.id ?? activeWorkspace.id
  );
  const [groupName, setGroupName] = useState("Topluluk Link Grubu");
  const [range, setRange] = useState<WhatsAppDateRange>("today");
  const [provider, setProvider] = useState("");
  const [connections, setConnections] = useState<ProviderOption[]>([]);
  const [file, setFile] = useState<File | null>(null);
  const [rawText, setRawText] = useState("");
  const [busy, setBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [preview, setPreview] = useState<PreviewPayload | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [kindById, setKindById] = useState<Record<string, "capture" | "opportunity">>({});
  const [saveSummaryNote, setSaveSummaryNote] = useState(true);

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/provider", { signal: controller.signal })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { connections?: ProviderOption[] } | null) => {
        if (!controller.signal.aborted && Array.isArray(data?.connections)) {
          setConnections(data.connections);
        }
      })
      .catch(() => {});
    return () => controller.abort();
  }, []);

  async function handlePreview(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    if (!file && !rawText.trim()) {
      setError("WhatsApp dışa aktarım dosyası (.txt/.zip) seçin veya mesajları yapıştırın.");
      return;
    }

    setBusy(true);
    setError("");
    setNotice("");
    try {
      let response: Response;
      if (file) {
        const form = new FormData();
        form.append("workspace_id", targetWorkspaceId);
        form.append("range", range);
        form.append("group_name", groupName.trim() || "WhatsApp Topluluğu");
        if (provider) form.append("provider", provider);
        if (rawText.trim()) form.append("text", rawText);
        form.append("file", file);
        response = await fetch("/api/whatsapp/links", { method: "POST", body: form });
      } else {
        response = await fetch("/api/whatsapp/links", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            mode: "preview",
            workspace_id: targetWorkspaceId,
            range,
            group_name: groupName.trim() || "WhatsApp Topluluğu",
            text: rawText,
            ...(provider ? { provider } : {}),
          }),
        });
      }

      const payload = await response.json();
      if (!response.ok) {
        throw new Error(payload?.error || "Bağlantılar ayıklanamadı.");
      }

      const data = payload as PreviewPayload;
      setPreview(data);
      const nextSelected = new Set<string>();
      const nextKinds: Record<string, "capture" | "opportunity"> = {};
      for (const item of data.items) {
        nextKinds[item.id] = item.suggestedKind;
        if (!item.alreadySaved) nextSelected.add(item.id);
      }
      setSelectedIds(nextSelected);
      setKindById(nextKinds);
      if (data.items.length === 0) {
        setNotice(
          "Seçilen tarih aralığında bağlantı bulunamadı. Dilerseniz zaman aralığını 'Tüm sohbet' yapıp yeniden deneyin."
        );
      } else if (data.summaryNote) {
        setNotice(data.summaryNote);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Bağlantılar ayıklanamadı.");
    } finally {
      setBusy(false);
    }
  }

  function toggleItem(id: string) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function handleCommit() {
    if (!preview || saving || selectedIds.size === 0) return;
    const chosen = preview.items
      .filter((item) => selectedIds.has(item.id) && !item.alreadySaved)
      .slice(0, 60);
    if (chosen.length === 0) return;

    setSaving(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch("/api/whatsapp/links", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "commit",
          workspace_id: targetWorkspaceId,
          group_name: preview.groupName,
          save_summary_note: saveSummaryNote,
          summary_text: preview.summary,
          items: chosen.map((item) => ({
            url: item.url,
            title: item.title,
            summary: item.summary,
            platform: item.platform,
            targetKind: kindById[item.id] ?? item.suggestedKind,
            importance: item.importance,
            sender: item.sender,
            sentAt: item.sentAt,
            shareCount: item.shareCount,
            tags: item.tags,
          })),
        }),
      });
      const payload = await response.json();
      if (!response.ok) {
        throw new Error(payload?.error || "Seçilen bağlantılar kaydedilemedi.");
      }

      const result = payload as CommitPayload;
      const targetWs = workspaces.find((w) => w.id === targetWorkspaceId);
      const parts = [
        `${result.created} yeni bağlantı (${targetWs?.name ?? "Çalışma alanı"}) kaydedildi`,
      ];
      if (result.duplicates > 0) parts.push(`${result.duplicates} tekrar atlandı`);
      if (result.summaryNoteId) parts.push("günlük özet notu oluşturuldu");
      const msg = parts.join(" · ") + ".";

      setNotice(msg);
      setPreview((current) =>
        current
          ? {
              ...current,
              existingCount: current.existingCount + result.created,
              items: current.items.map((item) =>
                selectedIds.has(item.id) ? { ...item, alreadySaved: true } : item
              ),
            }
          : null
      );
      setSelectedIds(new Set());
      await onCommitted(targetWorkspaceId, msg);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Bağlantılar kaydedilemedi.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <section
      className="glass-panel wog-section-card"
      aria-label="WhatsApp topluluk link ayıklayıcı"
      id="whatsapp-link-extractor"
    >
      <div className="wog-section-head">
        <div>
          <h2 className="wog-section-title">WhatsApp topluluk link ayıklayıcı</h2>
          <p className="m-0 mt-1 text-xs" style={{ color: "var(--muted)" }}>
            Gruptan “Sohbeti dışa aktar (Medyasız)” (.txt/.zip) yükleyin veya günlük mesajları yapıştırın.
            Hesap oturumu ya da şifre gerekmez.
          </p>
        </div>
        <button
          type="button"
          className="glass-icon-btn"
          style={{ width: 34, height: 34 }}
          aria-label="WhatsApp link ayıklayıcıyı kapat"
          onClick={onClose}
        >
          <X size={16} />
        </button>
      </div>

      <form onSubmit={handlePreview} className="flex flex-col gap-3.5">
        <div className="grid grid-cols-1 md:grid-cols-4 gap-2.5">
          <label className="glass-field">
            <span>Hedef çalışma alanı</span>
            <select
              className="glass-select text-sm"
              value={targetWorkspaceId}
              onChange={(e) => setTargetWorkspaceId(e.target.value)}
            >
              {writableWorkspaces.map((ws) => (
                <option key={ws.id} value={ws.id}>
                  {ws.name} ({ws.type === "personal" ? "Özel" : ROLE_LABELS[ws.role]})
                </option>
              ))}
            </select>
          </label>

          <label className="glass-field">
            <span>Zaman aralığı</span>
            <select
              className="glass-select text-sm"
              value={range}
              onChange={(e) => setRange(e.target.value as WhatsAppDateRange)}
            >
              {RANGE_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </label>

          <label className="glass-field">
            <span>Grup adı</span>
            <input
              type="text"
              className="glass-input text-sm"
              maxLength={80}
              value={groupName}
              onChange={(e) => setGroupName(e.target.value)}
              placeholder="Ör. Topluluk Link Grubu"
            />
          </label>

          <label className="glass-field">
            <span>Önem özeti</span>
            <select
              className="glass-select text-sm"
              value={provider}
              onChange={(e) => setProvider(e.target.value)}
            >
              <option value="">Yerel özet (ücretsiz)</option>
              {connections.map((conn) => (
                <option key={conn.provider} value={conn.provider}>
                  AI · {conn.provider} ({conn.model})
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-[240px_minmax(0,1fr)] gap-3 items-stretch">
          <div className="flex flex-col gap-2">
            <WogLiquidLens
              tone="capsule"
              interactive
              borderRadius="18px"
              refraction={1.32}
              bevel={0.22}
              frost={3}
              edgeHighlight={0.96}
            >
              <label className="relative flex flex-col items-center justify-center gap-1.5 min-h-[108px] px-4 py-3 text-center cursor-pointer">
                <input
                  type="file"
                  accept=".txt,.zip"
                  aria-label="WhatsApp sohbet dışa aktarım dosyası"
                  className="absolute inset-0 opacity-0 cursor-pointer"
                  onChange={(e) => setFile(e.currentTarget.files?.[0] ?? null)}
                />
                <Upload size={20} style={{ color: "var(--action)" }} />
                <span className="text-sm font-semibold">
                  {file ? "Dosyayı değiştir" : "WhatsApp .txt / .zip seç"}
                </span>
                <span className="text-xs" style={{ color: "var(--muted)" }}>
                  En fazla 4 MiB · Medyasız
                </span>
              </label>
            </WogLiquidLens>

            {file && (
              <div className="flex items-center justify-between gap-2 text-xs px-1">
                <span className="inline-flex items-center gap-1.5 truncate font-medium">
                  <FileArchive size={14} className="shrink-0" style={{ color: "var(--action)" }} />
                  <span className="truncate">{file.name}</span>
                </span>
                <button
                  type="button"
                  className="glass-btn glass-btn-ghost glass-btn-sm"
                  onClick={() => setFile(null)}
                >
                  Kaldır
                </button>
              </div>
            )}
          </div>

          <label className="glass-field">
            <span>Veya günlük WhatsApp mesajlarını yapıştır</span>
            <textarea
              className="glass-textarea text-sm"
              rows={4}
              value={rawText}
              onChange={(e) => setRawText(e.target.value)}
              placeholder={"[22.12.2026 14:35:10] Ali: Harika bir burs açılmış kaçırmayın https://...\n22.12.2026 16:10 - Zeynep: Yeni açık kaynak repo https://github.com/..."}
            />
          </label>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs" style={{ color: "var(--muted)" }}>
            Tekrar eden linkler otomatik birleştirilir; hedef alanda zaten bulunanlar işaretlenir.
          </span>
          <button
            type="submit"
            className="glass-btn glass-btn-primary"
            disabled={busy || (!file && !rawText.trim())}
          >
            <MessageCircle size={15} /> {busy ? "Ayıklanıyor…" : "Linkleri ayıkla ve önizle"}
          </button>
        </div>
      </form>

      {error && (
        <p role="alert" className="m-0 text-sm font-medium" style={{ color: "var(--error)" }}>
          {error}
        </p>
      )}
      {notice && (
        <p role="status" className="m-0 text-sm font-medium" style={{ color: "var(--ink-secondary)" }}>
          {notice}
        </p>
      )}

      {preview && (
        <div
          className="flex flex-col gap-3.5 pt-3.5"
          style={{ borderTop: "1px solid var(--divider)" }}
        >
          {/* Daily Summary Strip */}
          <div className="flex flex-col gap-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <strong className="text-sm font-semibold inline-flex items-center gap-1.5">
                <Sparkles size={15} style={{ color: "var(--action)" }} />
                <span>
                  {preview.summarySource === "ai"
                    ? "Günlük AI Önem Özeti"
                    : "Günlük Link Özeti"}
                </span>
              </strong>
              <span className="text-xs tabular-nums" style={{ color: "var(--muted)" }}>
                {preview.matchedMessages} mesaj · {preview.items.length} benzersiz link
                {preview.existingCount > 0 ? ` · ${preview.existingCount} zaten kayıtlı` : ""}
              </span>
            </div>
            <pre
              className="m-0 whitespace-pre-wrap text-xs leading-relaxed font-sans"
              style={{ color: "var(--ink-secondary)" }}
            >
              {preview.summary}
            </pre>
          </div>

          {preview.items.length > 0 && (
            <>
              <div className="ws-list">
                {preview.items.map((item) => {
                  const checked = selectedIds.has(item.id) && !item.alreadySaved;
                  const targetKind = kindById[item.id] ?? item.suggestedKind;
                  const impMeta = IMPORTANCE_LABEL[item.importance];
                  return (
                    <div key={item.id} className="ws-item-row flex-wrap">
                      <div className="ws-item-main">
                        <input
                          type="checkbox"
                          className="wog-checkbox"
                          checked={checked}
                          disabled={item.alreadySaved}
                          aria-label={`${item.title} bağlantısını seç`}
                          onChange={() => toggleItem(item.id)}
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <strong className="ws-item-title">{item.title}</strong>
                            <StatusBadge label={impMeta.label} tone={impMeta.tone} icon={null} />
                            {item.alreadySaved && (
                              <StatusBadge label="Zaten var" tone="positive" icon={null} />
                            )}
                            {item.shareCount > 1 && (
                              <StatusBadge
                                label={`${item.shareCount} paylaşım`}
                                tone="info"
                                icon={null}
                              />
                            )}
                          </div>
                          {item.summary && (
                            <p
                              className="m-0 mt-1 text-xs leading-relaxed"
                              style={{ color: "var(--ink-secondary)" }}
                            >
                              {item.summary}
                            </p>
                          )}
                          <div className="ws-item-meta mt-1">
                            <a
                              href={item.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 font-medium"
                              style={{ color: "var(--action)" }}
                            >
                              {item.hostname} <ExternalLink size={12} />
                            </a>
                            <span>• {item.platform.toUpperCase()}</span>
                            {item.sender && <span>• {item.sender}</span>}
                          </div>
                        </div>
                      </div>

                      {!item.alreadySaved && (
                        <select
                          className="glass-select text-xs"
                          style={{ width: "auto", minHeight: 34, padding: "4px 10px" }}
                          aria-label={`${item.title} kayıt türü`}
                          value={targetKind}
                          onChange={(e) =>
                            setKindById((prev) => ({
                              ...prev,
                              [item.id]: e.target.value as "capture" | "opportunity",
                            }))
                          }
                        >
                          <option value="capture">Kayıt (/inbox)</option>
                          <option value="opportunity">Fırsat (/opportunities)</option>
                        </select>
                      )}
                    </div>
                  );
                })}
              </div>

              <div
                className="flex flex-wrap items-center justify-between gap-3 pt-3"
                style={{ borderTop: "1px solid var(--divider)" }}
              >
                <label className="wog-check text-xs">
                  <input
                    type="checkbox"
                    checked={saveSummaryNote}
                    onChange={(e) => setSaveSummaryNote(e.target.checked)}
                  />
                  <span>Günlük özeti Notlar’a da kaydet</span>
                </label>

                <button
                  type="button"
                  className="glass-btn glass-btn-primary"
                  disabled={saving || selectedIds.size === 0}
                  onClick={() => void handleCommit()}
                >
                  <Check size={15} />{" "}
                  {saving
                    ? "Kaydediliyor…"
                    : `Seçilenleri WOG’a kaydet (${selectedIds.size})`}
                </button>
              </div>
            </>
          )}
        </div>
      )}
    </section>
  );
}
