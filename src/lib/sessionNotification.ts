import type { SessionType, UserRole } from '../types/timetable';

export interface SessionNotificationEntryLike {
  title: string;
  session: SessionType;
  period: number;
  startTime: string;
  className?: string;
}

export interface SessionNotificationContent {
  title: string;
  body: string;
}

export function getDisplayPeriodInSession(session: SessionType, period: number): number {
  if (!Number.isFinite(period) || period <= 0) return 0;
  if (session === 'afternoon' && period >= 6 && period <= 10) return period - 5;
  if (session === 'evening' && period >= 11 && period <= 15) return period - 10;
  return period;
}

export function getSessionTimePhrase(session: SessionType): string {
  if (session === 'morning') return 'sáng nay';
  if (session === 'afternoon') return 'chiều nay';
  return 'tối nay';
}

export function buildSessionNotificationContent(
  session: SessionType,
  entries: SessionNotificationEntryLike[],
  role: UserRole
): SessionNotificationContent {
  const isTeacher = role === 'teacher' || role === 'admin';
  const sessionPhrase = getSessionTimePhrase(session);
  const title = isTeacher
    ? `Lịch dạy ${sessionPhrase}:`
    : `Lịch học ${sessionPhrase}:`;

  const sorted = [...entries].sort((a, b) => {
    const pa = a.period > 0 ? a.period : 999;
    const pb = b.period > 0 ? b.period : 999;
    if (pa !== pb) return pa - pb;
    return a.startTime.localeCompare(b.startTime);
  });

  const lines = sorted.map((entry) => {
    const displayPeriod = getDisplayPeriodInSession(session, entry.period);
    const prefix = displayPeriod > 0 ? `Tiết ${displayPeriod}` : entry.startTime || 'Lịch';
    const subject = entry.title.trim();
    const className = (entry.className || '').trim();

    if (isTeacher && className) {
      return `${prefix}: ${subject} - ${className}`;
    }
    return `${prefix}: ${subject}`;
  });

  return {
    title,
    body: lines.join('\n'),
  };
}

export function getSampleSessionNotification(
  session: SessionType,
  role: UserRole
): SessionNotificationContent {
  const isTeacher = role === 'teacher' || role === 'admin';
  if (isTeacher) {
    return buildSessionNotificationContent(
      session,
      [
        { title: 'Ngữ văn', className: '8/2', period: 1, startTime: '07:00', session },
        { title: 'GDCD', className: '7/4', period: 2, startTime: '07:50', session },
        { title: 'Ngữ văn', className: '9/1', period: 3, startTime: '08:50', session },
        { title: 'Ngữ văn', className: '9/4', period: 4, startTime: '09:40', session },
      ],
      role
    );
  }
  return buildSessionNotificationContent(
    session,
    [
      { title: 'Toán', period: 1, startTime: '07:00', session },
      { title: 'Văn', period: 2, startTime: '07:50', session },
      { title: 'Tiếng Anh', period: 3, startTime: '08:50', session },
    ],
    role
  );
}
