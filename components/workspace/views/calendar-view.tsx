"use client";

import React, { useEffect, useMemo, useState } from "react";
import { DateTime } from "luxon";
import {
  Calendar as CalendarIcon,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Edit3,
  Globe,
  Layers,
  Lock,
  MapPin,
  Plus,
  Trash2,
  Users,
} from "lucide-react";
import { fetchWorkspaceRecords } from "../api-client";
import {
  TR_WEEKDAYS_SHORT,
  buildMonthMatrix,
  buildWeekStrip,
  eventCoversDate,
  formatLongDate,
  formatTime,
  formatTimeRange,
  parseIsoInZone,
  safeZone,
  todayIsoDate,
} from "../date-utils";
import {
  ROLE_LABELS,
  canWriteWorkspace,
  readStringData,
  type EntryKind,
  type WorkspaceEntry,
  type WorkspaceInfo,
} from "../types";
import { EmptyState, StatusBadge } from "../ui-primitives";

type CalendarViewMode = "agenda" | "day" | "week" | "month";

type LayeredEvent = {
  entry: WorkspaceEntry;
  workspace: WorkspaceInfo;
  canEdit: boolean;
};

export function CalendarView({
  activeWorkspace,
  workspaces,
  activeRecords,
  timezone,
  initialDateIso,
  railToggleSlot,
  onOpenCreate,
  onInspectEntry,
  onEditEntry,
  onDeleteEntry,
}: {
  activeWorkspace: WorkspaceInfo;
  workspaces: WorkspaceInfo[];
  activeRecords: WorkspaceEntry[];
  timezone: string;
  initialDateIso?: string | null;
  railToggleSlot?: React.ReactNode;
  onOpenCreate: (kind?: EntryKind, defaultDateIso?: string) => void;
  onInspectEntry: (entry: WorkspaceEntry) => void;
  onEditEntry: (entry: WorkspaceEntry) => void;
  onDeleteEntry: (entry: WorkspaceEntry) => void;
}) {
  const todayStr = useMemo(() => todayIsoDate(timezone), [timezone]);
  const [focusDate, setFocusDate] = useState<string>(initialDateIso || todayStr);
  const [viewMode, setViewMode] = useState<CalendarViewMode>("week");
  const [userExtraLayerIds, setUserExtraLayerIds] = useState<string[]>([]);
  const [hideActiveLayer, setHideActiveLayer] = useState<boolean>(false);
  const [extraLayerRecords, setExtraLayerRecords] = useState<Record<string, WorkspaceEntry[]>>({});
  const [searchFilter, setSearchFilter] = useState("");

  const enabledLayerIds = useMemo(() => {
    const validSet = new Set(workspaces.map((w) => w.id));
    const extras = userExtraLayerIds.filter(
      (id) => id !== activeWorkspace.id && validSet.has(id)
    );
    if (!hideActiveLayer || extras.length === 0) {
      return [activeWorkspace.id, ...extras];
    }
    return extras;
  }, [workspaces, userExtraLayerIds, activeWorkspace.id, hideActiveLayer]);

  const missingExtraLayerIds = useMemo(
    () =>
      enabledLayerIds.filter(
        (id) => id !== activeWorkspace.id && extraLayerRecords[id] === undefined
      ),
    [enabledLayerIds, activeWorkspace.id, extraLayerRecords]
  );

  const loadingLayers = missingExtraLayerIds.length > 0;

  // Fetch missing enabled calendar layers via authorized /api/records?workspace=<id>
  useEffect(() => {
    if (missingExtraLayerIds.length === 0) return;
    const controller = new AbortController();

    Promise.all(
      missingExtraLayerIds.map(async (wsId) => {
        try {
          const rows = await fetchWorkspaceRecords(wsId, controller.signal);
          return [wsId, rows] as const;
        } catch {
          return [wsId, [] as WorkspaceEntry[]] as const;
        }
      })
    ).then((pairs) => {
      if (controller.signal.aborted) return;
      setExtraLayerRecords((prev) => {
        const next = { ...prev };
        for (const [wsId, rows] of pairs) {
          next[wsId] = rows;
        }
        return next;
      });
    });

    return () => controller.abort();
  }, [missingExtraLayerIds]);

  function toggleLayer(wsId: string) {
    if (wsId === activeWorkspace.id) {
      if (enabledLayerIds.length > 1) {
        setHideActiveLayer((prev) => !prev);
      }
      return;
    }
    setUserExtraLayerIds((prev) =>
      prev.includes(wsId) ? prev.filter((id) => id !== wsId) : [...prev, wsId]
    );
  }

  function enableAllAuthorizedLayers() {
    setHideActiveLayer(false);
    setUserExtraLayerIds(
      workspaces.filter((w) => w.id !== activeWorkspace.id).map((w) => w.id)
    );
  }

  const combinedEvents: LayeredEvent[] = useMemo(() => {
    const q = searchFilter.trim().toLocaleLowerCase("tr");
    const list: LayeredEvent[] = [];

    for (const ws of workspaces) {
      if (!enabledLayerIds.includes(ws.id)) continue;
      const sourceRows =
        ws.id === activeWorkspace.id ? activeRecords : extraLayerRecords[ws.id] ?? [];
      const editable = canWriteWorkspace(ws) && ws.id === activeWorkspace.id;

      for (const rec of sourceRows) {
        if (rec.kind !== "event") continue;
        if (
          q &&
          !rec.title.toLocaleLowerCase("tr").includes(q) &&
          !rec.body.toLocaleLowerCase("tr").includes(q) &&
          !readStringData(rec.data, "location").toLocaleLowerCase("tr").includes(q)
        ) {
          continue;
        }
        list.push({
          entry: rec,
          workspace: ws,
          canEdit: editable,
        });
      }
    }

    return list.sort(
      (a, b) => Date.parse(a.entry.starts_at ?? "") - Date.parse(b.entry.starts_at ?? "")
    );
  }, [workspaces, enabledLayerIds, activeWorkspace.id, activeRecords, extraLayerRecords, searchFilter]);

  const monthMatrix = useMemo(
    () => buildMonthMatrix(focusDate, timezone),
    [focusDate, timezone]
  );

  const weekDays = useMemo(() => buildWeekStrip(focusDate, timezone), [focusDate, timezone]);

  const focusDayEvents = useMemo(
    () =>
      combinedEvents.filter((item) =>
        eventCoversDate(item.entry.starts_at, item.entry.ends_at, focusDate, timezone)
      ),
    [combinedEvents, focusDate, timezone]
  );

  const upcomingAgendaDays = useMemo(() => {
    const base = DateTime.fromISO(focusDate, { zone: safeZone(timezone) }).startOf("day");
    const valid = base.isValid ? base : DateTime.now().setZone(safeZone(timezone)).startOf("day");
    return Array.from({ length: 14 }, (_, idx) => {
      const iso = valid.plus({ days: idx }).toISODate() ?? focusDate;
      const items = combinedEvents.filter((ev) =>
        eventCoversDate(ev.entry.starts_at, ev.entry.ends_at, iso, timezone)
      );
      return { isoDate: iso, items };
    }).filter((group) => group.items.length > 0 || group.isoDate === focusDate);
  }, [focusDate, combinedEvents, timezone]);

  function navigatePeriod(direction: -1 | 1) {
    const base = DateTime.fromISO(focusDate, { zone: safeZone(timezone) });
    if (!base.isValid) return;
    const next =
      viewMode === "month"
        ? base.plus({ months: direction })
        : viewMode === "week"
          ? base.plus({ weeks: direction })
          : base.plus({ days: direction });
    if (next.toISODate()) setFocusDate(next.toISODate()!);
  }

  const canCreateInActive = canWriteWorkspace(activeWorkspace);

  return (
    <div className="flex flex-col gap-5">
      {/* Header */}
      <header className="wog-page-header">
        <div>
          <h1 className="wog-page-title">Takvim</h1>
          <p className="wog-page-subtitle">
            Kişisel takviminiz ve üyesi olduğunuz ekip takvimlerinin izin kontrollü birleşik görünümü
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="status-pill">
            <Globe size={13} />
            <span>{timezone}</span>
          </span>
          {canCreateInActive && (
            <button
              type="button"
              className="glass-btn glass-btn-primary"
              onClick={() => onOpenCreate("event", focusDate)}
            >
              <Plus size={16} /> Etkinlik ekle
            </button>
          )}
          {railToggleSlot}
        </div>
      </header>

      {/* Layer View Selector + View Mode & Date Focus Toolbar */}
      <section className="glass-panel p-4 flex flex-col gap-3.5" aria-label="Takvim katmanları ve tarih kontrolleri">
        {/* Authorized Calendar Layers */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold mr-1" style={{ color: "var(--muted)" }}>
              <Layers size={14} /> Takvim katmanları:
            </span>
            {workspaces.map((ws) => {
              const checked = enabledLayerIds.includes(ws.id);
              const isPersonal = ws.type === "personal";
              return (
                <button
                  key={ws.id}
                  type="button"
                  aria-pressed={checked}
                  onClick={() => toggleLayer(ws.id)}
                  className={`glass-btn glass-btn-sm ${
                    checked
                      ? isPersonal
                        ? "surface-tint-personal"
                        : "surface-tint-team"
                      : "opacity-60"
                  }`}
                >
                  {checked ? <Check size={13} /> : isPersonal ? <Lock size={13} /> : <Users size={13} />}
                  <span>{ws.name}</span>
                  {ws.role === "viewer" && (
                    <span className="text-xs" style={{ color: "var(--muted)" }}>
                      (İzleyici)
                    </span>
                  )}
                </button>
              );
            })}
            {workspaces.length > 1 && enabledLayerIds.length < workspaces.length && (
              <button
                type="button"
                className="glass-btn glass-btn-ghost glass-btn-sm"
                onClick={enableAllAuthorizedLayers}
              >
                Tüm katmanları birleştir
              </button>
            )}
          </div>

          {loadingLayers && (
            <span className="text-xs" style={{ color: "var(--muted)" }}>
              Ekip katmanları eşitleniyor…
            </span>
          )}
        </div>

        {/* Date Focus & View Switcher */}
        <div
          className="flex flex-wrap items-center justify-between gap-3 pt-3"
          style={{ borderTop: "1px solid var(--divider)" }}
        >
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              className="glass-icon-btn"
              style={{ width: 36, height: 36 }}
              aria-label="Önceki dönem"
              onClick={() => navigatePeriod(-1)}
            >
              <ChevronLeft size={16} />
            </button>
            <button
              type="button"
              className="glass-btn glass-btn-sm"
              onClick={() => setFocusDate(todayStr)}
            >
              Bugün
            </button>
            <button
              type="button"
              className="glass-icon-btn"
              style={{ width: 36, height: 36 }}
              aria-label="Sonraki dönem"
              onClick={() => navigatePeriod(1)}
            >
              <ChevronRight size={16} />
            </button>
            <input
              type="date"
              className="glass-input text-sm"
              style={{ width: "auto", minHeight: 36, padding: "5px 10px" }}
              value={focusDate}
              aria-label="Odak tarihi seç"
              onChange={(e) => {
                if (e.target.value) setFocusDate(e.target.value);
              }}
            />
            <strong className="text-sm font-bold capitalize ml-1">
              {viewMode === "month"
                ? monthMatrix.monthLabel
                : formatLongDate(focusDate, timezone)}
            </strong>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <input
              type="search"
              className="glass-input text-sm"
              style={{ width: 170, minHeight: 36, padding: "5px 12px" }}
              value={searchFilter}
              onChange={(e) => setSearchFilter(e.target.value)}
              placeholder="Etkinlik filtrele…"
              aria-label="Takvim etkinliklerini filtrele"
            />
            <div className="glass-segmented" role="tablist" aria-label="Takvim görünümü">
              {(
                [
                  { id: "agenda", label: "Ajanda" },
                  { id: "day", label: "Gün" },
                  { id: "week", label: "Hafta" },
                  { id: "month", label: "Ay" },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={viewMode === tab.id}
                  className="glass-segment-btn"
                  onClick={() => setViewMode(tab.id)}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* MONTH VIEW */}
      {viewMode === "month" && (
        <section className="glass-panel p-4 flex flex-col gap-3" aria-label="Aylık takvim tablosu">
          <div className="wog-cal-weekdays">
            {TR_WEEKDAYS_SHORT.map((wd) => (
              <div key={wd} className="wog-cal-weekday">
                {wd}
              </div>
            ))}
          </div>
          <div className="grid grid-cols-7 gap-1.5">
            {monthMatrix.cells.map((cell) => {
              const dayEvents = combinedEvents.filter((ev) =>
                eventCoversDate(ev.entry.starts_at, ev.entry.ends_at, cell.isoDate, timezone)
              );
              const selected = cell.isoDate === focusDate;
              return (
                <div
                  key={cell.isoDate}
                  role="button"
                  tabIndex={0}
                  onClick={() => setFocusDate(cell.isoDate)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      setFocusDate(cell.isoDate);
                    }
                  }}
                  className={`glass-card glass-card-interactive min-h-[92px] p-2 flex flex-col gap-1 ${
                    !cell.inMonth ? "opacity-45" : ""
                  } ${selected ? "surface-tint-team" : ""}`}
                >
                  <div className="flex items-center justify-between text-xs font-semibold tabular-nums">
                    <span
                      className={
                        cell.isToday
                          ? "px-1.5 py-0.5 rounded-full"
                          : ""
                      }
                      style={
                        cell.isToday
                          ? { background: "var(--action)", color: "var(--action-ink)" }
                          : undefined
                      }
                    >
                      {cell.dayNumber}
                    </span>
                    {dayEvents.length > 0 && (
                      <span className="text-xs" style={{ color: "var(--muted)" }}>
                        {dayEvents.length}
                      </span>
                    )}
                  </div>
                  <div className="flex flex-col gap-1 overflow-hidden">
                    {dayEvents.slice(0, 2).map((item) => (
                      <div
                        key={item.entry.id}
                        className={`text-xs px-1.5 py-0.5 rounded-md truncate ${
                          item.workspace.type === "team"
                            ? "surface-tint-team"
                            : "surface-tint-personal"
                        }`}
                      >
                        <span className="tabular-nums font-semibold mr-1">
                          {formatTime(item.entry.starts_at, timezone)}
                        </span>
                        <span>{item.entry.title}</span>
                      </div>
                    ))}
                    {dayEvents.length > 2 && (
                      <span className="text-xs pl-1" style={{ color: "var(--muted)" }}>
                        +{dayEvents.length - 2} etkinlik daha
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* WEEK VIEW */}
      {viewMode === "week" && (
        <section className="glass-panel p-4" aria-label="Haftalık takvim görünümü">
          <div className="grid grid-cols-1 md:grid-cols-7 gap-1.5">
            {weekDays.map((day) => {
              const items = combinedEvents.filter((ev) =>
                eventCoversDate(ev.entry.starts_at, ev.entry.ends_at, day.isoDate, timezone)
              );
              const isSelected = day.isoDate === focusDate;
              return (
                <div
                  key={day.isoDate}
                  className={`glass-card p-2 flex flex-col gap-2 min-h-[160px] min-w-0 ${
                    isSelected ? "surface-tint-team" : ""
                  }`}
                >
                  <div className="flex items-center justify-between gap-1 pb-1.5" style={{ borderBottom: "1px solid var(--divider)" }}>
                    <button
                      type="button"
                      className="text-left bg-transparent border-0 p-0 cursor-pointer flex items-center gap-1.5"
                      onClick={() => setFocusDate(day.isoDate)}
                    >
                      <span className="text-xs font-medium" style={{ color: "var(--muted)" }}>
                        {day.weekdayShort}
                      </span>
                      <span
                        className="text-sm font-bold tabular-nums px-1.5 py-0.5 rounded-full"
                        style={
                          day.isToday
                            ? { background: "var(--action)", color: "var(--action-ink)" }
                            : undefined
                        }
                      >
                        {day.dayNumber}
                      </span>
                    </button>
                    {canCreateInActive && (
                      <button
                        type="button"
                        className="glass-btn glass-btn-ghost glass-btn-sm"
                        style={{ minHeight: 26, padding: "2px 6px" }}
                        aria-label={`${day.isoDate} gününe etkinlik ekle`}
                        onClick={() => onOpenCreate("event", day.isoDate)}
                      >
                        <Plus size={13} />
                      </button>
                    )}
                  </div>

                  {items.length === 0 ? (
                    <span className="text-xs py-2" style={{ color: "var(--muted)" }}>
                      Boş
                    </span>
                  ) : (
                    <div className="flex flex-col gap-1.5">
                      {items.map((item) => (
                        <button
                          key={item.entry.id}
                          type="button"
                          onClick={() => {
                            if (item.workspace.id === activeWorkspace.id) {
                              onInspectEntry(item.entry);
                            }
                          }}
                          className={`p-2 rounded-xl text-left flex flex-col gap-1 cursor-pointer transition ${
                            item.workspace.type === "team"
                              ? "surface-tint-team"
                              : "surface-tint-personal"
                          }`}
                        >
                          <div className="text-xs font-bold tabular-nums" style={{ color: "var(--action)" }}>
                            {formatTimeRange(item.entry.starts_at, item.entry.ends_at, timezone)}
                          </div>
                          <div className="text-xs font-semibold leading-snug line-clamp-2">
                            {item.entry.title}
                          </div>
                          <div className="text-xs flex items-center gap-1" style={{ color: "var(--muted)" }}>
                            {item.workspace.type === "team" ? <Users size={11} /> : <Lock size={11} />}
                            <span className="truncate">{item.workspace.name}</span>
                          </div>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* DAY VIEW */}
      {viewMode === "day" && (
        <section className="glass-panel p-4 flex flex-col gap-3" aria-label="Günlük saatlik görünüm">
          <div className="flex items-center justify-between">
            <h2 className="m-0 text-base font-bold">{formatLongDate(focusDate, timezone)}</h2>
            <span className="text-xs tabular-nums" style={{ color: "var(--muted)" }}>
              {focusDayEvents.length} etkinlik
            </span>
          </div>

          {focusDayEvents.length === 0 ? (
            <EmptyState
              icon={<CalendarIcon size={20} />}
              title="Seçili günde etkinlik bulunmuyor"
              description="Yeni bir toplantı veya kişisel çalışma bloğu ekleyebilirsiniz."
              actionLabel={canCreateInActive ? "Bu güne etkinlik ekle" : undefined}
              onAction={canCreateInActive ? () => onOpenCreate("event", focusDate) : undefined}
            />
          ) : (
            <div className="flex flex-col gap-2">
              {Array.from({ length: 15 }, (_, idx) => idx + 8).map((hour) => {
                const slotEvents = focusDayEvents.filter((item) => {
                  const dt = parseIsoInZone(item.entry.starts_at, timezone);
                  return dt ? dt.hour === hour : hour === 9;
                });
                return (
                  <div
                    key={hour}
                    className="grid grid-cols-[64px_minmax(0,1fr)] gap-3 items-start py-1.5"
                    style={{ borderBottom: "1px solid var(--divider)" }}
                  >
                    <span className="text-xs font-semibold tabular-nums pt-1" style={{ color: "var(--muted)" }}>
                      {String(hour).padStart(2, "0")}:00
                    </span>
                    <div className="flex flex-col gap-1.5">
                      {slotEvents.map((item) => (
                        <EventRowCard
                          key={item.entry.id}
                          item={item}
                          timezone={timezone}
                          activeWorkspaceId={activeWorkspace.id}
                          onInspect={onInspectEntry}
                          onEdit={onEditEntry}
                          onDelete={onDeleteEntry}
                        />
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* AGENDA VIEW (Also shown below Month view for selected day details) */}
      {(viewMode === "agenda" || viewMode === "month") && (
        <section className="glass-panel wog-section-card" aria-label="Etkinlik ajandası">
          <div className="wog-section-head">
            <h2 className="wog-section-title">
              <Clock size={18} style={{ color: "var(--action)" }} />
              <span>
                {viewMode === "month"
                  ? `${formatLongDate(focusDate, timezone)} Etkinlikleri`
                  : "14 Günlük Birleşik Ajanda"}
              </span>
            </h2>
          </div>

          {viewMode === "month" ? (
            focusDayEvents.length === 0 ? (
              <p className="m-0 text-sm py-3" style={{ color: "var(--muted)" }}>
                Seçili günde kayıtlı etkinlik bulunmuyor.
              </p>
            ) : (
              <div className="ws-list">
                {focusDayEvents.map((item) => (
                  <EventRowCard
                    key={item.entry.id}
                    item={item}
                    timezone={timezone}
                    activeWorkspaceId={activeWorkspace.id}
                    onInspect={onInspectEntry}
                    onEdit={onEditEntry}
                    onDelete={onDeleteEntry}
                  />
                ))}
              </div>
            )
          ) : upcomingAgendaDays.every((g) => g.items.length === 0) ? (
            <EmptyState
              icon={<CalendarIcon size={20} />}
              title="Önümüzdeki 14 günde etkinlik yok"
              description="Kişisel veya ekip takviminize yeni etkinlik ekleyebilirsiniz."
              actionLabel={canCreateInActive ? "Etkinlik oluştur" : undefined}
              onAction={canCreateInActive ? () => onOpenCreate("event", focusDate) : undefined}
            />
          ) : (
            <div className="flex flex-col gap-4">
              {upcomingAgendaDays.map((group) => (
                <div key={group.isoDate} className="flex flex-col gap-2">
                  <div className="text-xs font-bold uppercase tracking-wide" style={{ color: "var(--muted)" }}>
                    {formatLongDate(group.isoDate, timezone)}
                  </div>
                  {group.items.length === 0 ? (
                    <div className="glass-card p-3 text-xs" style={{ color: "var(--muted)" }}>
                      Odak gününde planlanmış etkinlik yok.
                    </div>
                  ) : (
                    <div className="ws-list">
                      {group.items.map((item) => (
                        <EventRowCard
                          key={item.entry.id}
                          item={item}
                          timezone={timezone}
                          activeWorkspaceId={activeWorkspace.id}
                          onInspect={onInspectEntry}
                          onEdit={onEditEntry}
                          onDelete={onDeleteEntry}
                        />
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  );
}

function EventRowCard({
  item,
  timezone,
  activeWorkspaceId,
  onInspect,
  onEdit,
  onDelete,
}: {
  item: LayeredEvent;
  timezone: string;
  activeWorkspaceId: string;
  onInspect: (entry: WorkspaceEntry) => void;
  onEdit: (entry: WorkspaceEntry) => void;
  onDelete: (entry: WorkspaceEntry) => void;
}) {
  const { entry, workspace, canEdit } = item;
  const locationText = readStringData(entry.data, "location");
  const isTeam = workspace.type === "team";

  return (
    <div
      className={`ws-item-row rounded-2xl ${
        isTeam ? "surface-tint-team" : "surface-tint-personal"
      }`}
    >
      <div className="ws-item-main">
        <span
          className="px-2.5 py-1 rounded-lg text-xs font-bold tabular-nums shrink-0"
          style={{ background: "var(--glass-elevated)", color: "var(--action)" }}
        >
          {formatTimeRange(entry.starts_at, entry.ends_at, timezone)}
        </span>
        <div className="min-w-0 flex-1">
          <button
            type="button"
            className="text-left bg-transparent border-0 p-0 cursor-pointer"
            onClick={() => {
              if (workspace.id === activeWorkspaceId) onInspect(entry);
            }}
          >
            <div className="ws-item-title">{entry.title}</div>
          </button>
          <div className="ws-item-meta">
            <span className="inline-flex items-center gap-1">
              {isTeam ? <Users size={12} /> : <Lock size={12} />}
              {workspace.name} ({ROLE_LABELS[workspace.role]})
            </span>
            {locationText && (
              <span className="inline-flex items-center gap-1">
                <MapPin size={12} /> {locationText}
              </span>
            )}
            {entry.body && <span className="truncate max-w-[280px]">• {entry.body}</span>}
          </div>
        </div>
      </div>

      <div className="flex items-center gap-1.5 shrink-0">
        {!canWriteWorkspace(workspace) ? (
          <StatusBadge label="Salt okunur" tone="neutral" icon={null} />
        ) : canEdit ? (
          <>
            <button
              type="button"
              className="glass-btn glass-btn-sm"
              onClick={() => onEdit(entry)}
              aria-label={`${entry.title} etkinliğini düzenle`}
            >
              <Edit3 size={13} /> Düzenle
            </button>
            <button
              type="button"
              className="glass-btn glass-btn-danger glass-btn-sm"
              onClick={() => onDelete(entry)}
              aria-label={`${entry.title} etkinliğini sil`}
            >
              <Trash2 size={13} />
            </button>
          </>
        ) : (
          <StatusBadge label="Diğer katman" tone="info" icon={null} />
        )}
      </div>
    </div>
  );
}
