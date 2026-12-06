import type { SessionHours, SessionType, TimetableEntry } from '../types/timetable';
import { DAY_OPTIONS, SESSION_LABELS } from '../types/timetable';

export function formatDateKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function parseDateKey(dateKey: string): Date {
  const [y, m, d] = dateKey.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

export function getDayOfWeekMonSun(date: Date): number {
  const jsDay = date.getDay(); // 0=Sun..6=Sat
  return jsDay === 0 ? 7 : jsDay; // 1=Mon..7=Sun
}

export function getVietnameseDayFull(date: Date): string {
  const dow = getDayOfWeekMonSun(date);
  return DAY_OPTIONS.find((d) => d.value === dow)?.full || 'Thứ Hai';
}

export function formatVietnameseDate(date: Date): string {
  const d = String(date.getDate()).padStart(2, '0');
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const y = date.getFullYear();
  return `${d}/${m}/${y}`;
}

export function formatVietnameseFullDate(date: Date): string {
  return `${getVietnameseDayFull(date)}, ngày ${formatVietnameseDate(date)}`;
}

export function formatTimeClock(date: Date): string {
  const h = String(date.getHours()).padStart(2, '0');
  const m = String(date.getMinutes()).padStart(2, '0');
  const s = String(date.getSeconds()).padStart(2, '0');
  return `${h}:${m}:${s}`;
}

export function timeToMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  if (Number.isNaN(h) || Number.isNaN(m)) return 0;
  return h * 60 + m;
}

export function detectSession(date: Date, hours: SessionHours): SessionType {
  const current = date.getHours() * 60 + date.getMinutes();
  const afternoonStart = timeToMinutes(hours.afternoonStart);
  const eveningStart = timeToMinutes(hours.eveningStart);
  if (current < afternoonStart) return 'morning';
  if (current < eveningStart) return 'afternoon';
  return 'evening';
}

export function detectSessionByTime(hhmm: string, hours: SessionHours): SessionType {
  const mins = timeToMinutes(hhmm);
  if (mins < timeToMinutes(hours.afternoonStart)) return 'morning';
  if (mins < timeToMinutes(hours.eveningStart)) return 'afternoon';
  return 'evening';
}

export function getSessionLabel(session: SessionType): string {
  return SESSION_LABELS[session];
}

export function getStartOfWeek(date: Date): Date {
  const copy = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const dow = getDayOfWeekMonSun(copy);
  copy.setDate(copy.getDate() - (dow - 1));
  return copy;
}

export function addDays(date: Date, days: number): Date {
  const copy = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  copy.setDate(copy.getDate() + days);
  return copy;
}

export function getWeekDates(referenceDate: Date): Date[] {
  const monday = getStartOfWeek(referenceDate);
  return Array.from({ length: 7 }, (_, i) => addDays(monday, i));
}

export function getMonthGridDates(year: number, monthIndex: number): Date[] {
  const firstOfMonth = new Date(year, monthIndex, 1);
  const startGrid = getStartOfWeek(firstOfMonth);
  return Array.from({ length: 42 }, (_, i) => addDays(startGrid, i));
}

const DATE_KEY_REGEX = /^\d{4}-\d{2}-\d{2}$/;

export function isValidDateKey(value?: string | null): boolean {
  return Boolean(value && DATE_KEY_REGEX.test(value));
}

/**
 * Checks whether a recurring weekly entry is active on a specific dateKey (YYYY-MM-DD).
 * - specificDate (when set to YYYY-MM-DD) acts as effectiveFrom (inclusive).
 * - weekKey (when set to YYYY-MM-DD) acts as effectiveUntil (inclusive).
 */
export function isRecurringActiveOnDate(
  entry: Pick<TimetableEntry, 'isRecurring' | 'dayOfWeek' | 'specificDate' | 'weekKey'>,
  dateKey: string,
  dayOfWeek?: number
): boolean {
  if (!entry.isRecurring) return false;
  const dow = dayOfWeek ?? getDayOfWeekMonSun(parseDateKey(dateKey));
  if (entry.dayOfWeek !== dow) return false;
  if (isValidDateKey(entry.specificDate) && dateKey < entry.specificDate) return false;
  if (isValidDateKey(entry.weekKey) && dateKey > entry.weekKey) return false;
  return true;
}

export function getEntriesForDate(
  entries: TimetableEntry[],
  date: Date,
  includeCancelled = true
): TimetableEntry[] {
  const dateKey = formatDateKey(date);
  const dow = getDayOfWeekMonSun(date);

  return entries
    .filter((entry) => {
      if (!includeCancelled && entry.status === 'cancelled') return false;
      if (entry.isRecurring) {
        return isRecurringActiveOnDate(entry, dateKey, dow);
      }
      return entry.specificDate === dateKey;
    })
    .sort((a, b) => {
      if (a.startTime !== b.startTime) return a.startTime.localeCompare(b.startTime);
      return a.period - b.period;
    });
}

export interface WeeklySummaryInfo {
  weekStartKey: string;
  weekEndKey: string;
  totalActiveCount: number;
  recurringCount: number;
  oneTimeCount: number;
  updatedThisWeekCount: number;
}

export function getWeeklySummaryInfo(
  entries: TimetableEntry[],
  referenceDate: Date
): WeeklySummaryInfo {
  const days = getWeekDates(referenceDate);
  const weekStartKey = formatDateKey(days[0]);
  const weekEndKey = formatDateKey(days[6]);
  let totalActiveCount = 0;
  let recurringCount = 0;
  let oneTimeCount = 0;
  const updatedIds = new Set<string>();

  for (const d of days) {
    const dayItems = getEntriesForDate(entries, d, false);
    for (const item of dayItems) {
      totalActiveCount += 1;
      if (item.isRecurring) {
        recurringCount += 1;
        if (
          isValidDateKey(item.specificDate) &&
          item.specificDate >= weekStartKey &&
          item.specificDate <= weekEndKey
        ) {
          updatedIds.add(item.id);
        }
      } else {
        oneTimeCount += 1;
      }
    }
  }

  return {
    weekStartKey,
    weekEndKey,
    totalActiveCount,
    recurringCount,
    oneTimeCount,
    updatedThisWeekCount: updatedIds.size,
  };
}

export interface NextScheduleInfo {
  entry: TimetableEntry;
  date: Date;
  startsAt: Date;
  endsAt: Date;
  isOngoing: boolean;
  remainingMs: number;
}

export function getNextOrOngoingSchedule(
  entries: TimetableEntry[],
  now: Date
): NextScheduleInfo | null {
  const activeEntries = entries.filter((e) => e.status !== 'cancelled' && e.entryCategory !== 'holiday');
  if (activeEntries.length === 0) return null;

  for (let offset = 0; offset < 14; offset++) {
    const checkDate = addDays(now, offset);
    const dayEntries = getEntriesForDate(activeEntries, checkDate, false);
    for (const entry of dayEntries) {
      const [sh, sm] = entry.startTime.split(':').map(Number);
      const [eh, em] = entry.endTime.split(':').map(Number);
      const startsAt = new Date(
        checkDate.getFullYear(),
        checkDate.getMonth(),
        checkDate.getDate(),
        sh || 0,
        sm || 0,
        0
      );
      const endsAt = new Date(
        checkDate.getFullYear(),
        checkDate.getMonth(),
        checkDate.getDate(),
        eh || 0,
        em || 0,
        0
      );

      if (now >= startsAt && now < endsAt) {
        return {
          entry,
          date: checkDate,
          startsAt,
          endsAt,
          isOngoing: true,
          remainingMs: endsAt.getTime() - now.getTime(),
        };
      }
      if (startsAt > now) {
        return {
          entry,
          date: checkDate,
          startsAt,
          endsAt,
          isOngoing: false,
          remainingMs: startsAt.getTime() - now.getTime(),
        };
      }
    }
  }
  return null;
}

export function formatCountdown(ms: number): string {
  const totalSeconds = Math.max(0, Math.floor(ms / 1000));
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  if (days > 0) {
    return `${days} ngày ${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
  }
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

export function getISOWeekKey(date: Date): string {
  const target = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  const dayNum = target.getUTCDay() || 7;
  target.setUTCDate(target.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(target.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((target.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return `${target.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

export function generateICalendar(entries: TimetableEntry[], ownerName: string): string {
  const lines: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Smart Timetable//Thoi Khoa Bieu Thong Minh//VI',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:Smart Timetable - ${ownerName}`,
  ];

  const rruleDays = ['', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA', 'SU'];
  const nowStamp = new Date().toISOString().replace(/[-:]/g, '').split('.')[0] + 'Z';
  const monday = getStartOfWeek(new Date());

  const escapeICS = (text: string) =>
    text.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n');

  for (const entry of entries) {
    if (entry.status === 'cancelled') continue;
    let baseDate: Date;
    if (entry.isRecurring) {
      const startRef = isValidDateKey(entry.specificDate)
        ? parseDateKey(entry.specificDate)
        : monday;
      const startDow = getDayOfWeekMonSun(startRef);
      const diff = (entry.dayOfWeek - startDow + 7) % 7;
      baseDate = addDays(startRef, diff);
      // Skip historical recurring series that already ended before its first occurrence
      if (isValidDateKey(entry.weekKey) && formatDateKey(baseDate) > entry.weekKey) continue;
    } else {
      baseDate = parseDateKey(entry.specificDate || formatDateKey(new Date()));
    }

    const y = baseDate.getFullYear();
    const m = String(baseDate.getMonth() + 1).padStart(2, '0');
    const d = String(baseDate.getDate()).padStart(2, '0');
    const startCompact = entry.startTime.replace(':', '') + '00';
    const endCompact = entry.endTime.replace(':', '') + '00';

    const summaryParts = [entry.title];
    if (entry.className) summaryParts.push(`Lớp ${entry.className}`);
    if (entry.period > 0) summaryParts.push(`Tiết ${entry.period}`);

    const descParts: string[] = [];
    if (entry.teacherName) descParts.push(`Giáo viên: ${entry.teacherName}`);
    if (entry.homework) descParts.push(`Bài tập: ${entry.homework}`);
    if (entry.note) descParts.push(`Ghi chú: ${entry.note}`);

    const locationStr = [entry.room, entry.location].filter(Boolean).join(' - ');

    lines.push('BEGIN:VEVENT');
    lines.push(`UID:${entry.id}@smarttimetable.local`);
    lines.push(`DTSTAMP:${nowStamp}`);
    lines.push(`DTSTART:${y}${m}${d}T${startCompact}`);
    lines.push(`DTEND:${y}${m}${d}T${endCompact}`);
    if (entry.isRecurring && rruleDays[entry.dayOfWeek]) {
      const untilClause = isValidDateKey(entry.weekKey)
        ? `;UNTIL=${entry.weekKey.replace(/-/g, '')}T235959Z`
        : '';
      lines.push(`RRULE:FREQ=WEEKLY;BYDAY=${rruleDays[entry.dayOfWeek]}${untilClause}`);
    }
    lines.push(`SUMMARY:${escapeICS(summaryParts.join(' - '))}`);
    if (locationStr) lines.push(`LOCATION:${escapeICS(locationStr)}`);
    if (descParts.length > 0) lines.push(`DESCRIPTION:${escapeICS(descParts.join('\n'))}`);
    lines.push('END:VEVENT');
  }

  lines.push('END:VCALENDAR');
  return lines.join('\r\n');
}
