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
  STANDARD_PERIOD_TIMES,
  STATUS_LABELS,
  SUBJECT_COLORS,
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

function getConsistentSubjectColor(subjectTitle: string): string {
  const normalized = subjectTitle.trim().toLowerCase();
  if (!normalized) return SUBJECT_COLORS[0].hex;
  let hash = 0;
  for (let i = 0; i < normalized.length; i += 1) {
    hash = (hash * 31 + normalized.charCodeAt(i)) >>> 0;
  }
  return SUBJECT_COLORS[hash % SUBJECT_COLORS.length].hex;
}

/**
 * Parse a single timetable matrix cell such as:
 * - Teacher: "7/3-Chào cờ", "7/3-Ngữ văn", "8/4-GDCD", "7/3-HĐTN (SHL)", "10A1 - Toán (P.203)"
 * - Student: "Toán học", "Ngữ văn - Cô Lan", "Vật lý (P.302)"
 */
export function parseMatrixCellText(
  rawText: string,
  role: 'teacher' | 'student' | 'admin'
): { title: string; className: string; teacherName: string; room: string } | null {
  const cleaned = rawText.replace(/\r?\n/g, ' ').replace(/\s+/g, ' ').trim();
  if (!cleaned || /^[-–—xX.]+$/.test(cleaned)) return null;

  let working = cleaned;
  let room = '';

  // Extract explicit room tag like "(P.203)", "(Phòng 203)", "[P203]" without touching "(SHL)"
  const roomMatch = working.match(/[([](?:p\.?|phòng|phong)\s*([a-zA-Z0-9._-]+)[)\]]/i);
  if (roomMatch) {
    room = roomMatch[1].trim();
    working = working.replace(roomMatch[0], '').replace(/\s+/g, ' ').trim();
  }

  let className = '';
  let teacherName = '';
  let title = working;

  // Pattern 1: Leading class code like "7/3-Ngữ văn", "8/4-GDCD", "10A1 - Toán", "12C2: Vật lý"
  const leadingClassMatch = working.match(/^(\d{1,2}\s*[/._A-Za-z]\s*[A-Za-z0-9]{0,5})\s*[-–:|]\s*(.+)$/);
  if (leadingClassMatch) {
    className = leadingClassMatch[1].replace(/\s+/g, '');
    title = leadingClassMatch[2].trim();
  } else if (role === 'student') {
    // Pattern 2 for Student: "Môn học - Tên GV"
    const dashParts = working.split(/\s*[-–]\s*/);
    if (dashParts.length >= 2 && dashParts[0].trim().length > 0) {
      title = dashParts[0].trim();
      teacherName = dashParts.slice(1).join(' - ').trim();
    }
  } else {
    // Pattern 3 for Teacher: "Ngữ văn - 7/3" (class code on right side)
    const trailingClassMatch = working.match(/^(.+?)\s*[-–:|]\s*(\d{1,2}\s*[/._A-Za-z]\s*[A-Za-z0-9]{0,5})$/);
    if (trailingClassMatch) {
      title = trailingClassMatch[1].trim();
      className = trailingClassMatch[2].replace(/\s+/g, '');
    }
  }

  if (!title) return null;
  return { title, className, teacherName, room };
}

/**
 * Download standard Vietnamese weekly matrix template matching:
 * Buổi | Tiết | Thứ 2 | Thứ 3 | Thứ 4 | Thứ 5 | Thứ 6 | Thứ 7
 * S (1..5), C (1..5)
 */
export function downloadExcelMatrixTemplate(role: 'teacher' | 'student' | 'admin') {
  const isTeacher = role === 'teacher' || role === 'admin';
  const rows: Array<Array<string | number>> = isTeacher
    ? [
        ['Buổi', 'Tiết', 'Thứ 2', 'Thứ 3', 'Thứ 4', 'Thứ 5', 'Thứ 6', 'Thứ 7'],
        ['S', 1, '7/3-Chào cờ', '7/3-Ngữ văn', '', '8/3-GDCD', '7/4-Ngữ văn', ''],
        ['', 2, '7/3-Ngữ văn', '7/3-Ngữ văn', '', '', '8/4-Ngữ văn', ''],
        ['', 3, '7/4-Ngữ văn', '8/4-Ngữ văn', '', '8/4-GDCD', '', ''],
        ['', 4, '7/4-Ngữ văn', '8/4-Ngữ văn', '', '', '7/3-HĐTN (SHL)', ''],
        ['', 5, '', '', '', '', '', ''],
        ['C', 1, '', '', '', '7/3-Ngữ văn', '', ''],
        ['', 2, '', '', '', '8/4-Ngữ văn', '', ''],
        ['', 3, '', '', '', '7/4-Ngữ văn', '', ''],
        ['', 4, '', '', '', '', '', ''],
        ['', 5, '', '', '', '', '', ''],
      ]
    : [
        ['Buổi', 'Tiết', 'Thứ 2', 'Thứ 3', 'Thứ 4', 'Thứ 5', 'Thứ 6', 'Thứ 7'],
        ['S', 1, 'Chào cờ', 'Toán học', 'Ngữ văn', 'GDCD', 'Tiếng Anh', 'Vật lý'],
        ['', 2, 'Ngữ văn', 'Toán học', 'Ngữ văn', 'Lịch sử', 'Tiếng Anh', 'Hóa học'],
        ['', 3, 'Tiếng Anh', 'Vật lý', 'Tin học', 'Địa lý', 'Toán học', 'Sinh học'],
        ['', 4, 'Toán học', 'Hóa học', 'Công nghệ', 'Ngữ văn', 'HĐTN (SHL)', ''],
        ['', 5, '', '', '', '', '', ''],
        ['C', 1, '', 'Toán nâng cao', '', 'Ngữ văn', '', ''],
        ['', 2, '', 'Toán nâng cao', '', 'Tiếng Anh', '', ''],
        ['', 3, '', '', '', 'Thể dục', '', ''],
        ['', 4, '', '', '', '', '', ''],
        ['', 5, '', '', '', '', '', ''],
      ];

  const ws = XLSX.utils.aoa_to_sheet(rows);
  // Merge cells for Buổi S (rows 2-6) and C (rows 7-11)
  ws['!merges'] = [
    { s: { r: 1, c: 0 }, e: { r: 5, c: 0 } },
    { s: { r: 6, c: 0 }, e: { r: 10, c: 0 } },
  ];
  ws['!cols'] = [
    { wch: 8 },
    { wch: 7 },
    { wch: 20 },
    { wch: 20 },
    { wch: 20 },
    { wch: 20 },
    { wch: 20 },
    { wch: 20 },
  ];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'ThoiKhoaBieu');
  const out = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
  const blob = new Blob([out], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  triggerDownload(blob, `Mau_TKB_Bang_Tuan_${role}.xlsx`);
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
  triggerDownload(blob, `Mau_Nhap_Danh_Sach_TKB_${role}.xlsx`);
}

function detectWeekdayFromHeader(cellText: string): number | null {
  const norm = toAsciiVietnamese(cellText).toLowerCase().replace(/\s+/g, ' ').trim();
  if (!norm) return null;
  if (/^(thu\s*2|t2|thu\s*hai|monday|mon)$/.test(norm)) return 1;
  if (/^(thu\s*3|t3|thu\s*ba|tuesday|tue)$/.test(norm)) return 2;
  if (/^(thu\s*4|t4|thu\s*tu|wednesday|wed)$/.test(norm)) return 3;
  if (/^(thu\s*5|t5|thu\s*nam|thursday|thu)$/.test(norm)) return 4;
  if (/^(thu\s*6|t6|thu\s*sau|friday|fri)$/.test(norm)) return 5;
  if (/^(thu\s*7|t7|thu\s*bay|saturday|sat)$/.test(norm)) return 6;
  if (/^(chu\s*nhat|cn|thu\s*8|t8|sunday|sun)$/.test(norm)) return 7;
  return null;
}

function detectSessionFromCell(cellText: string): SessionType | null {
  const norm = toAsciiVietnamese(cellText).toLowerCase().trim();
  if (!norm) return null;
  if (norm === 's' || norm.startsWith('sang') || norm === 'morning') return 'morning';
  if (norm === 'c' || norm.startsWith('chieu') || norm === 'afternoon') return 'afternoon';
  if (norm === 't' || norm.startsWith('toi') || norm === 'evening') return 'evening';
  return null;
}

export async function parseExcelTimetableFile(
  file: File,
  defaultRole: 'teacher' | 'student' | 'admin'
): Promise<{
  validEntries: Array<Omit<TimetableEntry, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>>;
  errors: string[];
  detectedFormat: 'matrix' | 'list';
}> {
  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: 'array' });
  const sheetName = workbook.SheetNames[0];
  if (!sheetName) {
    return {
      validEntries: [],
      errors: ['Tệp Excel không có trang tính hợp lệ.'],
      detectedFormat: 'list',
    };
  }

  const sheet = workbook.Sheets[sheetName];
  const grid = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, defval: '' });

  // 1. Auto-detect Vietnamese Matrix layout (header row with >= 2 weekday columns like Thứ 2, Thứ 3...)
  let matrixHeaderRowIdx = -1;
  let dayColMap: Array<{ colIdx: number; dayOfWeek: number }> = [];
  let sessionColIdx = -1;
  let periodColIdx = -1;

  for (let r = 0; r < Math.min(12, grid.length); r += 1) {
    const row = Array.isArray(grid[r]) ? grid[r] : [];
    const foundDays: Array<{ colIdx: number; dayOfWeek: number }> = [];
    let sCol = -1;
    let pCol = -1;
    row.forEach((cell, cIdx) => {
      const txt = String(cell ?? '').trim();
      const dow = detectWeekdayFromHeader(txt);
      if (dow !== null) {
        foundDays.push({ colIdx: cIdx, dayOfWeek: dow });
        return;
      }
      const norm = toAsciiVietnamese(txt).toLowerCase();
      if (norm === 'buoi' || norm.includes('buoi')) sCol = cIdx;
      else if (norm === 'tiet' || norm.includes('tiet')) pCol = cIdx;
    });

    if (foundDays.length >= 2) {
      matrixHeaderRowIdx = r;
      dayColMap = foundDays;
      sessionColIdx = sCol;
      periodColIdx = pCol;
      break;
    }
  }

  const validEntries: Array<Omit<TimetableEntry, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>> = [];
  const errors: string[] = [];
  const category: EntryCategory =
    defaultRole === 'teacher' || defaultRole === 'admin' ? 'teaching' : 'study';

  if (matrixHeaderRowIdx >= 0) {
    let currentSession: SessionType = 'morning';
    let sessionPeriodCounter = 0;

    for (let r = matrixHeaderRowIdx + 1; r < grid.length; r += 1) {
      const row = Array.isArray(grid[r]) ? grid[r] : [];
      const rowHasAnyContent = row.some((v) => String(v ?? '').trim().length > 0);
      if (!rowHasAnyContent) continue;

      if (sessionColIdx >= 0) {
        const detectedSess = detectSessionFromCell(String(row[sessionColIdx] ?? ''));
        if (detectedSess) {
          if (detectedSess !== currentSession) {
            currentSession = detectedSess;
            sessionPeriodCounter = 0;
          }
        }
      }

      let rawPeriodNum = 0;
      if (periodColIdx >= 0) {
        const pStr = String(row[periodColIdx] ?? '').replace(/[^0-9]/g, '');
        if (pStr) rawPeriodNum = Number(pStr);
      }
      if (rawPeriodNum <= 0) {
        sessionPeriodCounter += 1;
        rawPeriodNum = sessionPeriodCounter;
      } else {
        sessionPeriodCounter = rawPeriodNum;
      }

      // Map session + per-session period (1..5) to standard period (morning 1..5, afternoon 6..10, evening 11..12)
      let globalPeriod = rawPeriodNum;
      if (currentSession === 'afternoon' && rawPeriodNum >= 1 && rawPeriodNum <= 5) {
        globalPeriod = rawPeriodNum + 5;
      } else if (currentSession === 'evening' && rawPeriodNum >= 1 && rawPeriodNum <= 2) {
        globalPeriod = rawPeriodNum + 10;
      }
      globalPeriod = Math.max(1, Math.min(12, globalPeriod));
      const preset = STANDARD_PERIOD_TIMES[globalPeriod] || STANDARD_PERIOD_TIMES[1];

      for (const { colIdx, dayOfWeek } of dayColMap) {
        const rawCell = String(row[colIdx] ?? '').trim();
        if (!rawCell) continue;
        const parsed = parseMatrixCellText(rawCell, defaultRole);
        if (!parsed) continue;

        const check = validateTimetableEntryInput({
          title: parsed.title,
          entryCategory: category,
          scheduleKind: 'fixed',
          isRecurring: true,
          dayOfWeek,
          specificDate: '',
          session: currentSession,
          period: globalPeriod,
          startTime: preset.start,
          endTime: preset.end,
          className: parsed.className,
          teacherName: parsed.teacherName,
          room: parsed.room,
          location: '',
          color: getConsistentSubjectColor(parsed.title),
          note: '',
          homework: '',
          isImportant: false,
          status: 'active',
          weekKey: '',
        });

        if (!check.valid || !check.sanitized) {
          errors.push(`Dòng ${r + 1} (${rawCell}): ${check.error}`);
        } else {
          validEntries.push(check.sanitized);
        }
      }
    }

    if (validEntries.length === 0 && errors.length === 0) {
      errors.push('Không tìm thấy tiết học/dạy nào trong các cột Thứ 2 – Thứ 7 của bảng Excel.');
    }
    return { validEntries, errors, detectedFormat: 'matrix' };
  }

  // 2. Fallback: Row-by-row detailed list Excel format
  const rawRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: '' });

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

    const period = Number(row['Tiết'] || 1);
    const fallbackPreset = STANDARD_PERIOD_TIMES[period] || STANDARD_PERIOD_TIMES[1];
    const startTime = String(row['Bắt đầu (HH:mm)'] || row['Bắt đầu'] || fallbackPreset.start)
      .trim()
      .slice(0, 5);
    const endTime = String(row['Kết thúc (HH:mm)'] || row['Kết thúc'] || fallbackPreset.end)
      .trim()
      .slice(0, 5);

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
      color: getConsistentSubjectColor(title),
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

  return { validEntries, errors, detectedFormat: 'list' };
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
