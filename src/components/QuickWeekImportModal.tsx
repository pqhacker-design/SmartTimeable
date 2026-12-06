import React, { useState } from 'react';
import { Copy, Download, FileSpreadsheet, Plus, Trash2, Upload, X } from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import {
  DAY_OPTIONS,
  STANDARD_PERIOD_TIMES,
  SUBJECT_COLORS,
  type TimetableEntry,
} from '../types/timetable';
import { downloadExcelTemplate, parseExcelTimetableFile } from '../lib/exportUtils';
import { addDays, formatDateKey, getEntriesForDate, getStartOfWeek } from '../lib/dateUtils';

interface QuickRow {
  dayOfWeek: number;
  period: number;
  title: string;
  classOrTeacher: string;
  room: string;
}

interface Props {
  open: boolean;
  onClose: () => void;
}

export const QuickWeekImportModal: React.FC<Props> = ({ open, onClose }) => {
  const { profile, entries, createManyEntries, pushToast } = useApp();
  const isTeacher = profile?.role === 'teacher' || profile?.role === 'admin';

  const [tab, setTab] = useState<'batch' | 'excel' | 'copy'>('batch');
  const [rows, setRows] = useState<QuickRow[]>([
    { dayOfWeek: 1, period: 1, title: '', classOrTeacher: '', room: '' },
    { dayOfWeek: 1, period: 2, title: '', classOrTeacher: '', room: '' },
    { dayOfWeek: 2, period: 1, title: '', classOrTeacher: '', room: '' },
  ]);
  const [excelPreview, setExcelPreview] = useState<Array<Partial<TimetableEntry>>>([]);
  const [excelErrors, setExcelErrors] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  if (!open) return null;

  const updateRow = (idx: number, patch: Partial<QuickRow>) => {
    setRows((prev) => prev.map((r, i) => (i === idx ? { ...r, ...patch } : r)));
  };

  const handleSaveBatch = async () => {
    const filled = rows.filter((r) => r.title.trim().length > 0);
    if (filled.length === 0) {
      pushToast({ title: 'Chưa có dòng nào được nhập tên môn', variant: 'warning' });
      return;
    }
    setBusy(true);
    try {
      const payload: Array<Partial<TimetableEntry>> = filled.map((r, idx) => {
        const preset = STANDARD_PERIOD_TIMES[r.period] || STANDARD_PERIOD_TIMES[1];
        return {
          title: r.title.trim(),
          entryCategory: isTeacher ? 'teaching' : 'study',
          scheduleKind: 'fixed',
          isRecurring: true,
          dayOfWeek: r.dayOfWeek,
          specificDate: '',
          session: preset.session,
          period: r.period,
          startTime: preset.start,
          endTime: preset.end,
          className: isTeacher ? r.classOrTeacher.trim() : '',
          teacherName: !isTeacher ? r.classOrTeacher.trim() : '',
          room: r.room.trim(),
          location: '',
          color: SUBJECT_COLORS[idx % SUBJECT_COLORS.length].hex,
          note: '',
          homework: '',
          isImportant: false,
          status: 'active',
          weekKey: '',
        };
      });
      const res = await createManyEntries(payload);
      if (res.ok) {
        pushToast({ title: `Đã thêm ${res.created} tiết vào thời khóa biểu`, variant: 'success' });
        onClose();
      } else {
        pushToast({ title: res.error || 'Lỗi khi lưu hàng loạt', variant: 'error' });
      }
    } finally {
      setBusy(false);
    }
  };

  const handleExcelFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setBusy(true);
    try {
      const excelRole = profile?.role === 'parent' ? 'student' : (profile?.role || 'student');
      const { validEntries, errors } = await parseExcelTimetableFile(file, excelRole);
      setExcelPreview(validEntries);
      setExcelErrors(errors);
    } finally {
      setBusy(false);
      e.target.value = '';
    }
  };

  const handleConfirmExcelImport = async () => {
    if (excelPreview.length === 0) return;
    setBusy(true);
    try {
      const res = await createManyEntries(excelPreview);
      if (res.ok) {
        pushToast({ title: `Đã nhập ${res.created} lịch từ Excel`, variant: 'success' });
        onClose();
      }
    } finally {
      setBusy(false);
    }
  };

  const handleCopyPreviousWeek = async () => {
    const thisMonday = getStartOfWeek(new Date());
    const prevMonday = addDays(thisMonday, -7);
    const toCreate: Array<Partial<TimetableEntry>> = [];

    for (let i = 0; i < 7; i++) {
      const prevDay = addDays(prevMonday, i);
      const targetDay = addDays(thisMonday, i);
      const targetKey = formatDateKey(targetDay);
      const prevEntries = getEntriesForDate(entries, prevDay, false).filter((e) => !e.isRecurring);
      prevEntries.forEach((e) => {
        toCreate.push({
          ...e,
          isRecurring: false,
          specificDate: targetKey,
          status: 'active',
        });
      });
    }

    if (toCreate.length === 0) {
      pushToast({
        title: 'Tuần trước không có lịch phát sinh theo ngày cụ thể',
        body: 'Các lịch lặp hàng tuần tự động áp dụng cho tuần này mà không cần sao chép.',
        variant: 'info',
      });
      return;
    }

    setBusy(true);
    try {
      const res = await createManyEntries(toCreate);
      if (res.ok) {
        pushToast({ title: `Đã sao chép ${res.created} lịch sang tuần hiện tại`, variant: 'success' });
        onClose();
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/50 backdrop-blur-xs sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-3xl max-h-[90vh] overflow-y-auto rounded-t-3xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sticky top-0 z-10 flex items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-5 py-4">
          <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white">
            Nhập nhanh thời khóa biểu
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-5">
          <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800">
            <button
              type="button"
              onClick={() => setTab('batch')}
              className={`py-2 text-xs sm:text-sm font-semibold rounded-lg transition-colors ${
                tab === 'batch'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              Nhập cả tuần
            </button>
            <button
              type="button"
              onClick={() => setTab('excel')}
              className={`py-2 text-xs sm:text-sm font-semibold rounded-lg transition-colors ${
                tab === 'excel'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              Nhập từ Excel
            </button>
            <button
              type="button"
              onClick={() => setTab('copy')}
              className={`py-2 text-xs sm:text-sm font-semibold rounded-lg transition-colors ${
                tab === 'copy'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              Sao chép tuần trước
            </button>
          </div>

          {tab === 'batch' && (
            <div className="space-y-4">
              <p className="text-xs text-slate-600 dark:text-slate-400">
                Chọn thứ và tiết học — giờ bắt đầu, kết thúc và buổi (Sáng/Chiều/Tối) sẽ tự động điền chuẩn xác.
              </p>

              <div className="space-y-2.5">
                {rows.map((row, idx) => (
                  <div
                    key={idx}
                    className="grid grid-cols-12 gap-2 items-center rounded-xl border border-slate-200 dark:border-slate-800 p-2.5"
                  >
                    <select
                      value={row.dayOfWeek}
                      onChange={(e) => updateRow(idx, { dayOfWeek: Number(e.target.value) })}
                      className="col-span-4 sm:col-span-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-2 text-xs"
                    >
                      {DAY_OPTIONS.map((d) => (
                        <option key={d.value} value={d.value}>
                          {d.label}
                        </option>
                      ))}
                    </select>

                    <select
                      value={row.period}
                      onChange={(e) => updateRow(idx, { period: Number(e.target.value) })}
                      className="col-span-4 sm:col-span-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-2 text-xs"
                    >
                      {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map((p) => (
                        <option key={p} value={p}>
                          Tiết {p}
                        </option>
                      ))}
                    </select>

                    <input
                      type="text"
                      placeholder="Tên môn học *"
                      value={row.title}
                      onChange={(e) => updateRow(idx, { title: e.target.value })}
                      className="col-span-12 sm:col-span-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2 text-xs"
                    />

                    <input
                      type="text"
                      placeholder={isTeacher ? 'Lớp (8A)' : 'Giáo viên'}
                      value={row.classOrTeacher}
                      onChange={(e) => updateRow(idx, { classOrTeacher: e.target.value })}
                      className="col-span-6 sm:col-span-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2 text-xs"
                    />

                    <input
                      type="text"
                      placeholder="Phòng"
                      value={row.room}
                      onChange={(e) => updateRow(idx, { room: e.target.value })}
                      className="col-span-4 sm:col-span-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2 text-xs"
                    />

                    <button
                      type="button"
                      onClick={() => setRows((prev) => prev.filter((_, i) => i !== idx))}
                      aria-label="Xóa dòng"
                      className="col-span-2 sm:col-span-1 flex justify-center p-2 text-slate-400 hover:text-red-500"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>

              <div className="flex items-center justify-between gap-3 pt-2">
                <button
                  type="button"
                  onClick={() =>
                    setRows((prev) => [
                      ...prev,
                      {
                        dayOfWeek: prev[prev.length - 1]?.dayOfWeek || 1,
                        period: Math.min(12, (prev[prev.length - 1]?.period || 0) + 1),
                        title: '',
                        classOrTeacher: '',
                        room: '',
                      },
                    ])
                  }
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  <Plus className="w-4 h-4" />
                  Thêm dòng
                </button>

                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleSaveBatch()}
                  className="rounded-xl bg-sky-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-sky-700 disabled:opacity-60"
                >
                  {busy ? 'Đang lưu...' : 'Lưu toàn bộ thời khóa biểu'}
                </button>
              </div>
            </div>
          )}

          {tab === 'excel' && (
            <div className="space-y-4">
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/40 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-1">
                  <div className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                    <FileSpreadsheet className="w-4 h-4 text-teal-600" />
                    Bước 1: Tải tệp Excel mẫu chuẩn
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-400">
                    Điền danh sách tiết học / tiết dạy theo các cột quy định rồi tải lên ở bước 2.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    downloadExcelTemplate(
                      profile?.role === 'parent' ? 'student' : (profile?.role || 'student')
                    )
                  }
                  className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-4 py-2 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
                >
                  <Download className="w-4 h-4" />
                  Tải tệp mẫu (.xlsx)
                </button>
              </div>

              <label className="flex flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-slate-300 dark:border-slate-700 p-8 cursor-pointer hover:border-sky-500 transition-colors">
                <Upload className="w-6 h-6 text-sky-600" />
                <span className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                  Bước 2: Chọn tệp Excel (.xlsx, .xls) để nhập
                </span>
                <span className="text-xs text-slate-500">Hỗ trợ tối đa 150 dòng mỗi lần nhập</span>
                <input
                  type="file"
                  accept=".xlsx,.xls"
                  onChange={(e) => void handleExcelFile(e)}
                  className="hidden"
                />
              </label>

              {excelErrors.length > 0 && (
                <div className="rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 p-3.5 text-xs text-amber-900 dark:text-amber-200 space-y-1">
                  <p className="font-semibold">Một số dòng cần kiểm tra ({excelErrors.length}):</p>
                  {excelErrors.slice(0, 5).map((err, i) => (
                    <p key={i}>• {err}</p>
                  ))}
                </div>
              )}

              {excelPreview.length > 0 && (
                <div className="space-y-3">
                  <div className="text-sm font-semibold text-teal-700 dark:text-teal-300">
                    Sẵn sàng nhập {excelPreview.length} mục lịch hợp lệ
                  </div>
                  <div className="max-h-48 overflow-y-auto rounded-xl border border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                    {excelPreview.map((item, i) => (
                      <div key={i} className="px-3.5 py-2 flex items-center justify-between gap-2">
                        <span className="font-medium text-slate-900 dark:text-white truncate">
                          {item.title}
                        </span>
                        <span className="text-slate-500 font-mono-num shrink-0">
                          {DAY_OPTIONS.find((d) => d.value === item.dayOfWeek)?.label} · {item.startTime}–{item.endTime}
                        </span>
                      </div>
                    ))}
                  </div>
                  <div className="flex justify-end">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleConfirmExcelImport()}
                      className="rounded-xl bg-sky-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-sky-700 disabled:opacity-60"
                    >
                      {busy ? 'Đang nhập...' : `Xác nhận nhập ${excelPreview.length} lịch`}
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {tab === 'copy' && (
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-4">
              <div className="flex items-start gap-3">
                <Copy className="w-5 h-5 text-sky-600 shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                    Sao chép lịch phát sinh từ tuần trước sang tuần này
                  </h3>
                  <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                    Tất cả các lịch cố định (lặp hàng tuần) đã tự động xuất hiện mỗi tuần. Chức năng này giúp sao chép nhanh các lịch theo ngày cụ thể của tuần trước sang đúng thứ tương ứng của tuần hiện tại.
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleCopyPreviousWeek()}
                className="inline-flex items-center gap-2 rounded-xl bg-sky-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-sky-700 disabled:opacity-60"
              >
                <Copy className="w-4 h-4" />
                {busy ? 'Đang sao chép...' : 'Sao chép sang tuần này'}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
