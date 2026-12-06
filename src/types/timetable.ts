import type { Timestamp } from 'firebase/firestore';

export type UserRole = 'teacher' | 'student' | 'parent' | 'admin';
export type ThemePreference = 'light' | 'dark' | 'system';
export type SessionType = 'morning' | 'afternoon' | 'evening';
export type ScheduleKind = 'fixed' | 'adhoc';
export type EntryStatus = 'active' | 'changed' | 'cancelled' | 'completed';
export type SyncStatus = 'syncing' | 'synced' | 'offline';

export type EntryCategory =
  | 'teaching'
  | 'study'
  | 'extra_class'
  | 'online_class'
  | 'review'
  | 'exam'
  | 'extracurricular'
  | 'meeting'
  | 'substitute'
  | 'makeup'
  | 'holiday'
  | 'work';

export type NotificationType =
  | 'study'
  | 'teaching'
  | 'exam'
  | 'meeting'
  | 'extra_class'
  | 'schedule_change'
  | 'work'
  | 'session';

export type NotificationChannel = 'in_app' | 'browser' | 'server_push';
export type DevicePlatform = 'android' | 'ios' | 'windows' | 'macos' | 'linux' | 'other';
export type PermissionStatus = 'granted' | 'denied' | 'default' | 'unsupported';

export type ShareScope = 'all' | 'fixed' | 'week' | 'date_range' | 'class';
export type ShareLinkStatus = 'active' | 'paused' | 'revoked';
export type ParentLinkStatus = 'pending' | 'approved' | 'revoked';

export interface SessionHours {
  morningStart: string;
  morningEnd: string;
  afternoonStart: string;
  afternoonEnd: string;
  eveningStart: string;
  eveningEnd: string;
}

export interface ReminderChannels {
  inApp: boolean;
  browser: boolean;
  push: boolean;
}

export interface ReminderSettings {
  enabled: boolean;
  morningSessionReminder: boolean;
  afternoonSessionReminder: boolean;
  eveningSessionReminder: boolean;
  morningTime: string;
  afternoonTime: string;
  eveningTime: string;
  offsetsMinutes: number[];
  soundEnabled: boolean;
  vibrationEnabled: boolean;
  channels: ReminderChannels;
}

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  role: UserRole;
  schoolName: string;
  departmentOrClass: string;
  phone: string;
  avatarUrl?: string;
  inviteCode?: string;
  theme: ThemePreference;
  sessionHours: SessionHours;
  reminderSettings: ReminderSettings;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface TimetableEntry {
  id: string;
  ownerId: string;
  title: string;
  entryCategory: EntryCategory;
  scheduleKind: ScheduleKind;
  isRecurring: boolean;
  dayOfWeek: number; // 1 (Thứ 2) .. 7 (Chủ nhật)
  specificDate: string; // 'YYYY-MM-DD' or ''
  session: SessionType;
  period: number; // 0 for general event, 1..15 for class period
  startTime: string; // 'HH:mm'
  endTime: string; // 'HH:mm'
  className: string;
  teacherName: string;
  room: string;
  location: string;
  color: string;
  note: string;
  homework: string;
  isImportant: boolean;
  status: EntryStatus;
  weekKey: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

/** Public sanitized timetable entry projected into a read-only ShareLink */
export interface PublicTimetableEntry {
  id: string;
  title: string;
  entryCategory: EntryCategory;
  scheduleKind: ScheduleKind;
  isRecurring: boolean;
  dayOfWeek: number;
  specificDate: string;
  session: SessionType;
  period: number;
  startTime: string;
  endTime: string;
  className: string;
  teacherName: string;
  room: string;
  location: string;
  color: string;
  note: string;
  homework: string;
  isImportant: boolean;
  status: EntryStatus;
  weekKey: string;
}

export interface ShareLink {
  token: string;
  ownerId: string;
  name: string;
  teacherName: string;
  schoolName: string;
  department: string;
  scope: ShareScope;
  classFilter: string;
  startDate: string;
  endDate: string;
  targetAudience: string;
  hidePrivateNotes: boolean;
  hideLocation: boolean;
  status: ShareLinkStatus;
  hasPassword: boolean;
  passwordSalt: string;
  passwordHash: string;
  encryptionIv: string;
  encryptedPayload: string;
  entries: PublicTimetableEntry[];
  viewCount: number;
  expiresAt: Timestamp | null;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface StudentInvite {
  code: string;
  studentUid: string;
  studentName: string;
  studentClass: string;
  schoolName: string;
  active: boolean;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface ParentStudentLink {
  id: string; // `${parentUid}_${studentUid}`
  parentUid: string;
  parentName: string;
  relationship: string;
  studentUid: string;
  studentName: string;
  studentClass: string;
  schoolName: string;
  inviteCode: string;
  status: ParentLinkStatus;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface DailyNote {
  id: string;
  ownerId: string;
  date: string; // YYYY-MM-DD
  content: string;
  updatedAt?: Timestamp;
}

export interface NotificationItem {
  id: string;
  ownerId: string;
  title: string;
  body: string;
  type: NotificationType;
  channel: NotificationChannel;
  relatedEntryId: string;
  dedupeKey: string;
  isRead: boolean;
  isImportant: boolean;
  sentAt?: Timestamp;
}

export interface UserDevice {
  id: string;
  ownerId: string;
  deviceName: string;
  platform: DevicePlatform;
  browser: string;
  isStandalonePWA: boolean;
  permissionState: PermissionStatus;
  pushEndpoint: string;
  fcmToken: string;
  enabled: boolean;
  revoked?: boolean;
  lastActiveAt?: Timestamp;
  createdAt?: Timestamp;
}

export interface SystemConfig {
  schoolName: string;
  academicYear: string;
  announcement: string;
  defaultPeriodDuration: number;
  allowRegistration: boolean;
  updatedAt?: Timestamp;
  updatedBy: string;
}

export type NavTab =
  | 'dashboard'
  | 'timetable'
  | 'calendar'
  | 'share'
  | 'parent'
  | 'reminders'
  | 'stats'
  | 'settings';

export const DEFAULT_SESSION_HOURS: SessionHours = {
  morningStart: '06:00',
  morningEnd: '12:00',
  afternoonStart: '12:00',
  afternoonEnd: '18:00',
  eveningStart: '18:00',
  eveningEnd: '22:30',
};

export const DEFAULT_REMINDER_SETTINGS: ReminderSettings = {
  enabled: true,
  morningSessionReminder: true,
  afternoonSessionReminder: true,
  eveningSessionReminder: false,
  morningTime: '06:00',
  afternoonTime: '12:30',
  eveningTime: '18:00',
  offsetsMinutes: [15, 30],
  soundEnabled: true,
  vibrationEnabled: true,
  channels: {
    inApp: true,
    browser: true,
    push: true,
  },
};

export const DAY_OPTIONS = [
  { value: 1, short: 'T2', label: 'Thứ 2', full: 'Thứ Hai' },
  { value: 2, short: 'T3', label: 'Thứ 3', full: 'Thứ Ba' },
  { value: 3, short: 'T4', label: 'Thứ 4', full: 'Thứ Tư' },
  { value: 4, short: 'T5', label: 'Thứ 5', full: 'Thứ Năm' },
  { value: 5, short: 'T6', label: 'Thứ 6', full: 'Thứ Sáu' },
  { value: 6, short: 'T7', label: 'Thứ 7', full: 'Thứ Bảy' },
  { value: 7, short: 'CN', label: 'Chủ nhật', full: 'Chủ Nhật' },
] as const;

export const SESSION_LABELS: Record<SessionType, string> = {
  morning: 'Buổi sáng',
  afternoon: 'Buổi chiều',
  evening: 'Buổi tối',
};

export const ENTRY_CATEGORY_META: Record<
  EntryCategory,
  { label: string; roles: Array<'teacher' | 'student' | 'parent' | 'admin'>; defaultColor: string }
> = {
  teaching: { label: 'Tiết dạy chính khóa', roles: ['teacher', 'admin'], defaultColor: '#0284c7' },
  study: { label: 'Tiết học chính khóa', roles: ['student', 'parent', 'admin'], defaultColor: '#0284c7' },
  extra_class: { label: 'Học thêm / Bồi dưỡng', roles: ['student', 'teacher', 'parent', 'admin'], defaultColor: '#0d9488' },
  online_class: { label: 'Học / Dạy trực tuyến', roles: ['student', 'teacher', 'parent', 'admin'], defaultColor: '#2563eb' },
  review: { label: 'Ôn tập', roles: ['student', 'parent', 'admin'], defaultColor: '#0891b2' },
  exam: { label: 'Kiểm tra / Thi học kỳ', roles: ['student', 'teacher', 'parent', 'admin'], defaultColor: '#dc2626' },
  extracurricular: { label: 'Sinh hoạt ngoại khóa', roles: ['student', 'teacher', 'parent', 'admin'], defaultColor: '#059669' },
  meeting: { label: 'Họp tổ / Hội đồng', roles: ['teacher', 'admin'], defaultColor: '#7c3aed' },
  substitute: { label: 'Dạy thay', roles: ['teacher', 'admin'], defaultColor: '#d97706' },
  makeup: { label: 'Dạy bù / Học bù', roles: ['teacher', 'student', 'parent', 'admin'], defaultColor: '#ea580c' },
  holiday: { label: 'Lịch nghỉ / Nghỉ lễ', roles: ['teacher', 'student', 'parent', 'admin'], defaultColor: '#64748b' },
  work: { label: 'Công việc chuyên môn', roles: ['teacher', 'student', 'admin'], defaultColor: '#4f46e5' },
};

export const STATUS_LABELS: Record<EntryStatus, string> = {
  active: 'Bình thường',
  changed: 'Thay đổi đột xuất',
  cancelled: 'Đã hủy / Nghỉ',
  completed: 'Đã hoàn thành',
};

export const SHARE_SCOPE_LABELS: Record<ShareScope, string> = {
  all: 'Toàn bộ thời khóa biểu',
  fixed: 'Chỉ thời khóa biểu cố định hàng tuần',
  week: 'Tuần hiện tại',
  date_range: 'Theo khoảng ngày tùy chọn',
  class: 'Theo lớp dạy cụ thể',
};

export const SHARE_STATUS_LABELS: Record<ShareLinkStatus, string> = {
  active: 'Đang hoạt động',
  paused: 'Tạm dừng',
  revoked: 'Đã thu hồi',
};

export const REMINDER_OFFSET_OPTIONS = [
  { minutes: 5, label: 'Trước 5 phút' },
  { minutes: 10, label: 'Trước 10 phút' },
  { minutes: 15, label: 'Trước 15 phút' },
  { minutes: 30, label: 'Trước 30 phút' },
  { minutes: 60, label: 'Trước 1 giờ' },
  { minutes: 120, label: 'Trước 2 giờ' },
] as const;

export const SUBJECT_COLORS = [
  { hex: '#0284c7', name: 'Xanh dương' },
  { hex: '#0d9488', name: 'Xanh ngọc' },
  { hex: '#2563eb', name: 'Xanh lam' },
  { hex: '#0891b2', name: 'Xanh lục lam' },
  { hex: '#059669', name: 'Xanh lá' },
  { hex: '#4f46e5', name: 'Chàm' },
  { hex: '#7c3aed', name: 'Tím học thuật' },
  { hex: '#d97706', name: 'Hổ phách' },
  { hex: '#dc2626', name: 'Đỏ kiểm tra' },
  { hex: '#475569', name: 'Xám trung tính' },
] as const;

export const STANDARD_PERIOD_TIMES: Record<number, { start: string; end: string; session: SessionType }> = {
  1: { start: '07:00', end: '07:45', session: 'morning' },
  2: { start: '07:50', end: '08:35', session: 'morning' },
  3: { start: '08:50', end: '09:35', session: 'morning' },
  4: { start: '09:40', end: '10:25', session: 'morning' },
  5: { start: '10:30', end: '11:15', session: 'morning' },
  6: { start: '13:30', end: '14:15', session: 'afternoon' },
  7: { start: '14:20', end: '15:05', session: 'afternoon' },
  8: { start: '15:20', end: '16:05', session: 'afternoon' },
  9: { start: '16:10', end: '16:55', session: 'afternoon' },
  10: { start: '17:00', end: '17:45', session: 'afternoon' },
  11: { start: '18:30', end: '19:30', session: 'evening' },
  12: { start: '19:45', end: '21:00', session: 'evening' },
};

export const NOTIFICATION_TYPE_LABELS: Record<NotificationType, string> = {
  study: 'Nhắc lịch học',
  teaching: 'Nhắc lịch dạy',
  exam: 'Nhắc lịch kiểm tra',
  meeting: 'Nhắc lịch họp',
  extra_class: 'Nhắc lịch học thêm',
  schedule_change: 'Thay đổi thời khóa biểu',
  work: 'Nhắc công việc',
  session: 'Nhắc lịch theo buổi',
};

export const BOOTSTRAPPED_ADMIN_EMAIL = 'pqhacker@gmail.com';
