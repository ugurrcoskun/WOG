import { DateTime } from "luxon";

export const TR_WEEKDAYS_SHORT = ["Pzt", "Sal", "Çar", "Per", "Cum", "Cmt", "Paz"] as const;

export function safeZone(timezone?: string | null): string {
  if (!timezone) return "Europe/Istanbul";
  const probe = DateTime.now().setZone(timezone);
  return probe.isValid ? timezone : "Europe/Istanbul";
}

export function nowInZone(timezone?: string | null): DateTime {
  return DateTime.now().setZone(safeZone(timezone)).setLocale("tr");
}

export function parseIsoInZone(iso: string | null | undefined, timezone?: string | null): DateTime | null {
  if (!iso) return null;
  const dt = DateTime.fromISO(iso, { setZone: true }).setZone(safeZone(timezone)).setLocale("tr");
  return dt.isValid ? dt : null;
}

export function todayIsoDate(timezone?: string | null): string {
  return nowInZone(timezone).toISODate() ?? "2026-12-22";
}

export function greetingForNow(timezone?: string | null): string {
  const hour = nowInZone(timezone).hour;
  if (hour >= 5 && hour < 12) return "Günaydın";
  if (hour >= 12 && hour < 18) return "İyi günler";
  if (hour >= 18 && hour < 23) return "İyi akşamlar";
  return "İyi geceler";
}

export function formatLongDate(isoDateOrTimestamp: string, timezone?: string | null): string {
  const zone = safeZone(timezone);
  const dt = isoDateOrTimestamp.length === 10
    ? DateTime.fromISO(isoDateOrTimestamp, { zone }).setLocale("tr")
    : parseIsoInZone(isoDateOrTimestamp, zone);
  if (!dt || !dt.isValid) return isoDateOrTimestamp;
  return dt.toFormat("d LLLL, cccc");
}

export function formatShortDate(iso: string | null | undefined, timezone?: string | null): string {
  const dt = parseIsoInZone(iso, timezone);
  if (!dt) return "—";
  return dt.toFormat("d LLL yyyy");
}

export function formatTime(iso: string | null | undefined, timezone?: string | null): string {
  const dt = parseIsoInZone(iso, timezone);
  if (!dt) return "—";
  return dt.toFormat("HH:mm");
}

export function formatTimeRange(
  startsAt: string | null | undefined,
  endsAt: string | null | undefined,
  timezone?: string | null
): string {
  const start = parseIsoInZone(startsAt, timezone);
  const end = parseIsoInZone(endsAt, timezone);
  if (!start) return "Saat seçilmedi";
  if (!end) return start.toFormat("HH:mm");
  if (start.hasSame(end, "day")) {
    return `${start.toFormat("HH:mm")} – ${end.toFormat("HH:mm")}`;
  }
  return `${start.toFormat("d LLL HH:mm")} – ${end.toFormat("d LLL HH:mm")}`;
}

export function formatRelativeDue(
  iso: string | null | undefined,
  timezone?: string | null
): { text: string; overdue: boolean; isToday: boolean } {
  const dt = parseIsoInZone(iso, timezone);
  if (!dt) return { text: "Tarih yok", overdue: false, isToday: false };
  const today = nowInZone(timezone).startOf("day");
  const targetDay = dt.startOf("day");
  const diffDays = Math.round(targetDay.diff(today, "days").days);

  if (diffDays === 0) {
    return {
      text: `Bugün ${dt.toFormat("HH:mm")}`,
      overdue: dt.toMillis() < nowInZone(timezone).toMillis(),
      isToday: true,
    };
  }
  if (diffDays === 1) {
    return { text: `Yarın ${dt.toFormat("HH:mm")}`, overdue: false, isToday: false };
  }
  if (diffDays === -1) {
    return { text: `Dün ${dt.toFormat("HH:mm")}`, overdue: true, isToday: false };
  }
  if (diffDays < -1) {
    return { text: `${Math.abs(diffDays)} gün gecikti`, overdue: true, isToday: false };
  }
  if (diffDays <= 14) {
    return { text: `${diffDays} gün kaldı • ${dt.toFormat("d LLL")}`, overdue: false, isToday: false };
  }
  return { text: dt.toFormat("d LLL yyyy"), overdue: false, isToday: false };
}

export function toDateTimeLocalValue(iso: string | null | undefined, timezone?: string | null): string {
  const dt = parseIsoInZone(iso, timezone);
  if (!dt) return "";
  return dt.toFormat("yyyy-LL-dd'T'HH:mm");
}

export function fromDateTimeLocalValue(localValue: string, timezone?: string | null): string | null {
  const trimmed = localValue.trim();
  if (!trimmed) return null;
  const dt = DateTime.fromFormat(trimmed, "yyyy-LL-dd'T'HH:mm", { zone: safeZone(timezone) });
  if (!dt.isValid) {
    const fallback = DateTime.fromISO(trimmed, { zone: safeZone(timezone) });
    return fallback.isValid ? fallback.toUTC().toISO() : null;
  }
  return dt.toUTC().toISO();
}

export function defaultEventSlot(isoDate: string, hour: number, timezone?: string | null): {
  starts_at: string;
  ends_at: string;
} {
  const base = DateTime.fromISO(isoDate, { zone: safeZone(timezone) }).startOf("day");
  const validBase = base.isValid ? base : nowInZone(timezone).startOf("day");
  const start = validBase.plus({ hours: hour });
  const end = start.plus({ hours: 1 });
  return {
    starts_at: start.toUTC().toISO() ?? new Date().toISOString(),
    ends_at: end.toUTC().toISO() ?? new Date(Date.now() + 3600_000).toISOString(),
  };
}

export function shiftIsoByMinutes(iso: string | null, minutes: number): string | null {
  if (!iso) return null;
  const dt = DateTime.fromISO(iso, { setZone: true });
  if (!dt.isValid) return iso;
  return dt.plus({ minutes }).toUTC().toISO();
}

export type CalendarGridCell = {
  isoDate: string;
  dayNumber: number;
  inMonth: boolean;
  isToday: boolean;
};

export function buildMonthMatrix(monthAnchorIsoDate: string, timezone?: string | null): {
  monthLabel: string;
  monthStartIso: string;
  cells: CalendarGridCell[];
} {
  const zone = safeZone(timezone);
  const anchor = DateTime.fromISO(monthAnchorIsoDate, { zone }).setLocale("tr");
  const base = anchor.isValid ? anchor : nowInZone(zone);
  const firstOfMonth = base.startOf("month");
  const lastOfMonth = base.endOf("month");
  // Luxon weekday: 1 = Monday .. 7 = Sunday
  const gridStart = firstOfMonth.minus({ days: firstOfMonth.weekday - 1 }).startOf("day");
  const gridEnd = lastOfMonth.plus({ days: 7 - lastOfMonth.weekday }).startOf("day");
  const todayStr = todayIsoDate(zone);

  const cells: CalendarGridCell[] = [];
  let cursor = gridStart;
  while (cursor.toMillis() <= gridEnd.toMillis() && cells.length < 42) {
    const isoDate = cursor.toISODate() ?? todayStr;
    cells.push({
      isoDate,
      dayNumber: cursor.day,
      inMonth: cursor.month === firstOfMonth.month,
      isToday: isoDate === todayStr,
    });
    cursor = cursor.plus({ days: 1 });
  }

  return {
    monthLabel: firstOfMonth.toFormat("LLLL yyyy"),
    monthStartIso: firstOfMonth.toISODate() ?? todayStr,
    cells,
  };
}

export function buildWeekStrip(selectedIsoDate: string, timezone?: string | null): Array<{
  isoDate: string;
  weekdayShort: string;
  dayNumber: number;
  isToday: boolean;
}> {
  const zone = safeZone(timezone);
  const anchor = DateTime.fromISO(selectedIsoDate, { zone }).setLocale("tr");
  const base = anchor.isValid ? anchor : nowInZone(zone);
  const monday = base.minus({ days: base.weekday - 1 }).startOf("day");
  const todayStr = todayIsoDate(zone);

  return Array.from({ length: 7 }, (_, index) => {
    const day = monday.plus({ days: index });
    const isoDate = day.toISODate() ?? todayStr;
    return {
      isoDate,
      weekdayShort: TR_WEEKDAYS_SHORT[index] ?? "Gün",
      dayNumber: day.day,
      isToday: isoDate === todayStr,
    };
  });
}

export function isoFallsOnDate(
  timestampIso: string | null | undefined,
  targetIsoDate: string,
  timezone?: string | null
): boolean {
  const dt = parseIsoInZone(timestampIso, timezone);
  if (!dt) return false;
  return dt.toISODate() === targetIsoDate;
}

export function eventCoversDate(
  startsAt: string | null | undefined,
  endsAt: string | null | undefined,
  targetIsoDate: string,
  timezone?: string | null
): boolean {
  const zone = safeZone(timezone);
  const start = parseIsoInZone(startsAt, zone);
  if (!start) return false;
  const end = parseIsoInZone(endsAt, zone) ?? start;
  const dayStart = DateTime.fromISO(targetIsoDate, { zone }).startOf("day");
  const dayEnd = dayStart.endOf("day");
  if (!dayStart.isValid) return false;
  return start.toMillis() <= dayEnd.toMillis() && end.toMillis() >= dayStart.toMillis();
}
