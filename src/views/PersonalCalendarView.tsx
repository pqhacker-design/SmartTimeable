import React, { useMemo, useState } from 'react';
import { CalendarDays, NotebookPen, Plus, Save, Star } from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import {
  DAY_OPTIONS,
  ENTRY_CATEGORY_META,
  STATUS_LABELS,
  type EntryCategory,
  type TimetableEntry,
} from '../types/timetable';
import { formatDateKey, formatVietnameseDate, parseDateKey } from '../lib/dateUtils';

interface PersonalCalendarViewProps {
  onAddEntry: (defaults?: {
    dayOfWeek?: number;
    dateKey?: string;
    period?: number;
    defaultAdhoc?: boolean;
  }) => void;
  onEditEntry: (entry: TimetableEntry, contextDateKey?: string) => void;
}

export const PersonalCalendarView: React.FC<PersonalCalendarViewProps> = ({
  onAddEntry,
  onEditEntry,
}) => {
  const { profile, entries, dailyNotes, saveDailyNote, pushToast } = useApp();
  const isTeacher = profile?.role === 'teacher' || profile?.role === 'admin';

  const [selectedCategory, setSelectedCategory] = useState<'all' | EntryCategory>('all');
  const [selectedNoteDate, setSelectedNoteDate] = useState(() => formatDateKey(new Date()));
  const [noteContent, setNoteContent] = useState(
    () => dailyNotes[formatDateKey(new Date())]?.content || ''
  );
  const [saving, setSaving] = useState(false);

  const personalCategories: EntryCategory[] = isTeacher
    ? ['meeting', 'substitute', 'makeup', 'holiday', 'work', 'exam', 'extra_class']
    : ['exam', 'extra_class', 'online_class', 'review', 'extracurricular', 'holiday', 'work'];

  const personalEntries = useMemo(() => {
    return entries
      .filter((e) => {
        if (selectedCategory !== 'all') return e.entryCategory === selectedCategory;
        return e.scheduleKind === 'adhoc' || personalCategories.includes(e.entryCategory);
      })
      .sort((a, b) => {
        if (a.specificDate && b.specificDate) return a.specificDate.localeCompare(b.specificDate);
        return a.dayOfWeek - b.dayOfWeek;
      });
  }, [entries, selectedCategory, personalCategories]);

  const handleDateSelect = (newDate: string) => {
    setSelectedNoteDate(newDate);
    setNoteContent(dailyNotes[newDate]?.content || '');
  };

  const handleSaveNote = async () => {
    setSaving(true);
    try {
      await saveDailyNote(selectedNoteDate, noteContent);
      pushToast({
        title: `Đã lưu ghi chú ngày ${formatVietnameseDate(parseDateKey(selectedNoteDate))}`,
        variant: 'success',
      });
    } finally {
      setSaving(false);
    }
  };

  const savedNoteDates = useMemo(
    () =>
      Object.values(dailyNotes)
        .filter((n) => n.content.trim().length > 0)
        .sort((a, b) => b.date.localeCompare(a.date)),
    [dailyNotes]
  );

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      {/* Left 8 cols: Special / Ad-hoc Events */}
      <section className="lg:col-span-8 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-lg sm:text-xl font-bold text-slate-900 dark:text-white">
              {isTeacher ? 'Lịch công tác & Lịch phát sinh' : 'Lịch kiểm tra, học thêm & Cá nhân'}
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {isTeacher
                ? 'Quản lý lịch họp tổ, dạy thay, dạy bù, nghỉ lễ và công việc chuyên môn.'
                : 'Quản lý lịch thi, kiểm tra, học thêm, học trực tuyến, ôn tập và ngoại khóa.'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => onAddEntry({ dateKey: formatDateKey(new Date()), defaultAdhoc: true })}
            className="inline-flex items-center gap-1.5 rounded-xl bg-sky-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-sky-700 whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            Thêm lịch phát sinh
          </button>
        </div>

        {/* Category Filter Tabs */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
          <button
            type="button"
            onClick={() => setSelectedCategory('all')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
              selectedCategory === 'all'
                ? 'bg-sky-600 text-white'
                : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300'
            }`}
          >
            Tất cả ({personalEntries.length})
          </button>
          {personalCategories.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setSelectedCategory(cat)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                selectedCategory === cat
                  ? 'bg-sky-600 text-white'
                  : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300'
              }`}
            >
              {ENTRY_CATEGORY_META[cat].label}
            </button>
          ))}
        </div>

        {personalEntries.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-10 text-center space-y-2.5">
            <CalendarDays className="w-8 h-8 mx-auto text-slate-400" />
            <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">
              Chưa có lịch phát sinh hoặc sự kiện cá nhân nào
            </p>
            <p className="text-xs text-slate-500">
              {isTeacher
                ? 'Thêm lịch họp tổ chuyên môn, dạy thay, dạy bù hoặc lịch nghỉ lễ để nhận nhắc nhở kịp thời.'
                : 'Thêm lịch kiểm tra, lịch học thêm, ôn tập hoặc lịch ngoại khóa của bạn.'}
            </p>
          </div>
        ) : (
          <div className="space-y-2.5">
            {personalEntries.map((entry) => (
              <button
                key={entry.id}
                type="button"
                onClick={() => onEditEntry(entry)}
                className="w-full text-left rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 hover:border-sky-400 dark:hover:border-sky-700 transition-colors flex items-start gap-3.5"
              >
                <div
                  className="w-1.5 self-stretch rounded-full shrink-0"
                  style={{ backgroundColor: entry.color }}
                />
                <div className="flex-1 min-w-0 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className="text-sm font-bold text-slate-900 dark:text-white truncate">
                        {entry.title}
                      </span>
                      {entry.isImportant && (
                        <Star className="w-3.5 h-3.5 text-amber-500 fill-amber-500 shrink-0" />
                      )}
                    </div>
                    <span className="text-xs font-mono-num text-slate-600 dark:text-slate-300 shrink-0">
                      {entry.isRecurring
                        ? `Hàng tuần (${DAY_OPTIONS.find((d) => d.value === entry.dayOfWeek)?.label})`
                        : formatVietnameseDate(parseDateKey(entry.specificDate))}
                    </span>
                  </div>

                  <div className="text-xs text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-x-2">
                    <span>{ENTRY_CATEGORY_META[entry.entryCategory]?.label}</span>
                    <span>·</span>
                    <span className="font-mono-num">
                      {entry.startTime} – {entry.endTime}
                    </span>
                    {entry.room && (
                      <>
                        <span>·</span>
                        <span>Phòng {entry.room}</span>
                      </>
                    )}
                    {entry.location && (
                      <>
                        <span>·</span>
                        <span>{entry.location}</span>
                      </>
                    )}
                    {entry.status !== 'active' && (
                      <>
                        <span>·</span>
                        <span className="font-semibold text-amber-600">
                          {STATUS_LABELS[entry.status]}
                        </span>
                      </>
                    )}
                  </div>

                  {(entry.homework || entry.note) && (
                    <p className="text-xs text-slate-600 dark:text-slate-300">
                      {entry.homework ? `Bài tập: ${entry.homework}` : entry.note}
                    </p>
                  )}
                </div>
              </button>
            ))}
          </div>
        )}
      </section>

      {/* Right 4 cols: Daily Notes Manager */}
      <section className="lg:col-span-4 space-y-4">
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3.5">
          <div className="flex items-center gap-2">
            <NotebookPen className="w-5 h-5 text-teal-600" />
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              Ghi chú theo từng ngày
            </h2>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
              Chọn ngày
            </label>
            <input
              type="date"
              value={selectedNoteDate}
              onChange={(e) => handleDateSelect(e.target.value)}
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm font-mono-num text-slate-900 dark:text-white focus:border-sky-500 focus:outline-none"
            />
          </div>

          <textarea
            rows={6}
            maxLength={3000}
            value={noteContent}
            onChange={(e) => setNoteContent(e.target.value)}
            placeholder="Nhập ghi chú, kế hoạch ôn tập hoặc nhắc việc cho ngày này..."
            className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2.5 text-sm text-slate-900 dark:text-white focus:border-sky-500 focus:outline-none"
          />

          <button
            type="button"
            disabled={saving}
            onClick={() => void handleSaveNote()}
            className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-teal-600 py-2.5 text-sm font-semibold text-white hover:bg-teal-700 disabled:opacity-60 transition-colors"
          >
            <Save className="w-4 h-4" />
            {saving ? 'Đang lưu...' : 'Lưu ghi chú'}
          </button>
        </div>

        {savedNoteDates.length > 0 && (
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              Các ngày đã có ghi chú ({savedNoteDates.length})
            </h3>
            <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-64 overflow-y-auto">
              {savedNoteDates.map((n) => (
                <button
                  key={n.date}
                  type="button"
                  onClick={() => handleDateSelect(n.date)}
                  className="w-full text-left py-2.5 hover:text-sky-600 transition-colors"
                >
                  <div className="text-xs font-bold font-mono-num text-slate-800 dark:text-slate-100">
                    {formatVietnameseDate(parseDateKey(n.date))}
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-2 mt-0.5">
                    {n.content}
                  </p>
                </button>
              ))}
            </div>
          </div>
        )}
      </section>
    </div>
  );
};
