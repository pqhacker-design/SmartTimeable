import * as XLSX from 'xlsx';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import type {
  DailyNote,
  EntryCategory,
  SessionType,
  TimetableEntry,
  UserProfile,
} from '../types/timetable';
import {
  DAY_OPTIONS,
  ENTRY_CATEGORY_META,
  SESSION_LABELS,
  STATUS_LABELS,
} from '../types/timetable';
import { formatDateKey, generateICalendar } from './dateUtils';
import { validateTimetableEntryInput } from './validation';

function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// Strip Vietnamese diacritics for PDF fallback (jsPDF built-in Helvetica is ASCII-safe)
function toAsciiVietnamese(str: string): string {
  return str
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D');
}

export function exportTimetableToExcel(entries: TimetableEntry[], profile: UserProfile) {
  const rows = entries.map((e) => ({
    'Thứ (1-7)': e.dayOfWeek,
    'Tên thứ': DAY_OPTIONS.find((d) => d.value === e.dayOfWeek)?.label || '',
    'Lặp hàng tuần (Có/Không)': e.isRecurring ? 'Có' : 'Không',
    'Ngày cụ thể (YYYY-MM-DD)': e.specificDate || '',
    'Buổi': SESSION_LABELS[e.session],
    'Tiết': e.period,
    'Bắt đầu': e.startTime,
    'Kết thúc': e.endTime,
    'Môn học / Nội dung': e.title,
    'Phân loại': ENTRY_CATEGORY_META[e.entryCategory]?.label || e.entryCategory,
    'Loại lịch': e.scheduleKind === 'fixed' ? 'Cố định' : 'Phát sinh',
    'Lớp': e.className,
    'Giáo viên': e.teacherName,
    'Phòng học': e.room,
    'Địa điểm / Link': e.location,
    'Bài tập chuẩn bị': e.homework,
    'Ghi chú': e.note,
    'Quan trọng': e.isImportant ? 'Có' : 'Không',
    'Trạng thái': STATUS_LABELS[e.status],
  }));

  const worksheet = XLSX.utils.json_to_sheet(rows);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, 'ThoiKhoaBieu');
  const out = XLSX.write(workbook, { bookType: 'xlsx', type: 'array' });
  const blob = new Blob([out], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  triggerDownload(
    blob,
    `SmartTimetable_${profile.role}_${formatDateKey(new Date())}.xlsx`
  );
}

export function downloadExcelTemplate(role: 'teacher' | 'student' | 'admin') {
  const sampleRows =
    role === 'teacher'
      ? [
          {
            'Thứ (1-7)': 1,
            'Lặp hàng tuần (Có/Không)': 'Có',
            'Ngày cụ thể (YYYY-MM-DD)': '',
            'Buổi (sang/chieu/toi)': 'sang',
            'Tiết': 1,
            'Bắt đầu (HH:mm)': '07:00',
            'Kết thúc (HH:mm)': '07:45',
            'Môn học / Nội dung': 'Toán học',
            'Lớp': '8A',
            'Giáo viên': '',
            'Phòng học': '203',
            'Địa điểm': 'Khu A',
            'Ghi chú': 'Ôn tập chương 2',
          },
          {
            'Thứ (1-7)': 2,
            'Lặp hàng tuần (Có/Không)': 'Có',
            'Ngày cụ thể (YYYY-MM-DD)': '',
            'Buổi (sang/chieu/toi)': 'chieu',
            'Tiết': 6,
            'Bắt đầu (HH:mm)': '13:30',
            'Kết thúc (HH:mm)': '14:15',
            'Môn học / Nội dung': 'Họp tổ chuyên môn',
            'Lớp': '',
            'Giáo viên': '',
            'Phòng học': 'Phòng họp B1',
            'Địa điểm': 'Tầng 2',
            'Ghi chú': 'Chuẩn bị kế hoạch kiểm tra giữa kỳ',
          },
        ]
      : [
          {
            'Thứ (1-7)': 1,
            'Lặp hàng tuần (Có/Không)': 'Có',
            'Ngày cụ thể (YYYY-MM-DD)': '',
            'Buổi (sang/chieu/toi)': 'sang',
            'Tiết': 1,
            'Bắt đầu (HH:mm)': '07:00',
            'Kết thúc (HH:mm)': '07:45',
            'Môn học / Nội dung': 'Toán đại số',
            'Lớp': '10A1',
            'Giáo viên': 'Thầy Nguyễn Văn A',
            'Phòng học': '302',
            'Địa điểm': 'Tòa nhà B',
            'Ghi chú': 'Làm bài tập trang 45',
          },
          {
            'Thứ (1-7)': 3,
            'Lặp hàng tuần (Có/Không)': 'Có',
            'Ngày cụ thể (YYYY-MM-DD)': '',
            'Buổi (sang/chieu/toi)': 'toi',
            'Tiết': 11,
            'Bắt đầu (HH:mm)': '18:30',
            'Kết thúc (HH:mm)': '20:00',
            'Môn học / Nội dung': 'Tiếng Anh tăng cường',
            'Lớp': 'IELTS',
            'Giáo viên': 'Cô Trần Thị B',
            'Phòng học': 'Online',
            'Địa điểm': 'Google Meet',
            'Ghi chú': 'Luyện nghe Unit 5',
          },
        ];

  const ws = XLSX.utils.json_to_sheet(sampleRows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'MauNhapTKB');
  const out = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
  const blob = new Blob([out], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  triggerDownload(blob, `Mau_Nhap_Thoi_Khoa_Bieu_${role}.xlsx`);
}

export async function parseExcelTimetableFile(
  file: File,
  defaultRole: 'teacher' | 'student' | 'admin'
): Promise<{
  validEntries: Array<Omit<TimetableEntry, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>>;
  errors: string[];
}> {
  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: 'array' });
  const sheetName = workbook.SheetNames[0];
  if (!sheetName) {
    return { validEntries: [], errors: ['Tệp Excel không có trang tính hợp lệ.'] };
  }

  const rawRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(
    workbook.Sheets[sheetName],
    { defval: '' }
  );

  const validEntries: Array<Omit<TimetableEntry, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>> = [];
  const errors: string[] = [];

  const palette = ['#0284c7', '#0d9488', '#2563eb', '#0891b2', '#059669', '#4f46e5', '#d97706'];

  rawRows.slice(0, 150).forEach((row, index) => {
    const rowNum = index + 2;
    const title = String(
      row['Môn học / Nội dung'] || row['Môn học'] || row['title'] || ''
    ).trim();
    if (!title) {
      errors.push(`Dòng ${rowNum}: Thiếu tên môn học / nội dung.`);
      return;
    }

    const dayRaw = Number(row['Thứ (1-7)'] || row['Thứ'] || row['dayOfWeek'] || 1);
    const dayOfWeek = dayRaw >= 2 && dayRaw <= 8 && !row['Thứ (1-7)'] ? dayRaw - 1 : dayRaw;
    const recurringStr = String(row['Lặp hàng tuần (Có/Không)'] || 'Có').toLowerCase();
    const isRecurring = !['không', 'khong', 'false', '0', 'no'].includes(recurringStr);
    const specificDate = String(row['Ngày cụ thể (YYYY-MM-DD)'] || row['specificDate'] || '').trim();

    const sessionRaw = String(row['Buổi (sang/chieu/toi)'] || row['Buổi'] || 'sang').toLowerCase();
    let session: SessionType = 'morning';
    if (sessionRaw.includes('chieu') || sessionRaw.includes('chiều') || sessionRaw === 'afternoon') {
      session = 'afternoon';
    } else if (sessionRaw.includes('toi') || sessionRaw.includes('tối') || sessionRaw === 'evening') {
      session = 'evening';
    }

    const startTime = String(row['Bắt đầu (HH:mm)'] || row['Bắt đầu'] || '07:00').trim().slice(0, 5);
    const endTime = String(row['Kết thúc (HH:mm)'] || row['Kết thúc'] || '07:45').trim().slice(0, 5);
    const period = Number(row['Tiết'] || 1);

    const category: EntryCategory = defaultRole === 'teacher' ? 'teaching' : 'study';
    const check = validateTimetableEntryInput({
      title,
      entryCategory: category,
      scheduleKind: isRecurring ? 'fixed' : 'adhoc',
      isRecurring,
      dayOfWeek: Number.isInteger(dayOfWeek) ? dayOfWeek : 1,
      specificDate,
      session,
      period: Number.isFinite(period) ? period : 0,
      startTime,
      endTime,
      className: String(row['Lớp'] || ''),
      teacherName: String(row['Giáo viên'] || ''),
      room: String(row['Phòng học'] || ''),
      location: String(row['Địa điểm'] || row['Địa điểm / Link'] || ''),
      color: palette[index % palette.length],
      note: String(row['Ghi chú'] || ''),
      homework: String(row['Bài tập chuẩn bị'] || ''),
      isImportant: String(row['Quan trọng'] || '').toLowerCase() === 'có',
      status: 'active',
      weekKey: '',
    });

    if (!check.valid || !check.sanitized) {
      errors.push(`Dòng ${rowNum} (${title}): ${check.error}`);
    } else {
      validEntries.push(check.sanitized);
    }
  });

  return { validEntries, errors };
}

export function exportTimetableToPDF(entries: TimetableEntry[], profile: UserProfile) {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });

  doc.setFontSize(16);
  doc.text('SMART TIMETABLE - THOI KHOA BIEU THONG MINH', 14, 15);
  doc.setFontSize(10);
  doc.setTextColor(80);
  const roleText = profile.role === 'teacher' ? 'Giao vien' : profile.role === 'admin' ? 'Quan tri vien' : 'Hoc sinh';
  doc.text(
    `${toAsciiVietnamese(profile.displayName)} (${roleText}) | ${toAsciiVietnamese(profile.schoolName || 'Smart Timetable')} | Ngay xuat: ${formatDateKey(new Date())}`,
    14,
    22
  );

  const sorted = [...entries].sort((a, b) => {
    if (a.dayOfWeek !== b.dayOfWeek) return a.dayOfWeek - b.dayOfWeek;
    return a.startTime.localeCompare(b.startTime);
  });

  const body = sorted.map((e) => [
    toAsciiVietnamese(DAY_OPTIONS.find((d) => d.value === e.dayOfWeek)?.label || ''),
    e.isRecurring ? 'Hang tuan' : e.specificDate,
    toAsciiVietnamese(SESSION_LABELS[e.session]),
    e.period > 0 ? `Tiet ${e.period}` : '-',
    `${e.startTime} - ${e.endTime}`,
    toAsciiVietnamese(e.title),
    toAsciiVietnamese(profile.role === 'teacher' ? e.className || '-' : e.teacherName || '-'),
    toAsciiVietnamese(e.room || e.location || '-'),
    toAsciiVietnamese(STATUS_LABELS[e.status]),
  ]);

  autoTable(doc, {
    startY: 28,
    head: [
      [
        'Thu',
        'Chu ky',
        'Buoi',
        'Tiet',
        'Thoi gian',
        'Mon hoc / Noi dung',
        profile.role === 'teacher' ? 'Lop' : 'Giao vien',
        'Phong / Dia diem',
        'Trang thai',
      ],
    ],
    body,
    styles: { fontSize: 8.5, cellPadding: 2.5 },
    headStyles: { fillColor: [2, 132, 199], textColor: 255 },
    alternateRowStyles: { fillColor: [248, 250, 252] },
  });

  doc.save(`SmartTimetable_${formatDateKey(new Date())}.pdf`);
}

export function exportTimetableToICS(entries: TimetableEntry[], profile: UserProfile) {
  const icsContent = generateICalendar(entries, profile.displayName || 'Smart Timetable');
  const blob = new Blob([icsContent], { type: 'text/calendar;charset=utf-8' });
  triggerDownload(blob, `SmartTimetable_${formatDateKey(new Date())}.ics`);
}

export function exportBackupJSON(
  profile: UserProfile,
  entries: TimetableEntry[],
  dailyNotes: DailyNote[]
) {
  const payload = {
    app: 'SmartTimetable',
    version: 1,
    exportedAt: new Date().toISOString(),
    profile: {
      displayName: profile.displayName,
      role: profile.role,
      schoolName: profile.schoolName,
      departmentOrClass: profile.departmentOrClass,
      sessionHours: profile.sessionHours,
      reminderSettings: profile.reminderSettings,
    },
    entries: entries.map(({ id: _id, ownerId: _ownerId, createdAt: _c, updatedAt: _u, ...rest }) => rest),
    dailyNotes: dailyNotes.map(({ date, content }) => ({ date, content })),
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], {
    type: 'application/json;charset=utf-8',
  });
  triggerDownload(blob, `SmartTimetable_Backup_${formatDateKey(new Date())}.json`);
}
