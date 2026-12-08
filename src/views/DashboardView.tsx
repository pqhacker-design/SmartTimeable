import React, { useEffect, useMemo, useState } from 'react';
import {
  Bell,
  BookOpen,
  CalendarPlus,
  Clock,
  FileSpreadsheet,
  MapPin,
  Megaphone,
  NotebookPen,
  Plus,
  Save,
  Star,
  Sunrise,
  Sun,
  Moon,
} from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import {
  detectSession,
  formatCountdown,
  formatDateKey,
  formatTimeClock,
  formatVietnameseDate,
  formatVietnameseFullDate,
  getEntriesForDate,
  getNextOrOngoingSchedule,
  getSessionLabel,
  addDays,
} from '../lib/dateUtils';
import {
  ENTRY_CATEGORY_META,
  SESSION_LABELS,
  STATUS_LABELS,
  type NavTab,
  type SessionType,
  type TimetableEntry,
} from '../types/timetable';

interface DashboardViewProps {
  onAddEntry: (defaults?: {
    dayOfWeek?: number;
    dateKey?: string;
    period?: number;
    defaultAdhoc?: boolean;
  }) => void;
  onEditEntry: (entry: TimetableEntry, contextDateKey?: string) => void;
  onOpenQuickImport: () => void;
  onNavigate: (tab: NavTab) => void;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  onAddEntry,
  onEditEntry,
  onOpenQuickImport,
  onNavigate,
}) => {
  const {
    profile,
    entries,
    dailyNotes,
    unreadCount,
    systemConfig,
    saveDailyNote,
    pushToast,
  } = useApp();

  const [now, setNow] = useState(() => new Date());
  const todayKey = formatDateKey(now);
  const [noteDraft, setNoteDraft] = useState('');
  const [savingNote, setSavingNote] = useState(false);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    setNoteDraft(dailyNotes[todayKey]?.content || '');
  }, [dailyNotes, todayKey]);

  const isTeacher = profile?.role === 'teacher' || profile?.role === 'admin';
  const sessionHours = profile?.sessionHours;
  const currentSession: SessionType = sessionHours
    ? detectSession(now, sessionHours)
    : 'morning';

  const todayEntries = useMemo(() => getEntriesForDate(entries, now, true), [entries, now]);
  const activeTodayEntries = useMemo(
    () => todayEntries.filter((e) => e.status !== 'cancelled'),
    [todayEntries]
  );

  const nextSchedule = useMemo(
    () => getNextOrOngoingSchedule(entries, now),
    [entries, now]
  );

  // Upcoming 3 days highlights (exams, meetings, important)
  const upcomingAlerts = useMemo(() => {
    const items: Array<{ entry: TimetableEntry; date: Date }> = [];
    for (let i = 0; i < 5; i++) {
      const d = addDays(now, i);
      const dayItems = getEntriesForDate(entries, d, false).filter(
        (e) =>
          e.isImportant ||
          e.entryCategory === 'exam' ||
          e.entryCategory === 'meeting' ||
          e.status === 'changed'
      );
      dayItems.forEach((entry) => items.push({ entry, date: d }));
    }
    return items.slice(0, 5);
  }, [entries, now]);

  const sessionCounts = useMemo(() => {
    return {
      morning: activeTodayEntries.filter((e) => e.session === 'morning').length,
      afternoon: activeTodayEntries.filter((e) => e.session === 'afternoon').length,
      evening: activeTodayEntries.filter((e) => e.session === 'evening').length,
    };
  }, [activeTodayEntries]);

  const handleSaveNote = async () => {
    setSavingNote(true);
    try {
      await saveDailyNote(todayKey, noteDraft);
      pushToast({ title: 'Đã lưu ghi chú hôm nay', variant: 'success' });
    } finally {
      setSavingNote(false);
    }
  };

  const SessionIcon =
    currentSession === 'morning' ? Sunrise : currentSession === 'afternoon' ? Sun : Moon;

  return (
    <div className="space-y-6">
      {/* System announcement from Admin if present */}
      {systemConfig?.announcement && (
        <div className="rounded-2xl border border-sky-200 dark:border-sky-900 bg-sky-50/70 dark:bg-sky-950/40 px-4 py-3 flex items-start gap-3">
          <Megaphone className="w-5 h-5 text-sky-600 dark:text-sky-400 shrink-0 mt-0.5" />
          <div className="text-sm text-sky-950 dark:text-sky-100 leading-relaxed">
            <span className="font-semibold">Thông báo trường học: </span>
            {systemConfig.announcement}
          </div>
        </div>
      )}

      {/* Primary Hero Strip: Real-time Smart Clock + Next Period Countdown */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        {/* Left: Real-time Clock & Vietnamese Date */}
        <div className="lg:col-span-7 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 flex flex-col justify-between gap-5">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="space-y-1.5">
              <div className="flex items-center gap-2 text-xs sm:text-sm font-medium text-sky-600 dark:text-sky-400">
                <SessionIcon className="w-4 h-4 shrink-0" />
                <span>{getSessionLabel(currentSession)}</span>
                <span aria-hidden="true">·</span>
                <span>{profile?.role === 'teacher' ? 'Giáo viên' : profile?.role === 'admin' ? 'Quản trị viên' : 'Học sinh'}</span>
              </div>
              <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
                Xin chào, {profile?.displayName}
              </h1>
              <p className="text-sm text-slate-600 dark:text-slate-400">
                {formatVietnameseFullDate(now)}
                {profile?.departmentOrClass ? ` · ${profile.departmentOrClass}` : ''}
              </p>
            </div>

            <div className="text-left sm:text-right">
              <div className="text-3xl sm:text-4xl font-bold font-mono-num tracking-tight text-slate-900 dark:text-white">
                {formatTimeClock(now)}
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                Đồng hồ thời gian thực
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 pt-2 border-t border-slate-100 dark:border-slate-800">
            <button
              type="button"
              onClick={() => onAddEntry()}
              className="inline-flex items-center gap-2 rounded-xl bg-sky-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-sky-700 transition-colors whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              {isTeacher ? 'Thêm tiết dạy' : 'Thêm tiết học'}
            </button>
            <button
              type="button"
              onClick={onOpenQuickImport}
              className="inline-flex items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-4 py-2.5 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
            >
              <FileSpreadsheet className="w-4 h-4 text-teal-600 dark:text-teal-400" />
              Nhập Excel / Quét ảnh
            </button>
            <button
              type="button"
              onClick={() => onNavigate('timetable')}
              className="inline-flex items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 px-4 py-2.5 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
            >
              Xem cả tuần
            </button>
          </div>
        </div>

        {/* Right: Next Schedule & Live Countdown */}
        <div className="lg:col-span-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-gradient-to-br from-sky-600 to-teal-700 text-white p-5 sm:p-6 flex flex-col justify-between gap-4">
          <div className="flex items-center justify-between gap-3">
            <span className="text-xs font-semibold uppercase tracking-wider text-sky-100">
              {nextSchedule?.isOngoing
                ? isTeacher
                  ? 'Đang trong giờ dạy'
                  : 'Đang trong giờ học'
                : isTeacher
                  ? 'Tiết dạy kế tiếp'
                  : 'Tiết học kế tiếp'}
            </span>
            <Clock className="w-5 h-5 text-sky-100" />
          </div>

          {nextSchedule ? (
            <>
              <div className="space-y-1">
                <div className="text-xl sm:text-2xl font-bold leading-snug">
                  {nextSchedule.entry.title}
                </div>
                <div className="text-xs sm:text-sm text-sky-100 flex flex-wrap items-center gap-x-2 gap-y-1">
                  {nextSchedule.entry.period > 0 && <span>Tiết {nextSchedule.entry.period}</span>}
                  <span>·</span>
                  <span className="font-mono-num">
                    {nextSchedule.entry.startTime} – {nextSchedule.entry.endTime}
                  </span>
                  {nextSchedule.entry.className && (
                    <>
                      <span>·</span>
                      <span>Lớp {nextSchedule.entry.className}</span>
                    </>
                  )}
                  {nextSchedule.entry.room && (
                    <>
                      <span>·</span>
                      <span>Phòng {nextSchedule.entry.room}</span>
                    </>
                  )}
                </div>
              </div>

              <div className="rounded-xl bg-white/15 backdrop-blur-xs px-4 py-3 flex items-center justify-between gap-3">
                <span className="text-xs text-sky-100">
                  {nextSchedule.isOngoing ? 'Còn lại đến hết tiết' : 'Còn lại đến giờ bắt đầu'}
                </span>
                <span className="text-xl sm:text-2xl font-bold font-mono-num">
                  {formatCountdown(nextSchedule.remainingMs)}
                </span>
              </div>
            </>
          ) : (
            <div className="py-4 space-y-2">
              <div className="text-lg font-semibold">Chưa có lịch sắp tới</div>
              <p className="text-xs text-sky-100 leading-relaxed">
                Hãy thêm thời khóa biểu để bộ đếm ngược và hệ thống nhắc nhở tự động bắt đầu hoạt động.
              </p>
            </div>
          )}
        </div>
      </div>

      {/* 4-column Daily KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">
            {isTeacher ? 'Số tiết dạy hôm nay' : 'Số tiết học hôm nay'}
          </div>
          <div className="mt-1.5 text-2xl font-bold font-mono-num text-slate-900 dark:text-white">
            {activeTodayEntries.length}
          </div>
          <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Sáng {sessionCounts.morning} · Chiều {sessionCounts.afternoon} · Tối {sessionCounts.evening}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Tổng lịch đã lưu</div>
          <div className="mt-1.5 text-2xl font-bold font-mono-num text-slate-900 dark:text-white">
            {entries.filter((e) => e.status !== 'cancelled').length}
          </div>
          <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Cố định {entries.filter((e) => e.scheduleKind === 'fixed').length} · Phát sinh{' '}
            {entries.filter((e) => e.scheduleKind === 'adhoc').length}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Lịch quan trọng / Kiểm tra</div>
          <div className="mt-1.5 text-2xl font-bold font-mono-num text-slate-900 dark:text-white">
            {upcomingAlerts.length}
          </div>
          <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">Trong 5 ngày tới</div>
        </div>

        <button
          type="button"
          onClick={() => onNavigate('reminders')}
          className="text-left rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 hover:border-sky-300 dark:hover:border-sky-800 transition-colors"
        >
          <div className="text-xs text-slate-500 dark:text-slate-400 flex items-center justify-between">
            <span>Thông báo chưa đọc</span>
            <Bell className="w-4 h-4 text-sky-600 dark:text-sky-400" />
          </div>
          <div className="mt-1.5 text-2xl font-bold font-mono-num text-slate-900 dark:text-white">
            {unreadCount}
          </div>
          <div className="mt-1 text-xs text-sky-600 dark:text-sky-400 font-medium">
            Mở trung tâm nhắc nhở →
          </div>
        </button>
      </div>

      {/* Main Content Split: Today's Timetable (Left 8 cols) + Upcoming & Daily Note (Right 4 cols) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Today's Schedule */}
        <section className="lg:col-span-8 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-5">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white">
                Thời khóa biểu hôm nay
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {formatVietnameseFullDate(now)}
              </p>
            </div>
            <button
              type="button"
              onClick={() => onAddEntry({ dateKey: todayKey })}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
            >
              <CalendarPlus className="w-4 h-4 text-sky-600" />
              Thêm lịch hôm nay
            </button>
          </div>

          {todayEntries.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-200 dark:border-slate-800 py-10 px-4 text-center space-y-3">
              <BookOpen className="w-8 h-8 mx-auto text-slate-400" />
              <div className="space-y-1">
                <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                  Hôm nay chưa có tiết học hoặc lịch làm việc nào
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Nhấn nút bên dưới để nhập tiết đầu tiên hoặc nhập nhanh từ tệp Excel.
                </p>
              </div>
              <div className="flex items-center justify-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => onAddEntry()}
                  className="rounded-xl bg-sky-600 px-4 py-2 text-xs font-semibold text-white hover:bg-sky-700"
                >
                  Thêm tiết đầu tiên
                </button>
                <button
                  type="button"
                  onClick={onOpenQuickImport}
                  className="rounded-xl border border-slate-200 dark:border-slate-700 px-4 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200"
                >
                  Nhập cả tuần / Excel
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-5">
              {(['morning', 'afternoon', 'evening'] as SessionType[]).map((sess) => {
                const sessItems = todayEntries.filter((e) => e.session === sess);
                if (sessItems.length === 0) return null;
                return (
                  <div key={sess} className="space-y-2.5">
                    <div className="text-xs font-semibold text-slate-500 dark:text-slate-400 flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-1.5">
                      <span>{SESSION_LABELS[sess]}</span>
                      <span className="font-mono-num">{sessItems.length} lịch</span>
                    </div>

                    <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
                      {sessItems.map((entry) => {
                        const cancelled = entry.status === 'cancelled';
                        return (
                          <button
                            key={entry.id}
                            type="button"
                            onClick={() => onEditEntry(entry, todayKey)}
                            className={`w-full text-left py-3 px-2 -mx-2 rounded-xl hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors flex items-start gap-3.5 ${
                              cancelled ? 'opacity-55' : ''
                            }`}
                          >
                            <div
                              className="w-1.5 self-stretch rounded-full shrink-0 my-0.5"
                              style={{ backgroundColor: entry.color }}
                            />
                            <div className="w-20 shrink-0">
                              <div className="text-xs font-bold font-mono-num text-slate-900 dark:text-white">
                                {entry.startTime}
                              </div>
                              <div className="text-[11px] font-mono-num text-slate-500">
                                {entry.endTime}
                              </div>
                              {entry.period > 0 && (
                                <div className="text-[11px] font-medium text-sky-600 dark:text-sky-400 mt-0.5">
                                  Tiết {entry.period}
                                </div>
                              )}
                            </div>

                            <div className="flex-1 min-w-0 space-y-1">
                              <div className="flex items-center gap-2">
                                <span
                                  className={`text-sm font-semibold text-slate-900 dark:text-white truncate ${
                                    cancelled ? 'line-through' : ''
                                  }`}
                                >
                                  {entry.title}
                                </span>
                                {entry.isImportant && (
                                  <Star className="w-3.5 h-3.5 text-amber-500 fill-amber-500 shrink-0" />
                                )}
                              </div>
                              <div className="text-xs text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                                <span>{ENTRY_CATEGORY_META[entry.entryCategory]?.label}</span>
                                {entry.className && (
                                  <>
                                    <span>·</span>
                                    <span>Lớp {entry.className}</span>
                                  </>
                                )}
                                {entry.teacherName && (
                                  <>
                                    <span>·</span>
                                    <span>GV: {entry.teacherName}</span>
                                  </>
                                )}
                                {(entry.room || entry.location) && (
                                  <>
                                    <span>·</span>
                                    <span className="inline-flex items-center gap-1">
                                      <MapPin className="w-3 h-3" />
                                      {[entry.room, entry.location].filter(Boolean).join(' - ')}
                                    </span>
                                  </>
                                )}
                                {entry.status !== 'active' && (
                                  <>
                                    <span>·</span>
                                    <span className="font-semibold text-amber-600 dark:text-amber-400">
                                      {STATUS_LABELS[entry.status]}
                                    </span>
                                  </>
                                )}
                              </div>
                              {(entry.homework || entry.note) && (
                                <p className="text-xs text-slate-600 dark:text-slate-300 line-clamp-1">
                                  {entry.homework ? `Bài tập: ${entry.homework}` : entry.note}
                                </p>
                              )}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Right Sidebar: Upcoming Important & Today's Daily Note */}
        <div className="lg:col-span-4 space-y-5">
          {/* Upcoming Alerts */}
          <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3.5">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              Lịch quan trọng sắp diễn ra
            </h2>
            {upcomingAlerts.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                Không có lịch kiểm tra, họp hoặc lịch thay đổi đột xuất nào trong 5 ngày tới.
              </p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {upcomingAlerts.map(({ entry, date }, i) => (
                  <button
                    key={`${entry.id}_${i}`}
                    type="button"
                    onClick={() => onEditEntry(entry, formatDateKey(date))}
                    className="w-full text-left py-2.5 first:pt-0 last:pb-0 hover:text-sky-600 transition-colors"
                  >
                    <div className="text-xs font-semibold text-slate-900 dark:text-white flex items-center justify-between gap-2">
                      <span className="truncate">{entry.title}</span>
                      <span className="font-mono-num text-slate-500 shrink-0">
                        {formatVietnameseDate(date).slice(0, 5)}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                      {entry.startTime} · {ENTRY_CATEGORY_META[entry.entryCategory]?.label}
                      {entry.room ? ` · Phòng ${entry.room}` : ''}
                    </div>
                  </button>
                ))}
              </div>
            )}
          </section>

          {/* Daily Note for Today */}
          <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <NotebookPen className="w-4 h-4 text-teal-600" />
                Ghi chú ngày {formatVietnameseDate(now)}
              </h2>
            </div>
            <textarea
              rows={5}
              maxLength={3000}
              value={noteDraft}
              onChange={(e) => setNoteDraft(e.target.value)}
              placeholder={
                isTeacher
                  ? 'Ghi chú giáo án, sổ đầu bài, việc cần làm hôm nay...'
                  : 'Ghi chú bài tập cần nộp, đồ dùng học tập hôm nay...'
              }
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2.5 text-sm text-slate-900 dark:text-white focus:border-sky-500 focus:outline-none"
            />
            <button
              type="button"
              disabled={savingNote}
              onClick={() => void handleSaveNote()}
              className="w-full inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 py-2 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
            >
              <Save className="w-3.5 h-3.5 text-sky-600" />
              {savingNote ? 'Đang lưu...' : 'Lưu ghi chú ngày'}
            </button>
          </section>
        </div>
      </div>
    </div>
  );
};
