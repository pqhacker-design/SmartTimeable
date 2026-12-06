import React, { useEffect, useState } from 'react';
import { AlertTriangle, RefreshCw, Repeat, Star, Trash2, X } from 'lucide-react';
import type {
  EntryCategory,
  EntryStatus,
  ScheduleKind,
  SessionType,
  TimetableEntry,
} from '../types/timetable';
import {
  DAY_OPTIONS,
  ENTRY_CATEGORY_META,
  SESSION_LABELS,
  STANDARD_PERIOD_TIMES,
  STATUS_LABELS,
  SUBJECT_COLORS,
} from '../types/timetable';
import { useApp } from '../contexts/AppContext';
import {
  addDays,
  detectSessionByTime,
  formatDateKey,
  formatVietnameseDate,
  getDayOfWeekMonSun,
  getStartOfWeek,
  isValidDateKey,
  parseDateKey,
} from '../lib/dateUtils';

type RecurringScope = 'this_and_following' | 'all_weeks' | 'only_this_date';

interface EntryModalProps {
  open: boolean;
  initialEntry?: TimetableEntry | null;
  contextDateKey?: string;
  defaultDayOfWeek?: number;
  defaultDateKey?: string;
  defaultPeriod?: number;
  defaultAdhoc?: boolean;
  onClose: () => void;
}

export const EntryModal: React.FC<EntryModalProps> = ({
  open,
  initialEntry,
  contextDateKey,
  defaultDayOfWeek,
  defaultDateKey,
  defaultPeriod,
  defaultAdhoc,
  onClose,
}) => {
  const {
    profile,
    entries,
    createEntry,
    updateEntry,
    updateRecurringEntryWithScope,
    reactivateEntry,
    deleteEntry,
    deleteRecurringEntryWithScope,
    pushToast,
  } = useApp();
  const isTeacher = profile?.role === 'teacher' || profile?.role === 'admin';

  const [title, setTitle] = useState('');
  const [entryCategory, setEntryCategory] = useState<EntryCategory>(isTeacher ? 'teaching' : 'study');
  const [scheduleKind, setScheduleKind] = useState<ScheduleKind>('fixed');
  const [isRecurring, setIsRecurring] = useState(true);
  const [dayOfWeek, setDayOfWeek] = useState<number>(defaultDayOfWeek || 1);
  const [specificDate, setSpecificDate] = useState<string>(defaultDateKey || formatDateKey(new Date()));
  const [effectiveFrom, setEffectiveFrom] = useState<string>('');
  const [editScope, setEditScope] = useState<RecurringScope>('this_and_following');
  const [showDeleteOptions, setShowDeleteOptions] = useState(false);
  const [session, setSession] = useState<SessionType>('morning');
  const [period, setPeriod] = useState<number>(defaultPeriod ?? 1);
  const [startTime, setStartTime] = useState('07:00');
  const [endTime, setEndTime] = useState('07:45');
  const [className, setClassName] = useState('');
  const [teacherName, setTeacherName] = useState('');
  const [room, setRoom] = useState('');
  const [location, setLocation] = useState('');
  const [color, setColor] = useState('#0284c7');
  const [note, setNote] = useState('');
  const [homework, setHomework] = useState('');
  const [isImportant, setIsImportant] = useState(false);
  const [status, setStatus] = useState<EntryStatus>('active');
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [openedUpdatedAtMs, setOpenedUpdatedAtMs] = useState<number>(0);
  const [conflictEntry, setConflictEntry] = useState<TimetableEntry | null>(null);

  const hydrateFromEntry = (entry: TimetableEntry) => {
    setTitle(entry.title);
    setEntryCategory(entry.entryCategory);
    setScheduleKind(entry.scheduleKind);
    setIsRecurring(entry.isRecurring);
    setDayOfWeek(entry.dayOfWeek);
    setSpecificDate(
      !entry.isRecurring && isValidDateKey(entry.specificDate)
        ? entry.specificDate
        : contextDateKey || formatDateKey(new Date())
    );
    setEffectiveFrom(entry.isRecurring && isValidDateKey(entry.specificDate) ? entry.specificDate : '');
    setEditScope('this_and_following');
    setShowDeleteOptions(false);
    setSession(entry.session);
    setPeriod(entry.period);
    setStartTime(entry.startTime);
    setEndTime(entry.endTime);
    setClassName(entry.className);
    setTeacherName(entry.teacherName);
    setRoom(entry.room);
    setLocation(entry.location);
    setColor(entry.color);
    setNote(entry.note);
    setHomework(entry.homework);
    setIsImportant(entry.isImportant);
    setStatus(entry.status);
    setOpenedUpdatedAtMs(entry.updatedAt?.toMillis() || 0);
    setConflictEntry(null);
  };

  useEffect(() => {
    if (!open) return;
    setErrorMsg('');
    setConflictEntry(null);
    setShowDeleteOptions(false);
    setEditScope('this_and_following');
    if (initialEntry) {
      hydrateFromEntry(initialEntry);
    } else {
      const p = defaultPeriod ?? 1;
      const preset = STANDARD_PERIOD_TIMES[p] || STANDARD_PERIOD_TIMES[1];
      const todayMondayKey = formatDateKey(getStartOfWeek(new Date()));
      const defWeekMondayKey =
        defaultDateKey && isValidDateKey(defaultDateKey)
          ? formatDateKey(getStartOfWeek(parseDateKey(defaultDateKey)))
          : todayMondayKey;
      const isFutureWeekAdd = Boolean(defaultDateKey && defWeekMondayKey > todayMondayKey);

      setTitle('');
      setEntryCategory(isTeacher ? 'teaching' : 'study');
      setScheduleKind(defaultAdhoc ? 'adhoc' : 'fixed');
      setIsRecurring(!defaultAdhoc);
      setDayOfWeek(
        defaultDayOfWeek ||
          (defaultDateKey && isValidDateKey(defaultDateKey)
            ? getDayOfWeekMonSun(parseDateKey(defaultDateKey))
            : getDayOfWeekMonSun(new Date()))
      );
      setSpecificDate(defaultDateKey || formatDateKey(new Date()));
      setEffectiveFrom(isFutureWeekAdd ? defWeekMondayKey : '');
      setPeriod(p);
      setStartTime(preset.start);
      setEndTime(preset.end);
      setSession(preset.session);
      setClassName('');
      setTeacherName('');
      setRoom('');
      setLocation('');
      setColor('#0284c7');
      setNote('');
      setHomework('');
      setIsImportant(false);
      setStatus('active');
      setOpenedUpdatedAtMs(0);
    }
  }, [open, initialEntry, contextDateKey, defaultDayOfWeek, defaultDateKey, defaultPeriod, defaultAdhoc, isTeacher]);

  // Detect concurrent edits from another device in real time while modal is open
  useEffect(() => {
    if (!open || !initialEntry || openedUpdatedAtMs === 0) return;
    const latest = entries.find((e) => e.id === initialEntry.id);
    if (!latest) return;
    const latestMs = latest.updatedAt?.toMillis() || 0;
    if (latestMs > openedUpdatedAtMs) {
      setConflictEntry(latest);
    }
  }, [open, initialEntry, entries, openedUpdatedAtMs]);

  if (!open) return null;

  const availableCategories = (Object.keys(ENTRY_CATEGORY_META) as EntryCategory[]).filter((cat) =>
    ENTRY_CATEGORY_META[cat].roles.includes(profile?.role || 'student')
  );

  const handlePeriodChange = (newPeriod: number) => {
    setPeriod(newPeriod);
    const preset = STANDARD_PERIOD_TIMES[newPeriod];
    if (preset) {
      setStartTime(preset.start);
      setEndTime(preset.end);
      setSession(preset.session);
    }
  };

  const handleStartTimeChange = (val: string) => {
    setStartTime(val);
    if (profile?.sessionHours && val.length === 5) {
      setSession(detectSessionByTime(val, profile.sessionHours));
    }
  };

  const handleDateChange = (dateStr: string) => {
    setSpecificDate(dateStr);
    if (/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
      setDayOfWeek(getDayOfWeekMonSun(parseDateKey(dateStr)));
    }
  };

  // Compute effective context date for recurring edits (clicked occurrence or matching weekday in current week)
  const resolvedContextDateKey = (() => {
    if (contextDateKey && isValidDateKey(contextDateKey)) return contextDateKey;
    const baseDow = initialEntry?.dayOfWeek || dayOfWeek || 1;
    const thisWeekMonday = getStartOfWeek(new Date());
    return formatDateKey(addDays(thisWeekMonday, baseDow - 1));
  })();
  const resolvedWeekMondayKey = formatDateKey(getStartOfWeek(parseDateKey(resolvedContextDateKey)));
  const resolvedWeekMondayLabel = formatVietnameseDate(parseDateKey(resolvedWeekMondayKey));
  const resolvedContextDateLabel = formatVietnameseDate(parseDateKey(resolvedContextDateKey));

  const submitEntry = async (forceOverwrite = false) => {
    if (initialEntry && !forceOverwrite) {
      const latest = entries.find((item) => item.id === initialEntry.id);
      const latestMs = latest?.updatedAt?.toMillis() || 0;
      if (latest && openedUpdatedAtMs > 0 && latestMs > openedUpdatedAtMs) {
        setConflictEntry(latest);
        return;
      }
    }
    setSaving(true);
    setErrorMsg('');

    const payload: Partial<TimetableEntry> = {
      title,
      entryCategory,
      scheduleKind,
      isRecurring,
      dayOfWeek,
      specificDate: isRecurring ? effectiveFrom : specificDate,
      session,
      period,
      startTime,
      endTime,
      className,
      teacherName,
      room,
      location,
      color,
      note,
      homework,
      isImportant,
      status,
      weekKey: initialEntry?.isRecurring && isRecurring ? initialEntry.weekKey || '' : '',
    };

    try {
      if (initialEntry) {
        if (initialEntry.status === 'cancelled' && status === 'active') {
          await reactivateEntry(initialEntry.id);
        }
        const res =
          initialEntry.isRecurring && isRecurring
            ? await updateRecurringEntryWithScope(
                initialEntry.id,
                payload,
                editScope,
                resolvedContextDateKey
              )
            : await updateEntry(initialEntry.id, payload);

        if (!res.ok) {
          setErrorMsg(res.error || 'Không thể cập nhật lịch.');
          return;
        }
        const toastTitle =
          initialEntry.isRecurring && isRecurring
            ? editScope === 'this_and_following'
              ? 'Đã cập nhật cho tuần này và các tuần tiếp theo'
              : editScope === 'only_this_date'
                ? `Đã thay đổi riêng ngày ${resolvedContextDateLabel}`
                : 'Đã cập nhật lịch cho tất cả các tuần'
            : 'Đã cập nhật lịch thành công';
        pushToast({ title: toastTitle, variant: 'success' });
      } else {
        const res = await createEntry(payload);
        if (!res.ok) {
          setErrorMsg(res.error || 'Không thể lưu lịch mới.');
          return;
        }
        pushToast({
          title: isRecurring
            ? 'Đã thêm lịch lặp & nhắc tự động hàng tuần'
            : 'Đã thêm vào thời khóa biểu',
          variant: 'success',
        });
      }
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Lỗi khi lưu dữ liệu.');
    } finally {
      setSaving(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await submitEntry(false);
  };

  const handleDeleteWithScope = async (scope: RecurringScope) => {
    if (!initialEntry) return;
    setSaving(true);
    try {
      if (initialEntry.isRecurring) {
        await deleteRecurringEntryWithScope(initialEntry.id, scope, resolvedContextDateKey);
        pushToast({
          title:
            scope === 'this_and_following'
              ? 'Đã xóa từ tuần này và các tuần tiếp theo'
              : scope === 'only_this_date'
                ? `Đã xóa riêng buổi ngày ${resolvedContextDateLabel}`
                : 'Đã xóa lịch khỏi tất cả các tuần',
          variant: 'info',
        });
      } else {
        await deleteEntry(initialEntry.id);
        pushToast({ title: 'Đã xóa mục lịch', variant: 'info' });
      }
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/50 backdrop-blur-xs sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-2xl max-h-[92vh] overflow-y-auto rounded-t-3xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sticky top-0 z-10 flex items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 backdrop-blur-sm px-5 py-4">
          <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white">
            {initialEntry ? 'Chỉnh sửa lịch' : isTeacher ? 'Thêm tiết dạy / công việc' : 'Thêm tiết học / lịch cá nhân'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng"
            className="p-2 rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          {conflictEntry && (
            <div className="rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 p-3.5 space-y-2.5">
              <div className="flex items-start gap-2.5 text-amber-900 dark:text-amber-200">
                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                <div className="text-xs leading-relaxed">
                  <div className="font-bold">Phát hiện xung đột đồng bộ đa thiết bị</div>
                  <p className="mt-0.5">
                    Lịch <strong>"{conflictEntry.title}"</strong> ({conflictEntry.startTime}–{conflictEntry.endTime}
                    {conflictEntry.room ? `, phòng ${conflictEntry.room}` : ''}) vừa được chỉnh sửa trên một thiết bị khác. Hãy chọn giữ bản mới nhất hoặc ghi đè bằng bản hiện tại.
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => hydrateFromEntry(conflictEntry)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-white dark:bg-slate-900 border border-amber-300 dark:border-amber-700 px-3 py-1.5 text-xs font-semibold text-amber-900 dark:text-amber-200 hover:bg-amber-100/60"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  Tải lại bản mới nhất
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void submitEntry(true)}
                  className="rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-700"
                >
                  Ghi đè bằng bản của tôi
                </button>
              </div>
            </div>
          )}

          {/* Title + Important */}
          <div className="flex flex-col sm:flex-row gap-3">
            <div className="flex-1">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Tên môn học / Nội dung *
              </label>
              <input
                type="text"
                required
                maxLength={120}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder={isTeacher ? 'VD: Toán học, Họp tổ chuyên môn...' : 'VD: Toán đại số, Kiểm tra Vật lý...'}
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm text-slate-900 dark:text-white focus:border-sky-500 focus:outline-none"
              />
            </div>
            <div className="sm:w-44">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Đánh dấu
              </label>
              <button
                type="button"
                onClick={() => setIsImportant(!isImportant)}
                className={`w-full inline-flex items-center justify-center gap-2 rounded-xl border px-3 py-2.5 text-sm font-medium transition-colors ${
                  isImportant
                    ? 'border-amber-400 bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300'
                    : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                }`}
              >
                <Star className={`w-4 h-4 ${isImportant ? 'fill-amber-500 text-amber-500' : ''}`} />
                <span>Quan trọng</span>
              </button>
            </div>
          </div>

          {/* Category + Fixed/Adhoc */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Phân loại lịch
              </label>
              <select
                value={entryCategory}
                onChange={(e) => {
                  const cat = e.target.value as EntryCategory;
                  setEntryCategory(cat);
                  setColor(ENTRY_CATEGORY_META[cat].defaultColor);
                  if (['exam', 'meeting', 'substitute', 'makeup', 'holiday'].includes(cat)) {
                    setScheduleKind('adhoc');
                  }
                }}
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2.5 text-sm text-slate-900 dark:text-white focus:border-sky-500 focus:outline-none"
              >
                {availableCategories.map((cat) => (
                  <option key={cat} value={cat}>
                    {ENTRY_CATEGORY_META[cat].label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Tính chất lịch
              </label>
              <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800">
                <button
                  type="button"
                  onClick={() => setScheduleKind('fixed')}
                  className={`py-1.5 text-xs font-semibold rounded-lg transition-colors ${
                    scheduleKind === 'fixed'
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  Lịch cố định
                </button>
                <button
                  type="button"
                  onClick={() => setScheduleKind('adhoc')}
                  className={`py-1.5 text-xs font-semibold rounded-lg transition-colors ${
                    scheduleKind === 'adhoc'
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  Lịch phát sinh
                </button>
              </div>
            </div>
          </div>

          {/* Recurrence + Day / Specific Date */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Chu kỳ lặp
              </label>
              <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800">
                <button
                  type="button"
                  onClick={() => setIsRecurring(true)}
                  className={`py-1.5 text-xs font-semibold rounded-lg transition-colors ${
                    isRecurring
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  Lặp hàng tuần
                </button>
                <button
                  type="button"
                  onClick={() => setIsRecurring(false)}
                  className={`py-1.5 text-xs font-semibold rounded-lg transition-colors ${
                    !isRecurring
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  Theo ngày cụ thể
                </button>
              </div>
            </div>

            {isRecurring ? (
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Thứ trong tuần
                </label>
                <select
                  value={dayOfWeek}
                  onChange={(e) => setDayOfWeek(Number(e.target.value))}
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2.5 text-sm text-slate-900 dark:text-white focus:border-sky-500 focus:outline-none"
                >
                  {DAY_OPTIONS.map((d) => (
                    <option key={d.value} value={d.value}>
                      {d.full}
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Ngày cụ thể
                </label>
                <input
                  type="date"
                  required
                  value={specificDate}
                  onChange={(e) => handleDateChange(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2.5 text-sm text-slate-900 dark:text-white focus:border-sky-500 focus:outline-none"
                />
              </div>
            )}
          </div>

          {/* Weekly Repeat Info / Forward-Propagation Scope Selector */}
          {isRecurring && !initialEntry && (
            <div className="rounded-xl border border-sky-200 dark:border-sky-900/70 bg-sky-50/70 dark:bg-sky-950/30 px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-sky-900 dark:text-sky-200">
              <div className="flex items-start gap-2">
                <Repeat className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0 mt-0.5" />
                <span>
                  Lịch sẽ tự động lặp lại và nhắc nhở hàng tuần nếu không có thay đổi.
                  {effectiveFrom && (
                    <>
                      {' '}
                      Bắt đầu từ <strong>{formatVietnameseDate(parseDateKey(effectiveFrom))}</strong>.
                    </>
                  )}
                </span>
              </div>
              {effectiveFrom && (
                <button
                  type="button"
                  onClick={() => setEffectiveFrom('')}
                  className="text-[11px] font-semibold text-sky-700 dark:text-sky-300 underline whitespace-nowrap self-start sm:self-center"
                >
                  Áp dụng mọi tuần
                </button>
              )}
            </div>
          )}

          {initialEntry?.isRecurring && isRecurring && (
            <div className="rounded-xl border border-sky-200 dark:border-sky-900/70 bg-sky-50/60 dark:bg-sky-950/25 p-3.5 space-y-2.5">
              <div className="flex items-center gap-2 text-xs font-bold text-sky-900 dark:text-sky-200">
                <Repeat className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" />
                <span>Phạm vi áp dụng khi thay đổi lịch lặp hàng tuần</span>
              </div>
              <div className="grid grid-cols-1 gap-2">
                {(
                  [
                    {
                      id: 'this_and_following' as const,
                      title: 'Tuần này và tất cả các tuần tiếp theo (Mặc định)',
                      desc: `Áp dụng từ tuần ${resolvedWeekMondayLabel} trở đi. Các tuần sau tự động thay đổi theo và giữ nguyên lịch sử tuần trước.`,
                    },
                    {
                      id: 'all_weeks' as const,
                      title: 'Tất cả các tuần (cả tuần trước và tuần sau)',
                      desc: 'Cập nhật đồng bộ toàn bộ chuỗi lịch lặp này.',
                    },
                    {
                      id: 'only_this_date' as const,
                      title: `Chỉ thay đổi riêng ngày ${resolvedContextDateLabel}`,
                      desc: 'Chỉ áp dụng cho duy nhất buổi này, các tuần tiếp theo vẫn giữ nguyên lịch cũ.',
                    },
                  ] as const
                ).map((opt) => (
                  <label
                    key={opt.id}
                    className={`flex items-start gap-2.5 rounded-lg border px-3 py-2 cursor-pointer transition-colors ${
                      editScope === opt.id
                        ? 'border-sky-500 bg-white dark:bg-slate-900'
                        : 'border-transparent hover:bg-white/70 dark:hover:bg-slate-900/50'
                    }`}
                  >
                    <input
                      type="radio"
                      name="recurring-edit-scope"
                      checked={editScope === opt.id}
                      onChange={() => setEditScope(opt.id)}
                      className="mt-0.5 accent-sky-600"
                    />
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-slate-900 dark:text-white">
                        {opt.title}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
                        {opt.desc}
                      </div>
                    </div>
                  </label>
                ))}
              </div>
            </div>
          )}

          {/* Period + Session + Time Range */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Tiết
              </label>
              <select
                value={period}
                onChange={(e) => handlePeriodChange(Number(e.target.value))}
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2.5 text-sm text-slate-900 dark:text-white focus:border-sky-500 focus:outline-none"
              >
                <option value={0}>Không chia tiết</option>
                {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map((p) => (
                  <option key={p} value={p}>
                    Tiết {p}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Buổi
              </label>
              <select
                value={session}
                onChange={(e) => setSession(e.target.value as SessionType)}
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2.5 text-sm text-slate-900 dark:text-white focus:border-sky-500 focus:outline-none"
              >
                {(Object.keys(SESSION_LABELS) as SessionType[]).map((s) => (
                  <option key={s} value={s}>
                    {SESSION_LABELS[s]}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Bắt đầu
              </label>
              <input
                type="time"
                required
                value={startTime}
                onChange={(e) => handleStartTimeChange(e.target.value)}
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2.5 text-sm font-mono-num text-slate-900 dark:text-white focus:border-sky-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Kết thúc
              </label>
              <input
                type="time"
                required
                value={endTime}
                onChange={(e) => setEndTime(e.target.value)}
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2.5 text-sm font-mono-num text-slate-900 dark:text-white focus:border-sky-500 focus:outline-none"
              />
            </div>
          </div>

          {/* Role-specific fields */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {isTeacher ? (
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Lớp giảng dạy
                </label>
                <input
                  type="text"
                  maxLength={80}
                  value={className}
                  onChange={(e) => setClassName(e.target.value)}
                  placeholder="VD: 8A, 12A1"
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm text-slate-900 dark:text-white focus:border-sky-500 focus:outline-none"
                />
              </div>
            ) : (
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Giáo viên
                </label>
                <input
                  type="text"
                  maxLength={80}
                  value={teacherName}
                  onChange={(e) => setTeacherName(e.target.value)}
                  placeholder="VD: Cô Lan, Thầy Hùng"
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm text-slate-900 dark:text-white focus:border-sky-500 focus:outline-none"
                />
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Phòng học
              </label>
              <input
                type="text"
                maxLength={60}
                value={room}
                onChange={(e) => setRoom(e.target.value)}
                placeholder="VD: 203, Lab Lý"
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm text-slate-900 dark:text-white focus:border-sky-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Địa điểm / Link học trực tuyến
              </label>
              <input
                type="text"
                maxLength={150}
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                placeholder="VD: Tòa B hoặc Meet/Zoom"
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm text-slate-900 dark:text-white focus:border-sky-500 focus:outline-none"
              />
            </div>
          </div>

          {/* Homework (Students) */}
          {!isTeacher && (
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Bài tập cần chuẩn bị
              </label>
              <input
                type="text"
                maxLength={500}
                value={homework}
                onChange={(e) => setHomework(e.target.value)}
                placeholder="VD: Làm bài 1-4 trang 52, mang máy tính..."
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm text-slate-900 dark:text-white focus:border-sky-500 focus:outline-none"
              />
            </div>
          )}

          {/* Notes */}
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Ghi chú
            </label>
            <textarea
              rows={2}
              maxLength={1000}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Nội dung giáo án, lưu ý thay đổi hoặc dụng cụ cần mang..."
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2 text-sm text-slate-900 dark:text-white focus:border-sky-500 focus:outline-none"
            />
          </div>

          {/* Color + Status */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-center">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Màu hiển thị
              </label>
              <div className="flex flex-wrap gap-2">
                {SUBJECT_COLORS.map((c) => (
                  <button
                    key={c.hex}
                    type="button"
                    title={c.name}
                    onClick={() => setColor(c.hex)}
                    style={{ backgroundColor: c.hex }}
                    className={`w-7 h-7 rounded-full transition-transform ${
                      color === c.hex
                        ? 'ring-2 ring-offset-2 ring-slate-900 dark:ring-white dark:ring-offset-slate-900 scale-110'
                        : 'opacity-80 hover:opacity-100'
                    }`}
                  />
                ))}
              </div>
            </div>

            {initialEntry && (
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  Trạng thái lịch
                </label>
                <select
                  value={status}
                  onChange={(e) => setStatus(e.target.value as EntryStatus)}
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white focus:border-sky-500 focus:outline-none"
                >
                  {(Object.keys(STATUS_LABELS) as EntryStatus[]).map((st) => (
                    <option key={st} value={st}>
                      {STATUS_LABELS[st]}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          {errorMsg && (
            <div className="rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 p-3 text-xs text-red-700 dark:text-red-300">
              {errorMsg}
            </div>
          )}

          {showDeleteOptions && initialEntry?.isRecurring && (
            <div className="rounded-xl border border-red-200 dark:border-red-900 bg-red-50/70 dark:bg-red-950/30 p-3.5 space-y-2.5">
              <div className="text-xs font-bold text-red-800 dark:text-red-200">
                Chọn phạm vi xóa lịch lặp hàng tuần
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleDeleteWithScope('this_and_following')}
                  className="rounded-lg bg-red-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-60"
                >
                  Xóa từ tuần {resolvedWeekMondayLabel} trở đi
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleDeleteWithScope('only_this_date')}
                  className="rounded-lg border border-red-300 dark:border-red-800 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-semibold text-red-700 dark:text-red-300 hover:bg-red-50"
                >
                  Chỉ xóa ngày {resolvedContextDateLabel}
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleDeleteWithScope('all_weeks')}
                  className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100"
                >
                  Xóa tất cả các tuần
                </button>
                <button
                  type="button"
                  onClick={() => setShowDeleteOptions(false)}
                  className="rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-500 hover:text-slate-800"
                >
                  Đóng
                </button>
              </div>
            </div>
          )}

          <div className="flex items-center justify-between gap-3 pt-3 border-t border-slate-200 dark:border-slate-800">
            {initialEntry ? (
              <button
                type="button"
                disabled={saving}
                onClick={() => {
                  if (initialEntry.isRecurring) {
                    setShowDeleteOptions((v) => !v);
                  } else {
                    void handleDeleteWithScope('all_weeks');
                  }
                }}
                className="inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2.5 text-sm font-medium text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40 transition-colors"
              >
                <Trash2 className="w-4 h-4" />
                Xóa
              </button>
            ) : (
              <div />
            )}

            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={onClose}
                className="rounded-xl border border-slate-200 dark:border-slate-700 px-4 py-2.5 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                Hủy
              </button>
              <button
                type="submit"
                disabled={saving}
                className="rounded-xl bg-sky-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-sky-700 disabled:opacity-60 transition-colors"
              >
                {saving ? 'Đang lưu...' : initialEntry ? 'Lưu thay đổi' : 'Thêm lịch'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
