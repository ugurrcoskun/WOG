"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { Button } from "@/components/glass/button";
import { Calendar } from "@/components/glass/calendar";
import { Card } from "@/components/glass/card";
import { LiquidGlassOrb } from "@/components/ui/liquid-glass-orb";
import { tr } from "react-day-picker/locale";
import { useRouter } from "next/navigation";
import { DateTime } from "luxon";
import {
  ArrowRight,
  Bookmark,
  Brain,
  ChevronRight,
  Clock,
  FileText,
  Mic,
  Plus,
  Search,
  Send,
  Sparkles,
  Users,
} from "lucide-react";
import {
  buildMonthMatrix,
  buildWeekStrip,
  eventCoversDate,
  formatLongDate,
  formatRelativeDue,
  formatTimeRange,
  greetingForNow,
  isoFallsOnDate,
  safeZone,
  todayIsoDate,
} from "../date-utils";
import {
  ROLE_LABELS,
  TASK_PRIORITY_LABELS,
  buildScopedHref,
  canWriteWorkspace,
  getEntryStatusDisplay,
  readStringData,
  type EntryKind,
  type WorkspaceEntry,
  type WorkspaceInfo,
  type WorkspaceMember,
  type WorkspaceUser,
} from "../types";
import { EmptyState, ScopeBadge, StatusBadge } from "../ui-primitives";

export function TodayView({
  user,
  activeWorkspace,
  records,
  members,
  timezone,
  railToggleSlot,
  onOpenSearch,
  onOpenCreate,
  onInspectEntry,
  onEditEntry,
  onToggleTask,
  onQuickCreateTask,
}: {
  user: WorkspaceUser;
  activeWorkspace: WorkspaceInfo;
  records: WorkspaceEntry[];
  members: WorkspaceMember[];
  timezone: string;
  railToggleSlot?: React.ReactNode;
  onOpenSearch: () => void;
  onOpenCreate: (kind?: EntryKind, defaultDateIso?: string) => void;
  onInspectEntry: (entry: WorkspaceEntry) => void;
  onEditEntry: (entry: WorkspaceEntry) => void;
  onToggleTask: (task: WorkspaceEntry) => Promise<void>;
  onQuickCreateTask: (title: string) => Promise<void>;
}) {
  const router = useRouter();
  const todayStr = useMemo(() => todayIsoDate(timezone), [timezone]);
  const [selectedDate, setSelectedDate] = useState<string>(todayStr);
  const [monthAnchor, setMonthAnchor] = useState<string>(todayStr);
  const [quickTaskTitle, setQuickTaskTitle] = useState("");
  const [quickBusy, setQuickBusy] = useState(false);
  const [inlinePrompt, setInlinePrompt] = useState("");

  const canWrite = canWriteWorkspace(activeWorkspace);

  const monthMatrix = useMemo(
    () => buildMonthMatrix(monthAnchor, timezone),
    [monthAnchor, timezone]
  );

  const weekStrip = useMemo(
    () => buildWeekStrip(selectedDate, timezone),
    [selectedDate, timezone]
  );

  const events = useMemo(() => records.filter((r) => r.kind === "event"), [records]);

  const dateHasItemsSet = useMemo(() => {
    const map = new Map<string, number>();
    for (const cell of monthMatrix.cells) {
      let count = 0;
      for (const ev of events) {
        if (eventCoversDate(ev.starts_at, ev.ends_at, cell.isoDate, timezone)) count += 1;
      }
      for (const rec of records) {
        if (rec.due_at && isoFallsOnDate(rec.due_at, cell.isoDate, timezone)) count += 1;
      }
      if (count > 0) map.set(cell.isoDate, count);
    }
    return map;
  }, [monthMatrix.cells, events, records, timezone]);

  const selectedDayEvents = useMemo(
    () =>
      events
        .filter((ev) => eventCoversDate(ev.starts_at, ev.ends_at, selectedDate, timezone))
        .sort((a, b) => Date.parse(a.starts_at ?? "") - Date.parse(b.starts_at ?? "")),
    [events, selectedDate, timezone]
  );

  const priorityTasks = useMemo(() => {
    const rank = (p: string) => (p === "high" ? 0 : p === "medium" ? 1 : 2);
    return records
      .filter((r) => r.kind === "task" && r.status !== "done")
      .sort((a, b) => {
        const pa = rank(readStringData(a.data, "priority", "medium"));
        const pb = rank(readStringData(b.data, "priority", "medium"));
        if (pa !== pb) return pa - pb;
        const da = a.due_at ? Date.parse(a.due_at) : Number.MAX_SAFE_INTEGER;
        const db = b.due_at ? Date.parse(b.due_at) : Number.MAX_SAFE_INTEGER;
        return da - db;
      })
      .slice(0, 5);
  }, [records]);

  const recentCapturesAndNotes = useMemo(
    () =>
      records
        .filter((r) => r.kind === "capture" || r.kind === "note")
        .sort((a, b) => Date.parse(b.updated_at) - Date.parse(a.updated_at))
        .slice(0, 4),
    [records]
  );

  const upcomingApplications = useMemo(
    () =>
      records
        .filter(
          (r) =>
            (r.kind === "application" || r.kind === "opportunity") &&
            r.status !== "archived" &&
            r.status !== "rejected" &&
            r.status !== "withdrawn"
        )
        .sort((a, b) => {
          const da = a.due_at ? Date.parse(a.due_at) : Number.MAX_SAFE_INTEGER;
          const db = b.due_at ? Date.parse(b.due_at) : Number.MAX_SAFE_INTEGER;
          return da - db;
        })
        .slice(0, 3),
    [records]
  );

  const memberMap = useMemo(() => {
    const m = new Map<string, string>();
    for (const item of members) m.set(item.user_id, item.display_name);
    return m;
  }, [members]);

  function calendarDate(iso: string) {
    return DateTime.fromISO(iso,{zone:safeZone(timezone)}).set({hour:12}).toJSDate();
  }

  function calendarIso(date: Date) {
    return DateTime.fromJSDate(date,{zone:safeZone(timezone)}).toISODate();
  }

  async function handleQuickTaskSubmit(event: React.FormEvent) {
    event.preventDefault();
    const clean = quickTaskTitle.trim();
    if (!clean || quickBusy) return;
    setQuickBusy(true);
    try {
      await onQuickCreateTask(clean);
      setQuickTaskTitle("");
    } finally {
      setQuickBusy(false);
    }
  }

  function handleInlineAssistant(event: React.FormEvent) {
    event.preventDefault();
    router.push(
      buildScopedHref("/assistant", activeWorkspace.id, {
        prompt: inlinePrompt.trim() || null,
      })
    );
  }

  const isSelectedToday = selectedDate === todayStr;

  return (
    <div className="flex flex-col gap-5">
      {/* Page Header matching references/desktop-home.png */}
      <header className="wog-page-header">
        <div>
          <h1 className="wog-page-title">
            {greetingForNow(timezone)}, {user.name}
          </h1>
          <div className="flex flex-wrap items-center gap-2.5 mt-1.5">
            <span className="text-sm font-medium" style={{ color: "var(--ink-secondary)" }}>
              {formatLongDate(todayStr, timezone)}
            </span>
            <ScopeBadge workspace={activeWorkspace} showRole />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            className="glass-icon-btn hidden md:inline-flex"
            aria-label="Arama aç"
            onClick={onOpenSearch}
          >
            <Search size={17} />
          </button>
          {canWrite && (
            <Button variant="glass" className="wog-home-create" onClick={() => onOpenCreate("task", selectedDate)}>
              <Plus size={17} /> Yeni kayıt
            </Button>
          )}
          <Link href={buildScopedHref("/voice", activeWorkspace.id)} aria-label="Sesli kayıt aç" className="wog-home-voice">
            <LiquidGlassOrb size="md">
              <Mic size={22} strokeWidth={1.9} />
            </LiquidGlassOrb>
          </Link>
          {railToggleSlot}
        </div>
      </header>

      {/* Mobile 7-Day Week Strip (matching references/mobile-home-voice-memory.png) */}
      <Card asChild material="regular"><section className="wog-home-pane p-2.5 md:hidden" aria-label="Haftalık gün seçici">
        <div className="grid grid-cols-7 gap-1">
          {weekStrip.map((day) => {
            const active = day.isoDate === selectedDate;
            return (
              <button
                key={day.isoDate}
                type="button"
                aria-pressed={active}
                className="wog-cal-day py-2"
                data-today={day.isToday}
                onClick={() => setSelectedDate(day.isoDate)}
              >
                <span className="text-[11px] opacity-80">{day.weekdayShort}</span>
                <span className="text-sm font-bold">{day.dayNumber}</span>
              </button>
            );
          })}
        </div>
      </section></Card>

      {/* Top Row: Mini Month Calendar (Desktop/Tablet) + Selected Day Agenda */}
      <div className="wog-bento-grid wog-bento-grid-2">
        <Card asChild material="regular">
          <section className="wog-section-card wog-home-pane wog-home-month" aria-label="Aylık mini takvim">
            <Calendar
              mode="single"
              required
              locale={tr}
              timeZone={safeZone(timezone)}
              weekStartsOn={1}
              month={calendarDate(monthAnchor)}
              selected={calendarDate(selectedDate)}
              today={calendarDate(todayStr)}
              onSelect={date=>setSelectedDate(calendarIso(date) ?? todayStr)}
              onMonthChange={date=>setMonthAnchor(calendarIso(date) ?? todayStr)}
              modifiers={{ scheduled: date => (dateHasItemsSet.get(calendarIso(date) ?? "") ?? 0) > 0 }}
              modifiersClassNames={{ scheduled: "wog-calendar-scheduled" }}
              className="wog-home-calendar"
            />
          </section>
        </Card>

        {/* Agenda Card */}
        <Card asChild material="regular"><section className="wog-home-pane wog-section-card" aria-label="Günlük plan">
          <div className="wog-section-head">
            <h2 className="wog-section-title">
              <span>{isSelectedToday ? "Bugünün planı" : formatLongDate(selectedDate, timezone)}</span>
            </h2>
            <div className="flex items-center gap-1.5">
              {canWrite && (
                <Button type="button" variant="glass" size="icon-sm"
                  aria-label="Etkinlik ekle" onClick={() => onOpenCreate("event", selectedDate)}>
                  <Plus size={16} />
                </Button>
              )}
              <Link
                href={buildScopedHref("/calendar", activeWorkspace.id, { date: selectedDate })}
                className="glass-btn glass-btn-ghost glass-btn-sm"
              >
                Takvim <ArrowRight size={13} />
              </Link>
            </div>
          </div>

          {selectedDayEvents.length === 0 ? (
            <EmptyState
              icon={<Clock size={20} />}
              title="Bu gün için kayıtlı etkinlik yok"
              description="Odak bloğu veya ekip toplantısı ekleyerek gününüzü planlayabilirsiniz."
              actionLabel={canWrite ? "Etkinlik ekle" : undefined}
              onAction={canWrite ? () => onOpenCreate("event", selectedDate) : undefined}
            />
          ) : (
            <div className="ws-list">
              {selectedDayEvents.map((ev) => (
                <button
                  key={ev.id}
                  type="button"
                  className="glass-card glass-card-interactive ws-item-row text-left"
                  onClick={() => onInspectEntry(ev)}
                  onDoubleClick={() => canWrite && onEditEntry(ev)}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span
                      className="px-2.5 py-1 rounded-lg text-xs font-bold tabular-nums shrink-0"
                      style={{
                        background: "var(--action-soft)",
                        color: "var(--action)",
                      }}
                    >
                      {formatTimeRange(ev.starts_at, ev.ends_at, timezone)}
                    </span>
                    <div className="min-w-0">
                      <div className="ws-item-title">{ev.title}</div>
                      {readStringData(ev.data, "location") && (
                        <div className="ws-item-meta">
                          <span>{readStringData(ev.data, "location")}</span>
                        </div>
                      )}
                    </div>
                  </div>
                  <ChevronRight size={16} className="shrink-0" style={{ color: "var(--muted)" }} />
                </button>
              ))}
            </div>
          )}
        </section></Card>
      </div>

      {/* Second Row: Priority Tasks + Recent Saved Records */}
      <div className="wog-bento-grid wog-bento-grid-2">
        {/* Tasks Card */}
        <Card asChild material="regular"><section className="wog-home-pane wog-section-card" aria-label="Öncelikli görevler">
          <div className="wog-section-head">
            <h2 className="wog-section-title">
              <span>Görevler</span>
            </h2>
            <Link
              href={buildScopedHref("/tasks", activeWorkspace.id)}
              className="glass-btn glass-btn-ghost glass-btn-sm"
            >
              Tümü <ArrowRight size={13} />
            </Link>
          </div>

          {canWrite && (
            <form onSubmit={handleQuickTaskSubmit} className="flex items-center gap-2">
              <input
                type="text"
                className="glass-input text-sm"
                maxLength={180}
                value={quickTaskTitle}
                onChange={(e) => setQuickTaskTitle(e.target.value)}
                placeholder="Hızlı görev ekle…"
                aria-label="Hızlı görev başlığı"
              />
              <button
                type="submit"
                className="glass-btn glass-btn-sm shrink-0"
                disabled={quickBusy || !quickTaskTitle.trim()}
              >
                <Plus size={14} /> Ekle
              </button>
            </form>
          )}

          {priorityTasks.length === 0 ? (
            <div className="glass-card p-5 text-center text-sm" style={{ color: "var(--muted)" }}>
              Açık görev bulunmuyor. Yeni bir öncelik ekleyerek başlayabilirsiniz.
            </div>
          ) : (
            <div className="ws-list">
              {priorityTasks.map((task) => {
                const prio = readStringData(task.data, "priority", "medium");
                const prioMeta = TASK_PRIORITY_LABELS[prio];
                const dueInfo = task.due_at ? formatRelativeDue(task.due_at, timezone) : null;
                const assigneeName = task.assignee_user_id
                  ? memberMap.get(task.assignee_user_id)
                  : undefined;

                return (
                  <div key={task.id} className="glass-card ws-item-row">
                    <div className="ws-item-main">
                      <input
                        type="checkbox"
                        className="wog-checkbox"
                        checked={task.status === "done"}
                        disabled={!canWrite}
                        aria-label={`${task.title} görevini tamamla`}
                        onChange={() => void onToggleTask(task)}
                      />
                      <button
                        type="button"
                        className="text-left min-w-0 flex-1 bg-transparent border-0 p-0 cursor-pointer"
                        onClick={() => onInspectEntry(task)}
                      >
                        <div className="ws-item-title">{task.title}</div>
                        <div className="ws-item-meta">
                          {dueInfo && (
                            <span
                              className="tabular-nums"
                              style={dueInfo.overdue ? { color: "var(--error)", fontWeight: 600 } : undefined}
                            >
                              {dueInfo.text}
                            </span>
                          )}
                          {assigneeName && <span>• {assigneeName}</span>}
                        </div>
                      </button>
                    </div>
                    {prio === "high" && prioMeta && (
                      <StatusBadge label="Öncelikli" tone={prioMeta.tone} icon={null} />
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section></Card>

        {/* Recent Records & Notes Card */}
        <Card asChild material="regular"><section className="wog-home-pane wog-section-card" aria-label="Son kayıtlar">
          <div className="wog-section-head">
            <h2 className="wog-section-title">
              <span>Son kayıtlar</span>
            </h2>
            <div className="flex items-center gap-1">
              {canWrite && (
                <button
                  type="button"
                  className="glass-btn glass-btn-sm"
                  onClick={() => onOpenCreate("capture")}
                >
                  <Plus size={14} /> Kayıt
                </button>
              )}
              <Link
                href={buildScopedHref("/inbox", activeWorkspace.id)}
                className="glass-btn glass-btn-ghost glass-btn-sm"
              >
                Kayıtlar <ArrowRight size={13} />
              </Link>
            </div>
          </div>

          {recentCapturesAndNotes.length === 0 ? (
            <EmptyState
              icon={<FileText size={20} />}
              title="Henüz bağlantı veya not kaydedilmedi"
              description="Web bağlantılarını, GitHub depolarını veya çalışma notlarınızı buraya toplayın."
              actionLabel={canWrite ? "İlk kaydı oluştur" : undefined}
              onAction={canWrite ? () => onOpenCreate("capture") : undefined}
            />
          ) : (
            <div className="ws-list">
              {recentCapturesAndNotes.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className="glass-card glass-card-interactive ws-item-row text-left"
                  onClick={() => onInspectEntry(item)}
                >
                  <div className="ws-item-main items-center">
                    <span className="shrink-0" style={{ color: "var(--action)" }} aria-hidden="true">
                      {item.kind === "note" ? <FileText size={16} /> : <Bookmark size={16} />}
                    </span>
                    <div className="min-w-0">
                      <div className="ws-item-title">{item.title}</div>
                      <div className="ws-item-meta">
                        <span>{item.kind === "note" ? "Not" : "Kayıt"}</span>
                        {item.body && <span className="truncate max-w-[240px]">• {item.body}</span>}
                      </div>
                    </div>
                  </div>
                  <ChevronRight size={16} className="shrink-0" style={{ color: "var(--muted)" }} />
                </button>
              ))}
            </div>
          )}
        </section></Card>
      </div>

      {/* Upcoming Applications & Deadlines Strip */}
      {upcomingApplications.length > 0 && (
        <Card asChild material="regular"><section className="wog-home-pane wog-section-card" aria-label="Başvurular ve son tarihler">
          <div className="wog-section-head">
            <h2 className="wog-section-title">
              <span>Bekleyen başvurular ve fırsatlar</span>
            </h2>
            <Link
              href={buildScopedHref("/applications", activeWorkspace.id)}
              className="glass-btn glass-btn-ghost glass-btn-sm"
            >
              Başvurulara git <ArrowRight size={13} />
            </Link>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {upcomingApplications.map((app) => {
              const statusDisplay = getEntryStatusDisplay(app);
              return (
                <button
                  key={app.id}
                  type="button"
                  className="glass-card glass-card-interactive p-3.5 text-left flex flex-col justify-between gap-2"
                  onClick={() => onInspectEntry(app)}
                >
                  <div className="flex items-start justify-between gap-2">
                    <strong className="text-sm font-semibold leading-snug">{app.title}</strong>
                    <StatusBadge label={statusDisplay.label} tone={statusDisplay.tone} icon={null} />
                  </div>
                  <div className="text-xs flex items-center justify-between" style={{ color: "var(--muted)" }}>
                    <span>{app.kind === "opportunity" ? "Fırsat" : "Başvuru"}</span>
                    <span className="tabular-nums">
                      {app.due_at ? formatRelativeDue(app.due_at, timezone).text : "Tarih belirtilmedi"}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </section></Card>
      )}

      {/* Bottom Context Bar: Personal Memory / Team Scope + Daily AI Summary Link */}
      <Card asChild material="regular"><section className="wog-home-pane wog-section-card" aria-label="Hafıza ve günlük AI özeti">
        {activeWorkspace.type === "personal" ? (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 items-center">
            <Link
              href="/memory"
              className="glass-card glass-card-interactive p-3.5 flex items-center justify-between gap-3"
            >
              <div className="flex items-center gap-3 min-w-0">
                <Brain size={18} className="shrink-0" style={{ color: "var(--action)" }} />
                <div className="min-w-0">
                  <div className="text-sm font-semibold truncate">Kişisel hafıza</div>
                  <div className="text-xs truncate" style={{ color: "var(--muted)" }}>
                    {user.name} · Doğrulanmış bağlam
                  </div>
                </div>
              </div>
              <ChevronRight size={15} />
            </Link>

            <Link
              href="/archive"
              className="glass-card glass-card-interactive p-3.5 flex items-center justify-between gap-3"
            >
              <div className="min-w-0">
                <div className="text-sm font-semibold">Sohbet arşivi &amp; aktarım</div>
                <div className="text-xs truncate" style={{ color: "var(--muted)" }}>
                  ChatGPT, Claude, Gemini dışa aktarımları
                </div>
              </div>
              <ChevronRight size={15} />
            </Link>

            <Link
              href={buildScopedHref("/assistant", activeWorkspace.id, {
                prompt: "Bugünkü programımı, açık görevlerimi ve yaklaşan başvuru tarihlerini özetle.",
              })}
              className="glass-card glass-card-interactive p-3.5 flex items-center justify-between gap-3 surface-tint-team"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <Sparkles size={18} style={{ color: "var(--action)" }} />
                <div className="min-w-0">
                  <div className="text-sm font-semibold">Günlük AI özeti</div>
                  <div className="text-xs truncate" style={{ color: "var(--muted)" }}>
                    Asistan ile öncelik değerlendirmesi
                  </div>
                </div>
              </div>
              <ArrowRight size={15} />
            </Link>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 items-center">
            <Link
              href={buildScopedHref(`/workspaces/${activeWorkspace.id}/members`, activeWorkspace.id)}
              className="glass-card glass-card-interactive p-3.5 flex items-center justify-between gap-3"
            >
              <div className="flex items-center gap-3 min-w-0">
                <Users size={18} className="shrink-0" style={{ color: "var(--action)" }} />
                <div className="min-w-0">
                  <div className="text-sm font-semibold truncate">
                    {activeWorkspace.name} Ekip Alanı ({ROLE_LABELS[activeWorkspace.role]})
                  </div>
                  <div className="text-xs truncate" style={{ color: "var(--muted)" }}>
                    Üyelerin özel hafızası ve kişisel notları bu alana kapalıdır.
                  </div>
                </div>
              </div>
              <ChevronRight size={15} />
            </Link>

            <Link
              href={buildScopedHref("/assistant", activeWorkspace.id, {
                prompt: `${activeWorkspace.name} ekibi için açık görevleri ve bugünkü ortak programı özetle.`,
              })}
              className="glass-card glass-card-interactive p-3.5 flex items-center justify-between gap-3 surface-tint-team"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <Sparkles size={18} style={{ color: "var(--action)" }} />
                <div className="min-w-0">
                  <div className="text-sm font-semibold">Ekip koordinasyon özeti</div>
                  <div className="text-xs truncate" style={{ color: "var(--muted)" }}>
                    Kapsam duyarlı asistanı aç
                  </div>
                </div>
              </div>
              <ArrowRight size={15} />
            </Link>
          </div>
        )}

        {/* Inline Assistant Quick Input for Mobile/Tablet (hidden on >=1200px when Right Rail is visible) */}
        <form onSubmit={handleInlineAssistant} className="flex xl:hidden items-center gap-2 pt-1">
          <input
            type="text"
            className="glass-input text-sm"
            value={inlinePrompt}
            onChange={(e) => setInlinePrompt(e.target.value)}
            placeholder="WOG AI’a komut yaz veya sesli not başlat…"
            aria-label="WOG AI hızlı komut"
          />
          <Link
            href={buildScopedHref("/voice", activeWorkspace.id)}
            className="glass-icon-btn"
            aria-label="Sesli kayıt"
          >
            <Mic size={16} />
          </Link>
          <button
            type="submit"
            className="glass-btn glass-btn-primary"
            aria-label="Asistana gönder"
          >
            <Send size={15} />
          </button>
        </form>
      </section></Card>
    </div>
  );
}
