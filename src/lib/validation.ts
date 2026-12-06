import type {
  EntryCategory,
  EntryStatus,
  ReminderSettings,
  ScheduleKind,
  SessionHours,
  SessionType,
  TimetableEntry,
} from '../types/timetable';
import { DEFAULT_REMINDER_SETTINGS, DEFAULT_SESSION_HOURS } from '../types/timetable';

const TIME_PATTERN = /^([01][0-9]|2[0-3]):[0-5][0-9]$/;
const DATE_PATTERN = /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/;
const ID_PATTERN = /^[a-zA-Z0-9_-]+$/;

export const LIMITS = {
  displayName: 100,
  schoolName: 150,
  departmentOrClass: 100,
  phone: 30,
  avatarUrl: 500,
  title: 120,
  className: 80,
  teacherName: 80,
  room: 60,
  location: 150,
  note: 1000,
  homework: 500,
  dailyNote: 3000,
  announcement: 500,
  shareName: 120,
  targetAudience: 120,
  relationship: 40,
  maxOffsets: 8,
} as const;

export function sanitizeText(value: unknown, maxLength: number): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLength);
}

export function sanitizeAvatarUrl(value: unknown): string {
  if (typeof value !== 'string') return '';
  const trimmed = value.trim().slice(0, LIMITS.avatarUrl);
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return trimmed;
    }
    return '';
  } catch {
    return '';
  }
}

export function sanitizeInviteCode(value: unknown): string {
  if (typeof value !== 'string') return '';
  return value
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9-]/g, '')
    .slice(0, 20);
}

export function isValidTime(value: string): boolean {
  return TIME_PATTERN.test(value);
}

export function isValidDate(value: string): boolean {
  return DATE_PATTERN.test(value);
}

export function isValidId(value: string): boolean {
  return value.length >= 1 && value.length <= 128 && ID_PATTERN.test(value);
}

export function sanitizeTime(value: string, fallback: string): string {
  const trimmed = (value || '').trim();
  return TIME_PATTERN.test(trimmed) ? trimmed : fallback;
}

export function sanitizeSessionHours(input?: Partial<SessionHours>): SessionHours {
  return {
    morningStart: sanitizeTime(input?.morningStart || '', DEFAULT_SESSION_HOURS.morningStart),
    morningEnd: sanitizeTime(input?.morningEnd || '', DEFAULT_SESSION_HOURS.morningEnd),
    afternoonStart: sanitizeTime(input?.afternoonStart || '', DEFAULT_SESSION_HOURS.afternoonStart),
    afternoonEnd: sanitizeTime(input?.afternoonEnd || '', DEFAULT_SESSION_HOURS.afternoonEnd),
    eveningStart: sanitizeTime(input?.eveningStart || '', DEFAULT_SESSION_HOURS.eveningStart),
    eveningEnd: sanitizeTime(input?.eveningEnd || '', DEFAULT_SESSION_HOURS.eveningEnd),
  };
}

export function sanitizeReminderSettings(input?: Partial<ReminderSettings>): ReminderSettings {
  const rawOffsets = Array.isArray(input?.offsetsMinutes)
    ? input.offsetsMinutes
    : DEFAULT_REMINDER_SETTINGS.offsetsMinutes;
  const cleanOffsets = Array.from(
    new Set(
      rawOffsets
        .map((n) => Math.round(Number(n)))
        .filter((n) => Number.isInteger(n) && n >= 1 && n <= 240)
    )
  )
    .sort((a, b) => a - b)
    .slice(0, LIMITS.maxOffsets);

  return {
    enabled: input?.enabled ?? DEFAULT_REMINDER_SETTINGS.enabled,
    morningSessionReminder:
      input?.morningSessionReminder ?? DEFAULT_REMINDER_SETTINGS.morningSessionReminder,
    afternoonSessionReminder:
      input?.afternoonSessionReminder ?? DEFAULT_REMINDER_SETTINGS.afternoonSessionReminder,
    eveningSessionReminder:
      input?.eveningSessionReminder ?? DEFAULT_REMINDER_SETTINGS.eveningSessionReminder,
    morningTime: sanitizeTime(input?.morningTime || '', DEFAULT_REMINDER_SETTINGS.morningTime),
    afternoonTime: sanitizeTime(input?.afternoonTime || '', DEFAULT_REMINDER_SETTINGS.afternoonTime),
    eveningTime: sanitizeTime(input?.eveningTime || '', DEFAULT_REMINDER_SETTINGS.eveningTime),
    offsetsMinutes: cleanOffsets,
    soundEnabled: input?.soundEnabled ?? DEFAULT_REMINDER_SETTINGS.soundEnabled,
    vibrationEnabled: input?.vibrationEnabled ?? DEFAULT_REMINDER_SETTINGS.vibrationEnabled,
    channels: {
      inApp: input?.channels?.inApp ?? true,
      browser: input?.channels?.browser ?? true,
      push: input?.channels?.push ?? true,
    },
  };
}

export interface EntryFormValidation {
  valid: boolean;
  error?: string;
  sanitized?: Omit<TimetableEntry, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>;
}

export function validateTimetableEntryInput(
  input: Partial<TimetableEntry>
): EntryFormValidation {
  const title = sanitizeText(input.title, LIMITS.title);
  if (!title) {
    return { valid: false, error: 'Vui lòng nhập tên môn học hoặc nội dung lịch.' };
  }

  const startTime = sanitizeText(input.startTime, 10);
  const endTime = sanitizeText(input.endTime, 10);
  if (!isValidTime(startTime) || !isValidTime(endTime)) {
    return { valid: false, error: 'Thời gian bắt đầu và kết thúc phải có định dạng HH:mm.' };
  }
  if (endTime <= startTime) {
    return { valid: false, error: 'Thời gian kết thúc phải sau thời gian bắt đầu.' };
  }

  const isRecurring = Boolean(input.isRecurring);
  const rawSpecificDate = sanitizeText(input.specificDate, 20);
  const specificDate = isRecurring
    ? isValidDate(rawSpecificDate)
      ? rawSpecificDate
      : ''
    : rawSpecificDate;
  if (!isRecurring && !isValidDate(specificDate)) {
    return { valid: false, error: 'Vui lòng chọn ngày cụ thể hợp lệ (YYYY-MM-DD).' };
  }

  const dayOfWeek = Number(input.dayOfWeek);
  if (!Number.isInteger(dayOfWeek) || dayOfWeek < 1 || dayOfWeek > 7) {
    return { valid: false, error: 'Thứ trong tuần không hợp lệ (Thứ 2 đến Chủ nhật).' };
  }

  const period = Math.max(0, Math.min(15, Math.round(Number(input.period || 0))));
  const session: SessionType =
    input.session === 'morning' || input.session === 'afternoon' || input.session === 'evening'
      ? input.session
      : startTime < '12:00'
        ? 'morning'
        : startTime < '18:00'
          ? 'afternoon'
          : 'evening';

  const scheduleKind: ScheduleKind = input.scheduleKind === 'adhoc' ? 'adhoc' : 'fixed';
  const status: EntryStatus =
    input.status === 'changed' || input.status === 'cancelled' || input.status === 'completed'
      ? input.status
      : 'active';

  const allowedCategories: EntryCategory[] = [
    'teaching',
    'study',
    'extra_class',
    'online_class',
    'review',
    'exam',
    'extracurricular',
    'meeting',
    'substitute',
    'makeup',
    'holiday',
    'work',
  ];
  const entryCategory: EntryCategory = allowedCategories.includes(
    input.entryCategory as EntryCategory
  )
    ? (input.entryCategory as EntryCategory)
    : 'study';

  return {
    valid: true,
    sanitized: {
      title,
      entryCategory,
      scheduleKind,
      isRecurring,
      dayOfWeek,
      specificDate,
      session,
      period,
      startTime,
      endTime,
      className: sanitizeText(input.className, LIMITS.className),
      teacherName: sanitizeText(input.teacherName, LIMITS.teacherName),
      room: sanitizeText(input.room, LIMITS.room),
      location: sanitizeText(input.location, LIMITS.location),
      color: sanitizeText(input.color, 24) || '#0284c7',
      note: sanitizeText(input.note, LIMITS.note),
      homework: sanitizeText(input.homework, LIMITS.homework),
      isImportant: Boolean(input.isImportant),
      status,
      weekKey: sanitizeText(input.weekKey, 20),
    },
  };
}
