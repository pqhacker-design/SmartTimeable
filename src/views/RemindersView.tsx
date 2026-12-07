import React, { useEffect, useMemo, useState } from 'react';
import {
  Bell,
  BellRing,
  Check,
  CheckCheck,
  Info,
  Laptop,
  Repeat,
  Save,
  Send,
  Smartphone,
  Star,
  Trash2,
  Volume2,
  Vibrate,
} from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import {
  NOTIFICATION_TYPE_LABELS,
  REMINDER_OFFSET_OPTIONS,
  type ReminderSettings,
} from '../types/timetable';
import {
  detectPlatformInfo,
  getOrCreateDeviceId,
  playNotificationChime,
  sendServerTestPush,
  triggerDeviceVibration,
} from '../lib/pushService';
import { getEntriesForDate, getWeeklySummaryInfo } from '../lib/dateUtils';
import {
  buildSessionNotificationContent,
  getSampleSessionNotification,
} from '../lib/sessionNotification';
import type { SessionType } from '../types/timetable';

export const RemindersView: React.FC = () => {
  const {
    profile,
    entries,
    linkedStudentEntries,
    notifications,
    devices,
    unreadCount,
    updateUserProfile,
    markNotificationRead,
    toggleNotificationImportant,
    deleteNotification,
    markAllNotificationsRead,
    registerCurrentDeviceForPush,
    removeDevice,
    toggleDeviceEnabled,
    logNotification,
    pushToast,
  } = useApp();

  const [tab, setTab] = useState<'config' | 'history' | 'devices'>('config');
  const [settings, setSettings] = useState<ReminderSettings | null>(
    () => profile?.reminderSettings || null
  );
  const [saving, setSaving] = useState(false);
  const [pushBusy, setPushBusy] = useState(false);
  const [testBusy, setTestBusy] = useState(false);
  const [historyFilter, setHistoryFilter] = useState<'all' | 'unread' | 'important'>('all');
  const [previewSession, setPreviewSession] = useState<SessionType>(() =>
    new Date().getHours() < 12 ? 'morning' : 'afternoon'
  );

  useEffect(() => {
    if (profile?.reminderSettings) {
      setSettings(profile.reminderSettings);
    }
  }, [profile?.reminderSettings]);

  const platformInfo = useMemo(() => detectPlatformInfo(), []);
  const currentDeviceId = useMemo(() => getOrCreateDeviceId(), []);
  const isTeacher = profile?.role === 'teacher' || profile?.role === 'admin';
  const activeEntries = profile?.role === 'parent' ? linkedStudentEntries : entries;
  const weeklySummary = useMemo(
    () => getWeeklySummaryInfo(activeEntries, new Date()),
    [activeEntries]
  );

  const isCurrentDevicePushSubscribed = useMemo(
    () =>
      devices.some(
        (d) => d.id === currentDeviceId && d.enabled && Boolean(d.pushEndpoint)
      ),
    [devices, currentDeviceId]
  );

  const sessionPreview = useMemo(() => {
    const role = profile?.role || 'student';
    const todayItems = getEntriesForDate(activeEntries, new Date(), false).filter(
      (e) => e.session === previewSession
    );
    if (todayItems.length > 0) {
      return {
        ...buildSessionNotificationContent(previewSession, todayItems, role),
        isLive: true,
      };
    }
    return {
      ...getSampleSessionNotification(previewSession, role),
      isLive: false,
    };
  }, [activeEntries, previewSession, profile?.role]);

  const filteredNotifications = useMemo(() => {
    return notifications.filter((n) => {
      if (historyFilter === 'unread') return !n.isRead;
      if (historyFilter === 'important') return n.isImportant;
      return true;
    });
  }, [notifications, historyFilter]);

  if (!settings) return null;

  const toggleOffset = (minutes: number) => {
    setSettings((prev) => {
      if (!prev) return prev;
      const exists = prev.offsetsMinutes.includes(minutes);
      const next = exists
        ? prev.offsetsMinutes.filter((m) => m !== minutes)
        : [...prev.offsetsMinutes, minutes].sort((a, b) => a - b);
      return { ...prev, offsetsMinutes: next };
    });
  };

  const handleSaveSettings = async () => {
    setSaving(true);
    try {
      await updateUserProfile({ reminderSettings: settings });
      pushToast({
        title: 'Đã lưu cấu hình nhắc lịch',
        body: 'Lịch nhắc sẽ tự động đồng bộ với trình duyệt và máy chủ đẩy thông báo.',
        variant: 'success',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleEnablePush = async () => {
    setPushBusy(true);
    try {
      const res = await registerCurrentDeviceForPush();
      pushToast({
        title: res.ok ? 'Đăng ký thông báo đẩy thành công' : 'Cần cấp quyền thông báo',
        body: res.message,
        variant: res.ok ? 'success' : 'warning',
      });
    } finally {
      setPushBusy(false);
    }
  };

  const handleSendServerTest = async () => {
    setTestBusy(true);
    try {
      if (settings.soundEnabled) playNotificationChime();
      if (settings.vibrationEnabled) triggerDeviceVibration();

      const res = await sendServerTestPush(sessionPreview.title, sessionPreview.body);

      if (res.ok) {
        pushToast({
          title: `Đã gửi Web Push tới ${res.delivered || 1} thiết bị`,
          body: `${sessionPreview.title}\n${sessionPreview.body}`,
          variant: 'success',
        });
        await logNotification({
          title: sessionPreview.title,
          body: sessionPreview.body,
          type: 'session',
          channel: 'server_push',
          dedupeKey: `test:${Date.now()}`,
        });
      } else {
        pushToast({
          title: 'Chưa thể gửi Web Push từ máy chủ',
          body: res.error || 'Hãy nhấn "Bật & Đăng ký thiết bị này" trước khi thử nghiệm.',
          variant: 'warning',
        });
      }
    } finally {
      setTestBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-lg sm:text-xl font-bold text-slate-900 dark:text-white">
            Hệ thống nhắc nhở thông minh
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Nhắc tự động theo buổi (Sáng, Chiều, Tối), trước từng tiết và đồng bộ đẩy đa nền tảng.
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-200/70 dark:bg-slate-800/80">
          <button
            type="button"
            onClick={() => setTab('config')}
            className={`px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
              tab === 'config'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            Cài đặt nhắc
          </button>
          <button
            type="button"
            onClick={() => setTab('devices')}
            className={`px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
              tab === 'devices'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            Đẩy & Thiết bị ({devices.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('history')}
            className={`px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
              tab === 'history'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            Lịch sử {unreadCount > 0 ? `(${unreadCount})` : ''}
          </button>
        </div>
      </div>

      {/* TAB 1: REMINDER CONFIGURATION */}
      {tab === 'config' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-8 space-y-5">
            {/* Master Toggle + Session Reminders */}
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-5">
              <div className="flex items-center justify-between gap-4 pb-4 border-b border-slate-100 dark:border-slate-800">
                <div>
                  <h2 className="text-base font-bold text-slate-900 dark:text-white">
                    Kích hoạt nhắc lịch tự động
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Tự động kiểm tra lịch hôm nay và bỏ qua các tiết đã hủy/nghỉ.
                  </p>
                </div>
                <label className="relative inline-flex items-center cursor-pointer">
                  <input
                    type="checkbox"
                    checked={settings.enabled}
                    onChange={(e) => setSettings({ ...settings, enabled: e.target.checked })}
                    className="sr-only peer"
                  />
                  <div className="w-11 h-6 bg-slate-200 dark:bg-slate-700 rounded-full peer peer-checked:bg-sky-600 after:content-[''] after:absolute after:top-0.5 after:left-0.5 after:bg-white after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:after:translate-x-5" />
                </label>
              </div>

              {/* Weekly Automatic Repeat Status */}
              <div className="rounded-xl border border-teal-200 dark:border-teal-900/70 bg-teal-50/60 dark:bg-teal-950/25 p-3.5 flex items-start gap-3">
                <Repeat className="w-4 h-4 text-teal-600 dark:text-teal-400 shrink-0 mt-0.5" />
                <div className="text-xs text-teal-950 dark:text-teal-100 space-y-1 leading-relaxed">
                  <div className="font-bold">
                    Tự động báo lại hàng tuần ({weeklySummary.recurringCount} lịch cố định đang hoạt động)
                  </div>
                  <p className="text-teal-800 dark:text-teal-200">
                    Nếu thời khóa biểu không thay đổi, hệ thống tự động lặp lại thông báo mỗi tuần và gửi bản tin tổng hợp vào sáng Thứ Hai lúc <span className="font-mono-num font-semibold">{settings.morningTime}</span>. Khi bạn chỉnh sửa một tiết với chế độ <strong>Tuần này và các tuần tiếp theo</strong>, lịch nhắc cho mọi tuần sau cũng tự động cập nhật theo.
                  </p>
                </div>
              </div>

              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    1. Nhắc lịch theo buổi qua Web Push (Sáng · Chiều · Tối)
                  </h3>
                  <span
                    className={`inline-flex items-center gap-1 rounded-lg px-2 py-0.5 text-[11px] font-semibold ${
                      isCurrentDevicePushSubscribed && settings.channels.push
                        ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'
                        : 'bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300'
                    }`}
                  >
                    <BellRing className="w-3 h-3" />
                    {isCurrentDevicePushSubscribed && settings.channels.push
                      ? 'Web Push sẵn sàng'
                      : 'Cần bật Web Push'}
                  </span>
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Máy chủ tự động đẩy thông báo Web Push ngắn gọn liệt kê từng tiết của buổi đó (chỉ gửi khi có lịch).
                </p>

                {(!isCurrentDevicePushSubscribed || !settings.channels.push) && (
                  <div className="rounded-xl border border-sky-200 dark:border-sky-900/70 bg-sky-50/60 dark:bg-sky-950/30 p-3 flex flex-wrap items-center justify-between gap-2.5">
                    <p className="text-xs text-sky-900 dark:text-sky-200">
                      Để nhận thông báo theo buổi ngay cả khi đóng ứng dụng, hãy bật Web Push cho thiết bị này.
                    </p>
                    <button
                      type="button"
                      disabled={pushBusy}
                      onClick={() => {
                        if (!settings.channels.push) {
                          setSettings({
                            ...settings,
                            channels: { ...settings.channels, push: true },
                          });
                        }
                        void handleEnablePush();
                      }}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-sky-700 disabled:opacity-60 shrink-0"
                    >
                      <Bell className="w-3.5 h-3.5" />
                      {pushBusy ? 'Đang bật...' : 'Bật Web Push ngay'}
                    </button>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  {(
                    [
                      {
                        label: 'Buổi sáng',
                        enabledKey: 'morningSessionReminder' as const,
                        timeKey: 'morningTime' as const,
                      },
                      {
                        label: 'Buổi chiều',
                        enabledKey: 'afternoonSessionReminder' as const,
                        timeKey: 'afternoonTime' as const,
                      },
                      {
                        label: 'Buổi tối',
                        enabledKey: 'eveningSessionReminder' as const,
                        timeKey: 'eveningTime' as const,
                      },
                    ]
                  ).map((item) => (
                    <div
                      key={item.label}
                      className="rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 space-y-2.5"
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-slate-800 dark:text-slate-100">
                          {item.label}
                        </span>
                        <input
                          type="checkbox"
                          checked={settings[item.enabledKey]}
                          onChange={(e) =>
                            setSettings({ ...settings, [item.enabledKey]: e.target.checked })
                          }
                          className="w-4 h-4 accent-sky-600 rounded"
                        />
                      </div>
                      <input
                        type="time"
                        disabled={!settings[item.enabledKey]}
                        value={settings[item.timeKey]}
                        onChange={(e) =>
                          setSettings({ ...settings, [item.timeKey]: e.target.value })
                        }
                        className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-sm font-mono-num disabled:opacity-45"
                      />
                    </div>
                  ))}
                </div>
              </div>

              {/* Per-period offsets */}
              <div className="space-y-3 pt-2 border-t border-slate-100 dark:border-slate-800">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  2. Nhắc trước từng tiết học / tiết dạy (chọn nhiều mốc)
                </h3>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                  {REMINDER_OFFSET_OPTIONS.map((opt) => {
                    const active = settings.offsetsMinutes.includes(opt.minutes);
                    return (
                      <button
                        key={opt.minutes}
                        type="button"
                        onClick={() => toggleOffset(opt.minutes)}
                        className={`flex items-center justify-between rounded-xl border px-3.5 py-2.5 text-xs font-semibold transition-colors ${
                          active
                            ? 'border-sky-600 bg-sky-50 dark:bg-sky-950/50 text-sky-700 dark:text-sky-300'
                            : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                        }`}
                      >
                        <span>{opt.label}</span>
                        {active && <Check className="w-4 h-4 shrink-0" />}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Sound & Vibration & Channels */}
              <div className="space-y-3 pt-2 border-t border-slate-100 dark:border-slate-800">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  3. Kênh gửi, âm thanh & rung
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <label className="flex items-center justify-between rounded-xl border border-slate-200 dark:border-slate-800 p-3 cursor-pointer">
                    <span className="flex items-center gap-2 text-xs font-semibold text-slate-800 dark:text-slate-200">
                      <Volume2 className="w-4 h-4 text-sky-600" />
                      Âm thanh thông báo
                    </span>
                    <input
                      type="checkbox"
                      checked={settings.soundEnabled}
                      onChange={(e) =>
                        setSettings({ ...settings, soundEnabled: e.target.checked })
                      }
                      className="w-4 h-4 accent-sky-600"
                    />
                  </label>

                  <label className="flex items-center justify-between rounded-xl border border-slate-200 dark:border-slate-800 p-3 cursor-pointer">
                    <span className="flex items-center gap-2 text-xs font-semibold text-slate-800 dark:text-slate-200">
                      <Vibrate className="w-4 h-4 text-teal-600" />
                      Rung thiết bị (nếu hỗ trợ)
                    </span>
                    <input
                      type="checkbox"
                      checked={settings.vibrationEnabled}
                      onChange={(e) =>
                        setSettings({ ...settings, vibrationEnabled: e.target.checked })
                      }
                      className="w-4 h-4 accent-sky-600"
                    />
                  </label>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-1">
                  <label className="flex items-center justify-between rounded-xl bg-slate-50 dark:bg-slate-800/60 p-3 cursor-pointer">
                    <span className="text-xs font-medium text-slate-700 dark:text-slate-200">
                      Trong ứng dụng
                    </span>
                    <input
                      type="checkbox"
                      checked={settings.channels.inApp}
                      onChange={(e) =>
                        setSettings({
                          ...settings,
                          channels: { ...settings.channels, inApp: e.target.checked },
                        })
                      }
                      className="w-4 h-4 accent-sky-600"
                    />
                  </label>

                  <label className="flex items-center justify-between rounded-xl bg-slate-50 dark:bg-slate-800/60 p-3 cursor-pointer">
                    <span className="text-xs font-medium text-slate-700 dark:text-slate-200">
                      Thông báo trình duyệt
                    </span>
                    <input
                      type="checkbox"
                      checked={settings.channels.browser}
                      onChange={(e) =>
                        setSettings({
                          ...settings,
                          channels: { ...settings.channels, browser: e.target.checked },
                        })
                      }
                      className="w-4 h-4 accent-sky-600"
                    />
                  </label>

                  <label className="flex items-center justify-between rounded-xl bg-slate-50 dark:bg-slate-800/60 p-3 cursor-pointer">
                    <span className="text-xs font-medium text-slate-700 dark:text-slate-200">
                      Đẩy từ máy chủ
                    </span>
                    <input
                      type="checkbox"
                      checked={settings.channels.push}
                      onChange={(e) =>
                        setSettings({
                          ...settings,
                          channels: { ...settings.channels, push: e.target.checked },
                        })
                      }
                      className="w-4 h-4 accent-sky-600"
                    />
                  </label>
                </div>
              </div>

              <div className="flex justify-end pt-2">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleSaveSettings()}
                  className="inline-flex items-center gap-2 rounded-xl bg-sky-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-sky-700 disabled:opacity-60"
                >
                  <Save className="w-4 h-4" />
                  {saving ? 'Đang lưu...' : 'Lưu cài đặt nhắc lịch'}
                </button>
              </div>
            </div>
          </div>

          {/* Right Column: Sample preview & 3-layer explanation */}
          <div className="lg:col-span-4 space-y-4">
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <BellRing className="w-4 h-4 text-sky-600" />
                  Mẫu Web Push nhắc buổi
                </h3>
                <div className="flex items-center gap-1 rounded-lg bg-slate-100 dark:bg-slate-800 p-0.5 text-[11px] font-semibold">
                  {(
                    [
                      { id: 'morning' as const, label: 'Sáng' },
                      { id: 'afternoon' as const, label: 'Chiều' },
                    ]
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setPreviewSession(opt.id)}
                      className={`px-2 py-0.5 rounded-md transition-colors ${
                        previewSession === opt.id
                          ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                          : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2.5 text-xs">
                <div className="rounded-xl border border-slate-200/80 dark:border-slate-700/80 bg-slate-50 dark:bg-slate-800/60 p-3.5 space-y-1.5">
                  <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                    <span className="font-mono-num">
                      {previewSession === 'morning' ? settings.morningTime : settings.afternoonTime} · Web Push
                    </span>
                    <span>{sessionPreview.isLive ? 'Theo lịch hôm nay' : 'Mẫu minh họa'}</span>
                  </div>
                  <div className="font-bold text-slate-900 dark:text-white">
                    {sessionPreview.title}
                  </div>
                  <p className="text-slate-700 dark:text-slate-200 whitespace-pre-line leading-relaxed font-medium">
                    {sessionPreview.body}
                  </p>
                </div>

                <button
                  type="button"
                  disabled={testBusy}
                  onClick={() => void handleSendServerTest()}
                  className="w-full inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-60"
                >
                  <Send className="w-3.5 h-3.5 text-teal-600" />
                  {testBusy ? 'Đang gửi Web Push...' : 'Gửi thử Web Push mẫu này'}
                </button>

                <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 p-3 space-y-1">
                  <div className="font-semibold text-slate-900 dark:text-white">
                    Nhắc trước tiết ({settings.offsetsMinutes[0] || 15} phút)
                  </div>
                  <p className="text-slate-600 dark:text-slate-300">
                    {isTeacher
                      ? 'Bạn sắp có tiết dạy Toán lớp 8A vào lúc 07:00 tại phòng 203.'
                      : 'Hôm nay bạn có tiết Toán lớp 10A1 vào lúc 07:00 tại phòng 302.'}
                  </p>
                </div>
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-2.5 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              <div className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                <Info className="w-4 h-4 text-teal-600" />
                Phân biệt 3 cơ chế thông báo
              </div>
              <p>
                <strong>1. Trong ứng dụng:</strong> Hiển thị trực tiếp trên màn hình và lưu vào lịch sử Firestore.
              </p>
              <p>
                <strong>2. Trình duyệt:</strong> Dùng Notification API khi tab trình duyệt đang mở.
              </p>
              <p>
                <strong>3. Đẩy từ máy chủ (Web Push / FCM):</strong> Bộ lập lịch trên máy chủ gửi qua Service Worker ngay cả khi bạn đã đóng tab (trong phạm vi quyền thông báo & nền tảng cho phép).
              </p>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: MULTI-DEVICE PUSH REGISTRATION & PLATFORM GUIDE */}
      {tab === 'devices' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 space-y-4">
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="text-base font-bold text-slate-900 dark:text-white">
                    Thiết bị hiện tại
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    {platformInfo.deviceName} · Quyền thông báo:{' '}
                    <span className="font-semibold text-slate-800 dark:text-slate-200">
                      {platformInfo.permissionState === 'granted'
                        ? 'Đã cấp quyền'
                        : platformInfo.permissionState === 'denied'
                          ? 'Đang bị chặn'
                          : platformInfo.permissionState === 'default'
                            ? 'Chưa yêu cầu'
                            : 'Không hỗ trợ'}
                    </span>
                  </p>
                </div>
              </div>

              {platformInfo.iosNeedsHomeScreen && (
                <div className="rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 p-3.5 text-xs text-amber-900 dark:text-amber-200 leading-relaxed">
                  <strong>Lưu ý dành cho iPhone / iPad (iOS/iPadOS):</strong> Apple chỉ hỗ trợ thông báo đẩy Web Push cho PWA đã được thêm vào màn hình chính. Hãy nhấn biểu tượng Chia sẻ trong Safari → <strong>Thêm vào MH chính</strong>, sau đó mở ứng dụng từ biểu tượng ngoài màn hình chính để đăng ký.
                </div>
              )}

              {platformInfo.permissionState === 'denied' && (
                <div className="rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 p-3.5 text-xs text-red-700 dark:text-red-300 leading-relaxed">
                  Trình duyệt đang chặn quyền thông báo cho trang này. Hãy nhấn vào biểu tượng ổ khóa trên thanh địa chỉ trình duyệt → Thông báo → Chọn <strong>Cho phép</strong>, sau đó tải lại trang.
                </div>
              )}

              <div className="flex flex-wrap gap-2.5">
                <button
                  type="button"
                  disabled={pushBusy}
                  onClick={() => void handleEnablePush()}
                  className="inline-flex items-center gap-2 rounded-xl bg-sky-600 px-4 py-2.5 text-xs sm:text-sm font-semibold text-white hover:bg-sky-700 disabled:opacity-60"
                >
                  <Bell className="w-4 h-4" />
                  {pushBusy ? 'Đang đăng ký...' : 'Bật & Đăng ký thông báo đẩy cho thiết bị này'}
                </button>

                <button
                  type="button"
                  disabled={testBusy}
                  onClick={() => void handleSendServerTest()}
                  className="inline-flex items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-4 py-2.5 text-xs sm:text-sm font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-60"
                >
                  <Send className="w-4 h-4 text-teal-600" />
                  {testBusy ? 'Đang gửi...' : 'Gửi đẩy thử nghiệm từ máy chủ'}
                </button>
              </div>
            </div>

            {/* Registered Devices List */}
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3.5">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Danh sách thiết bị đã đăng ký ({devices.length})
              </h3>
              {devices.length === 0 ? (
                <p className="text-xs text-slate-500">
                  Chưa có thiết bị nào được đăng ký. Một tài khoản có thể nhận thông báo đồng thời trên điện thoại, máy tính bảng và máy tính.
                </p>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800">
                  {devices.map((dev) => {
                    const isCurrent = dev.id === currentDeviceId;
                    const Icon =
                      dev.platform === 'android' || dev.platform === 'ios'
                        ? Smartphone
                        : Laptop;
                    return (
                      <div
                        key={dev.id}
                        className="py-3 flex items-center justify-between gap-3"
                      >
                        <div className="flex items-start gap-3 min-w-0">
                          <Icon className="w-5 h-5 text-sky-600 shrink-0 mt-0.5" />
                          <div className="min-w-0">
                            <div className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                              {dev.deviceName} {isCurrent ? '(Thiết bị này)' : ''}
                            </div>
                            <div className="text-xs text-slate-500 dark:text-slate-400">
                              {dev.pushEndpoint ? 'Đã kết nối Web Push' : 'Chỉ thông báo trình duyệt'}
                              {dev.fcmToken ? ' · Đã có FCM Token' : ''}
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <input
                            type="checkbox"
                            checked={dev.enabled}
                            onChange={(e) => void toggleDeviceEnabled(dev.id, e.target.checked)}
                            aria-label="Bật tắt thiết bị"
                            className="w-4 h-4 accent-sky-600"
                          />
                          <button
                            type="button"
                            onClick={() => void removeDevice(dev.id)}
                            aria-label="Xóa thiết bị"
                            className="p-2 rounded-lg text-slate-400 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-950/30"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Right Column: Honest Platform Compatibility & Limits */}
          <div className="lg:col-span-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3.5 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              Khả năng hỗ trợ đa nền tảng & Giới hạn kỹ thuật
            </h3>
            <ul className="space-y-2 list-disc pl-4">
              <li>
                <strong>Android:</strong> Hỗ trợ đầy đủ Web Push trên Chrome, Edge và ứng dụng PWA đã cài đặt.
              </li>
              <li>
                <strong>Windows:</strong> Hỗ trợ Chrome, Edge và PWA cài đặt trên màn hình chính.
              </li>
              <li>
                <strong>macOS:</strong> Hỗ trợ Safari 16+, Chrome, Edge và Firefox.
              </li>
              <li>
                <strong>iPhone / iPad:</strong> Hỗ trợ Web Push từ iOS/iPadOS 16.4+ khi đã thêm PWA vào màn hình chính và cấp quyền thông báo.
              </li>
            </ul>
            <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 p-3.5 space-y-1.5">
              <p className="font-semibold text-slate-900 dark:text-white">
                Minh bạch giới hạn hệ điều hành
              </p>
              <p>
                Thông báo đẩy từ máy chủ phụ thuộc vào quyền thông báo của người dùng, kết nối mạng, và chính sách quản lý pin của hệ điều hành. Nếu người dùng bật chế độ Không làm phiền, tắt hoàn toàn tiến trình trình duyệt (force-stop) hoặc thu hồi quyền thông báo, hệ điều hành có thể trì hoãn hoặc ẩn thông báo nền.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: NOTIFICATION HISTORY */}
      {tab === 'history' && (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-1.5">
              {(
                [
                  { id: 'all', label: `Tất cả (${notifications.length})` },
                  { id: 'unread', label: `Chưa đọc (${unreadCount})` },
                  {
                    id: 'important',
                    label: `Quan trọng (${notifications.filter((n) => n.isImportant).length})`,
                  },
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setHistoryFilter(f.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                    historyFilter === f.id
                      ? 'bg-sky-600 text-white'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>

            {unreadCount > 0 && (
              <button
                type="button"
                onClick={() => void markAllNotificationsRead()}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-sky-600 dark:text-sky-400 hover:underline"
              >
                <CheckCheck className="w-4 h-4" />
                Đánh dấu tất cả đã đọc
              </button>
            )}
          </div>

          {filteredNotifications.length === 0 ? (
            <div className="py-10 text-center text-sm text-slate-500">
              Chưa có thông báo nào trong mục này.
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {filteredNotifications.map((item) => {
                const sentTime = item.sentAt?.toDate
                  ? item.sentAt.toDate().toLocaleString('vi-VN')
                  : 'Vừa xong';
                const channelLabel =
                  item.channel === 'server_push'
                    ? 'Đẩy từ máy chủ'
                    : item.channel === 'browser'
                      ? 'Trình duyệt'
                      : 'Trong ứng dụng';

                return (
                  <div
                    key={item.id}
                    className={`py-3.5 flex items-start justify-between gap-3 ${
                      !item.isRead ? 'bg-sky-50/40 dark:bg-sky-950/20 -mx-3 px-3 rounded-xl' : ''
                    }`}
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-x-2 text-[11px] text-slate-500 dark:text-slate-400">
                        <span className="font-semibold text-sky-600 dark:text-sky-400">
                          {NOTIFICATION_TYPE_LABELS[item.type]}
                        </span>
                        <span>·</span>
                        <span>{channelLabel}</span>
                        <span>·</span>
                        <span className="font-mono-num">{sentTime}</span>
                      </div>
                      <div className="text-sm font-bold text-slate-900 dark:text-white">
                        {item.title}
                      </div>
                      <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed whitespace-pre-line">
                        {item.body}
                      </p>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => void markNotificationRead(item.id, !item.isRead)}
                        title={item.isRead ? 'Đánh dấu chưa đọc' : 'Đánh dấu đã đọc'}
                        className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                      >
                        <Check className={`w-4 h-4 ${item.isRead ? 'text-teal-600' : ''}`} />
                      </button>
                      <button
                        type="button"
                        onClick={() => void toggleNotificationImportant(item.id, !item.isImportant)}
                        title="Đánh dấu quan trọng"
                        className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                      >
                        <Star
                          className={`w-4 h-4 ${
                            item.isImportant ? 'fill-amber-500 text-amber-500' : ''
                          }`}
                        />
                      </button>
                      <button
                        type="button"
                        onClick={() => void deleteNotification(item.id)}
                        title="Xóa thông báo"
                        className="p-2 rounded-lg text-slate-400 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-950/30"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
