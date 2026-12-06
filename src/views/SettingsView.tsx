import React, { useEffect, useState } from 'react';
import {
  EmailAuthProvider,
  reauthenticateWithCredential,
  updatePassword,
} from 'firebase/auth';
import {
  BookOpen,
  Check,
  Clock,
  CloudDownload,
  CloudUpload,
  Copy,
  KeyRound,
  Laptop,
  LogOut,
  Monitor,
  Moon,
  RefreshCw,
  Save,
  Shield,
  Smartphone,
  Sun,
  Trash2,
  User as UserIcon,
  Users,
  X,
} from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { auth } from '../lib/firebase';
import { exportBackupJSON } from '../lib/exportUtils';
import { PWAInstallButton } from '../components/PWAInstallButton';
import type {
  SessionHours,
  ThemePreference,
  TimetableEntry,
  UserProfile,
  UserRole,
} from '../types/timetable';

export const SettingsView: React.FC = () => {
  const {
    user,
    profile,
    isAdmin,
    currentDeviceId,
    entries,
    dailyNotes,
    devices,
    parentLinks,
    systemConfig,
    theme,
    setThemePreference,
    updateUserProfile,
    createManyEntries,
    saveDailyNote,
    remoteSignOutDevice,
    removeDevice,
    ensureStudentInviteCode,
    regenerateStudentInviteCode,
    respondParentLink,
    removeParentLink,
    saveSystemConfig,
    listAllUsersAdmin,
    updateUserRoleAdmin,
    signOut,
    pushToast,
  } = useApp();

  const [displayName, setDisplayName] = useState(profile?.displayName || '');
  const [role, setRole] = useState<UserRole>(profile?.role || 'student');
  const [schoolName, setSchoolName] = useState(profile?.schoolName || '');
  const [departmentOrClass, setDepartmentOrClass] = useState(profile?.departmentOrClass || '');
  const [phone, setPhone] = useState(profile?.phone || '');
  const [avatarUrl, setAvatarUrl] = useState(profile?.avatarUrl || '');
  const [inviteBusy, setInviteBusy] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const [sessionHours, setSessionHours] = useState<SessionHours>(
    profile?.sessionHours || {
      morningStart: '06:00',
      morningEnd: '12:00',
      afternoonStart: '12:00',
      afternoonEnd: '18:00',
      eveningStart: '18:00',
      eveningEnd: '22:30',
    }
  );
  const [savingProfile, setSavingProfile] = useState(false);

  // Change Password
  const [currentPw, setCurrentPw] = useState('');
  const [newPw, setNewPw] = useState('');
  const [pwBusy, setPwBusy] = useState(false);

  // Admin panel state
  const [adminSchool, setAdminSchool] = useState(systemConfig?.schoolName || '');
  const [adminYear, setAdminYear] = useState(systemConfig?.academicYear || '2026 - 2027');
  const [adminAnnouncement, setAdminAnnouncement] = useState(systemConfig?.announcement || '');
  const [adminPeriodMin, setAdminPeriodMin] = useState(systemConfig?.defaultPeriodDuration || 45);
  const [adminAllowReg, setAdminAllowReg] = useState(systemConfig?.allowRegistration ?? true);
  const [adminUsers, setAdminUsers] = useState<UserProfile[]>([]);
  const [loadingUsers, setLoadingUsers] = useState(false);

  useEffect(() => {
    if (!profile) return;
    setDisplayName(profile.displayName);
    setRole(profile.role);
    setSchoolName(profile.schoolName);
    setDepartmentOrClass(profile.departmentOrClass);
    setPhone(profile.phone);
    setAvatarUrl(profile.avatarUrl || '');
    setSessionHours(profile.sessionHours);
  }, [profile]);

  useEffect(() => {
    if (!systemConfig) return;
    setAdminSchool(systemConfig.schoolName);
    setAdminYear(systemConfig.academicYear);
    setAdminAnnouncement(systemConfig.announcement);
    setAdminPeriodMin(systemConfig.defaultPeriodDuration);
    setAdminAllowReg(systemConfig.allowRegistration);
  }, [systemConfig]);

  const hasPasswordProvider = Boolean(
    user?.providerData?.some((p) => p.providerId === 'password')
  );

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    try {
      await updateUserProfile({
        displayName,
        role: profile?.role === 'admin' ? undefined : role,
        schoolName,
        departmentOrClass,
        phone,
        avatarUrl,
        sessionHours,
      });
      pushToast({ title: 'Đã cập nhật thông tin cá nhân & khung giờ buổi', variant: 'success' });
    } finally {
      setSavingProfile(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !user.email) return;
    if (newPw.length < 6) {
      pushToast({ title: 'Mật khẩu mới cần tối thiểu 6 ký tự', variant: 'warning' });
      return;
    }
    setPwBusy(true);
    try {
      const cred = EmailAuthProvider.credential(user.email, currentPw);
      await reauthenticateWithCredential(user, cred);
      await updatePassword(user, newPw);
      setCurrentPw('');
      setNewPw('');
      pushToast({ title: 'Đổi mật khẩu thành công', variant: 'success' });
    } catch {
      pushToast({
        title: 'Đổi mật khẩu thất bại',
        body: 'Vui lòng kiểm tra lại mật khẩu hiện tại.',
        variant: 'error',
      });
    } finally {
      setPwBusy(false);
    }
  };

  const handleRestoreJSON = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as {
        entries?: Array<Partial<TimetableEntry>>;
        dailyNotes?: Array<{ date: string; content: string }>;
      };
      let restoredEntries = 0;
      if (Array.isArray(parsed.entries) && parsed.entries.length > 0) {
        const res = await createManyEntries(parsed.entries);
        restoredEntries = res.created;
      }
      if (Array.isArray(parsed.dailyNotes)) {
        for (const n of parsed.dailyNotes.slice(0, 60)) {
          if (n.date && typeof n.content === 'string') {
            await saveDailyNote(n.date, n.content);
          }
        }
      }
      pushToast({
        title: `Đã khôi phục ${restoredEntries} mục thời khóa biểu`,
        variant: 'success',
      });
    } catch {
      pushToast({ title: 'Tệp sao lưu JSON không hợp lệ', variant: 'error' });
    } finally {
      e.target.value = '';
    }
  };

  const handleLoadAdminUsers = async () => {
    setLoadingUsers(true);
    try {
      const list = await listAllUsersAdmin();
      setAdminUsers(list);
    } finally {
      setLoadingUsers(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg sm:text-xl font-bold text-slate-900 dark:text-white">
            Cài đặt & Quản lý tài khoản
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Đồng bộ thông tin cá nhân, khung giờ buổi, giao diện sáng/tối và sao lưu dữ liệu.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <PWAInstallButton compact />
          <button
            type="button"
            onClick={() => void signOut()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-red-200 dark:border-red-900 px-3.5 py-2 text-xs font-semibold text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30"
          >
            <LogOut className="w-4 h-4" />
            Đăng xuất
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left 7 cols: Profile + Session Hours + Password */}
        <div className="lg:col-span-7 space-y-5">
          <form
            onSubmit={handleSaveProfile}
            className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-5"
          >
            <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <UserIcon className="w-4 h-4 text-sky-600" />
              Thông tin cá nhân & Vai trò
            </h2>

            <div className="flex items-center gap-4 pb-2 border-b border-slate-100 dark:border-slate-800">
              {avatarUrl ? (
                <img
                  src={avatarUrl}
                  alt={displayName || 'Avatar'}
                  className="w-14 h-14 rounded-2xl object-cover border border-slate-200 dark:border-slate-700 shrink-0"
                />
              ) : (
                <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-sky-600 to-teal-600 text-white font-bold text-lg flex items-center justify-center shrink-0">
                  {(displayName || 'U').trim().slice(0, 2).toUpperCase()}
                </div>
              )}
              <div className="flex-1 min-w-0">
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Ảnh đại diện (URL hình ảnh https://)
                </label>
                <input
                  type="url"
                  maxLength={500}
                  value={avatarUrl}
                  onChange={(e) => setAvatarUrl(e.target.value)}
                  placeholder="https://example.com/avatar.jpg"
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 text-xs"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Họ và tên
                </label>
                <input
                  type="text"
                  required
                  maxLength={100}
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Vai trò
                </label>
                <select
                  disabled={profile?.role === 'admin'}
                  value={role}
                  onChange={(e) => setRole(e.target.value as UserRole)}
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm disabled:opacity-60"
                >
                  <option value="teacher">Giáo viên</option>
                  <option value="student">Học sinh</option>
                  <option value="parent">Phụ huynh</option>
                  {profile?.role === 'admin' && <option value="admin">Quản trị viên (Admin)</option>}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Trường học
                </label>
                <input
                  type="text"
                  maxLength={150}
                  value={schoolName}
                  onChange={(e) => setSchoolName(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  {role === 'teacher' ? 'Tổ chuyên môn' : role === 'parent' ? 'Ghi chú phụ huynh' : 'Lớp học'}
                </label>
                <input
                  type="text"
                  maxLength={100}
                  value={departmentOrClass}
                  onChange={(e) => setDepartmentOrClass(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Số điện thoại
                </label>
                <input
                  type="tel"
                  maxLength={30}
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Email đăng nhập
                </label>
                <input
                  type="email"
                  disabled
                  value={profile?.email || ''}
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 px-3.5 py-2 text-sm text-slate-500"
                />
              </div>
            </div>

            {/* Session Time Ranges */}
            <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-3">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Clock className="w-4 h-4 text-teal-600" />
                Khung giờ tự động xác định buổi (Sáng / Chiều / Tối)
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3 space-y-2">
                  <div className="font-semibold">Buổi sáng</div>
                  <div className="flex items-center gap-1.5">
                    <input
                      type="time"
                      value={sessionHours.morningStart}
                      onChange={(e) =>
                        setSessionHours({ ...sessionHours, morningStart: e.target.value })
                      }
                      className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1 font-mono-num"
                    />
                    <span>–</span>
                    <input
                      type="time"
                      value={sessionHours.morningEnd}
                      onChange={(e) =>
                        setSessionHours({ ...sessionHours, morningEnd: e.target.value })
                      }
                      className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1 font-mono-num"
                    />
                  </div>
                </div>

                <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3 space-y-2">
                  <div className="font-semibold">Buổi chiều</div>
                  <div className="flex items-center gap-1.5">
                    <input
                      type="time"
                      value={sessionHours.afternoonStart}
                      onChange={(e) =>
                        setSessionHours({ ...sessionHours, afternoonStart: e.target.value })
                      }
                      className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1 font-mono-num"
                    />
                    <span>–</span>
                    <input
                      type="time"
                      value={sessionHours.afternoonEnd}
                      onChange={(e) =>
                        setSessionHours({ ...sessionHours, afternoonEnd: e.target.value })
                      }
                      className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1 font-mono-num"
                    />
                  </div>
                </div>

                <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3 space-y-2">
                  <div className="font-semibold">Buổi tối</div>
                  <div className="flex items-center gap-1.5">
                    <input
                      type="time"
                      value={sessionHours.eveningStart}
                      onChange={(e) =>
                        setSessionHours({ ...sessionHours, eveningStart: e.target.value })
                      }
                      className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1 font-mono-num"
                    />
                    <span>–</span>
                    <input
                      type="time"
                      value={sessionHours.eveningEnd}
                      onChange={(e) =>
                        setSessionHours({ ...sessionHours, eveningEnd: e.target.value })
                      }
                      className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1 font-mono-num"
                    />
                  </div>
                </div>
              </div>
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={savingProfile}
                className="inline-flex items-center gap-2 rounded-xl bg-sky-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-sky-700 disabled:opacity-60"
              >
                <Save className="w-4 h-4" />
                {savingProfile ? 'Đang lưu...' : 'Lưu thông tin'}
              </button>
            </div>
          </form>

          {/* Change Password */}
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3.5">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <KeyRound className="w-4 h-4 text-sky-600" />
              Đổi mật khẩu tài khoản
            </h2>
            {hasPasswordProvider ? (
              <form onSubmit={handleChangePassword} className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <input
                  type="password"
                  required
                  placeholder="Mật khẩu hiện tại"
                  value={currentPw}
                  onChange={(e) => setCurrentPw(e.target.value)}
                  className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                />
                <input
                  type="password"
                  required
                  minLength={6}
                  placeholder="Mật khẩu mới (≥6 ký tự)"
                  value={newPw}
                  onChange={(e) => setNewPw(e.target.value)}
                  className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                />
                <button
                  type="submit"
                  disabled={pwBusy}
                  className="rounded-xl bg-slate-900 dark:bg-sky-600 px-4 py-2 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-60"
                >
                  {pwBusy ? 'Đang đổi...' : 'Cập nhật mật khẩu'}
                </button>
              </form>
            ) : (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Bạn đang đăng nhập bằng tài khoản Google ({auth.currentUser?.email}). Mật khẩu được quản lý bảo mật trực tiếp qua Google Account.
              </p>
            )}
          </div>

          {/* Logged-in Devices & Remote Sign-out */}
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <Laptop className="w-4 h-4 text-sky-600" />
                  Thiết bị đã đăng nhập ({devices.length})
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Tài khoản hỗ trợ đăng nhập và đồng bộ tức thời trên nhiều thiết bị. Bạn có thể đăng xuất từ xa bất kỳ thiết bị nào.
                </p>
              </div>
            </div>

            {devices.length === 0 ? (
              <p className="text-xs text-slate-500">Đang ghi nhận phiên thiết bị hiện tại...</p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {[...devices]
                  .sort((a, b) => (b.lastActiveAt?.toMillis() || 0) - (a.lastActiveAt?.toMillis() || 0))
                  .map((device) => {
                    const isCurrent = device.id === currentDeviceId;
                    const isMobile = device.platform === 'android' || device.platform === 'ios';
                    const osLabel: Record<string, string> = {
                      android: 'Android',
                      ios: 'iOS / iPadOS',
                      windows: 'Windows',
                      macos: 'macOS',
                      linux: 'Linux',
                      other: 'Khác',
                    };
                    return (
                      <div
                        key={device.id}
                        className="py-3 first:pt-0 last:pb-0 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                      >
                        <div className="flex items-start gap-3 min-w-0">
                          <div className="w-9 h-9 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 flex items-center justify-center shrink-0">
                            {isMobile ? (
                              <Smartphone className="w-4 h-4" />
                            ) : (
                              <Laptop className="w-4 h-4" />
                            )}
                          </div>
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-xs font-bold text-slate-900 dark:text-white truncate">
                                {device.deviceName}
                              </span>
                              {isCurrent && (
                                <span className="text-[11px] font-semibold text-teal-700 dark:text-teal-300 bg-teal-50 dark:bg-teal-950/60 px-2 py-0.5 rounded-md">
                                  Thiết bị này
                                </span>
                              )}
                              {device.revoked && (
                                <span className="text-[11px] font-semibold text-red-700 dark:text-red-400 bg-red-50 dark:bg-red-950/50 px-2 py-0.5 rounded-md">
                                  Đã đăng xuất từ xa
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                              {osLabel[device.platform] || device.platform} · {device.browser}
                              {device.isStandalonePWA ? ' · Ứng dụng PWA' : ''}
                              {device.lastActiveAt
                                ? ` · Hoạt động: ${device.lastActiveAt.toDate().toLocaleString('vi-VN')}`
                                : ''}
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          {!device.revoked && (
                            <button
                              type="button"
                              onClick={async () => {
                                await remoteSignOutDevice(device.id);
                                pushToast({
                                  title: isCurrent
                                    ? 'Đã đăng xuất thiết bị này'
                                    : `Đã gửi lệnh đăng xuất từ xa tới ${device.deviceName}`,
                                  variant: 'info',
                                });
                              }}
                              className="inline-flex items-center gap-1 rounded-lg border border-amber-200 dark:border-amber-900 px-2.5 py-1.5 text-xs font-semibold text-amber-700 dark:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-950/40"
                            >
                              <LogOut className="w-3.5 h-3.5" />
                              Đăng xuất từ xa
                            </button>
                          )}
                          {!isCurrent && (
                            <button
                              type="button"
                              onClick={() => void removeDevice(device.id)}
                              title="Xóa khỏi danh sách"
                              className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
              </div>
            )}
          </div>

          {/* Student Invite Code & Parent Linking (Student role only) */}
          {profile?.role === 'student' && (
            <div className="rounded-2xl border border-teal-200 dark:border-teal-900 bg-white dark:bg-slate-900 p-5 space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                    <Users className="w-4 h-4 text-teal-600" />
                    Kết nối Phụ huynh (Chế độ chỉ xem)
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Cung cấp mã mời dưới đây cho phụ huynh để phụ huynh gửi yêu cầu theo dõi lịch học của bạn.
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-3">
                <span className="text-xs text-slate-500">Mã liên kết:</span>
                <code className="text-sm font-bold font-mono-num text-teal-700 dark:text-teal-300 tracking-wider flex-1">
                  {profile.inviteCode || 'Chưa tạo mã'}
                </code>
                {profile.inviteCode ? (
                  <>
                    <button
                      type="button"
                      onClick={async () => {
                        if (!profile.inviteCode) return;
                        await navigator.clipboard.writeText(profile.inviteCode);
                        setCopiedCode(true);
                        setTimeout(() => setCopiedCode(false), 2000);
                        pushToast({ title: 'Đã sao chép mã mời phụ huynh', variant: 'success' });
                      }}
                      className="inline-flex items-center gap-1 rounded-lg bg-teal-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-teal-700"
                    >
                      {copiedCode ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                      {copiedCode ? 'Đã chép' : 'Sao chép'}
                    </button>
                    <button
                      type="button"
                      disabled={inviteBusy}
                      onClick={async () => {
                        setInviteBusy(true);
                        try {
                          await regenerateStudentInviteCode();
                          pushToast({ title: 'Đã tạo mã mời phụ huynh mới', variant: 'success' });
                        } finally {
                          setInviteBusy(false);
                        }
                      }}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${inviteBusy ? 'animate-spin' : ''}`} />
                      Đổi mã
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    disabled={inviteBusy}
                    onClick={async () => {
                      setInviteBusy(true);
                      try {
                        await ensureStudentInviteCode();
                        pushToast({ title: 'Đã tạo mã mời phụ huynh', variant: 'success' });
                      } finally {
                        setInviteBusy(false);
                      }
                    }}
                    className="rounded-lg bg-teal-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-teal-700"
                  >
                    Tạo mã liên kết
                  </button>
                )}
              </div>

              {parentLinks.length > 0 && (
                <div className="space-y-2 pt-1">
                  <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Danh sách phụ huynh yêu cầu / đang theo dõi ({parentLinks.length})
                  </p>
                  <div className="divide-y divide-slate-100 dark:divide-slate-800">
                    {parentLinks.map((link) => (
                      <div
                        key={link.id}
                        className="py-2.5 flex flex-wrap items-center justify-between gap-2"
                      >
                        <div className="text-xs">
                          <span className="font-bold text-slate-900 dark:text-white">
                            {link.parentName}
                          </span>{' '}
                          <span className="text-slate-500">({link.relationship})</span>
                          <span
                            className={`ml-2 px-2 py-0.5 rounded-md text-[11px] font-semibold ${
                              link.status === 'approved'
                                ? 'bg-teal-50 dark:bg-teal-950/60 text-teal-700 dark:text-teal-300'
                                : link.status === 'pending'
                                  ? 'bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300'
                                  : 'bg-slate-100 dark:bg-slate-800 text-slate-500'
                            }`}
                          >
                            {link.status === 'approved'
                              ? 'Đang theo dõi'
                              : link.status === 'pending'
                                ? 'Chờ duyệt'
                                : 'Đã thu hồi'}
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5">
                          {link.status !== 'approved' && (
                            <button
                              type="button"
                              onClick={async () => {
                                await respondParentLink(link.id, 'approved');
                                pushToast({
                                  title: `Đã chấp nhận phụ huynh ${link.parentName}`,
                                  variant: 'success',
                                });
                              }}
                              className="inline-flex items-center gap-1 rounded-lg bg-teal-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-teal-700"
                            >
                              <Check className="w-3.5 h-3.5" />
                              Chấp nhận
                            </button>
                          )}
                          {link.status !== 'revoked' && (
                            <button
                              type="button"
                              onClick={async () => {
                                await respondParentLink(link.id, 'revoked');
                                pushToast({
                                  title: `Đã thu hồi quyền xem của ${link.parentName}`,
                                  variant: 'warning',
                                });
                              }}
                              className="inline-flex items-center gap-1 rounded-lg border border-amber-200 dark:border-amber-900 px-2.5 py-1 text-xs font-semibold text-amber-700 dark:text-amber-300"
                            >
                              <X className="w-3.5 h-3.5" />
                              Thu hồi
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => void removeParentLink(link.id)}
                            className="p-1 text-slate-400 hover:text-red-600"
                            title="Xóa"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Right 5 cols: Theme + Backup/Restore + Setup Guide */}
        <div className="lg:col-span-5 space-y-5">
          {/* Theme selector */}
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              Chế độ hiển thị (Sáng / Tối)
            </h2>
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  { id: 'light', label: 'Sáng', Icon: Sun },
                  { id: 'dark', label: 'Tối', Icon: Moon },
                  { id: 'system', label: 'Hệ thống', Icon: Monitor },
                ] as const
              ).map(({ id, label, Icon }) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => void setThemePreference(id as ThemePreference)}
                  className={`flex flex-col items-center gap-1.5 rounded-xl border py-3 text-xs font-semibold transition-colors ${
                    theme === id
                      ? 'border-sky-600 bg-sky-50 dark:bg-sky-950/50 text-sky-700 dark:text-sky-300'
                      : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  <span>{label}</span>
                </button>
              ))}
            </div>
          </div>

          {/* Backup & Restore */}
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3.5">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              Sao lưu & Khôi phục dữ liệu
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              Dữ liệu luôn tự động đồng bộ qua Cloud Firestore khi đăng nhập trên thiết bị mới. Bạn cũng có thể tải bản sao lưu JSON cục bộ bất cứ lúc nào.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => {
                  if (profile) {
                    exportBackupJSON(profile, entries, Object.values(dailyNotes));
                    pushToast({ title: 'Đã tải tệp sao lưu (.json)', variant: 'success' });
                  }
                }}
                className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <CloudDownload className="w-4 h-4 text-sky-600" />
                Sao lưu (.json)
              </button>

              <label className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer">
                <CloudUpload className="w-4 h-4 text-teal-600" />
                Khôi phục (.json)
                <input
                  type="file"
                  accept=".json"
                  onChange={(e) => void handleRestoreJSON(e)}
                  className="hidden"
                />
              </label>
            </div>
          </div>

          {/* Firebase & Vercel Deployment Guide */}
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <BookOpen className="w-4 h-4 text-sky-600" />
              Hướng dẫn cấu hình Firebase & Triển khai Vercel
            </h2>
            <div className="space-y-2">
              <p>
                <strong>1. Firebase Console:</strong> Bật <em>Google</em> và <em>Email/Password</em> trong Authentication → Sign-in method. Tạo khóa VAPID tại Project Settings → Cloud Messaging để dùng FCM (gán vào <code className="font-mono">VITE_FIREBASE_VAPID_KEY</code>).
              </p>
              <p>
                <strong>2. Bảo mật Web Push (VAPID):</strong> Chạy <code className="font-mono">npx web-push generate-vapid-keys</code> và cấu hình <code className="font-mono">VAPID_PUBLIC_KEY</code>, <code className="font-mono">VAPID_PRIVATE_KEY</code> trong biến môi trường máy chủ để giữ cố định khóa đẩy sau khi khởi động lại.
              </p>
              <p>
                <strong>3. Triển khai Vercel / Cloud Run:</strong> Đẩy mã nguồn lên GitHub → Import vào Vercel (Framework: Vite, Build: <code className="font-mono">npm run build</code>). Để bộ lập lịch thông báo chạy nền 24/7 trên Vercel, kích hoạt Vercel Cron Jobs gọi endpoint gửi nhắc lịch mỗi phút hoặc triển khai `server.ts` trên Cloud Run.
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* ADMIN MANAGEMENT PANEL (Only visible to Admin) */}
      {isAdmin && (
        <section className="rounded-2xl border border-sky-200 dark:border-sky-900 bg-white dark:bg-slate-900 p-5 sm:p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100 dark:border-slate-800">
            <div className="flex items-center gap-2.5">
              <Shield className="w-5 h-5 text-sky-600" />
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-white">
                  Quản trị hệ thống (Admin)
                </h2>
                <p className="text-xs text-slate-500">
                  Cấu hình thông báo toàn trường và phân quyền tài khoản người dùng.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => void handleLoadAdminUsers()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 px-3.5 py-2 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              <Users className="w-4 h-4 text-sky-600" />
              {loadingUsers ? 'Đang tải...' : 'Tải danh sách tài khoản'}
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Tên trường mặc định
              </label>
              <input
                type="text"
                value={adminSchool}
                onChange={(e) => setAdminSchool(e.target.value)}
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Năm học
              </label>
              <input
                type="text"
                value={adminYear}
                onChange={(e) => setAdminYear(e.target.value)}
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Thời lượng tiết chuẩn (phút)
              </label>
              <input
                type="number"
                min={15}
                max={180}
                value={adminPeriodMin}
                onChange={(e) => setAdminPeriodMin(Number(e.target.value))}
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm font-mono-num"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Thông báo toàn hệ thống (hiển thị trên Trang chủ của mọi tài khoản)
            </label>
            <input
              type="text"
              maxLength={500}
              value={adminAnnouncement}
              onChange={(e) => setAdminAnnouncement(e.target.value)}
              placeholder="VD: Lịch thi học kỳ I bắt đầu từ ngày 15/12..."
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2 text-sm"
            />
          </div>

          <div className="flex items-center justify-between gap-3">
            <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                checked={adminAllowReg}
                onChange={(e) => setAdminAllowReg(e.target.checked)}
                className="w-4 h-4 accent-sky-600"
              />
              Cho phép giáo viên và học sinh tự đăng ký tài khoản
            </label>
            <button
              type="button"
              onClick={async () => {
                await saveSystemConfig({
                  schoolName: adminSchool,
                  academicYear: adminYear,
                  announcement: adminAnnouncement,
                  defaultPeriodDuration: adminPeriodMin,
                  allowRegistration: adminAllowReg,
                });
                pushToast({ title: 'Đã lưu cấu hình hệ thống', variant: 'success' });
              }}
              className="rounded-xl bg-sky-600 px-4 py-2 text-xs font-semibold text-white hover:bg-sky-700"
            >
              Lưu cấu hình hệ thống
            </button>
          </div>

          {adminUsers.length > 0 && (
            <div className="overflow-x-auto pt-2 border-t border-slate-100 dark:border-slate-800">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="text-slate-500 border-b border-slate-200 dark:border-slate-800">
                    <th className="py-2">Họ tên</th>
                    <th className="py-2">Email</th>
                    <th className="py-2">Đơn vị / Lớp</th>
                    <th className="py-2 text-right">Vai trò</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {adminUsers.map((u) => (
                    <tr key={u.uid}>
                      <td className="py-2.5 font-semibold text-slate-900 dark:text-white">
                        {u.displayName}
                      </td>
                      <td className="py-2.5 text-slate-600 dark:text-slate-300">{u.email}</td>
                      <td className="py-2.5 text-slate-500">{u.departmentOrClass || '—'}</td>
                      <td className="py-2.5 text-right">
                        <select
                          value={u.role}
                          onChange={async (e) => {
                            const newRole = e.target.value as UserRole;
                            await updateUserRoleAdmin(u.uid, newRole);
                            setAdminUsers((prev) =>
                              prev.map((item) =>
                                item.uid === u.uid ? { ...item, role: newRole } : item
                              )
                            );
                            pushToast({ title: `Đã cập nhật vai trò cho ${u.displayName}`, variant: 'success' });
                          }}
                          className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1 text-xs"
                        >
                          <option value="teacher">Giáo viên</option>
                          <option value="student">Học sinh</option>
                          <option value="parent">Phụ huynh</option>
                          <option value="admin">Admin</option>
                        </select>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}
    </div>
  );
};
