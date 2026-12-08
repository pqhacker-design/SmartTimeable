import React, { useEffect, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  Copy,
  Download,
  FileSpreadsheet,
  Image as ImageIcon,
  Loader2,
  Plus,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { auth } from '../lib/firebase';
import {
  DAY_OPTIONS,
  SESSION_LABELS,
  STANDARD_PERIOD_TIMES,
  SUBJECT_COLORS,
  type SessionType,
  type TimetableEntry,
} from '../types/timetable';
import {
  downloadExcelMatrixTemplate,
  downloadExcelTemplate,
  parseExcelTimetableFile,
} from '../lib/exportUtils';
import { addDays, formatDateKey, getEntriesForDate, getStartOfWeek } from '../lib/dateUtils';

interface QuickRow {
  dayOfWeek: number;
  period: number;
  title: string;
  classOrTeacher: string;
  room: string;
}

interface RecognizedSlot {
  title: string;
  dayOfWeek: number;
  session: SessionType;
  period: number;
  startTime: string;
  endTime: string;
  className: string;
  teacherName: string;
  room: string;
}

interface Props {
  open: boolean;
  onClose: () => void;
}

function getSubjectColor(title: string): string {
  const norm = title.trim().toLowerCase();
  if (!norm) return SUBJECT_COLORS[0].hex;
  let hash = 0;
  for (let i = 0; i < norm.length; i += 1) {
    hash = (hash * 31 + norm.charCodeAt(i)) >>> 0;
  }
  return SUBJECT_COLORS[hash % SUBJECT_COLORS.length].hex;
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
    reader.onerror = () => reject(new Error('Không thể đọc tệp ảnh.'));
    reader.readAsDataURL(file);
  });
}

export const QuickWeekImportModal: React.FC<Props> = ({ open, onClose }) => {
  const { profile, entries, createManyEntries, pushToast } = useApp();
  const isTeacher = profile?.role === 'teacher' || profile?.role === 'admin';
  const effectiveRole: 'teacher' | 'student' | 'admin' =
    profile?.role === 'parent' ? 'student' : profile?.role || 'student';

  const [tab, setTab] = useState<'scan' | 'excel' | 'batch' | 'copy'>('excel');
  const [rows, setRows] = useState<QuickRow[]>([
    { dayOfWeek: 1, period: 1, title: '', classOrTeacher: '', room: '' },
    { dayOfWeek: 1, period: 2, title: '', classOrTeacher: '', room: '' },
    { dayOfWeek: 2, period: 1, title: '', classOrTeacher: '', room: '' },
  ]);

  // Excel state
  const [excelPreview, setExcelPreview] = useState<Array<Partial<TimetableEntry>>>([]);
  const [excelErrors, setExcelErrors] = useState<string[]>([]);
  const [excelFormatLabel, setExcelFormatLabel] = useState<'matrix' | 'list' | null>(null);

  // AI Image Scan state
  const [scanImageUrl, setScanImageUrl] = useState<string>('');
  const [scanBusy, setScanBusy] = useState(false);
  const [scanError, setScanError] = useState('');
  const [scanSlots, setScanSlots] = useState<RecognizedSlot[]>([]);

  const [busy, setBusy] = useState(false);

  const analyzeImageFile = async (file: File) => {
    const allowed = ['image/png', 'image/jpeg', 'image/webp'];
    const mimeType = file.type.toLowerCase();
    if (!allowed.includes(mimeType)) {
      setScanError('Chỉ hỗ trợ ảnh định dạng PNG, JPG/JPEG hoặc WEBP.');
      return;
    }
    if (file.size > 8 * 1024 * 1024) {
      setScanError('Ảnh vượt quá 8MB. Vui lòng chụp hoặc nén ảnh nhỏ hơn.');
      return;
    }

    setScanError('');
    setScanSlots([]);
    setScanBusy(true);

    try {
      const dataUrl = await readFileAsDataUrl(file);
      setScanImageUrl(dataUrl);

      const currentUser = auth.currentUser;
      if (!currentUser) {
        setScanError('Vui lòng đăng nhập lại để sử dụng tính năng nhận dạng ảnh.');
        return;
      }
      const idToken = await currentUser.getIdToken();
      const base64Only = dataUrl.includes(',') ? dataUrl.split(',')[1] : dataUrl;

      const res = await fetch('/api/ai/parse-timetable-image', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          imageBase64: base64Only,
          mimeType,
          role: effectiveRole,
        }),
      });

      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        entries?: RecognizedSlot[];
        error?: string;
      };

      if (!res.ok || !data.ok) {
        setScanError(data.error || 'Không thể nhận dạng ảnh thời khóa biểu.');
        return;
      }

      const found = Array.isArray(data.entries) ? data.entries : [];
      if (found.length === 0) {
        setScanError(
          'Không nhận dạng được tiết học nào trong ảnh. Hãy chụp rõ nét toàn bộ bảng gồm cột Buổi, Tiết và Thứ 2–Thứ 7.'
        );
        return;
      }
      setScanSlots(found);
      pushToast({
        title: `Đã nhận dạng ${found.length} tiết từ ảnh`,
        body: 'Kiểm tra nhanh danh sách bên dưới rồi nhấn Xác nhận thêm vào lịch.',
        variant: 'success',
      });
    } catch {
      setScanError('Lỗi kết nối tới máy chủ nhận dạng ảnh. Vui lòng thử lại.');
    } finally {
      setScanBusy(false);
    }
  };

  // Support direct Ctrl+V screenshot paste when the modal is open on the Scan tab
  useEffect(() => {
    if (!open || tab !== 'scan') return;
    const handlePaste = (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      for (let i = 0; i < items.length; i += 1) {
        const item = items[i];
        if (item.type.startsWith('image/')) {
          const pastedFile = item.getAsFile();
          if (pastedFile) {
            e.preventDefault();
            void analyzeImageFile(pastedFile);
            break;
          }
        }
      }
    };
    window.addEventListener('paste', handlePaste);
    return () => window.removeEventListener('paste', handlePaste);
  }, [open, tab, effectiveRole]);

  if (!open) return null;

  const updateRow = (idx: number, patch: Partial<QuickRow>) => {
    setRows((prev) => prev.map((r, i) => (i === idx ? { ...r, ...patch } : r)));
  };

  const updateScanSlot = (idx: number, patch: Partial<RecognizedSlot>) => {
    setScanSlots((prev) =>
      prev.map((slot, i) => {
        if (i !== idx) return slot;
        const next = { ...slot, ...patch };
        if (patch.period !== undefined) {
          const preset = STANDARD_PERIOD_TIMES[patch.period];
          if (preset) {
            next.session = preset.session;
            next.startTime = preset.start;
            next.endTime = preset.end;
          }
        }
        return next;
      })
    );
  };

  const handleConfirmScanImport = async () => {
    const filled = scanSlots.filter((s) => s.title.trim().length > 0);
    if (filled.length === 0) return;
    setBusy(true);
    try {
      const payload: Array<Partial<TimetableEntry>> = filled.map((s) => ({
        title: s.title.trim(),
        entryCategory: isTeacher ? 'teaching' : 'study',
        scheduleKind: 'fixed',
        isRecurring: true,
        dayOfWeek: s.dayOfWeek,
        specificDate: '',
        session: s.session,
        period: s.period,
        startTime: s.startTime,
        endTime: s.endTime,
        className: s.className.trim(),
        teacherName: s.teacherName.trim(),
        room: s.room.trim(),
        location: '',
        color: getSubjectColor(s.title),
        note: '',
        homework: '',
        isImportant: false,
        status: 'active',
        weekKey: '',
      }));
      const res = await createManyEntries(payload);
      if (res.ok) {
        pushToast({
          title: `Đã thêm ${res.created} tiết từ ảnh vào thời khóa biểu`,
          body: 'Tất cả các tiết đã được cài lặp và tự động nhắc hàng tuần.',
          variant: 'success',
        });
        setScanSlots([]);
        setScanImageUrl('');
        onClose();
      } else {
        pushToast({ title: res.error || 'Lỗi khi lưu lịch từ ảnh', variant: 'error' });
      }
    } finally {
      setBusy(false);
    }
  };

  const handleSaveBatch = async () => {
    const filled = rows.filter((r) => r.title.trim().length > 0);
    if (filled.length === 0) {
      pushToast({ title: 'Chưa có dòng nào được nhập tên môn', variant: 'warning' });
      return;
    }
    setBusy(true);
    try {
      const payload: Array<Partial<TimetableEntry>> = filled.map((r) => {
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
          color: getSubjectColor(r.title),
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
      const { validEntries, errors, detectedFormat } = await parseExcelTimetableFile(
        file,
        effectiveRole
      );
      setExcelPreview(validEntries);
      setExcelErrors(errors);
      setExcelFormatLabel(detectedFormat);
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
        pushToast({
          title: `Đã nhập ${res.created} lịch từ Excel`,
          body: 'Lịch cố định sẽ tự động lặp lại và nhắc nhở hàng tuần.',
          variant: 'success',
        });
        setExcelPreview([]);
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
        className="w-full sm:max-w-4xl max-h-[92vh] overflow-y-auto rounded-t-3xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sticky top-0 z-10 flex items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-5 py-4">
          <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white">
            Nhập nhanh thời khóa biểu (Excel & Quét ảnh)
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

        <div className="p-5 space-y-5">
          {/* 4-Tab Mode Selector */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800">
            <button
              type="button"
              onClick={() => setTab('excel')}
              className={`py-2 px-2 text-xs sm:text-sm font-semibold rounded-lg transition-colors flex items-center justify-center gap-1.5 ${
                tab === 'excel'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              <FileSpreadsheet className="w-4 h-4 text-teal-600 shrink-0" />
              <span>Nhập từ Excel</span>
            </button>
            <button
              type="button"
              onClick={() => setTab('scan')}
              className={`py-2 px-2 text-xs sm:text-sm font-semibold rounded-lg transition-colors flex items-center justify-center gap-1.5 ${
                tab === 'scan'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              <Camera className="w-4 h-4 text-sky-600 shrink-0" />
              <span>Quét ảnh TKB</span>
            </button>
            <button
              type="button"
              onClick={() => setTab('batch')}
              className={`py-2 px-2 text-xs sm:text-sm font-semibold rounded-lg transition-colors ${
                tab === 'batch'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              Nhập tay cả tuần
            </button>
            <button
              type="button"
              onClick={() => setTab('copy')}
              className={`py-2 px-2 text-xs sm:text-sm font-semibold rounded-lg transition-colors ${
                tab === 'copy'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              Chép tuần trước
            </button>
          </div>

          {/* TAB 1: EXCEL MATRIX & LIST IMPORT */}
          {tab === 'excel' && (
            <div className="space-y-4">
              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/40 p-4 space-y-3.5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="space-y-1">
                    <div className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                      <FileSpreadsheet className="w-4 h-4 text-teal-600" />
                      Bước 1: Tải mẫu Excel bảng thời khóa biểu chuẩn (Buổi S/C – Tiết 1–5 – Thứ 2 đến Thứ 7)
                    </div>
                    <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                      {isTeacher
                        ? 'Điền theo dạng "Lớp-Môn" (VD: 7/3-Ngữ văn, 8/4-GDCD, 7/3-HĐTN (SHL)). Hệ thống tự tách tên lớp, môn học và gán giờ tiết chuẩn.'
                        : 'Điền tên môn học vào đúng ô Thứ và Tiết (có thể ghi thêm giáo viên hoặc phòng, VD: Toán - Cô Lan (P.203)).'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => downloadExcelMatrixTemplate(effectiveRole)}
                    className="inline-flex items-center justify-center gap-2 rounded-xl bg-teal-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-teal-700 shrink-0"
                  >
                    <Download className="w-4 h-4" />
                    Tải mẫu bảng tuần (.xlsx)
                  </button>
                </div>

                {/* Mini visual reference matching the Vietnamese S/C matrix format */}
                <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900">
                  <table className="w-full text-[11px] border-collapse text-center">
                    <thead>
                      <tr className="bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 font-bold">
                        <th className="border border-slate-200 dark:border-slate-700 px-2 py-1.5">Buổi</th>
                        <th className="border border-slate-200 dark:border-slate-700 px-2 py-1.5">Tiết</th>
                        <th className="border border-slate-200 dark:border-slate-700 px-2 py-1.5">Thứ 2</th>
                        <th className="border border-slate-200 dark:border-slate-700 px-2 py-1.5">Thứ 3</th>
                        <th className="border border-slate-200 dark:border-slate-700 px-2 py-1.5">Thứ 4</th>
                        <th className="border border-slate-200 dark:border-slate-700 px-2 py-1.5">Thứ 5</th>
                        <th className="border border-slate-200 dark:border-slate-700 px-2 py-1.5">Thứ 6</th>
                        <th className="border border-slate-200 dark:border-slate-700 px-2 py-1.5">Thứ 7</th>
                      </tr>
                    </thead>
                    <tbody className="text-slate-700 dark:text-slate-300">
                      <tr>
                        <td
                          rowSpan={2}
                          className="border border-slate-200 dark:border-slate-700 font-bold bg-slate-50/70 dark:bg-slate-800/40"
                        >
                          S
                        </td>
                        <td className="border border-slate-200 dark:border-slate-700 py-1 font-mono-num">1</td>
                        <td className="border border-slate-200 dark:border-slate-700 px-1.5 py-1">
                          {isTeacher ? '7/3-Chào cờ' : 'Chào cờ'}
                        </td>
                        <td className="border border-slate-200 dark:border-slate-700 px-1.5 py-1">
                          {isTeacher ? '7/3-Ngữ văn' : 'Toán học'}
                        </td>
                        <td className="border border-slate-200 dark:border-slate-700 px-1.5 py-1 text-slate-400">
                          {isTeacher ? '' : 'Ngữ văn'}
                        </td>
                        <td className="border border-slate-200 dark:border-slate-700 px-1.5 py-1">
                          {isTeacher ? '8/3-GDCD' : 'GDCD'}
                        </td>
                        <td className="border border-slate-200 dark:border-slate-700 px-1.5 py-1">
                          {isTeacher ? '7/4-Ngữ văn' : 'Tiếng Anh'}
                        </td>
                        <td className="border border-slate-200 dark:border-slate-700 px-1.5 py-1" />
                      </tr>
                      <tr>
                        <td className="border border-slate-200 dark:border-slate-700 py-1 font-mono-num">2</td>
                        <td className="border border-slate-200 dark:border-slate-700 px-1.5 py-1">
                          {isTeacher ? '7/3-Ngữ văn' : 'Ngữ văn'}
                        </td>
                        <td className="border border-slate-200 dark:border-slate-700 px-1.5 py-1">
                          {isTeacher ? '7/3-Ngữ văn' : 'Toán học'}
                        </td>
                        <td className="border border-slate-200 dark:border-slate-700 px-1.5 py-1" />
                        <td className="border border-slate-200 dark:border-slate-700 px-1.5 py-1" />
                        <td className="border border-slate-200 dark:border-slate-700 px-1.5 py-1">
                          {isTeacher ? '8/4-Ngữ văn' : 'Tiếng Anh'}
                        </td>
                        <td className="border border-slate-200 dark:border-slate-700 px-1.5 py-1" />
                      </tr>
                      <tr>
                        <td className="border border-slate-200 dark:border-slate-700 font-bold bg-slate-50/70 dark:bg-slate-800/40">
                          C
                        </td>
                        <td className="border border-slate-200 dark:border-slate-700 py-1 font-mono-num">1</td>
                        <td className="border border-slate-200 dark:border-slate-700 px-1.5 py-1" />
                        <td className="border border-slate-200 dark:border-slate-700 px-1.5 py-1" />
                        <td className="border border-slate-200 dark:border-slate-700 px-1.5 py-1" />
                        <td className="border border-slate-200 dark:border-slate-700 px-1.5 py-1">
                          {isTeacher ? '7/3-Ngữ văn' : 'Ngữ văn'}
                        </td>
                        <td className="border border-slate-200 dark:border-slate-700 px-1.5 py-1" />
                        <td className="border border-slate-200 dark:border-slate-700 px-1.5 py-1" />
                      </tr>
                    </tbody>
                  </table>
                </div>

                <div className="flex items-center justify-between text-[11px] text-slate-500">
                  <span>Hỗ trợ tự nhận diện cả mẫu bảng tuần lẫn mẫu danh sách chi tiết theo giờ.</span>
                  <button
                    type="button"
                    onClick={() => downloadExcelTemplate(effectiveRole)}
                    className="font-semibold text-sky-600 dark:text-sky-400 hover:underline whitespace-nowrap"
                  >
                    Tải mẫu danh sách chi tiết
                  </button>
                </div>
              </div>

              <label className="flex flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-slate-300 dark:border-slate-700 p-7 cursor-pointer hover:border-sky-500 transition-colors">
                <Upload className="w-6 h-6 text-sky-600" />
                <span className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                  Bước 2: Chọn tệp Excel (.xlsx, .xls) để nhập vào thời khóa biểu
                </span>
                <span className="text-xs text-slate-500">
                  Tự động nhận diện bảng Sáng (S) / Chiều (C) / Tối (T) và tách tên lớp + môn học
                </span>
                <input
                  type="file"
                  accept=".xlsx,.xls"
                  onChange={(e) => void handleExcelFile(e)}
                  className="hidden"
                />
              </label>

              {excelErrors.length > 0 && (
                <div className="rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 p-3.5 text-xs text-amber-900 dark:text-amber-200 space-y-1">
                  <p className="font-semibold">Một số ô cần kiểm tra ({excelErrors.length}):</p>
                  {excelErrors.slice(0, 5).map((err, i) => (
                    <p key={i}>• {err}</p>
                  ))}
                </div>
              )}

              {excelPreview.length > 0 && (
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="text-sm font-semibold text-teal-700 dark:text-teal-300 flex items-center gap-1.5">
                      <CheckCircle2 className="w-4 h-4" />
                      <span>
                        Sẵn sàng nhập {excelPreview.length} tiết (
                        {excelFormatLabel === 'matrix' ? 'Định dạng bảng tuần' : 'Định dạng danh sách'})
                      </span>
                    </div>
                  </div>
                  <div className="max-h-56 overflow-y-auto rounded-xl border border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                    {excelPreview.map((item, i) => (
                      <div key={i} className="px-3.5 py-2 flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className="w-2 h-2 rounded-full shrink-0"
                            style={{ backgroundColor: item.color || '#0284c7' }}
                          />
                          <span className="font-semibold text-slate-900 dark:text-white truncate">
                            {item.title}
                          </span>
                          {item.className && (
                            <span className="text-sky-700 dark:text-sky-400 font-medium shrink-0">
                              Lớp {item.className}
                            </span>
                          )}
                          {item.room && (
                            <span className="text-slate-500 shrink-0">P.{item.room}</span>
                          )}
                        </div>
                        <span className="text-slate-500 font-mono-num shrink-0">
                          {DAY_OPTIONS.find((d) => d.value === item.dayOfWeek)?.label} ·{' '}
                          {item.session ? SESSION_LABELS[item.session] : ''} · Tiết {item.period} ({item.startTime})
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
                      {busy ? 'Đang nhập...' : `Xác nhận nhập ${excelPreview.length} tiết vào lịch`}
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* TAB 2: AI SCREENSHOT / PHOTO RECOGNITION */}
          {tab === 'scan' && (
            <div className="space-y-4">
              <div className="rounded-2xl border border-sky-200 dark:border-sky-900/70 bg-sky-50/60 dark:bg-sky-950/30 p-4 flex items-start gap-3">
                <Sparkles className="w-5 h-5 text-sky-600 dark:text-sky-400 shrink-0 mt-0.5" />
                <div className="text-xs text-sky-950 dark:text-sky-100 space-y-1 leading-relaxed">
                  <div className="font-bold">
                    Chụp màn hình hoặc chụp ảnh bảng thời khóa biểu — Tự động nhận dạng & điền lịch
                  </div>
                  <p className="text-sky-800 dark:text-sky-200">
                    Hỗ trợ ảnh chụp màn hình Excel, ảnh bảng phân công chuyên môn (VD: cột Buổi S/C, Tiết 1–5, Thứ 2–Thứ 7, ô <span className="font-mono-num">7/3-Ngữ văn</span>) hoặc ảnh chụp thời khóa biểu giấy. Bạn có thể chọn tệp ảnh hoặc nhấn <strong>Ctrl+V</strong> để dán trực tiếp ảnh vừa chụp màn hình.
                  </p>
                </div>
              </div>

              <label className="flex flex-col items-center justify-center gap-2.5 rounded-2xl border-2 border-dashed border-slate-300 dark:border-slate-700 p-7 cursor-pointer hover:border-sky-500 transition-colors">
                {scanBusy ? (
                  <>
                    <Loader2 className="w-7 h-7 text-sky-600 animate-spin" />
                    <span className="text-sm font-semibold text-slate-900 dark:text-white">
                      Đang phân tích bảng thời khóa biểu trong ảnh...
                    </span>
                    <span className="text-xs text-slate-500">
                      Quá trình này thường mất khoảng 3–8 giây
                    </span>
                  </>
                ) : (
                  <>
                    <div className="w-11 h-11 rounded-2xl bg-sky-50 dark:bg-sky-950/60 flex items-center justify-center text-sky-600 dark:text-sky-400">
                      <ImageIcon className="w-6 h-6" />
                    </div>
                    <span className="text-sm font-semibold text-slate-900 dark:text-white text-center">
                      Chọn ảnh chụp màn hình / chụp camera hoặc nhấn Ctrl+V để dán ảnh
                    </span>
                    <span className="text-xs text-slate-500">
                      Định dạng PNG, JPG, WEBP · Tối đa 8MB
                    </span>
                  </>
                )}
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  disabled={scanBusy}
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void analyzeImageFile(f);
                    e.target.value = '';
                  }}
                  className="hidden"
                />
              </label>

              {scanImageUrl && (
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-2 bg-slate-50 dark:bg-slate-950">
                  <img
                    src={scanImageUrl}
                    alt="Ảnh thời khóa biểu đang nhận dạng"
                    className="max-h-52 mx-auto rounded-lg object-contain"
                  />
                </div>
              )}

              {scanError && (
                <div className="rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 p-3.5 text-xs text-red-700 dark:text-red-300">
                  {scanError}
                </div>
              )}

              {scanSlots.length > 0 && (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-sm font-bold text-teal-700 dark:text-teal-300 flex items-center gap-1.5">
                      <CheckCircle2 className="w-4 h-4" />
                      <span>Đã nhận dạng {scanSlots.length} tiết (có thể chỉnh sửa trước khi lưu)</span>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setScanSlots((prev) => [
                          ...prev,
                          {
                            title: '',
                            dayOfWeek: 1,
                            session: 'morning',
                            period: 1,
                            startTime: '07:00',
                            endTime: '07:45',
                            className: '',
                            teacherName: '',
                            room: '',
                          },
                        ])
                      }
                      className="inline-flex items-center gap-1 text-xs font-semibold text-sky-600 dark:text-sky-400 hover:underline"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Thêm dòng
                    </button>
                  </div>

                  <div className="max-h-72 overflow-y-auto space-y-2 pr-1">
                    {scanSlots.map((slot, idx) => (
                      <div
                        key={idx}
                        className="grid grid-cols-12 gap-2 items-center rounded-xl border border-slate-200 dark:border-slate-800 p-2.5 bg-white dark:bg-slate-900"
                      >
                        <select
                          value={slot.dayOfWeek}
                          onChange={(e) => updateScanSlot(idx, { dayOfWeek: Number(e.target.value) })}
                          className="col-span-4 sm:col-span-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1.5 text-xs"
                        >
                          {DAY_OPTIONS.map((d) => (
                            <option key={d.value} value={d.value}>
                              {d.label}
                            </option>
                          ))}
                        </select>

                        <select
                          value={slot.period}
                          onChange={(e) => updateScanSlot(idx, { period: Number(e.target.value) })}
                          className="col-span-5 sm:col-span-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1.5 text-xs"
                        >
                          {[1, 2, 3, 4, 5].map((p) => (
                            <option key={p} value={p}>
                              Sáng · T{p}
                            </option>
                          ))}
                          {[6, 7, 8, 9, 10].map((p) => (
                            <option key={p} value={p}>
                              Chiều · T{p - 5}
                            </option>
                          ))}
                          {[11, 12].map((p) => (
                            <option key={p} value={p}>
                              Tối · T{p - 10}
                            </option>
                          ))}
                        </select>

                        <input
                          type="text"
                          value={slot.title}
                          onChange={(e) => updateScanSlot(idx, { title: e.target.value })}
                          placeholder="Môn học *"
                          className="col-span-12 sm:col-span-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs font-medium"
                        />

                        <input
                          type="text"
                          value={isTeacher ? slot.className : slot.teacherName}
                          onChange={(e) =>
                            updateScanSlot(
                              idx,
                              isTeacher
                                ? { className: e.target.value }
                                : { teacherName: e.target.value }
                            )
                          }
                          placeholder={isTeacher ? 'Lớp (7/3)' : 'Giáo viên'}
                          className="col-span-5 sm:col-span-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs"
                        />

                        <input
                          type="text"
                          value={slot.room}
                          onChange={(e) => updateScanSlot(idx, { room: e.target.value })}
                          placeholder="Phòng"
                          className="col-span-5 sm:col-span-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs"
                        />

                        <button
                          type="button"
                          onClick={() => setScanSlots((prev) => prev.filter((_, i) => i !== idx))}
                          aria-label="Xóa tiết"
                          className="col-span-2 sm:col-span-1 flex justify-center p-1.5 text-slate-400 hover:text-red-500"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    ))}
                  </div>

                  <div className="flex items-center justify-between gap-3 pt-2 border-t border-slate-100 dark:border-slate-800">
                    <span className="text-xs text-slate-500">
                      Tất cả các tiết sẽ lưu dạng lặp hàng tuần & tự động nhắc nhở.
                    </span>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleConfirmScanImport()}
                      className="rounded-xl bg-sky-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-sky-700 disabled:opacity-60 whitespace-nowrap"
                    >
                      {busy ? 'Đang lưu...' : `Xác nhận thêm ${scanSlots.length} tiết vào lịch`}
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* TAB 3: MANUAL BATCH INPUT */}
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
                      placeholder={isTeacher ? 'Lớp (7/3, 8A)' : 'Giáo viên'}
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

          {/* TAB 4: COPY PREVIOUS WEEK */}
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
