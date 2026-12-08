import React, { useMemo, useRef, useState } from 'react';
import {
  Calendar as CalendarIcon,
  ChevronLeft,
  ChevronRight,
  Download,
  FileSpreadsheet,
  FileText,
  Plus,
  Printer,
  Repeat,
  Search,
  Star,
} from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import {
  DAY_OPTIONS,
  ENTRY_CATEGORY_META,
  SESSION_LABELS,
  STATUS_LABELS,
  type SessionType,
  type TimetableEntry,
} from '../types/timetable';
import {
  addDays,
  formatDateKey,
  formatVietnameseDate,
  formatVietnameseFullDate,
  getDayOfWeekMonSun,
  getEntriesForDate,
  getMonthGridDates,
  getWeekDates,
  getWeeklySummaryInfo,
  isValidDateKey,
  parseDateKey,
} from '../lib/dateUtils';
import {
  exportTimetableToExcel,
  exportTimetableToICS,
  exportTimetableToPDF,
} from '../lib/exportUtils';

type ViewMode = 'today' | 'tomorrow' | 'week' | 'month' | 'upcoming';
type KindFilter = 'all' | 'fixed' | 'adhoc' | 'important';

interface TimetableViewProps {
  onAddEntry: (defaults?: {
    dayOfWeek?: number;
    dateKey?: string;
    period?: number;
    defaultAdhoc?: boolean;
  }) => void;
  onEditEntry: (entry: TimetableEntry, contextDateKey?: string) => void;
  onOpenQuickImport: () => void;
}

export const TimetableView: React.FC<TimetableViewProps> = ({
  onAddEntry,
  onEditEntry,
  onOpenQuickImport,
}) => {
  const { profile, entries, pushToast } = useApp();
  const isTeacher = profile?.role === 'teacher' || profile?.role === 'admin';

  const [viewMode, setViewMode] = useState<ViewMode>('week');
  const [referenceDate, setReferenceDate] = useState(() => new Date());
  const [selectedMobileDayIdx, setSelectedMobileDayIdx] = useState(() =>
    getDayOfWeekMonSun(new Date()) - 1
  );
  const [selectedMonthDate, setSelectedMonthDate] = useState(() => new Date());
  const [searchQuery, setSearchQuery] = useState('');
  const [kindFilter, setKindFilter] = useState<KindFilter>('all');

  const touchStartX = useRef<number | null>(null);

  const filteredEntries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return entries.filter((e) => {
      if (kindFilter === 'fixed' && e.scheduleKind !== 'fixed') return false;
      if (kindFilter === 'adhoc' && e.scheduleKind !== 'adhoc') return false;
      if (kindFilter === 'important' && !e.isImportant) return false;
      if (!q) return true;
      return (
        e.title.toLowerCase().includes(q) ||
        e.className.toLowerCase().includes(q) ||
        e.teacherName.toLowerCase().includes(q) ||
        e.room.toLowerCase().includes(q) ||
        e.location.toLowerCase().includes(q) ||
        e.note.toLowerCase().includes(q)
      );
    });
  }, [entries, searchQuery, kindFilter]);

  const weekDates = useMemo(() => getWeekDates(referenceDate), [referenceDate]);
  const todayKey = formatDateKey(new Date());

  const handleTouchStart = (e: React.TouchEvent) => {
    touchStartX.current = e.touches[0]?.clientX ?? null;
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (touchStartX.current === null) return;
    const endX = e.changedTouches[0]?.clientX ?? touchStartX.current;
    const delta = endX - touchStartX.current;
    touchStartX.current = null;
    if (Math.abs(delta) < 48) return;
    if (delta < 0) {
      // Swipe left -> next day
      if (selectedMobileDayIdx < 6) {
        setSelectedMobileDayIdx((i) => i + 1);
      } else {
        setReferenceDate((d) => addDays(d, 7));
        setSelectedMobileDayIdx(0);
      }
    } else {
      // Swipe right -> previous day
      if (selectedMobileDayIdx > 0) {
        setSelectedMobileDayIdx((i) => i - 1);
      } else {
        setReferenceDate((d) => addDays(d, -7));
        setSelectedMobileDayIdx(6);
      }
    }
  };

  const jumpToToday = () => {
    const now = new Date();
    setReferenceDate(now);
    setSelectedMonthDate(now);
    setSelectedMobileDayIdx(getDayOfWeekMonSun(now) - 1);
  };

  // Periods present for desktop weekly grid (default 1..10, plus 11-12 if used, plus 0 for general)
  const periodRows = useMemo(() => {
    const hasEvening = filteredEntries.some((e) => e.session === 'evening' || e.period >= 11);
    const hasZero = filteredEntries.some((e) => e.period === 0);
    const list = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
    if (hasEvening) list.push(11, 12);
    if (hasZero) list.push(0);
    return list;
  }, [filteredEntries]);

  const renderEntryCard = (entry: TimetableEntry, contextDateKey?: string) => {
    const cancelled = entry.status === 'cancelled';
    return (
      <button
        key={entry.id}
        type="button"
        onClick={() => onEditEntry(entry, contextDateKey)}
        className={`w-full text-left rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 hover:border-sky-400 dark:hover:border-sky-700 transition-colors flex items-start gap-3 ${
          cancelled ? 'opacity-55' : ''
        }`}
      >
        <div
          className="w-1.5 self-stretch rounded-full shrink-0"
          style={{ backgroundColor: entry.color }}
        />
        <div className="flex-1 min-w-0 space-y-1">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 min-w-0">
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
            <span className="text-xs font-mono-num font-semibold text-slate-700 dark:text-slate-300 shrink-0">
              {entry.startTime}–{entry.endTime}
            </span>
          </div>

          <div className="text-xs text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-x-2 gap-y-0.5">
            {entry.period > 0 && <span className="font-medium text-sky-600 dark:text-sky-400">Tiết {entry.period}</span>}
            <span>{SESSION_LABELS[entry.session]}</span>
            <span>·</span>
            {entry.isRecurring ? (
              <span className="inline-flex items-center gap-1 text-teal-700 dark:text-teal-400 font-medium">
                <Repeat className="w-3 h-3" />
                {isValidDateKey(entry.specificDate)
                  ? `Lặp từ ${formatVietnameseDate(parseDateKey(entry.specificDate)).slice(0, 5)}`
                  : 'Lặp hàng tuần'}
              </span>
            ) : (
              <span>Chỉ ngày cụ thể</span>
            )}
            {entry.className && (
              <>
                <span>·</span>
                <span>Lớp {entry.className}</span>
              </>
            )}
            {entry.teacherName && (
              <>
                <span>·</span>
                <span>GV {entry.teacherName}</span>
              </>
            )}
            {entry.room && (
              <>
                <span>·</span>
                <span>Phòng {entry.room}</span>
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
            <p className="text-xs text-slate-600 dark:text-slate-300 line-clamp-2">
              {entry.homework ? `Bài tập: ${entry.homework}` : entry.note}
            </p>
          )}
        </div>
      </button>
    );
  };

  const renderSingleDayView = (date: Date) => {
    const dayEntries = getEntriesForDate(filteredEntries, date, true);
    const dateKey = formatDateKey(date);
    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white">
              {formatVietnameseFullDate(date)}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {dayEntries.length} lịch trong ngày
            </p>
          </div>
          <button
            type="button"
            onClick={() => onAddEntry({ dayOfWeek: getDayOfWeekMonSun(date), dateKey })}
            className="inline-flex items-center gap-1.5 rounded-xl bg-sky-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-sky-700"
          >
            <Plus className="w-4 h-4" />
            Thêm tiết vào ngày này
          </button>
        </div>

        {dayEntries.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-10 text-center space-y-2">
            <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">
              Không có tiết nào trong ngày này
            </p>
            <p className="text-xs text-slate-500">Bạn có thể thêm lịch cố định hàng tuần hoặc lịch theo ngày cụ thể.</p>
          </div>
        ) : (
          <div className="space-y-4">
            {(['morning', 'afternoon', 'evening'] as SessionType[]).map((sess) => {
              const items = dayEntries.filter((e) => e.session === sess);
              if (items.length === 0) return null;
              return (
                <div key={sess} className="space-y-2">
                  <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                    {SESSION_LABELS[sess]} · {items.length} lịch
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {items.map((item) => renderEntryCard(item, dateKey))}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    );
  };

  const monthDates = useMemo(
    () => getMonthGridDates(referenceDate.getFullYear(), referenceDate.getMonth()),
    [referenceDate]
  );

  const upcomingList = useMemo(() => {
    const start = new Date();
    const groups: Array<{ date: Date; items: TimetableEntry[] }> = [];
    for (let i = 0; i < 14; i++) {
      const d = addDays(start, i);
      const items = getEntriesForDate(filteredEntries, d, false);
      if (items.length > 0) groups.push({ date: d, items });
    }
    return groups;
  }, [filteredEntries]);

  return (
    <div className="space-y-5">
      {/* Top Toolbar */}
      <div className="no-print flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-200/70 dark:bg-slate-800/80 overflow-x-auto">
          {(
            [
              { id: 'today', label: 'Hôm nay' },
              { id: 'tomorrow', label: 'Ngày mai' },
              { id: 'week', label: 'Cả tuần' },
              { id: 'month', label: 'Theo tháng' },
              { id: 'upcoming', label: 'Sắp tới' },
            ] as const
          ).map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => setViewMode(m.id)}
              className={`px-3 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                viewMode === m.id
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onAddEntry()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-sky-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-sky-700 whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            Thêm lịch
          </button>
          <button
            type="button"
            onClick={onOpenQuickImport}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            <FileSpreadsheet className="w-4 h-4 text-teal-600" />
            Nhập Excel / Quét ảnh
          </button>
          <button
            type="button"
            onClick={() => {
              if (profile) exportTimetableToExcel(filteredEntries, profile);
              pushToast({ title: 'Đã xuất thời khóa biểu ra tệp Excel (.xlsx)', variant: 'success' });
            }}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            <Download className="w-4 h-4 text-sky-600" />
            Excel
          </button>
          <button
            type="button"
            onClick={() => {
              if (profile) exportTimetableToPDF(filteredEntries, profile);
              pushToast({ title: 'Đã xuất thời khóa biểu ra PDF', variant: 'success' });
            }}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            <FileText className="w-4 h-4 text-red-500" />
            PDF
          </button>
          <button
            type="button"
            onClick={() => {
              if (profile) exportTimetableToICS(filteredEntries, profile);
              pushToast({ title: 'Đã xuất tệp lịch iCalendar (.ics)', variant: 'success' });
            }}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            <CalendarIcon className="w-4 h-4 text-teal-600" />
            .ICS
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            <Printer className="w-4 h-4" />
            In A4
          </button>
        </div>
      </div>

      {/* Search & Filter Row */}
      <div className="no-print flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={
              isTeacher
                ? 'Tìm môn học, lớp giảng dạy, phòng học, ghi chú...'
                : 'Tìm môn học, giáo viên, phòng học, bài tập...'
            }
            className="w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 pl-10 pr-4 py-2.5 text-sm text-slate-900 dark:text-white focus:border-sky-500 focus:outline-none"
          />
        </div>

        <div className="flex items-center gap-1 p-1 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
          {(
            [
              { id: 'all', label: 'Tất cả' },
              { id: 'fixed', label: 'Cố định' },
              { id: 'adhoc', label: 'Phát sinh' },
              { id: 'important', label: 'Quan trọng' },
            ] as const
          ).map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setKindFilter(f.id)}
              className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                kindFilter === f.id
                  ? 'bg-sky-600 text-white'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {/* Print Header */}
      <div className="hidden print-only mb-4">
        <h1 className="text-xl font-bold">
          THỜI KHÓA BIỂU – {profile?.displayName} ({profile?.schoolName || 'Smart Timetable'})
        </h1>
        <p className="text-xs text-slate-600">
          Tuần {formatVietnameseDate(weekDates[0])} – {formatVietnameseDate(weekDates[6])}
        </p>
      </div>

      {/* VIEW 1: TODAY */}
      {viewMode === 'today' && renderSingleDayView(new Date())}

      {/* VIEW 2: TOMORROW */}
      {viewMode === 'tomorrow' && renderSingleDayView(addDays(new Date(), 1))}

      {/* VIEW 3: WEEKLY (Desktop Table + Mobile Swipeable Card View) */}
      {viewMode === 'week' && (
        <div className="space-y-4">
          <div className="no-print flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setReferenceDate((d) => addDays(d, -7))}
                aria-label="Tuần trước"
                className="p-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={jumpToToday}
                className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3.5 py-2 text-xs font-semibold text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                Hôm nay
              </button>
              <button
                type="button"
                onClick={() => setReferenceDate((d) => addDays(d, 7))}
                aria-label="Tuần sau"
                className="p-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
            <div className="text-xs sm:text-sm font-semibold font-mono-num text-slate-700 dark:text-slate-300">
              {formatVietnameseDate(weekDates[0])} – {formatVietnameseDate(weekDates[6])}
            </div>
          </div>

          {(() => {
            const summary = getWeeklySummaryInfo(filteredEntries, referenceDate);
            if (summary.totalActiveCount === 0) return null;
            return (
              <div className="no-print rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-300">
                <div className="flex items-center gap-2">
                  <Repeat className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400 shrink-0" />
                  <span>
                    Tuần này có <strong className="text-slate-900 dark:text-white">{summary.recurringCount}</strong> lịch tự động lặp & nhắc hàng tuần
                    {summary.oneTimeCount > 0 ? ` · ${summary.oneTimeCount} lịch riêng ngày` : ''}.
                    {summary.updatedThisWeekCount > 0 && (
                      <span className="text-sky-700 dark:text-sky-400 font-medium">
                        {' '}
                        ({summary.updatedThisWeekCount} thay đổi mới bắt đầu áp dụng từ tuần này trở đi)
                      </span>
                    )}
                  </span>
                </div>
                <span className="text-[11px] text-slate-400">
                  Mọi chỉnh sửa mặc định tự cập nhật cho các tuần tiếp theo
                </span>
              </div>
            );
          })()}

          {/* Mobile Card Swipe View (< md) */}
          <div
            className="md:hidden space-y-4"
            onTouchStart={handleTouchStart}
            onTouchEnd={handleTouchEnd}
          >
            <div className="grid grid-cols-7 gap-1">
              {weekDates.map((d, idx) => {
                const isSelected = idx === selectedMobileDayIdx;
                const isToday = formatDateKey(d) === todayKey;
                const count = getEntriesForDate(filteredEntries, d, false).length;
                return (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => setSelectedMobileDayIdx(idx)}
                    className={`flex flex-col items-center justify-center rounded-xl py-2 min-h-[58px] transition-colors ${
                      isSelected
                        ? 'bg-sky-600 text-white'
                        : isToday
                          ? 'bg-sky-50 dark:bg-sky-950/50 text-sky-700 dark:text-sky-300 border border-sky-200 dark:border-sky-800'
                          : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-800'
                    }`}
                  >
                    <span className="text-[10px] font-medium opacity-80">
                      {DAY_OPTIONS[idx].short}
                    </span>
                    <span className="text-sm font-bold font-mono-num">{d.getDate()}</span>
                    <span className="text-[10px] font-mono-num opacity-80">
                      {count > 0 ? `${count}t` : '·'}
                    </span>
                  </button>
                );
              })}
            </div>

            <p className="text-[11px] text-center text-slate-400">
              Vuốt trái / phải để chuyển nhanh giữa các ngày trong tuần
            </p>

            {renderSingleDayView(weekDates[selectedMobileDayIdx])}
          </div>

          {/* Desktop Weekly Grid Table (>= md) */}
          <div className="hidden md:block print-table-wrapper overflow-x-auto rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
            <table className="w-full border-collapse table-fixed min-w-[920px]">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-950/60">
                  <th className="w-24 px-3 py-3 text-left text-xs font-semibold text-slate-600 dark:text-slate-300">
                    Buổi / Tiết
                  </th>
                  {weekDates.map((d, idx) => {
                    const isToday = formatDateKey(d) === todayKey;
                    return (
                      <th
                        key={idx}
                        className={`px-2.5 py-3 text-left border-l border-slate-200 dark:border-slate-800 ${
                          isToday ? 'bg-sky-50/80 dark:bg-sky-950/40' : ''
                        }`}
                      >
                        <div
                          className={`text-xs font-bold ${
                            isToday ? 'text-sky-700 dark:text-sky-300' : 'text-slate-800 dark:text-slate-100'
                          }`}
                        >
                          {DAY_OPTIONS[idx].label}
                        </div>
                        <div className="text-[11px] font-mono-num font-normal text-slate-500 dark:text-slate-400">
                          {formatVietnameseDate(d).slice(0, 5)}
                        </div>
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody>
                {periodRows.map((p) => {
                  const sessionHeader =
                    p === 1
                      ? 'Buổi sáng'
                      : p === 6
                        ? 'Buổi chiều'
                        : p === 11
                          ? 'Buổi tối'
                          : p === 0
                            ? 'Lịch khác'
                            : null;

                  return (
                    <React.Fragment key={p}>
                      {sessionHeader && (
                        <tr className="bg-slate-100/70 dark:bg-slate-800/50 border-t border-slate-200 dark:border-slate-800">
                          <td
                            colSpan={8}
                            className="px-3 py-1.5 text-xs font-bold text-slate-700 dark:text-slate-200"
                          >
                            {sessionHeader}
                          </td>
                        </tr>
                      )}
                      <tr className="border-t border-slate-100 dark:border-slate-800/80 align-top">
                        <td className="px-3 py-2.5 text-xs font-semibold text-slate-600 dark:text-slate-400">
                          {p > 0 ? `Tiết ${p}` : 'Sự kiện'}
                        </td>
                        {weekDates.map((d, dayIdx) => {
                          const cellItems = getEntriesForDate(filteredEntries, d, true).filter(
                            (e) => e.period === p
                          );
                          const cellDateKey = formatDateKey(d);
                          const isToday = cellDateKey === todayKey;
                          return (
                            <td
                              key={dayIdx}
                              className={`p-1.5 border-l border-slate-100 dark:border-slate-800/80 min-h-[68px] group ${
                                isToday ? 'bg-sky-50/25 dark:bg-sky-950/15' : ''
                              }`}
                            >
                              <div className="space-y-1.5">
                                {cellItems.map((entry) => (
                                  <button
                                    key={entry.id}
                                    type="button"
                                    onClick={() => onEditEntry(entry, cellDateKey)}
                                    style={{ backgroundColor: `${entry.color}16`, borderColor: `${entry.color}40` }}
                                    className={`w-full text-left rounded-lg border p-2 transition-opacity hover:opacity-90 ${
                                      entry.status === 'cancelled' ? 'opacity-50 line-through' : ''
                                    }`}
                                  >
                                    <div
                                      className="text-xs font-bold truncate"
                                      style={{ color: entry.color }}
                                    >
                                      {entry.title}
                                    </div>
                                    <div className="text-[11px] font-mono-num text-slate-600 dark:text-slate-300 mt-0.5">
                                      {entry.startTime}–{entry.endTime}
                                    </div>
                                    <div className="text-[11px] text-slate-600 dark:text-slate-400 truncate">
                                      {[
                                        entry.className ? `Lớp ${entry.className}` : '',
                                        entry.teacherName,
                                        entry.room ? `P.${entry.room}` : '',
                                      ]
                                        .filter(Boolean)
                                        .join(' · ')}
                                    </div>
                                    {entry.scheduleKind === 'adhoc' && (
                                      <div className="text-[10px] font-medium text-amber-700 dark:text-amber-400 mt-0.5">
                                        Phát sinh
                                      </div>
                                    )}
                                  </button>
                                ))}
                                {cellItems.length === 0 && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      onAddEntry({
                                        dayOfWeek: dayIdx + 1,
                                        dateKey: cellDateKey,
                                        period: p,
                                      })
                                    }
                                    aria-label={`Thêm tiết ${p} ${DAY_OPTIONS[dayIdx].label}`}
                                    className="no-print w-full h-11 rounded-lg opacity-0 group-hover:opacity-100 focus:opacity-100 hover:bg-slate-100 dark:hover:bg-slate-800/70 flex items-center justify-center text-slate-400 transition-opacity"
                                  >
                                    <Plus className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </div>
                            </td>
                          );
                        })}
                      </tr>
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* VIEW 4: MONTHLY CALENDAR */}
      {viewMode === 'month' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  setReferenceDate(
                    (d) => new Date(d.getFullYear(), d.getMonth() - 1, 1)
                  )
                }
                className="p-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={jumpToToday}
                className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3.5 py-2 text-xs font-semibold"
              >
                Tháng này
              </button>
              <button
                type="button"
                onClick={() =>
                  setReferenceDate(
                    (d) => new Date(d.getFullYear(), d.getMonth() + 1, 1)
                  )
                }
                className="p-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
            <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
              Tháng {referenceDate.getMonth() + 1} / {referenceDate.getFullYear()}
            </h2>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <div className="lg:col-span-8 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 sm:p-4">
              <div className="grid grid-cols-7 text-center text-xs font-semibold text-slate-500 pb-2">
                {DAY_OPTIONS.map((d) => (
                  <div key={d.value}>{d.short}</div>
                ))}
              </div>
              <div className="grid grid-cols-7 gap-1">
                {monthDates.map((d, idx) => {
                  const inMonth = d.getMonth() === referenceDate.getMonth();
                  const key = formatDateKey(d);
                  const isSelected = key === formatDateKey(selectedMonthDate);
                  const isToday = key === todayKey;
                  const count = getEntriesForDate(filteredEntries, d, false).length;
                  return (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => setSelectedMonthDate(d)}
                      className={`min-h-[60px] sm:min-h-[76px] rounded-xl p-1.5 text-left flex flex-col justify-between transition-colors border ${
                        isSelected
                          ? 'border-sky-600 bg-sky-50/70 dark:bg-sky-950/50'
                          : isToday
                            ? 'border-teal-400 dark:border-teal-700 bg-teal-50/40 dark:bg-teal-950/30'
                            : 'border-slate-100 dark:border-slate-800/70 hover:bg-slate-50 dark:hover:bg-slate-800/40'
                      } ${!inMonth ? 'opacity-40' : ''}`}
                    >
                      <span className="text-xs font-bold font-mono-num text-slate-800 dark:text-slate-100">
                        {d.getDate()}
                      </span>
                      {count > 0 && (
                        <span className="text-[11px] font-medium text-sky-600 dark:text-sky-400 font-mono-num">
                          {count} tiết
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="lg:col-span-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  {formatVietnameseFullDate(selectedMonthDate)}
                </h3>
                <button
                  type="button"
                  onClick={() =>
                    onAddEntry({
                      dayOfWeek: getDayOfWeekMonSun(selectedMonthDate),
                      dateKey: formatDateKey(selectedMonthDate),
                    })
                  }
                  className="p-2 rounded-lg text-sky-600 hover:bg-sky-50 dark:hover:bg-sky-950/50"
                >
                  <Plus className="w-4 h-4" />
                </button>
              </div>
              <div className="space-y-2">
                {getEntriesForDate(filteredEntries, selectedMonthDate, true).length === 0 ? (
                  <p className="text-xs text-slate-500">Không có lịch trong ngày đã chọn.</p>
                ) : (
                  getEntriesForDate(filteredEntries, selectedMonthDate, true).map((item) =>
                    renderEntryCard(item, formatDateKey(selectedMonthDate))
                  )
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* VIEW 5: UPCOMING LIST (14 days) */}
      {viewMode === 'upcoming' && (
        <div className="space-y-4">
          {upcomingList.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-10 text-center">
              <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                Không có lịch nào trong 14 ngày tới
              </p>
            </div>
          ) : (
            upcomingList.map(({ date, items }) => {
              const dk = formatDateKey(date);
              return (
                <div key={dk} className="space-y-2.5">
                  <h3 className="text-xs font-bold text-slate-600 dark:text-slate-300">
                    {formatVietnameseFullDate(date)} · {items.length} lịch
                  </h3>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {items.map((item) => renderEntryCard(item, dk))}
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}
    </div>
  );
};
