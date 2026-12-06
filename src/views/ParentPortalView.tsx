import React, { useEffect, useMemo, useState } from 'react';
import {
  Bell,
  CalendarClock,
  CalendarDays,
  CheckCircle2,
  Clock,
  Link2,
  MapPin,
  ShieldCheck,
  Trash2,
  UserPlus,
  Users,
} from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import type { TimetableEntry } from '../types/timetable';
import { DAY_OPTIONS, ENTRY_CATEGORY_META, SESSION_LABELS, STATUS_LABELS } from '../types/timetable';
import {
  formatCountdown,
  formatVietnameseDate,
  getEntriesForDate,
  getNextOrOngoingSchedule,
} from '../lib/dateUtils';

type ParentTab = 'today' | 'week' | 'upcoming';

export const ParentPortalView: React.FC = () => {
  const {
    parentLinks,
    selectedChildUid,
    setSelectedChildUid,
    linkedStudentEntries,
    requestParentLinkByCode,
    removeParentLink,
    pushToast,
  } = useApp();

  const [inviteCode, setInviteCode] = useState('');
  const [relationship, setRelationship] = useState('Phụ huynh');
  const [submitting, setSubmitting] = useState(false);
  const [tab, setTab] = useState<ParentTab>('today');
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 10_000);
    return () => window.clearInterval(timer);
  }, []);

  const approvedLinks = useMemo(
    () => parentLinks.filter((l) => l.status === 'approved'),
    [parentLinks]
  );
  const pendingLinks = useMemo(
    () => parentLinks.filter((l) => l.status === 'pending'),
    [parentLinks]
  );
  const activeChild = useMemo(
    () => approvedLinks.find((l) => l.studentUid === selectedChildUid) || approvedLinks[0] || null,
    [approvedLinks, selectedChildUid]
  );

  const todayEntries = useMemo(
    () => getEntriesForDate(linkedStudentEntries, now, true),
    [linkedStudentEntries, now]
  );

  const nextUpcoming = useMemo(
    () => getNextOrOngoingSchedule(linkedStudentEntries, now),
    [linkedStudentEntries, now]
  );

  const entriesByDay = useMemo(() => {
    const map: Record<number, TimetableEntry[]> = { 1: [], 2: [], 3: [], 4: [], 5: [], 6: [], 7: [] };
    linkedStudentEntries.forEach((entry) => {
      if (map[entry.dayOfWeek]) map[entry.dayOfWeek].push(entry);
    });
    Object.values(map).forEach((arr) =>
      arr.sort((a, b) => a.startTime.localeCompare(b.startTime))
    );
    return map;
  }, [linkedStudentEntries]);

  const upcoming7Days = useMemo(() => {
    const days: Array<{ date: Date; items: TimetableEntry[] }> = [];
    for (let i = 0; i < 7; i += 1) {
      const d = new Date(now);
      d.setDate(now.getDate() + i);
      days.push({ date: d, items: getEntriesForDate(linkedStudentEntries, d, true) });
    }
    return days;
  }, [linkedStudentEntries, now]);

  const handleRequestLink = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inviteCode.trim()) return;
    setSubmitting(true);
    try {
      const res = await requestParentLinkByCode(inviteCode, relationship);
      pushToast({
        title: res.ok ? 'Đã gửi yêu cầu liên kết' : 'Không thể liên kết',
        body: res.message,
        variant: res.ok ? 'success' : 'error',
      });
      if (res.ok) {
        setInviteCode('');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6 pb-8">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <p className="text-xs font-medium text-teal-600 dark:text-teal-400">
            Cổng Phụ huynh · Theo dõi thời khóa biểu thời gian thực
          </p>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white mt-0.5">
            Theo dõi lịch học của con
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1 max-w-2xl">
            Liên kết với tài khoản học sinh bằng mã mời để xem thời khóa biểu mới nhất và nhận nhắc nhở mỗi buổi sáng, chiều, tối hoặc khi lịch học thay đổi.
          </p>
        </div>
        <div className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl px-3.5 py-2.5 shrink-0">
          <ShieldCheck className="w-4 h-4 text-teal-600 shrink-0" />
          <span>Chỉ xem (Read-only) · Không sửa lịch của học sinh</span>
        </div>
      </div>

      {/* Link Child Form */}
      <form
        onSubmit={handleRequestLink}
        className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4"
      >
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-teal-50 dark:bg-teal-950/60 text-teal-600 dark:text-teal-400 flex items-center justify-center">
            <UserPlus className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              Liên kết thêm học sinh bằng Mã mời
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Học sinh lấy mã tại mục <strong>Cài đặt → Kết nối Phụ huynh</strong> (ví dụ: HS-K8M4-P9N2).
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
          <div className="sm:col-span-5">
            <input
              type="text"
              required
              maxLength={20}
              value={inviteCode}
              onChange={(e) => setInviteCode(e.target.value.toUpperCase())}
              placeholder="Nhập mã học sinh (VD: HS-XXXX-XXXX)"
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm font-mono-num uppercase text-slate-900 dark:text-white focus:border-teal-500 focus:outline-none"
            />
          </div>
          <div className="sm:col-span-4">
            <select
              value={relationship}
              onChange={(e) => setRelationship(e.target.value)}
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm text-slate-900 dark:text-white"
            >
              <option value="Bố">Bố</option>
              <option value="Mẹ">Mẹ</option>
              <option value="Người giám hộ">Người giám hộ</option>
              <option value="Phụ huynh">Phụ huynh</option>
            </select>
          </div>
          <div className="sm:col-span-3">
            <button
              type="submit"
              disabled={submitting}
              className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-teal-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-teal-700 disabled:opacity-60 transition-colors"
            >
              <Link2 className="w-4 h-4" />
              <span>{submitting ? 'Đang gửi...' : 'Gửi yêu cầu'}</span>
            </button>
          </div>
        </div>

        {pendingLinks.length > 0 && (
          <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-2">
            <p className="text-xs font-semibold text-amber-700 dark:text-amber-400">
              Đang chờ học sinh xác nhận ({pendingLinks.length})
            </p>
            <div className="flex flex-wrap gap-2">
              {pendingLinks.map((link) => (
                <div
                  key={link.id}
                  className="inline-flex items-center gap-2 rounded-xl border border-amber-200 dark:border-amber-900 bg-amber-50/70 dark:bg-amber-950/40 px-3 py-1.5 text-xs text-amber-900 dark:text-amber-200"
                >
                  <span>
                    {link.studentName}
                    {link.studentClass ? ` (${link.studentClass})` : ''} · Mã {link.inviteCode}
                  </span>
                  <button
                    type="button"
                    onClick={() => void removeParentLink(link.id)}
                    title="Hủy yêu cầu"
                    className="text-amber-700 hover:text-red-600"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}
      </form>

      {/* Approved Children Selector & Live Schedule */}
      {approvedLinks.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 p-10 text-center space-y-2.5">
          <Users className="w-10 h-10 text-slate-400 mx-auto" />
          <h2 className="text-base font-bold text-slate-800 dark:text-slate-100">
            Chưa có học sinh nào được liên kết
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto leading-relaxed">
            Nhập mã mời từ tài khoản học sinh ở khung phía trên. Sau khi học sinh nhấn <strong>Chấp nhận</strong>, toàn bộ thời khóa biểu học tập của con sẽ tự động hiển thị tại đây.
          </p>
        </div>
      ) : (
        <div className="space-y-5">
          {/* Child Switcher */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              {approvedLinks.map((child) => {
                const selected = activeChild?.studentUid === child.studentUid;
                return (
                  <button
                    key={child.id}
                    type="button"
                    onClick={() => setSelectedChildUid(child.studentUid)}
                    className={`inline-flex items-center gap-2 rounded-xl border px-4 py-2 text-xs sm:text-sm font-semibold transition-colors ${
                      selected
                        ? 'border-sky-600 bg-sky-50 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300'
                        : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                    }`}
                  >
                    <CheckCircle2 className="w-4 h-4 text-teal-600" />
                    <span>{child.studentName}</span>
                    {child.studentClass && (
                      <span className="text-xs font-normal text-slate-500">
                        ({child.studentClass})
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            {activeChild && (
              <button
                type="button"
                onClick={() => void removeParentLink(activeChild.id)}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-red-600"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Hủy liên kết học sinh này
              </button>
            )}
          </div>

          {/* Summary Hero Banner */}
          {activeChild && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
              <div className="lg:col-span-7 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-2">
                <div className="text-xs font-medium text-sky-600 dark:text-sky-400">
                  {formatVietnameseDate(now)}
                </div>
                <h2 className="text-xl font-bold text-slate-900 dark:text-white">
                  Lịch học của {activeChild.studentName}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {activeChild.studentClass ? `Lớp ${activeChild.studentClass}` : ''}
                  {activeChild.schoolName ? ` · ${activeChild.schoolName}` : ''} · Tổng{' '}
                  <strong className="font-mono-num text-slate-700 dark:text-slate-200">
                    {linkedStudentEntries.length}
                  </strong>{' '}
                  mục lịch đã đồng bộ
                </p>
                <div className="inline-flex items-center gap-1.5 text-xs text-teal-700 dark:text-teal-300 pt-1">
                  <Bell className="w-3.5 h-3.5" />
                  <span>Tự động gửi thông báo khi học sinh thay đổi thời khóa biểu hoặc sắp đến giờ học</span>
                </div>
              </div>

              <div className="lg:col-span-5 rounded-2xl border border-sky-200 dark:border-sky-900 bg-sky-50/60 dark:bg-sky-950/30 p-5 flex flex-col justify-between">
                <div className="flex items-center justify-between text-xs font-semibold text-sky-700 dark:text-sky-300">
                  <span>Tiết học sắp tới của con</span>
                  <CalendarClock className="w-4 h-4" />
                </div>
                {nextUpcoming ? (
                  <div className="mt-2 space-y-1">
                    <div className="text-lg font-bold text-slate-900 dark:text-white truncate">
                      {nextUpcoming.entry.title}
                    </div>
                    <div className="text-xs text-slate-600 dark:text-slate-300 font-mono-num">
                      {nextUpcoming.entry.startTime} – {nextUpcoming.entry.endTime}
                      {nextUpcoming.entry.room ? ` · Phòng ${nextUpcoming.entry.room}` : ''}
                    </div>
                    <div className="text-xs font-semibold text-sky-700 dark:text-sky-400 pt-1 font-mono-num">
                      {nextUpcoming.isOngoing ? 'Đang diễn ra · Còn ' : 'Bắt đầu sau '}
                      {formatCountdown(nextUpcoming.remainingMs)}
                    </div>
                  </div>
                ) : (
                  <p className="text-sm text-slate-600 dark:text-slate-400 mt-2">
                    Không còn tiết học nào sắp diễn ra hôm nay.
                  </p>
                )}
              </div>
            </div>
          )}

          {/* View Tabs */}
          <div className="flex items-center gap-1.5 p-1 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 w-fit">
            {(
              [
                { id: 'today', label: `Hôm nay (${todayEntries.length})` },
                { id: 'week', label: 'Theo tuần (T2 – CN)' },
                { id: 'upcoming', label: '7 ngày tới' },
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

          {tab === 'today' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              {todayEntries.length === 0 ? (
                <div className="md:col-span-2 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center text-sm text-slate-500">
                  Hôm nay học sinh không có tiết học nào được ghi nhận.
                </div>
              ) : (
                todayEntries.map((entry) => <ChildEntryCard key={entry.id} entry={entry} />)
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
                    className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden"
                  >
                    <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 flex items-center justify-between">
                      <span className="font-bold text-sm text-slate-900 dark:text-white">
                        {day.full}
                      </span>
                      <span className="text-xs font-mono-num text-slate-500">
                        {list.length} mục
                      </span>
                    </div>
                    <div className="p-3.5 space-y-2.5">
                      {list.length === 0 ? (
                        <p className="text-xs text-slate-400 py-3 text-center">Trống</p>
                      ) : (
                        list.map((entry) => <ChildEntryCard key={entry.id} entry={entry} compact />)
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {tab === 'upcoming' && (
            <div className="space-y-3">
              {upcoming7Days.map(({ date, items }) => (
                <div
                  key={date.toISOString()}
                  className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                      <CalendarDays className="w-4 h-4 text-sky-600" />
                      {formatVietnameseDate(date)}
                    </span>
                    <span className="text-xs font-mono-num text-slate-500">
                      {items.length} tiết
                    </span>
                  </div>
                  {items.length === 0 ? (
                    <p className="text-xs text-slate-400">Không có lịch</p>
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                      {items.map((entry) => (
                        <ChildEntryCard key={`${date.toDateString()}-${entry.id}`} entry={entry} compact />
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};

const ChildEntryCard: React.FC<{ entry: TimetableEntry; compact?: boolean }> = ({
  entry,
  compact = false,
}) => {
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
        <span className="inline-flex items-center gap-1">
          <Clock className="w-3 h-3" />
          {SESSION_LABELS[entry.session]}
          {entry.period > 0 ? ` · Tiết ${entry.period}` : ''}
        </span>
        {entry.teacherName && <span>GV: {entry.teacherName}</span>}
        {entry.room && (
          <span className="inline-flex items-center gap-1">
            <MapPin className="w-3 h-3" />
            Phòng {entry.room}
          </span>
        )}
      </div>
      <div className="text-[11px] text-slate-500 dark:text-slate-400">
        {ENTRY_CATEGORY_META[entry.entryCategory]?.label}
        {entry.status !== 'active' && (
          <span className="font-semibold text-amber-700 dark:text-amber-400">
            {' '}
            · {STATUS_LABELS[entry.status]}
          </span>
        )}
      </div>
      {entry.homework && (
        <p className="text-xs text-teal-800 dark:text-teal-300 bg-teal-50/70 dark:bg-teal-950/40 rounded-lg px-2.5 py-1.5">
          Bài tập: {entry.homework}
        </p>
      )}
      {entry.note && (
        <p className="text-xs text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-slate-900 rounded-lg px-2.5 py-1.5">
          Ghi chú: {entry.note}
        </p>
      )}
    </div>
  );
};
