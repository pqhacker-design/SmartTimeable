import React, { useEffect, useState } from 'react';
import {
  BarChart3,
  Bell,
  CalendarClock,
  CalendarDays,
  CalendarRange,
  CheckCircle2,
  CloudOff,
  Home,
  Moon,
  Plus,
  RefreshCw,
  Settings,
  Share2,
  Sun,
  Users,
  X,
} from 'lucide-react';
import { useApp } from './contexts/AppContext';
import { AuthScreen } from './components/AuthScreen';
import { EntryModal } from './components/EntryModal';
import { QuickWeekImportModal } from './components/QuickWeekImportModal';
import { OfflineIndicator, PWAInstallButton } from './components/PWAInstallButton';
import { DashboardView } from './views/DashboardView';
import { TimetableView } from './views/TimetableView';
import { PersonalCalendarView } from './views/PersonalCalendarView';
import { ShareView } from './views/ShareView';
import { PublicShareView } from './views/PublicShareView';
import { ParentPortalView } from './views/ParentPortalView';
import { RemindersView } from './views/RemindersView';
import { StatsView } from './views/StatsView';
import { SettingsView } from './views/SettingsView';
import type { NavTab, TimetableEntry } from './types/timetable';

function getShareTokenFromUrl(): string {
  if (typeof window === 'undefined') return '';
  return (new URLSearchParams(window.location.search).get('share') || '').trim();
}

export default function App() {
  const {
    user,
    authReady,
    profile,
    profileLoading,
    syncStatus,
    unreadCount,
    resolvedDark,
    setThemePreference,
    toasts,
    dismissToast,
  } = useApp();

  const [shareToken, setShareToken] = useState<string>(() => getShareTokenFromUrl());
  const [activeTab, setActiveTab] = useState<NavTab>('dashboard');
  const [entryModalOpen, setEntryModalOpen] = useState(false);
  const [editingEntry, setEditingEntry] = useState<TimetableEntry | null>(null);
  const [editingContextDateKey, setEditingContextDateKey] = useState<string | undefined>(undefined);
  const [modalDefaults, setModalDefaults] = useState<{
    dayOfWeek?: number;
    dateKey?: string;
    period?: number;
    defaultAdhoc?: boolean;
  }>({});
  const [quickImportOpen, setQuickImportOpen] = useState(false);

  useEffect(() => {
    const onPopState = () => setShareToken(getShareTokenFromUrl());
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  // Default parent accounts to ParentPortalView on first load
  useEffect(() => {
    if (profile?.role === 'parent' && activeTab === 'dashboard') {
      setActiveTab('parent');
    }
  }, [profile?.role]);

  const handleExitShareView = () => {
    const url = new URL(window.location.href);
    url.searchParams.delete('share');
    window.history.replaceState({}, '', url.pathname + url.search);
    setShareToken('');
  };

  // Public Read-Only Shared Timetable Viewer (accessible without login or app install)
  if (shareToken) {
    return (
      <>
        <PublicShareView token={shareToken} onExitShare={handleExitShareView} />
        <div className="no-print fixed top-16 right-4 z-50 flex flex-col gap-2 w-full max-w-sm pointer-events-none">
          {toasts.map((t) => (
            <div
              key={t.id}
              className="pointer-events-auto rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-3.5 shadow-lg flex items-start justify-between gap-3"
            >
              <div className="space-y-0.5 min-w-0">
                <div className="text-xs font-bold text-slate-900 dark:text-white">{t.title}</div>
                {t.body && (
                  <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed whitespace-pre-line">
                    {t.body}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => dismissToast(t.id)}
                aria-label="Đóng thông báo"
                className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          ))}
        </div>
      </>
    );
  }

  const openAddEntry = (defaults?: {
    dayOfWeek?: number;
    dateKey?: string;
    period?: number;
    defaultAdhoc?: boolean;
  }) => {
    setEditingEntry(null);
    setEditingContextDateKey(undefined);
    setModalDefaults(defaults || {});
    setEntryModalOpen(true);
  };

  const openEditEntry = (entry: TimetableEntry, contextDateKey?: string) => {
    setEditingEntry(entry);
    setEditingContextDateKey(contextDateKey);
    setModalDefaults({});
    setEntryModalOpen(true);
  };

  // Initial auth loading splash
  if (!authReady || (user && user.emailVerified && profileLoading)) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex flex-col items-center justify-center gap-3 p-6">
        <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-sky-600 to-teal-600 flex items-center justify-center text-white">
          <CalendarClock className="w-6 h-6" />
        </div>
        <p className="text-sm font-medium text-slate-600 dark:text-slate-300">
          Đang đồng bộ Smart Timetable...
        </p>
      </div>
    );
  }

  // Require login, email verification, and role profile setup
  if (!user || !user.emailVerified || !profile) {
    return (
      <>
        <AuthScreen />
        <OfflineIndicator />
      </>
    );
  }

  const isTeacher = profile.role === 'teacher' || profile.role === 'admin';
  const isParent = profile.role === 'parent';

  const navItems: Array<{ id: NavTab; label: string; shortLabel: string; Icon: React.ElementType }> =
    isParent
      ? [
          { id: 'parent', label: 'Theo dõi con', shortLabel: 'Lịch con', Icon: Users },
          { id: 'reminders', label: 'Nhắc nhở', shortLabel: 'Nhắc nhở', Icon: Bell },
          { id: 'settings', label: 'Cài đặt', shortLabel: 'Cài đặt', Icon: Settings },
        ]
      : isTeacher
        ? [
            { id: 'dashboard', label: 'Trang chủ', shortLabel: 'Trang chủ', Icon: Home },
            { id: 'timetable', label: 'Thời khóa biểu', shortLabel: 'TKB', Icon: CalendarRange },
            { id: 'share', label: 'Chia sẻ TKB', shortLabel: 'Chia sẻ', Icon: Share2 },
            { id: 'calendar', label: 'Lịch công tác', shortLabel: 'Công tác', Icon: CalendarDays },
            { id: 'reminders', label: 'Nhắc nhở', shortLabel: 'Nhắc nhở', Icon: Bell },
            { id: 'stats', label: 'Thống kê', shortLabel: 'Thống kê', Icon: BarChart3 },
            { id: 'settings', label: 'Cài đặt', shortLabel: 'Cài đặt', Icon: Settings },
          ]
        : [
            { id: 'dashboard', label: 'Trang chủ', shortLabel: 'Trang chủ', Icon: Home },
            { id: 'timetable', label: 'Thời khóa biểu', shortLabel: 'TKB', Icon: CalendarRange },
            { id: 'calendar', label: 'Lịch cá nhân', shortLabel: 'Cá nhân', Icon: CalendarDays },
            { id: 'reminders', label: 'Nhắc nhở', shortLabel: 'Nhắc nhở', Icon: Bell },
            { id: 'stats', label: 'Thống kê', shortLabel: 'Thống kê', Icon: BarChart3 },
            { id: 'settings', label: 'Cài đặt', shortLabel: 'Cài đặt', Icon: Settings },
          ];

  const mobileNavItems = isTeacher
    ? navItems.filter((item) => item.id !== 'calendar')
    : navItems;

  const currentNavLabel = navItems.find((n) => n.id === activeTab)?.label || 'Trang chủ';

  const roleLabel =
    profile.role === 'teacher'
      ? 'Giáo viên'
      : profile.role === 'admin'
        ? 'Quản trị viên'
        : profile.role === 'parent'
          ? 'Phụ huynh'
          : 'Học sinh';

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      {/* Desktop Sidebar */}
      <aside className="no-print hidden md:flex fixed inset-y-0 left-0 z-30 w-64 flex-col border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
        <div className="h-16 px-5 flex items-center gap-2.5 border-b border-slate-100 dark:border-slate-800">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-sky-600 to-teal-600 flex items-center justify-center text-white shrink-0">
            <CalendarClock className="w-5 h-5" />
          </div>
          <span className="font-bold text-base tracking-tight text-slate-900 dark:text-white whitespace-nowrap">
            Smart Timetable
          </span>
        </div>

        <nav className="flex-1 p-3.5 space-y-1 overflow-y-auto">
          {navItems.map(({ id, label, Icon }) => {
            const active = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setActiveTab(id)}
                className={`w-full flex items-center justify-between gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-sky-50 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300 font-semibold'
                    : 'text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800/60 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <span className="flex items-center gap-3 min-w-0">
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="truncate">{label}</span>
                </span>
                {id === 'reminders' && unreadCount > 0 && (
                  <span className="text-xs font-mono-num font-bold text-sky-600 dark:text-sky-400">
                    {unreadCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-100 dark:border-slate-800 space-y-3">
          <PWAInstallButton />
          <div className="flex items-center gap-2.5 px-1">
            {profile.avatarUrl ? (
              <img
                src={profile.avatarUrl}
                alt={profile.displayName}
                className="w-8 h-8 rounded-lg object-cover border border-slate-200 dark:border-slate-700 shrink-0"
              />
            ) : (
              <div className="w-8 h-8 rounded-lg bg-sky-100 dark:bg-sky-950 text-sky-700 dark:text-sky-300 text-xs font-bold flex items-center justify-center shrink-0">
                {profile.displayName.trim().slice(0, 2).toUpperCase()}
              </div>
            )}
            <div className="min-w-0">
              <div className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                {profile.displayName}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                {roleLabel}
                {profile.departmentOrClass ? ` · ${profile.departmentOrClass}` : ''}
              </div>
            </div>
          </div>
        </div>
      </aside>

      {/* Main Content Container */}
      <div className="md:pl-64 flex flex-col min-h-screen">
        {/* Top Header */}
        <header className="no-print sticky top-0 z-20 h-14 md:h-16 border-b border-slate-200 dark:border-slate-800 bg-white/90 dark:bg-slate-900/90 backdrop-blur-md px-4 sm:px-6 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="md:hidden w-8 h-8 rounded-lg bg-gradient-to-br from-sky-600 to-teal-600 flex items-center justify-center text-white shrink-0">
              <CalendarClock className="w-4 h-4" />
            </div>
            <span className="text-sm sm:text-base font-bold text-slate-900 dark:text-white truncate">
              {currentNavLabel}
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {/* Real-time Cloud Sync Status */}
            <div
              title={
                syncStatus === 'synced'
                  ? 'Dữ liệu đã đồng bộ lên Cloud Firestore'
                  : syncStatus === 'syncing'
                    ? 'Đang đồng bộ thay đổi lên máy chủ'
                    : 'Đang mất kết nối – thay đổi lưu tạm cục bộ và sẽ tự đồng bộ khi có mạng'
              }
              className={`hidden sm:inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium ${
                syncStatus === 'offline'
                  ? 'border-amber-200 dark:border-amber-900 bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300'
                  : syncStatus === 'syncing'
                    ? 'border-sky-200 dark:border-sky-900 bg-sky-50 dark:bg-sky-950/50 text-sky-700 dark:text-sky-300'
                    : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-slate-600 dark:text-slate-300'
              }`}
            >
              {syncStatus === 'offline' ? (
                <>
                  <CloudOff className="w-3.5 h-3.5" />
                  <span>Mất kết nối</span>
                </>
              ) : syncStatus === 'syncing' ? (
                <>
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  <span>Đang đồng bộ</span>
                </>
              ) : (
                <>
                  <CheckCircle2 className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" />
                  <span>Đã đồng bộ</span>
                </>
              )}
            </div>

            <button
              type="button"
              onClick={() => void setThemePreference(resolvedDark ? 'light' : 'dark')}
              aria-label="Chuyển chế độ sáng tối"
              className="p-2 rounded-xl border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 min-h-[40px] min-w-[40px] flex items-center justify-center"
            >
              {resolvedDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>

            {!isParent && (
              <button
                type="button"
                onClick={() => openAddEntry()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-sky-600 px-3.5 py-2 text-xs sm:text-sm font-semibold text-white hover:bg-sky-700 transition-colors whitespace-nowrap min-h-[40px]"
              >
                <Plus className="w-4 h-4 shrink-0" />
                <span className="hidden sm:inline">Thêm lịch</span>
              </button>
            )}
          </div>
        </header>

        {/* Active View Viewport */}
        <main className="flex-1 w-full max-w-7xl mx-auto px-4 sm:px-6 py-5 pb-24 md:pb-10">
          {activeTab === 'dashboard' && !isParent && (
            <DashboardView
              onAddEntry={openAddEntry}
              onEditEntry={openEditEntry}
              onOpenQuickImport={() => setQuickImportOpen(true)}
              onNavigate={setActiveTab}
            />
          )}
          {activeTab === 'timetable' && !isParent && (
            <TimetableView
              onAddEntry={openAddEntry}
              onEditEntry={openEditEntry}
              onOpenQuickImport={() => setQuickImportOpen(true)}
            />
          )}
          {activeTab === 'share' && isTeacher && <ShareView />}
          {activeTab === 'parent' && isParent && <ParentPortalView />}
          {activeTab === 'calendar' && !isParent && (
            <PersonalCalendarView onAddEntry={openAddEntry} onEditEntry={openEditEntry} />
          )}
          {activeTab === 'reminders' && <RemindersView />}
          {activeTab === 'stats' && !isParent && <StatsView />}
          {activeTab === 'settings' && <SettingsView />}
        </main>
      </div>

      {/* Mobile Fixed Bottom Navigation Bar (<= 15% viewport height with header) */}
      <nav className="no-print md:hidden fixed bottom-0 left-0 right-0 z-30 border-t border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md pb-safe">
        <div
          className={`grid h-14 items-center ${
            mobileNavItems.length === 3 ? 'grid-cols-3' : 'grid-cols-6'
          }`}
        >
          {mobileNavItems.map(({ id, shortLabel, Icon }) => {
            const active = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setActiveTab(id)}
                className={`relative flex flex-col items-center justify-center h-full px-1 transition-colors ${
                  active
                    ? 'text-sky-600 dark:text-sky-400'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                <Icon className="w-5 h-5" />
                <span className="text-[10px] font-medium mt-0.5 truncate max-w-full">
                  {shortLabel}
                </span>
                {id === 'reminders' && unreadCount > 0 && (
                  <span className="absolute top-1 right-2 text-[9px] font-mono-num font-bold bg-sky-600 text-white rounded-full min-w-[15px] h-[15px] px-1 flex items-center justify-center">
                    {unreadCount > 9 ? '9+' : unreadCount}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </nav>

      {/* Modals */}
      <EntryModal
        open={entryModalOpen}
        initialEntry={editingEntry}
        contextDateKey={editingContextDateKey}
        defaultDayOfWeek={modalDefaults.dayOfWeek}
        defaultDateKey={modalDefaults.dateKey}
        defaultPeriod={modalDefaults.period}
        defaultAdhoc={modalDefaults.defaultAdhoc}
        onClose={() => setEntryModalOpen(false)}
      />

      <QuickWeekImportModal
        open={quickImportOpen}
        onClose={() => setQuickImportOpen(false)}
      />

      {/* In-App Toast Stack */}
      <div className="no-print fixed top-16 right-4 z-50 flex flex-col gap-2 w-full max-w-sm pointer-events-none">
        {toasts.map((t) => (
          <div
            key={t.id}
            className="pointer-events-auto rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-3.5 shadow-lg flex items-start justify-between gap-3"
          >
            <div className="space-y-0.5 min-w-0">
              <div className="text-xs font-bold text-slate-900 dark:text-white">{t.title}</div>
              {t.body && (
                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed whitespace-pre-line">
                  {t.body}
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={() => dismissToast(t.id)}
              aria-label="Đóng thông báo"
              className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        ))}
      </div>

      <OfflineIndicator />
    </div>
  );
}
