import React, { useEffect, useMemo, useState } from 'react';
import { doc, increment, onSnapshot, updateDoc } from 'firebase/firestore';
import {
  AlertTriangle,
  ArrowLeft,
  CalendarClock,
  CalendarDays,
  CheckCircle2,
  Clock,
  CopyPlus,
  Eye,
  Lock,
  MapPin,
  Moon,
  Printer,
  ShieldCheck,
  Sun,
  User,
} from 'lucide-react';
import { db } from '../lib/firebase';
import { useApp } from '../contexts/AppContext';
import type { PublicTimetableEntry, ShareLink, TimetableEntry } from '../types/timetable';
import { DAY_OPTIONS, ENTRY_CATEGORY_META, SESSION_LABELS, SHARE_SCOPE_LABELS, STATUS_LABELS } from '../types/timetable';
import { decryptEntriesWithPassword } from '../lib/shareCrypto';
import { formatVietnameseDate, getEntriesForDate } from '../lib/dateUtils';

interface PublicShareViewProps {
  token: string;
  onExitShare: () => void;
}

type PublicTab = 'today' | 'week' | 'all';

export const PublicShareView: React.FC<PublicShareViewProps> = ({ token, onExitShare }) => {
  const {
    user,
    profile,
    resolvedDark,
    setThemePreference,
    createManyEntries,
    pushToast,
  } = useApp();

  const [linkDoc, setLinkDoc] = useState<ShareLink | null>(null);
  const [loading, setLoading] = useState(true);
  const [accessError, setAccessError] = useState('');
  const [passwordInput, setPasswordInput] = useState('');
  const [unlockedPassword, setUnlockedPassword] = useState('');
  const [passwordError, setPasswordError] = useState('');
  const [decryptedEntries, setDecryptedEntries] = useState<PublicTimetableEntry[]>([]);
  const [unlocking, setUnlocking] = useState(false);
  const [tab, setTab] = useState<PublicTab>('week');
  const [copying, setCopying] = useState(false);
  const [copiedDone, setCopiedDone] = useState(false);

  // Live subscription to shared timetable document
  useEffect(() => {
    setLoading(true);
    setAccessError('');

    if (!/^[a-zA-Z0-9_-]{24,64}$/.test(token)) {
      setLoading(false);
      setAccessError('Liên kết chia sẻ không hợp lệ.');
      return;
    }

    const ref = doc(db, 'share_links', token);
    const unsub = onSnapshot(
      ref,
      (snap) => {
        setLoading(false);
        if (!snap.exists()) {
          setLinkDoc(null);
          setAccessError('Liên kết thời khóa biểu không tồn tại hoặc đã bị giáo viên xóa.');
          return;
        }
        const data = snap.data() as ShareLink;
        if (data.status === 'revoked') {
          setLinkDoc(null);
          setAccessError('Giáo viên đã thu hồi liên kết chia sẻ này.');
          return;
        }
        if (data.status === 'paused') {
          setLinkDoc(null);
          setAccessError('Liên kết chia sẻ này đang được giáo viên tạm dừng.');
          return;
        }
        if (data.expiresAt && data.expiresAt.toMillis() < Date.now()) {
          setLinkDoc(null);
          setAccessError('Liên kết chia sẻ này đã hết thời hạn truy cập.');
          return;
        }
        setLinkDoc(data);
        setAccessError('');

        // Increment viewCount atomically once per browser session
        const viewedKey = `smart_timetable_viewed_${token}`;
        try {
          if (!sessionStorage.getItem(viewedKey)) {
            sessionStorage.setItem(viewedKey, '1');
            void updateDoc(ref, { viewCount: increment(1) }).catch(() => {
              // Ignore if offline or restricted
            });
          }
        } catch {
          // Ignore sessionStorage errors
        }
      },
      () => {
        setLoading(false);
        setLinkDoc(null);
        setAccessError(
          'Liên kết này không tồn tại, đã hết hạn, đang tạm dừng hoặc đã bị thu hồi quyền truy cập.'
        );
      }
    );

    return unsub;
  }, [token]);

  // Auto-decrypt whenever live encrypted payload updates and user already unlocked with password
  useEffect(() => {
    if (!linkDoc) {
      setDecryptedEntries([]);
      return;
    }
    if (!linkDoc.hasPassword) {
      setDecryptedEntries(linkDoc.entries || []);
      return;
    }
    if (!unlockedPassword) {
      setDecryptedEntries([]);
      return;
    }
    void (async () => {
      const res = await decryptEntriesWithPassword({
        password: unlockedPassword,
        passwordSalt: linkDoc.passwordSalt,
        passwordHash: linkDoc.passwordHash,
        encryptionIv: linkDoc.encryptionIv,
        encryptedPayload: linkDoc.encryptedPayload,
      });
      if (res.ok) {
        setDecryptedEntries(res.entries);
        setPasswordError('');
      } else {
        setUnlockedPassword('');
        setDecryptedEntries([]);
        setPasswordError('Mật khẩu liên kết đã được giáo viên thay đổi. Vui lòng nhập mật khẩu mới.');
      }
    })();
  }, [linkDoc, unlockedPassword]);

  const handleUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!linkDoc) return;
    setUnlocking(true);
    setPasswordError('');
    try {
      const res = await decryptEntriesWithPassword({
        password: passwordInput.trim(),
        passwordSalt: linkDoc.passwordSalt,
        passwordHash: linkDoc.passwordHash,
        encryptionIv: linkDoc.encryptionIv,
        encryptedPayload: linkDoc.encryptedPayload,
      });
      if (res.ok) {
        setUnlockedPassword(passwordInput.trim());
        setDecryptedEntries(res.entries);
      } else {
        setPasswordError(res.error);
      }
    } finally {
      setUnlocking(false);
    }
  };

  const visibleEntriesAsTimetable = useMemo<TimetableEntry[]>(
    () =>
      decryptedEntries.map((item) => ({
        ...item,
        ownerId: linkDoc?.ownerId || '',
      })),
    [decryptedEntries, linkDoc?.ownerId]
  );

  const today = useMemo(() => new Date(), []);
  const todayEntries = useMemo(
    () => getEntriesForDate(visibleEntriesAsTimetable, today, true),
    [visibleEntriesAsTimetable, today]
  );

  const entriesByDay = useMemo(() => {
    const map: Record<number, PublicTimetableEntry[]> = {
      1: [],
      2: [],
      3: [],
      4: [],
      5: [],
      6: [],
      7: [],
    };
    decryptedEntries.forEach((entry) => {
      if (map[entry.dayOfWeek]) {
        map[entry.dayOfWeek].push(entry);
      }
    });
    Object.values(map).forEach((arr) =>
      arr.sort((a, b) => a.startTime.localeCompare(b.startTime))
    );
    return map;
  }, [decryptedEntries]);

  const handleCopyToPersonalTimetable = async () => {
    if (!user || !profile || decryptedEntries.length === 0) return;
    setCopying(true);
    try {
      const mapped = decryptedEntries.map((item) => ({
        title: item.title,
        entryCategory:
          profile.role === 'student' && item.entryCategory === 'teaching'
            ? ('study' as const)
            : item.entryCategory,
        scheduleKind: item.scheduleKind,
        isRecurring: item.isRecurring,
        dayOfWeek: item.dayOfWeek,
        specificDate: item.specificDate,
        session: item.session,
        period: item.period,
        startTime: item.startTime,
        endTime: item.endTime,
        className: item.className,
        teacherName: item.teacherName || linkDoc?.teacherName || '',
        room: item.room,
        location: item.location,
        color: item.color,
        note: item.note,
        homework: item.homework,
        isImportant: item.isImportant,
        status: item.status,
        weekKey: item.weekKey,
      }));
      const res = await createManyEntries(mapped);
      if (res.ok) {
        setCopiedDone(true);
        pushToast({
          title: `Đã sao chép ${res.created} lịch vào Thời khóa biểu cá nhân`,
          body: 'Dữ liệu gốc của giáo viên hoàn toàn không bị thay đổi.',
          variant: 'success',
        });
      } else {
        pushToast({ title: 'Không thể sao chép', body: res.error, variant: 'error' });
      }
    } finally {
      setCopying(false);
    }
  };

  const needsPassword = Boolean(linkDoc?.hasPassword && !unlockedPassword);

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col">
      {/* Compact Header */}
      <header className="sticky top-0 z-30 border-b border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 backdrop-blur-xs no-print">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-sky-600 to-teal-600 flex items-center justify-center text-white shrink-0">
              <CalendarClock className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="font-bold text-sm truncate">Smart Timetable</div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                Thời khóa biểu được chia sẻ (Chỉ xem)
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void setThemePreference(resolvedDark ? 'light' : 'dark')}
              aria-label="Đổi giao diện sáng tối"
              className="p-2 rounded-lg border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              {resolvedDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={onExitShare}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>{user ? 'Về lịch của tôi' : 'Đăng nhập ứng dụng'}</span>
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 py-6 sm:py-8">
        {loading ? (
          <div className="py-20 text-center space-y-3">
            <div className="w-9 h-9 border-2 border-sky-600 border-t-transparent rounded-full animate-spin mx-auto" />
            <p className="text-sm text-slate-500 dark:text-slate-400">
              Đang tải thời khóa biểu được chia sẻ...
            </p>
          </div>
        ) : accessError || !linkDoc ? (
          <div className="max-w-md mx-auto my-12 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-7 text-center space-y-4">
            <div className="w-12 h-12 rounded-xl bg-amber-50 dark:bg-amber-950/50 text-amber-600 dark:text-amber-400 flex items-center justify-center mx-auto">
              <AlertTriangle className="w-6 h-6" />
            </div>
            <div className="space-y-1.5">
              <h1 className="text-lg font-bold text-slate-900 dark:text-white">
                Không thể truy cập thời khóa biểu
              </h1>
              <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                {accessError}
              </p>
            </div>
            <button
              type="button"
              onClick={onExitShare}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-sky-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-sky-700"
            >
              Mở Smart Timetable
            </button>
          </div>
        ) : needsPassword ? (
          <div className="max-w-md mx-auto my-10 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 sm:p-7 space-y-5">
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shrink-0">
                <Lock className="w-5 h-5" />
              </div>
              <div>
                <h1 className="text-lg font-bold text-slate-900 dark:text-white">
                  {linkDoc.name}
                </h1>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  GV: {linkDoc.teacherName}
                  {linkDoc.schoolName ? ` · ${linkDoc.schoolName}` : ''}
                </p>
              </div>
            </div>

            <p className="text-sm text-slate-600 dark:text-slate-300">
              Liên kết thời khóa biểu này được bảo vệ bằng mật khẩu. Vui lòng nhập mật khẩu do giáo viên cung cấp để xem nội dung.
            </p>

            <form onSubmit={handleUnlock} className="space-y-3.5">
              <input
                type="password"
                required
                value={passwordInput}
                onChange={(e) => setPasswordInput(e.target.value)}
                placeholder="Nhập mật khẩu truy cập..."
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm text-slate-900 dark:text-white focus:border-sky-500 focus:outline-none"
              />
              {passwordError && (
                <p className="text-xs text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-950/40 rounded-lg p-2.5">
                  {passwordError}
                </p>
              )}
              <button
                type="submit"
                disabled={unlocking}
                className="w-full rounded-xl bg-sky-600 py-2.5 px-4 text-sm font-semibold text-white hover:bg-sky-700 disabled:opacity-60 transition-colors"
              >
                {unlocking ? 'Đang giải mã...' : 'Mở khóa thời khóa biểu'}
              </button>
            </form>
          </div>
        ) : (
          <div className="space-y-6">
            {/* Teacher Info & Read-only Banner */}
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 space-y-4">
              <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
                <div className="space-y-1.5">
                  <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-teal-700 dark:text-teal-300">
                    <ShieldCheck className="w-4 h-4" />
                    <span>Chế độ chỉ xem · Tự động cập nhật theo lịch của giáo viên</span>
                  </div>
                  <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
                    {linkDoc.name}
                  </h1>
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs sm:text-sm text-slate-600 dark:text-slate-400">
                    <span className="inline-flex items-center gap-1.5 font-medium text-slate-800 dark:text-slate-200">
                      <User className="w-4 h-4 text-sky-600" />
                      {linkDoc.teacherName}
                    </span>
                    {linkDoc.schoolName && <span>Trường: {linkDoc.schoolName}</span>}
                    {linkDoc.department && <span>{linkDoc.department}</span>}
                    <span>Phạm vi: {SHARE_SCOPE_LABELS[linkDoc.scope]}</span>
                    {linkDoc.classFilter && <span>Lớp: {linkDoc.classFilter}</span>}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0 no-print">
                  {user && profile ? (
                    <button
                      type="button"
                      disabled={copying || copiedDone || decryptedEntries.length === 0}
                      onClick={() => void handleCopyToPersonalTimetable()}
                      className="inline-flex items-center gap-2 rounded-xl bg-teal-600 px-4 py-2.5 text-xs sm:text-sm font-semibold text-white hover:bg-teal-700 disabled:opacity-60 transition-colors"
                    >
                      {copiedDone ? (
                        <>
                          <CheckCircle2 className="w-4 h-4" />
                          Đã sao chép vào TKB cá nhân
                        </>
                      ) : (
                        <>
                          <CopyPlus className="w-4 h-4" />
                          {copying ? 'Đang sao chép...' : 'Sao chép vào TKB cá nhân'}
                        </>
                      )}
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={onExitShare}
                      className="inline-flex items-center gap-2 rounded-xl bg-sky-600 px-4 py-2.5 text-xs sm:text-sm font-semibold text-white hover:bg-sky-700 transition-colors"
                    >
                      <CopyPlus className="w-4 h-4" />
                      Đăng nhập để lưu về TKB cá nhân
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 px-3.5 py-2.5 text-xs sm:text-sm font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    <Printer className="w-4 h-4" />
                    In lịch
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-100 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                <div className="flex flex-wrap items-center gap-3">
                  <span className="inline-flex items-center gap-1 font-mono-num">
                    <CalendarDays className="w-3.5 h-3.5" />
                    {decryptedEntries.length} mục lịch
                  </span>
                  <span className="inline-flex items-center gap-1 font-mono-num">
                    <Eye className="w-3.5 h-3.5" />
                    {linkDoc.viewCount} lượt xem
                  </span>
                </div>
                {linkDoc.updatedAt && (
                  <span>
                    Cập nhật gần nhất: {linkDoc.updatedAt.toDate().toLocaleString('vi-VN')}
                  </span>
                )}
              </div>
            </div>

            {/* View Switcher */}
            <div className="flex items-center gap-1.5 p-1 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 w-fit no-print">
              {(
                [
                  { id: 'week', label: 'Theo tuần (Thứ 2 – CN)' },
                  { id: 'today', label: `Hôm nay (${todayEntries.length})` },
                  { id: 'all', label: `Tất cả (${decryptedEntries.length})` },
                ] as const
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id)}
                  className={`px-3.5 py-2 rounded-lg text-xs sm:text-sm font-semibold transition-colors ${
                    tab === item.id
                      ? 'bg-sky-600 text-white'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>

            {/* Content */}
            {tab === 'today' && (
              <div className="space-y-3">
                <h2 className="text-base font-bold text-slate-900 dark:text-white">
                  Lịch hôm nay — {formatVietnameseDate(today)}
                </h2>
                {todayEntries.length === 0 ? (
                  <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center text-sm text-slate-500">
                    Không có lịch nào trong hôm nay.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                    {todayEntries.map((entry) => (
                      <ReadOnlyEntryCard key={entry.id} entry={entry} />
                    ))}
                  </div>
                )}
              </div>
            )}

            {tab === 'week' && (
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                {DAY_OPTIONS.map((day) => {
                  const list = entriesByDay[day.value] || [];
                  return (
                    <div
                      key={day.value}
                      className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden flex flex-col"
                    >
                      <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 flex items-center justify-between">
                        <span className="font-bold text-sm text-slate-900 dark:text-white">
                          {day.full}
                        </span>
                        <span className="text-xs font-mono-num text-slate-500">
                          {list.length} mục
                        </span>
                      </div>
                      <div className="p-3.5 space-y-2.5 flex-1">
                        {list.length === 0 ? (
                          <p className="text-xs text-slate-400 py-4 text-center">Trống</p>
                        ) : (
                          list.map((entry) => (
                            <ReadOnlyEntryCard key={entry.id} entry={entry} compact />
                          ))
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {tab === 'all' && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                {decryptedEntries.length === 0 ? (
                  <div className="md:col-span-2 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center text-sm text-slate-500">
                    Không có mục lịch nào trong phạm vi chia sẻ này.
                  </div>
                ) : (
                  decryptedEntries.map((entry) => (
                    <ReadOnlyEntryCard key={entry.id} entry={entry} showDay />
                  ))
                )}
              </div>
            )}
          </div>
        )}
      </main>
    </div>
  );
};

const ReadOnlyEntryCard: React.FC<{
  entry: PublicTimetableEntry;
  compact?: boolean;
  showDay?: boolean;
}> = ({ entry, compact = false, showDay = false }) => {
  const dayLabel = DAY_OPTIONS.find((d) => d.value === entry.dayOfWeek)?.label || '';
  const isCancelled = entry.status === 'cancelled';

  return (
    <div
      className={`rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950/60 ${
        compact ? 'p-3' : 'p-4'
      } space-y-1.5 ${isCancelled ? 'opacity-60' : ''}`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span
            className="w-2.5 h-2.5 rounded-full shrink-0"
            style={{ backgroundColor: entry.color || '#0284c7' }}
          />
          <h3
            className={`font-semibold text-sm text-slate-900 dark:text-white truncate ${
              isCancelled ? 'line-through' : ''
            }`}
          >
            {entry.title}
          </h3>
        </div>
        <span className="text-xs font-mono-num font-semibold text-sky-700 dark:text-sky-400 shrink-0">
          {entry.startTime} – {entry.endTime}
        </span>
      </div>

      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600 dark:text-slate-400">
        {showDay && (
          <span className="font-medium text-slate-700 dark:text-slate-300">
            {entry.isRecurring ? dayLabel : entry.specificDate || dayLabel}
          </span>
        )}
        <span className="inline-flex items-center gap-1">
          <Clock className="w-3 h-3" />
          {SESSION_LABELS[entry.session]}
          {entry.period > 0 ? ` · Tiết ${entry.period}` : ''}
        </span>
        {entry.className && <span>Lớp {entry.className}</span>}
        {entry.room && (
          <span className="inline-flex items-center gap-1">
            <MapPin className="w-3 h-3" />
            Phòng {entry.room}
          </span>
        )}
        {entry.location && <span>{entry.location}</span>}
      </div>

      <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400">
        <span>{ENTRY_CATEGORY_META[entry.entryCategory]?.label}</span>
        {entry.status !== 'active' && (
          <span className="font-semibold text-amber-700 dark:text-amber-400">
            · {STATUS_LABELS[entry.status]}
          </span>
        )}
      </div>

      {entry.note && (
        <p className="text-xs text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-slate-900 rounded-lg px-2.5 py-1.5">
          Ghi chú: {entry.note}
        </p>
      )}
      {entry.homework && (
        <p className="text-xs text-teal-800 dark:text-teal-300 bg-teal-50/70 dark:bg-teal-950/40 rounded-lg px-2.5 py-1.5">
          Bài tập / Chuẩn bị: {entry.homework}
        </p>
      )}
    </div>
  );
};
