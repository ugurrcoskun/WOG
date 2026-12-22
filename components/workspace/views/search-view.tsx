"use client";

import React, { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  ExternalLink,
  Search,
  Tag,
} from "lucide-react";
import { formatShortDate } from "../date-utils";
import {
  ENTRY_KINDS,
  KIND_LABELS,
  SECTION_FOR_KIND,
  buildScopedHref,
  getEntryStatusDisplay,
  readStringArrayData,
  type EntryKind,
  type WorkspaceEntry,
  type WorkspaceInfo,
} from "../types";
import { EmptyState, ScopeBadge, StatusBadge } from "../ui-primitives";

function HighlightedText({ text, query }: { text: string; query: string }) {
  const cleanQuery = query.trim();
  if (!cleanQuery) return <>{text}</>;
  const lowerText = text.toLocaleLowerCase("tr");
  const lowerQuery = cleanQuery.toLocaleLowerCase("tr");
  const idx = lowerText.indexOf(lowerQuery);
  if (idx < 0) return <>{text}</>;

  const before = text.slice(0, idx);
  const match = text.slice(idx, idx + cleanQuery.length);
  const after = text.slice(idx + cleanQuery.length);

  return (
    <>
      {before}
      <mark
        className="px-1 rounded font-semibold"
        style={{ background: "var(--action-soft)", color: "var(--ink)" }}
      >
        {match}
      </mark>
      {after}
    </>
  );
}

export function SearchView({
  activeWorkspace,
  records,
  timezone,
  initialQuery = "",
  railToggleSlot,
  onInspectEntry,
}: {
  activeWorkspace: WorkspaceInfo;
  records: WorkspaceEntry[];
  timezone: string;
  initialQuery?: string;
  railToggleSlot?: React.ReactNode;
  onInspectEntry: (entry: WorkspaceEntry) => void;
}) {
  const router = useRouter();
  const [query, setQuery] = useState(initialQuery);
  const [kindFilter, setKindFilter] = useState<"all" | EntryKind>("all");
  const [sortBy, setSortBy] = useState<"recent" | "alpha">("recent");

  const results = useMemo(() => {
    const q = query.trim().toLocaleLowerCase("tr");
    return records
      .filter((entry) => {
        if (kindFilter !== "all" && entry.kind !== kindFilter) return false;
        if (!q) return true;
        const tags = readStringArrayData(entry.data, "tags").join(" ").toLocaleLowerCase("tr");
        return (
          entry.title.toLocaleLowerCase("tr").includes(q) ||
          entry.body.toLocaleLowerCase("tr").includes(q) ||
          (entry.url ?? "").toLocaleLowerCase("tr").includes(q) ||
          tags.includes(q)
        );
      })
      .sort((a, b) => {
        if (sortBy === "alpha") return a.title.localeCompare(b.title, "tr");
        return Date.parse(b.updated_at) - Date.parse(a.updated_at);
      });
  }, [records, kindFilter, query, sortBy]);

  return (
    <div className="flex flex-col gap-5">
      <header className="wog-page-header">
        <div>
          <h1 className="wog-page-title">Kapsamlı Arama</h1>
          <div className="flex flex-wrap items-center gap-2 mt-1.5">
            <ScopeBadge workspace={activeWorkspace} showRole />
            <span className="text-sm" style={{ color: "var(--muted)" }}>
              Yalnızca seçili çalışma alanında yetkili olduğunuz kayıtlar aranır
            </span>
          </div>
        </div>
        <div className="flex items-center gap-2">{railToggleSlot}</div>
      </header>

      <section className="glass-panel p-4 flex flex-col gap-3.5" aria-label="Arama kontrolleri">
        <div className="flex flex-col sm:flex-row gap-2.5">
          <div className="relative flex-1">
            <input
              type="search"
              className="glass-input pl-10"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Etkinlik, görev, Markdown notu, bağlantı, proje veya başvuru ara…"
              aria-label="Arama metni"
            />
            <Search
              size={17}
              className="absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
              style={{ color: "var(--muted)" }}
            />
          </div>

          <select
            className="glass-select text-sm"
            style={{ width: "auto" }}
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as "recent" | "alpha")}
            aria-label="Sıralama ölçütü"
          >
            <option value="recent">Son güncellenen</option>
            <option value="alpha">Başlığa göre (A–Z)</option>
          </select>
        </div>

        <div className="glass-segmented" role="tablist" aria-label="Kayıt kategorisi">
          <button
            type="button"
            role="tab"
            aria-selected={kindFilter === "all"}
            className="glass-segment-btn"
            onClick={() => setKindFilter("all")}
          >
            Tümü ({records.length})
          </button>
          {ENTRY_KINDS.map((k) => {
            const count = records.filter((r) => r.kind === k).length;
            return (
              <button
                key={k}
                type="button"
                role="tab"
                aria-selected={kindFilter === k}
                className="glass-segment-btn"
                onClick={() => setKindFilter(k)}
              >
                {KIND_LABELS[k]} ({count})
              </button>
            );
          })}
        </div>
      </section>

      <section className="glass-panel wog-section-card" aria-label="Arama sonuçları">
        <div className="flex items-center justify-between text-xs" style={{ color: "var(--muted)" }}>
          <span>{results.length} sonuç listeleniyor</span>
          <span>Kapsam: {activeWorkspace.name}</span>
        </div>

        {results.length === 0 ? (
          <EmptyState
            icon={<Search size={22} />}
            title="Aramanızla eşleşen kayıt bulunamadı"
            description="Farklı bir anahtar sözcük deneyebilir veya kategori filtresini Tümü olarak değiştirebilirsiniz."
          />
        ) : (
          <div className="ws-list">
            {results.map((item) => {
              const st = getEntryStatusDisplay(item);
              const tags = readStringArrayData(item.data, "tags");
              const targetRoute = SECTION_FOR_KIND[item.kind];

              return (
                <div key={item.id} className="glass-card ws-item-row">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        className="text-left bg-transparent border-0 p-0 cursor-pointer"
                        onClick={() => {
                          onInspectEntry(item);
                          router.push(buildScopedHref(`/${targetRoute}`, activeWorkspace.id));
                        }}
                      >
                        <strong className="ws-item-title">
                          <HighlightedText text={item.title} query={query} />
                        </strong>
                      </button>
                      <StatusBadge label={KIND_LABELS[item.kind]} tone="info" icon={null} />
                      <StatusBadge label={st.label} tone={st.tone} icon={null} />
                    </div>

                    {item.body && (
                      <p className="m-0 mt-1 text-xs line-clamp-2" style={{ color: "var(--ink-secondary)" }}>
                        <HighlightedText text={item.body.slice(0, 220)} query={query} />
                      </p>
                    )}

                    <div className="ws-item-meta mt-1.5">
                      <span>Son güncelleme: {formatShortDate(item.updated_at, timezone)}</span>
                      {item.url && (
                        <a
                          href={item.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1"
                          style={{ color: "var(--action)" }}
                        >
                          Kaynak <ExternalLink size={11} />
                        </a>
                      )}
                      {tags.map((t) => (
                        <span key={t} className="inline-flex items-center gap-0.5">
                          <Tag size={10} /> {t}
                        </span>
                      ))}
                    </div>
                  </div>

                  <button
                    type="button"
                    className="glass-btn glass-btn-sm shrink-0"
                    onClick={() => {
                      onInspectEntry(item);
                      router.push(buildScopedHref(`/${targetRoute}`, activeWorkspace.id));
                    }}
                  >
                    Modülde aç <ArrowRight size={13} />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
