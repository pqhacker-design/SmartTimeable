import React, { useMemo } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useApp } from '../contexts/AppContext';
import { DAY_OPTIONS, SESSION_LABELS } from '../types/timetable';
import { timeToMinutes } from '../lib/dateUtils';

export const StatsView: React.FC = () => {
  const { profile, entries } = useApp();
  const isTeacher = profile?.role === 'teacher' || profile?.role === 'admin';

  const activeEntries = useMemo(
    () => entries.filter((e) => e.status !== 'cancelled'),
    [entries]
  );

  const totalHours = useMemo(() => {
    const mins = activeEntries.reduce((acc, e) => {
      const diff = Math.max(0, timeToMinutes(e.endTime) - timeToMinutes(e.startTime));
      return acc + diff;
    }, 0);
    return (mins / 60).toFixed(1);
  }, [activeEntries]);

  const byDayData = useMemo(() => {
    return DAY_OPTIONS.map((d) => ({
      name: d.short,
      count: activeEntries.filter((e) => e.dayOfWeek === d.value).length,
    }));
  }, [activeEntries]);

  const bySessionData = useMemo(() => {
    return [
      {
        name: SESSION_LABELS.morning,
        value: activeEntries.filter((e) => e.session === 'morning').length,
        color: '#0284c7',
      },
      {
        name: SESSION_LABELS.afternoon,
        value: activeEntries.filter((e) => e.session === 'afternoon').length,
        color: '#0d9488',
      },
      {
        name: SESSION_LABELS.evening,
        value: activeEntries.filter((e) => e.session === 'evening').length,
        color: '#4f46e5',
      },
    ].filter((s) => s.value > 0);
  }, [activeEntries]);

  const subjectSummary = useMemo(() => {
    const map = new Map<string, { title: string; count: number; color: string; hours: number }>();
    activeEntries.forEach((e) => {
      const key = e.title.trim();
      const prev = map.get(key) || { title: key, count: 0, color: e.color, hours: 0 };
      const mins = Math.max(0, timeToMinutes(e.endTime) - timeToMinutes(e.startTime));
      prev.count += 1;
      prev.hours += mins / 60;
      map.set(key, prev);
    });
    return Array.from(map.values()).sort((a, b) => b.count - a.count);
  }, [activeEntries]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-lg sm:text-xl font-bold text-slate-900 dark:text-white">
          Thống kê {isTeacher ? 'giảng dạy & công tác' : 'học tập & hoạt động'}
        </h1>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Tổng hợp thực tế từ dữ liệu thời khóa biểu đã lưu trên Cloud Firestore.
        </p>
      </div>

      {/* KPI Row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">
            {isTeacher ? 'Tổng tiết dạy / lịch' : 'Tổng tiết học / lịch'}
          </div>
          <div className="mt-1.5 text-2xl font-bold font-mono-num text-slate-900 dark:text-white">
            {activeEntries.length}
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Tổng thời lượng</div>
          <div className="mt-1.5 text-2xl font-bold font-mono-num text-sky-600 dark:text-sky-400">
            {totalHours} giờ
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Lịch cố định / Phát sinh</div>
          <div className="mt-1.5 text-2xl font-bold font-mono-num text-slate-900 dark:text-white">
            {activeEntries.filter((e) => e.scheduleKind === 'fixed').length} /{' '}
            {activeEntries.filter((e) => e.scheduleKind === 'adhoc').length}
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Quan trọng / Kiểm tra</div>
          <div className="mt-1.5 text-2xl font-bold font-mono-num text-teal-600 dark:text-teal-400">
            {
              activeEntries.filter((e) => e.isImportant || e.entryCategory === 'exam').length
            }
          </div>
        </div>
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
          <h2 className="text-sm font-bold text-slate-900 dark:text-white">
            Phân bố số tiết theo ngày trong tuần
          </h2>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={byDayData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#94a3b833" />
                <XAxis dataKey="name" tick={{ fontSize: 12 }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 12 }} />
                <Tooltip />
                <Bar dataKey="count" name="Số tiết" fill="#0284c7" radius={[8, 8, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="lg:col-span-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
          <h2 className="text-sm font-bold text-slate-900 dark:text-white">
            Tỷ trọng theo buổi (Sáng / Chiều / Tối)
          </h2>
          {bySessionData.length === 0 ? (
            <div className="h-64 flex items-center justify-center text-xs text-slate-500">
              Chưa có dữ liệu để vẽ biểu đồ.
            </div>
          ) : (
            <div className="h-64 w-full flex flex-col items-center">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={bySessionData}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    innerRadius={52}
                    outerRadius={82}
                    paddingAngle={4}
                  >
                    {bySessionData.map((entry, idx) => (
                      <Cell key={idx} fill={entry.color} />
                    ))}
                  </Pie>
                  <Tooltip />
                </PieChart>
              </ResponsiveContainer>
              <div className="flex flex-wrap justify-center gap-4 text-xs text-slate-600 dark:text-slate-300">
                {bySessionData.map((s) => (
                  <span key={s.name} className="inline-flex items-center gap-1.5">
                    <span
                      className="w-2.5 h-2.5 rounded-full"
                      style={{ backgroundColor: s.color }}
                    />
                    {s.name}: <strong className="font-mono-num">{s.value}</strong>
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Subject Breakdown Table */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
        <h2 className="text-sm font-bold text-slate-900 dark:text-white">
          Chi tiết theo môn học / nội dung
        </h2>
        {subjectSummary.length === 0 ? (
          <p className="text-xs text-slate-500">Chưa có dữ liệu thống kê.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs sm:text-sm">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                  <th className="py-2.5 font-semibold">Môn học / Nội dung</th>
                  <th className="py-2.5 font-semibold text-right">Số tiết</th>
                  <th className="py-2.5 font-semibold text-right">Tổng giờ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {subjectSummary.map((item) => (
                  <tr key={item.title}>
                    <td className="py-2.5 font-medium text-slate-900 dark:text-white flex items-center gap-2">
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: item.color }}
                      />
                      {item.title}
                    </td>
                    <td className="py-2.5 text-right font-mono-num text-slate-700 dark:text-slate-300">
                      {item.count}
                    </td>
                    <td className="py-2.5 text-right font-mono-num text-slate-700 dark:text-slate-300">
                      {item.hours.toFixed(1)}h
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
