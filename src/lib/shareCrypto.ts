import type { PublicTimetableEntry, ShareScope, TimetableEntry } from '../types/timetable';
import { formatDateKey, getWeekDates } from './dateUtils';

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function base64ToBytes(b64: string): Uint8Array {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function bytesToBase64Url(bytes: Uint8Array): string {
  return bytesToBase64(bytes).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

/** Generate cryptographically strong random share token (43 chars URL-safe, 256-bit entropy) */
export function generateShareToken(): string {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return bytesToBase64Url(bytes);
}

/** Generate readable uppercase student invite code (e.g., HS-K8M4-P9N2) */
export function generateStudentInviteCode(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = new Uint8Array(8);
  crypto.getRandomValues(bytes);
  let raw = '';
  for (let i = 0; i < bytes.length; i += 1) {
    raw += alphabet[bytes[i] % alphabet.length];
  }
  return `HS-${raw.slice(0, 4)}-${raw.slice(4, 8)}`;
}

/** Derive AES-GCM-256 raw key + verification SHA-256 hash using PBKDF2-SHA256 (100,000 iterations) */
export async function deriveShareKeyAndHash(
  password: string,
  existingSaltB64?: string
): Promise<{
  passwordSalt: string;
  passwordHash: string;
  derivedKeyB64: string;
}> {
  const enc = new TextEncoder();
  const saltBytes = existingSaltB64
    ? base64ToBytes(existingSaltB64)
    : crypto.getRandomValues(new Uint8Array(16));
  const saltB64 = existingSaltB64 || bytesToBase64(saltBytes);

  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    enc.encode(password),
    'PBKDF2',
    false,
    ['deriveBits']
  );

  const derivedBits = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: saltBytes.buffer as ArrayBuffer,
      iterations: 100_000,
      hash: 'SHA-256',
    },
    keyMaterial,
    256
  );

  const derivedBytes = new Uint8Array(derivedBits);
  const hashBuffer = await crypto.subtle.digest('SHA-256', derivedBytes);
  const hashBytes = new Uint8Array(hashBuffer);

  return {
    passwordSalt: saltB64,
    passwordHash: bytesToBase64(hashBytes),
    derivedKeyB64: bytesToBase64(derivedBytes),
  };
}

/** Encrypt public timetable entries with a base64 raw AES-256-GCM key */
export async function encryptEntriesWithRawKey(
  entries: PublicTimetableEntry[],
  derivedKeyB64: string
): Promise<{ encryptionIv: string; encryptedPayload: string }> {
  const rawKeyBytes = base64ToBytes(derivedKeyB64);
  const aesKey = await crypto.subtle.importKey(
    'raw',
    rawKeyBytes.buffer as ArrayBuffer,
    { name: 'AES-GCM' },
    false,
    ['encrypt']
  );

  const iv = crypto.getRandomValues(new Uint8Array(12));
  const plaintext = new TextEncoder().encode(JSON.stringify(entries));
  const ciphertext = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: iv.buffer as ArrayBuffer },
    aesKey,
    plaintext
  );

  return {
    encryptionIv: bytesToBase64(iv),
    encryptedPayload: bytesToBase64(new Uint8Array(ciphertext)),
  };
}

/** Verify password and decrypt AES-GCM payload on the viewer side */
export async function decryptEntriesWithPassword(params: {
  password: string;
  passwordSalt: string;
  passwordHash: string;
  encryptionIv: string;
  encryptedPayload: string;
}): Promise<{ ok: true; entries: PublicTimetableEntry[] } | { ok: false; error: string }> {
  try {
    const derived = await deriveShareKeyAndHash(params.password, params.passwordSalt);
    if (derived.passwordHash !== params.passwordHash) {
      return { ok: false, error: 'Mật khẩu truy cập không chính xác.' };
    }

    const rawKeyBytes = base64ToBytes(derived.derivedKeyB64);
    const aesKey = await crypto.subtle.importKey(
      'raw',
      rawKeyBytes.buffer as ArrayBuffer,
      { name: 'AES-GCM' },
      false,
      ['decrypt']
    );

    const iv = base64ToBytes(params.encryptionIv);
    const cipherBytes = base64ToBytes(params.encryptedPayload);
    const plainBuffer = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: iv.buffer as ArrayBuffer },
      aesKey,
      cipherBytes.buffer as ArrayBuffer
    );

    const json = new TextDecoder().decode(plainBuffer);
    const parsed = JSON.parse(json) as PublicTimetableEntry[];
    return { ok: true, entries: Array.isArray(parsed) ? parsed : [] };
  } catch {
    return { ok: false, error: 'Không thể giải mã lịch chia sẻ. Vui lòng kiểm tra lại mật khẩu.' };
  }
}

export function buildShareUrl(token: string): string {
  if (typeof window === 'undefined') return `/?share=${encodeURIComponent(token)}`;
  const url = new URL(window.location.origin);
  url.searchParams.set('share', token);
  return url.toString();
}

/** Filter and sanitize teacher entries for a read-only share link */
export function projectEntriesForShare(
  entries: TimetableEntry[],
  options: {
    scope: ShareScope;
    classFilter: string;
    startDate: string;
    endDate: string;
    hidePrivateNotes: boolean;
    hideLocation: boolean;
    teacherDisplayName: string;
  }
): PublicTimetableEntry[] {
  const weekDays = getWeekDates(new Date());
  const weekStart = formatDateKey(weekDays[0]);
  const weekEnd = formatDateKey(weekDays[6]);
  const classNeedle = options.classFilter.trim().toLowerCase();

  const isDateKey = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v);

  const filtered = entries.filter((entry) => {
    const effFrom = entry.isRecurring && isDateKey(entry.specificDate) ? entry.specificDate : '';
    const effUntil = entry.isRecurring && isDateKey(entry.weekKey) ? entry.weekKey : '';

    if (options.scope === 'fixed') {
      if (!(entry.isRecurring || entry.scheduleKind === 'fixed')) return false;
      if (effUntil && effUntil < weekStart) return false;
      return true;
    }
    if (options.scope === 'class') {
      if (effUntil && effUntil < weekStart) return false;
      if (!classNeedle) return true;
      return entry.className.trim().toLowerCase().includes(classNeedle);
    }
    if (options.scope === 'week') {
      if (entry.isRecurring) {
        if (effUntil && effUntil < weekStart) return false;
        if (effFrom && effFrom > weekEnd) return false;
        return true;
      }
      return Boolean(entry.specificDate && entry.specificDate >= weekStart && entry.specificDate <= weekEnd);
    }
    if (options.scope === 'date_range') {
      if (entry.isRecurring) {
        if (options.startDate && effUntil && effUntil < options.startDate) return false;
        if (options.endDate && effFrom && effFrom > options.endDate) return false;
        return true;
      }
      if (!entry.specificDate) return false;
      if (options.startDate && entry.specificDate < options.startDate) return false;
      if (options.endDate && entry.specificDate > options.endDate) return false;
      return true;
    }
    if (effUntil && effUntil < weekStart) return false;
    return true;
  });

  return filtered.slice(0, 250).map((entry) => ({
    id: entry.id,
    title: entry.title,
    entryCategory: entry.entryCategory,
    scheduleKind: entry.scheduleKind,
    isRecurring: entry.isRecurring,
    dayOfWeek: entry.dayOfWeek,
    specificDate: entry.specificDate,
    session: entry.session,
    period: entry.period,
    startTime: entry.startTime,
    endTime: entry.endTime,
    className: entry.className,
    teacherName: entry.teacherName || options.teacherDisplayName,
    room: entry.room,
    location: options.hideLocation ? '' : entry.location,
    color: entry.color,
    note: options.hidePrivateNotes ? '' : entry.note,
    homework: entry.homework,
    isImportant: entry.isImportant,
    status: entry.status,
    weekKey: entry.weekKey,
  }));
}
