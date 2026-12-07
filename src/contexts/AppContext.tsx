import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  onAuthStateChanged,
  signOut as firebaseSignOut,
  type User,
} from 'firebase/auth';
import {
  Timestamp,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from '../lib/firebase';
import type {
  DailyNote,
  NotificationChannel,
  NotificationItem,
  NotificationType,
  ParentStudentLink,
  ReminderSettings,
  SessionHours,
  ShareLink,
  ShareLinkStatus,
  ShareScope,
  SyncStatus,
  SystemConfig,
  ThemePreference,
  TimetableEntry,
  UserDevice,
  UserProfile,
  UserRole,
} from '../types/timetable';
import {
  BOOTSTRAPPED_ADMIN_EMAIL,
  DEFAULT_REMINDER_SETTINGS,
  DEFAULT_SESSION_HOURS,
} from '../types/timetable';
import {
  LIMITS,
  sanitizeAvatarUrl,
  sanitizeInviteCode,
  sanitizeReminderSettings,
  sanitizeSessionHours,
  sanitizeText,
  validateTimetableEntryInput,
} from '../lib/validation';
import {
  addDays,
  formatDateKey,
  formatVietnameseDate,
  getDayOfWeekMonSun,
  getEntriesForDate,
  getStartOfWeek,
  getWeeklySummaryInfo,
  isValidDateKey,
  parseDateKey,
  timeToMinutes,
} from '../lib/dateUtils';
import {
  detectPlatformInfo,
  getOrCreateDeviceId,
  playNotificationChime,
  requestAndSubscribeWebPush,
  showBrowserNotification,
  syncScheduleWithPushServer,
  triggerDeviceVibration,
  unregisterDeviceFromPushServer,
} from '../lib/pushService';
import {
  buildShareUrl,
  deriveShareKeyAndHash,
  encryptEntriesWithRawKey,
  generateShareToken,
  generateStudentInviteCode,
  projectEntriesForShare,
} from '../lib/shareCrypto';
import { buildSessionNotificationContent } from '../lib/sessionNotification';

export interface ToastMessage {
  id: string;
  title: string;
  body?: string;
  variant?: 'info' | 'success' | 'warning' | 'error';
}

export interface CreateShareLinkInput {
  name: string;
  scope: ShareScope;
  classFilter?: string;
  startDate?: string;
  endDate?: string;
  targetAudience?: string;
  hidePrivateNotes: boolean;
  hideLocation: boolean;
  expiresAt?: Date | null;
  password?: string;
}

export interface UpdateShareLinkInput {
  name?: string;
  scope?: ShareScope;
  classFilter?: string;
  startDate?: string;
  endDate?: string;
  targetAudience?: string;
  hidePrivateNotes?: boolean;
  hideLocation?: boolean;
  status?: ShareLinkStatus;
  expiresAt?: Date | null;
  newPassword?: string | null; // null removes password, non-empty sets new password, undefined keeps current
}

interface AppContextValue {
  user: User | null;
  authReady: boolean;
  profile: UserProfile | null;
  profileLoading: boolean;
  isAdmin: boolean;
  syncStatus: SyncStatus;
  currentDeviceId: string;
  entries: TimetableEntry[];
  dailyNotes: Record<string, DailyNote>;
  notifications: NotificationItem[];
  devices: UserDevice[];
  shareLinks: ShareLink[];
  parentLinks: ParentStudentLink[];
  selectedChildUid: string;
  setSelectedChildUid: (studentUid: string) => void;
  linkedStudentEntries: TimetableEntry[];
  systemConfig: SystemConfig | null;
  unreadCount: number;
  theme: ThemePreference;
  resolvedDark: boolean;
  toasts: ToastMessage[];
  pushToast: (toast: Omit<ToastMessage, 'id'>) => void;
  dismissToast: (id: string) => void;
  setThemePreference: (theme: ThemePreference) => Promise<void>;
  createInitialProfile: (data: {
    displayName: string;
    role: 'teacher' | 'student' | 'parent';
    schoolName: string;
    departmentOrClass: string;
    phone?: string;
    avatarUrl?: string;
  }) => Promise<void>;
  updateUserProfile: (patch: {
    displayName?: string;
    role?: UserRole;
    schoolName?: string;
    departmentOrClass?: string;
    phone?: string;
    avatarUrl?: string;
    theme?: ThemePreference;
    sessionHours?: SessionHours;
    reminderSettings?: ReminderSettings;
  }) => Promise<void>;
  createEntry: (
    input: Partial<TimetableEntry>
  ) => Promise<{ ok: boolean; error?: string; id?: string }>;
  createManyEntries: (
    inputs: Array<Partial<TimetableEntry>>
  ) => Promise<{ ok: boolean; created: number; error?: string }>;
  updateEntry: (
    entryId: string,
    input: Partial<TimetableEntry>
  ) => Promise<{ ok: boolean; error?: string }>;
  updateRecurringEntryWithScope: (
    entryId: string,
    input: Partial<TimetableEntry>,
    scope: 'this_and_following' | 'all_weeks' | 'only_this_date',
    contextDateKey: string
  ) => Promise<{ ok: boolean; error?: string }>;
  reactivateEntry: (entryId: string) => Promise<void>;
  deleteEntry: (entryId: string) => Promise<void>;
  deleteRecurringEntryWithScope: (
    entryId: string,
    scope: 'this_and_following' | 'all_weeks' | 'only_this_date',
    contextDateKey: string
  ) => Promise<void>;
  saveDailyNote: (dateKey: string, content: string) => Promise<void>;
  logNotification: (params: {
    title: string;
    body: string;
    type: NotificationType;
    channel: NotificationChannel;
    relatedEntryId?: string;
    dedupeKey?: string;
  }) => Promise<void>;
  markNotificationRead: (id: string, isRead: boolean) => Promise<void>;
  toggleNotificationImportant: (id: string, isImportant: boolean) => Promise<void>;
  deleteNotification: (id: string) => Promise<void>;
  markAllNotificationsRead: () => Promise<void>;
  registerCurrentDeviceForPush: () => Promise<{ ok: boolean; message: string }>;
  removeDevice: (deviceId: string) => Promise<void>;
  remoteSignOutDevice: (deviceId: string) => Promise<void>;
  toggleDeviceEnabled: (deviceId: string, enabled: boolean) => Promise<void>;
  createShareLink: (
    input: CreateShareLinkInput
  ) => Promise<{ ok: boolean; token?: string; shareUrl?: string; error?: string }>;
  updateShareLink: (
    token: string,
    patch: UpdateShareLinkInput
  ) => Promise<{ ok: boolean; error?: string }>;
  deleteShareLink: (token: string) => Promise<void>;
  ensureStudentInviteCode: () => Promise<string | null>;
  regenerateStudentInviteCode: () => Promise<string | null>;
  requestParentLinkByCode: (
    inviteCode: string,
    relationship: string
  ) => Promise<{ ok: boolean; message: string }>;
  respondParentLink: (linkId: string, status: 'approved' | 'revoked') => Promise<void>;
  removeParentLink: (linkId: string) => Promise<void>;
  saveSystemConfig: (cfg: Omit<SystemConfig, 'updatedAt' | 'updatedBy'>) => Promise<void>;
  listAllUsersAdmin: () => Promise<UserProfile[]>;
  updateUserRoleAdmin: (targetUid: string, newRole: UserRole) => Promise<void>;
  signOut: () => Promise<void>;
  refreshAuthUser: () => Promise<void>;
}

const AppContext = createContext<AppContextValue | null>(null);

function generateDocId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [profileLoading, setProfileLoading] = useState(true);
  const [isAdminDoc, setIsAdminDoc] = useState(false);
  const [entries, setEntries] = useState<TimetableEntry[]>([]);
  const [dailyNotes, setDailyNotes] = useState<Record<string, DailyNote>>({});
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [devices, setDevices] = useState<UserDevice[]>([]);
  const [shareLinks, setShareLinks] = useState<ShareLink[]>([]);
  const [parentLinks, setParentLinks] = useState<ParentStudentLink[]>([]);
  const [selectedChildUid, setSelectedChildUid] = useState<string>('');
  const [linkedStudentEntries, setLinkedStudentEntries] = useState<TimetableEntry[]>([]);
  const [systemConfig, setSystemConfig] = useState<SystemConfig | null>(null);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [hasPendingSyncWrites, setHasPendingSyncWrites] = useState(false);

  const currentDeviceId = useMemo(() => getOrCreateDeviceId(), []);
  const deviceRegisteredForUidRef = useRef<string>('');
  const shareKeysCacheRef = useRef<Record<string, string>>({});
  const lastShareSyncDigestRef = useRef<Record<string, string>>({});
  const childSnapshotInitRef = useRef<string>('');
  const childEntryUpdatedMapRef = useRef<Record<string, number>>({});

  const [localTheme, setLocalTheme] = useState<ThemePreference>(() => {
    try {
      const saved = localStorage.getItem('smart_timetable_theme') as ThemePreference | null;
      return saved === 'dark' || saved === 'light' || saved === 'system' ? saved : 'light';
    } catch {
      return 'light';
    }
  });
  const [systemPrefersDark, setSystemPrefersDark] = useState(() =>
    typeof window !== 'undefined'
      ? window.matchMedia('(prefers-color-scheme: dark)').matches
      : false
  );

  const pushToast = useCallback((toast: Omit<ToastMessage, 'id'>) => {
    const id = `t_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev.slice(-3), { ...toast, id }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((item) => item.id !== id));
    }, 5500);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  // Track online/offline state
  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  const syncStatus: SyncStatus = !isOnline
    ? 'offline'
    : hasPendingSyncWrites
      ? 'syncing'
      : 'synced';

  // Track system dark mode changes
  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const listener = (e: MediaQueryListEvent) => setSystemPrefersDark(e.matches);
    mq.addEventListener('change', listener);
    return () => mq.removeEventListener('change', listener);
  }, []);

  const theme = profile?.theme || localTheme;
  const resolvedDark = theme === 'dark' || (theme === 'system' && systemPrefersDark);

  useEffect(() => {
    const root = document.documentElement;
    if (resolvedDark) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [resolvedDark]);

  // Firebase Auth listener
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (firebaseUser) => {
      setUser(firebaseUser);
      setAuthReady(true);
      if (!firebaseUser) {
        setProfile(null);
        setProfileLoading(false);
        setEntries([]);
        setDailyNotes({});
        setNotifications([]);
        setDevices([]);
        setShareLinks([]);
        setParentLinks([]);
        setSelectedChildUid('');
        setLinkedStudentEntries([]);
        setIsAdminDoc(false);
        deviceRegisteredForUidRef.current = '';
        shareKeysCacheRef.current = {};
        lastShareSyncDigestRef.current = {};
        childSnapshotInitRef.current = '';
        childEntryUpdatedMapRef.current = {};
      }
    });
    return unsub;
  }, []);

  const uid = user?.uid || '';
  const isBootstrappedAdmin =
    Boolean(user?.emailVerified) && user?.email === BOOTSTRAPPED_ADMIN_EMAIL;
  const isAdmin = isBootstrappedAdmin || isAdminDoc || profile?.role === 'admin';

  // Subscribe to user profile & admin status
  useEffect(() => {
    if (!authReady || !uid) return;
    setProfileLoading(true);

    const profileRef = doc(db, 'users', uid);
    const unsubProfile = onSnapshot(
      profileRef,
      { includeMetadataChanges: true },
      (snap) => {
        setHasPendingSyncWrites(snap.metadata.hasPendingWrites);
        if (snap.exists()) {
          const data = snap.data() as UserProfile;
          setProfile(data);
          try {
            localStorage.setItem('smart_timetable_theme', data.theme);
          } catch {
            // ignore storage errors
          }
        } else {
          setProfile(null);
        }
        setProfileLoading(false);
      },
      (error) => {
        setProfileLoading(false);
        handleFirestoreError(error, OperationType.GET, `users/${uid}`);
      }
    );

    void getDoc(doc(db, 'admins', uid))
      .then((snap) => setIsAdminDoc(snap.exists()))
      .catch(() => setIsAdminDoc(false));

    void getDoc(doc(db, 'systemConfig', 'default'))
      .then((snap) => {
        if (snap.exists()) setSystemConfig(snap.data() as SystemConfig);
      })
      .catch(() => {
        // Ignore if not yet created by admin
      });

    return () => {
      unsubProfile();
    };
  }, [authReady, uid]);

  // Subscribe to user's subcollections only when profile exists
  const hasProfile = Boolean(profile?.uid);
  useEffect(() => {
    if (!authReady || !uid || !hasProfile) return;

    const entriesPath = `users/${uid}/entries`;
    const entriesQuery = query(
      collection(db, entriesPath),
      where('ownerId', '==', uid),
      limit(300)
    );
    const unsubEntries = onSnapshot(
      entriesQuery,
      { includeMetadataChanges: true },
      (snap) => {
        setHasPendingSyncWrites(snap.metadata.hasPendingWrites);
        const list: TimetableEntry[] = snap.docs.map((d) => ({
          ...(d.data() as Omit<TimetableEntry, 'id'>),
          id: d.id,
        }));
        setEntries(list);
      },
      (error) => handleFirestoreError(error, OperationType.LIST, entriesPath)
    );

    const notesPath = `users/${uid}/dailyNotes`;
    const notesQuery = query(
      collection(db, notesPath),
      where('ownerId', '==', uid),
      limit(120)
    );
    const unsubNotes = onSnapshot(
      notesQuery,
      (snap) => {
        const map: Record<string, DailyNote> = {};
        snap.docs.forEach((d) => {
          const note = { ...(d.data() as Omit<DailyNote, 'id'>), id: d.id };
          map[note.date] = note;
        });
        setDailyNotes(map);
      },
      (error) => handleFirestoreError(error, OperationType.LIST, notesPath)
    );

    const notifPath = `users/${uid}/notifications`;
    const notifQuery = query(
      collection(db, notifPath),
      where('ownerId', '==', uid),
      orderBy('sentAt', 'desc'),
      limit(100)
    );
    const unsubNotifs = onSnapshot(
      notifQuery,
      (snap) => {
        const list: NotificationItem[] = snap.docs.map((d) => ({
          ...(d.data() as Omit<NotificationItem, 'id'>),
          id: d.id,
        }));
        setNotifications(list);
      },
      (error) => handleFirestoreError(error, OperationType.LIST, notifPath)
    );

    const devicesPath = `users/${uid}/devices`;
    const devicesQuery = query(
      collection(db, devicesPath),
      where('ownerId', '==', uid),
      limit(25)
    );
    const unsubDevices = onSnapshot(
      devicesQuery,
      (snap) => {
        const list: UserDevice[] = snap.docs.map((d) => ({
          ...(d.data() as Omit<UserDevice, 'id'>),
          id: d.id,
        }));
        setDevices(list);

        // Enforce remote sign-out if this device was revoked after session registration
        if (deviceRegisteredForUidRef.current === uid) {
          const mine = list.find((d) => d.id === currentDeviceId);
          if (mine?.revoked) {
            deviceRegisteredForUidRef.current = '';
            pushToast({
              title: 'Đã đăng xuất từ xa',
              body: 'Thiết bị này vừa được đăng xuất từ một thiết bị khác.',
              variant: 'warning',
            });
            void firebaseSignOut(auth);
          }
        }
      },
      (error) => handleFirestoreError(error, OperationType.LIST, devicesPath)
    );

    return () => {
      unsubEntries();
      unsubNotes();
      unsubNotifs();
      unsubDevices();
    };
  }, [authReady, uid, hasProfile, currentDeviceId, pushToast]);

  // Auto-register / refresh current logged-in device on every sign-in for multi-device management
  useEffect(() => {
    if (!authReady || !uid || !hasProfile || !user?.emailVerified) return;
    if (deviceRegisteredForUidRef.current === uid) return;

    let cancelled = false;
    void (async () => {
      const info = detectPlatformInfo();
      const permissionState: UserDevice['permissionState'] =
        typeof Notification === 'undefined'
          ? 'unsupported'
          : (Notification.permission as UserDevice['permissionState']);
      const deviceRef = doc(db, 'users', uid, 'devices', currentDeviceId);
      try {
        const existingSnap = await getDoc(deviceRef);
        if (cancelled) return;
        if (existingSnap.exists()) {
          await updateDoc(deviceRef, {
            deviceName: sanitizeText(info.deviceName, 120),
            platform: info.platform,
            browser: sanitizeText(info.browser, 60),
            isStandalonePWA: info.isStandalonePWA,
            permissionState,
            revoked: false,
            lastActiveAt: serverTimestamp(),
          });
        } else {
          await setDoc(deviceRef, {
            ownerId: uid,
            deviceName: sanitizeText(info.deviceName, 120),
            platform: info.platform,
            browser: sanitizeText(info.browser, 60),
            isStandalonePWA: info.isStandalonePWA,
            permissionState,
            pushEndpoint: '',
            fcmToken: '',
            enabled: permissionState === 'granted',
            revoked: false,
            lastActiveAt: serverTimestamp(),
            createdAt: serverTimestamp(),
          });
        }
        if (!cancelled) {
          deviceRegisteredForUidRef.current = uid;
        }
      } catch {
        // Offline or transient; do not block app
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [authReady, uid, hasProfile, user?.emailVerified, currentDeviceId]);

  // Subscribe to Teacher's share links
  const canManageShares = Boolean(profile && (profile.role === 'teacher' || isAdmin));
  useEffect(() => {
    if (!authReady || !uid || !canManageShares) {
      setShareLinks([]);
      return;
    }

    const q = query(
      collection(db, 'share_links'),
      where('ownerId', '==', uid),
      limit(50)
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list: ShareLink[] = snap.docs
          .map((d) => d.data() as ShareLink)
          .sort((a, b) => (b.createdAt?.toMillis() || 0) - (a.createdAt?.toMillis() || 0));
        setShareLinks(list);
      },
      (error) => handleFirestoreError(error, OperationType.LIST, 'share_links')
    );

    return unsub;
  }, [authReady, uid, canManageShares]);

  // Subscribe to Parent-Student links (for students & parents)
  const profileRole = profile?.role;
  useEffect(() => {
    if (!authReady || !uid || !profileRole || (profileRole !== 'student' && profileRole !== 'parent')) {
      setParentLinks([]);
      return;
    }

    const filterField = profileRole === 'student' ? 'studentUid' : 'parentUid';
    const q = query(
      collection(db, 'parent_student_links'),
      where(filterField, '==', uid),
      limit(30)
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list: ParentStudentLink[] = snap.docs
          .map((d) => ({ ...(d.data() as Omit<ParentStudentLink, 'id'>), id: d.id }))
          .sort((a, b) => (b.createdAt?.toMillis() || 0) - (a.createdAt?.toMillis() || 0));
        setParentLinks(list);
      },
      (error) => handleFirestoreError(error, OperationType.LIST, 'parent_student_links')
    );

    return unsub;
  }, [authReady, uid, profileRole]);

  // Automatically pick first approved student for parent accounts
  useEffect(() => {
    if (profileRole !== 'parent') {
      setSelectedChildUid('');
      setLinkedStudentEntries([]);
      return;
    }
    const approved = parentLinks.filter((l) => l.status === 'approved');
    if (approved.length === 0) {
      setSelectedChildUid('');
      setLinkedStudentEntries([]);
      return;
    }
    if (!approved.some((l) => l.studentUid === selectedChildUid)) {
      setSelectedChildUid(approved[0].studentUid);
    }
  }, [profileRole, parentLinks, selectedChildUid]);

  const logNotification = useCallback(
    async (params: {
      title: string;
      body: string;
      type: NotificationType;
      channel: NotificationChannel;
      relatedEntryId?: string;
      dedupeKey?: string;
    }) => {
      if (!uid || !user?.emailVerified) return;
      const notifId = generateDocId('ntf');
      const path = `users/${uid}/notifications/${notifId}`;
      try {
        await setDoc(doc(db, 'users', uid, 'notifications', notifId), {
          ownerId: uid,
          title: sanitizeText(params.title, 150) || 'Thông báo',
          body: sanitizeText(params.body, 500) || 'Bạn có lịch mới.',
          type: params.type,
          channel: params.channel,
          relatedEntryId: sanitizeText(params.relatedEntryId || '', 128),
          dedupeKey: sanitizeText(params.dedupeKey || notifId, 200),
          isRead: false,
          isImportant: params.type === 'exam' || params.type === 'schedule_change',
          sentAt: serverTimestamp(),
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, path);
      }
    },
    [uid, user?.emailVerified]
  );

  // Subscribe to approved linked student's timetable entries for Parent role + change alerts
  useEffect(() => {
    if (!authReady || !uid || profileRole !== 'parent' || !selectedChildUid) {
      setLinkedStudentEntries([]);
      return;
    }

    const activeLink = parentLinks.find(
      (l) => l.studentUid === selectedChildUid && l.status === 'approved'
    );
    if (!activeLink) {
      setLinkedStudentEntries([]);
      return;
    }

    const childEntriesPath = `users/${selectedChildUid}/entries`;
    const q = query(
      collection(db, childEntriesPath),
      where('ownerId', '==', selectedChildUid),
      limit(300)
    );

    const unsub = onSnapshot(
      q,
      (snap) => {
        const list: TimetableEntry[] = snap.docs.map((d) => ({
          ...(d.data() as Omit<TimetableEntry, 'id'>),
          id: d.id,
        }));
        setLinkedStudentEntries(list);

        const nextMap: Record<string, number> = {};
        list.forEach((item) => {
          nextMap[item.id] = item.updatedAt?.toMillis() || 0;
        });

        if (childSnapshotInitRef.current === selectedChildUid) {
          const prevMap = childEntryUpdatedMapRef.current;
          const changed = list.filter(
            (item) => prevMap[item.id] === undefined || prevMap[item.id] !== nextMap[item.id]
          );
          if (changed.length > 0) {
            const first = changed[0];
            const title = `Cập nhật lịch học của ${activeLink.studentName}`;
            const body =
              changed.length === 1
                ? `Môn "${first.title}" (${first.startTime} - ${first.endTime}) vừa được cập nhật.`
                : `${changed.length} mục lịch học vừa được cập nhật mới.`;
            pushToast({ title, body, variant: 'info' });
            void logNotification({
              title,
              body,
              type: 'schedule_change',
              channel: 'in_app',
              relatedEntryId: first.id,
              dedupeKey: `parent:chg:${selectedChildUid}:${first.id}:${nextMap[first.id]}`,
            });
          }
        } else {
          childSnapshotInitRef.current = selectedChildUid;
        }
        childEntryUpdatedMapRef.current = nextMap;
      },
      (error) => {
        // If link was just revoked by student, gracefully clear without crashing app
        const msg = error instanceof Error ? error.message : String(error);
        if (msg.includes('permission')) {
          setLinkedStudentEntries([]);
        } else {
          handleFirestoreError(error, OperationType.LIST, childEntriesPath);
        }
      }
    );

    return unsub;
  }, [authReady, uid, profileRole, selectedChildUid, parentLinks, pushToast, logNotification]);

  // Live auto-sync teacher's active/paused share links whenever entries or profile change
  const shareSyncTimerRef = useRef<number | null>(null);
  useEffect(() => {
    if (!uid || !profile || !user?.emailVerified || !canManageShares) return;
    const syncable = shareLinks.filter((link) => link.status !== 'revoked');
    if (syncable.length === 0) return;

    if (shareSyncTimerRef.current) window.clearTimeout(shareSyncTimerRef.current);
    shareSyncTimerRef.current = window.setTimeout(() => {
      void (async () => {
        for (const link of syncable) {
          const projected = projectEntriesForShare(entries, {
            scope: link.scope,
            classFilter: link.classFilter,
            startDate: link.startDate,
            endDate: link.endDate,
            hidePrivateNotes: link.hidePrivateNotes,
            hideLocation: link.hideLocation,
            teacherDisplayName: profile.displayName,
          });

          const digest = JSON.stringify({
            teacherName: profile.displayName,
            schoolName: profile.schoolName,
            department: profile.departmentOrClass,
            projected,
          });

          if (lastShareSyncDigestRef.current[link.token] === digest) {
            continue;
          }

          // Also compare with current Firestore entries for non-password links to prevent redundant writes on page reload
          if (
            !link.hasPassword &&
            link.teacherName === profile.displayName &&
            link.schoolName === profile.schoolName &&
            link.department === profile.departmentOrClass &&
            JSON.stringify(link.entries) === JSON.stringify(projected)
          ) {
            lastShareSyncDigestRef.current[link.token] = digest;
            continue;
          }

          try {
            if (link.hasPassword) {
              let derivedKeyB64 = shareKeysCacheRef.current[link.token];
              if (!derivedKeyB64) {
                const keySnap = await getDoc(doc(db, 'users', uid, 'shareKeys', link.token));
                if (keySnap.exists()) {
                  derivedKeyB64 = (keySnap.data() as { derivedKeyB64: string }).derivedKeyB64;
                  shareKeysCacheRef.current[link.token] = derivedKeyB64;
                }
              }
              if (!derivedKeyB64) continue;
              const encrypted = await encryptEntriesWithRawKey(projected, derivedKeyB64);
              await updateDoc(doc(db, 'share_links', link.token), {
                teacherName: sanitizeText(profile.displayName, 100),
                schoolName: sanitizeText(profile.schoolName, 150),
                department: sanitizeText(profile.departmentOrClass, 100),
                entries: [],
                encryptionIv: encrypted.encryptionIv,
                encryptedPayload: encrypted.encryptedPayload,
                updatedAt: serverTimestamp(),
              });
            } else {
              await updateDoc(doc(db, 'share_links', link.token), {
                teacherName: sanitizeText(profile.displayName, 100),
                schoolName: sanitizeText(profile.schoolName, 150),
                department: sanitizeText(profile.departmentOrClass, 100),
                entries: projected,
                updatedAt: serverTimestamp(),
              });
            }
            lastShareSyncDigestRef.current[link.token] = digest;
          } catch {
            // Silent retry on next update if offline
          }
        }
      })();
    }, 1500);

    return () => {
      if (shareSyncTimerRef.current) window.clearTimeout(shareSyncTimerRef.current);
    };
  }, [uid, profile, entries, shareLinks, canManageShares, user?.emailVerified]);

  // Sync schedule with server-side Web Push scheduler whenever entries or reminderSettings change
  const effectiveEntriesForReminders = useMemo(
    () => (profile?.role === 'parent' ? linkedStudentEntries : entries),
    [profile?.role, linkedStudentEntries, entries]
  );

  const syncTimerRef = useRef<number | null>(null);
  useEffect(() => {
    if (!uid || !profile || !user?.emailVerified) return;
    if (syncTimerRef.current) window.clearTimeout(syncTimerRef.current);

    syncTimerRef.current = window.setTimeout(() => {
      void (async () => {
        let currentSub: PushSubscriptionJSON | null = null;
        if ('serviceWorker' in navigator && 'PushManager' in window) {
          try {
            const reg = await navigator.serviceWorker.ready;
            const sub = await reg.pushManager.getSubscription();
            if (sub) currentSub = sub.toJSON();
          } catch {
            // ignore
          }
        }
        const info = detectPlatformInfo();
        await syncScheduleWithPushServer({
          role: profile.role,
          reminderSettings: profile.reminderSettings,
          entries: effectiveEntriesForReminders,
          deviceId: currentSub ? currentDeviceId : undefined,
          deviceName: info.deviceName,
          subscription: currentSub,
        });
      })();
    }, 1200);

    return () => {
      if (syncTimerRef.current) window.clearTimeout(syncTimerRef.current);
    };
  }, [uid, profile, effectiveEntriesForReminders, user?.emailVerified, currentDeviceId]);

  // Foreground Smart Reminder Engine (Teacher / Student / Parent linked child)
  useEffect(() => {
    if (!uid || !profile || !profile.reminderSettings.enabled) return;

    const checkReminders = () => {
      const now = new Date();
      const dateKey = formatDateKey(now);
      const nowMinutes = now.getHours() * 60 + now.getMinutes();
      const todayEntries = getEntriesForDate(effectiveEntriesForReminders, now, false);

      const settings = profile.reminderSettings;
      const isTeacher = profile.role === 'teacher';
      const isParent = profile.role === 'parent';
      const activeChild = isParent
        ? parentLinks.find((l) => l.studentUid === selectedChildUid && l.status === 'approved')
        : null;
      const subjectLabel = isParent && activeChild ? activeChild.studentName : 'bạn';

      const storageKey = 'smart_timetable_sent_dedupe';
      let sentMap: Record<string, number> = {};
      try {
        sentMap = JSON.parse(localStorage.getItem(storageKey) || '{}') as Record<string, number>;
      } catch {
        sentMap = {};
      }

      const markSent = (key: string) => {
        sentMap[key] = Date.now();
        const nowTs = Date.now();
        Object.keys(sentMap).forEach((k) => {
          const ttl = k.startsWith('fg:weekly:') ? 8 * 24 * 60 * 60 * 1000 : 48 * 60 * 60 * 1000;
          if (nowTs - sentMap[k] > ttl) delete sentMap[k];
        });
        try {
          localStorage.setItem(storageKey, JSON.stringify(sentMap));
        } catch {
          // ignore
        }
      };

      const hasActiveWebPush =
        settings.channels.push &&
        devices.some((d) => d.id === currentDeviceId && d.enabled && Boolean(d.pushEndpoint));

      const fireAlert = (
        title: string,
        body: string,
        type: NotificationType,
        dedupeKey: string,
        relatedEntryId = '',
        preferServerWebPush = false
      ) => {
        if (sentMap[dedupeKey]) return;
        markSent(dedupeKey);

        const handledByServerPush = preferServerWebPush && hasActiveWebPush;

        if (!handledByServerPush) {
          if (settings.soundEnabled) playNotificationChime();
          if (settings.vibrationEnabled) triggerDeviceVibration();
        }

        let deliveredChannel: NotificationChannel = handledByServerPush ? 'server_push' : 'in_app';
        if (settings.channels.inApp) {
          pushToast({ title, body, variant: 'info' });
        }
        if (!handledByServerPush && settings.channels.browser) {
          const shown = showBrowserNotification(title, body, dedupeKey);
          if (shown) deliveredChannel = 'browser';
        }

        void logNotification({
          title,
          body,
          type,
          channel: deliveredChannel,
          relatedEntryId,
          dedupeKey,
        });
      };

      // 0. Automatic Weekly Schedule Repeat Reminder every Monday at morning reminder time
      if (getDayOfWeekMonSun(now) === 1 && settings.morningSessionReminder) {
        const morningMin = timeToMinutes(settings.morningTime);
        if (nowMinutes >= morningMin && nowMinutes <= morningMin + 1) {
          const summary = getWeeklySummaryInfo(effectiveEntriesForReminders, now);
          if (summary.totalActiveCount > 0) {
            const startLabel = formatVietnameseDate(parseDateKey(summary.weekStartKey)).slice(0, 5);
            const endLabel = formatVietnameseDate(parseDateKey(summary.weekEndKey)).slice(0, 5);
            const title = `Lịch tuần mới (${startLabel} – ${endLabel})`;
            const body =
              summary.updatedThisWeekCount > 0
                ? `Tuần này ${subjectLabel} có ${summary.totalActiveCount} lịch (gồm ${summary.updatedThisWeekCount} thay đổi mới áp dụng từ tuần này trở đi). Hệ thống sẽ tự động nhắc theo lịch mới.`
                : `Giữ nguyên ${summary.recurringCount} lịch lặp hàng tuần (tổng ${summary.totalActiveCount} lịch). Hệ thống tiếp tục tự động nhắc mỗi tuần.`;
            fireAlert(title, body, 'session', `fg:weekly:${uid}:${summary.weekStartKey}`, '', true);
          }
        }
      }

      if (todayEntries.length === 0) return;

      const sessions: Array<{
        key: 'morning' | 'afternoon' | 'evening';
        enabled: boolean;
        time: string;
      }> = [
        {
          key: 'morning',
          enabled: settings.morningSessionReminder,
          time: settings.morningTime,
        },
        {
          key: 'afternoon',
          enabled: settings.afternoonSessionReminder,
          time: settings.afternoonTime,
        },
        {
          key: 'evening',
          enabled: settings.eveningSessionReminder,
          time: settings.eveningTime,
        },
      ];

      for (const s of sessions) {
        if (!s.enabled) continue;
        const list = todayEntries.filter((e) => e.session === s.key);
        if (list.length === 0) continue;
        const triggerMin = timeToMinutes(s.time);
        if (nowMinutes >= triggerMin && nowMinutes <= triggerMin + 1) {
          const first = list[0];
          const { title, body } = buildSessionNotificationContent(s.key, list, profile.role);
          fireAlert(
            title,
            body,
            'session',
            `fg:session:${uid}:${dateKey}:${s.key}`,
            first.id,
            true
          );
        }
      }

      for (const entry of todayEntries) {
        const startMin = timeToMinutes(entry.startTime);
        for (const offset of settings.offsetsMinutes) {
          const triggerMin = startMin - offset;
          if (nowMinutes >= triggerMin && nowMinutes <= triggerMin + 1) {
            const offsetText = offset >= 60 ? `${offset / 60} giờ` : `${offset} phút`;
            const periodText = entry.period > 0 ? `tiết ${entry.period} ` : '';
            const classText = entry.className ? ` lớp ${entry.className}` : '';
            const roomText = entry.room ? ` tại phòng ${entry.room}` : '';
            const notifType: NotificationType =
              entry.entryCategory === 'exam'
                ? 'exam'
                : entry.entryCategory === 'meeting'
                  ? 'meeting'
                  : entry.entryCategory === 'extra_class'
                    ? 'extra_class'
                    : entry.entryCategory === 'work'
                      ? 'work'
                      : isTeacher
                        ? 'teaching'
                        : 'study';

            const title = `Sắp đến giờ ${isTeacher ? 'dạy' : 'học'} trong ${offsetText} nữa`;
            const body = `Hôm nay ${subjectLabel} có ${periodText}${entry.title}${classText} vào lúc ${entry.startTime}${roomText}.`;
            fireAlert(
              title,
              body,
              notifType,
              `fg:entry:${uid}:${dateKey}:${entry.id}:${entry.startTime}:${offset}`,
              entry.id
            );
          }
        }
      }
    };

    checkReminders();
    const timer = window.setInterval(checkReminders, 20_000);
    return () => window.clearInterval(timer);
  }, [
    uid,
    profile,
    effectiveEntriesForReminders,
    parentLinks,
    selectedChildUid,
    devices,
    currentDeviceId,
    pushToast,
    logNotification,
  ]);

  const setThemePreference = useCallback(
    async (newTheme: ThemePreference) => {
      setLocalTheme(newTheme);
      try {
        localStorage.setItem('smart_timetable_theme', newTheme);
      } catch {
        // ignore
      }
      if (uid && profile && user?.emailVerified) {
        try {
          await updateDoc(doc(db, 'users', uid), {
            theme: newTheme,
            updatedAt: serverTimestamp(),
          });
        } catch (error) {
          handleFirestoreError(error, OperationType.UPDATE, `users/${uid}`);
        }
      }
    },
    [uid, profile, user?.emailVerified]
  );

  const createInitialProfile = useCallback(
    async (data: {
      displayName: string;
      role: 'teacher' | 'student' | 'parent';
      schoolName: string;
      departmentOrClass: string;
      phone?: string;
      avatarUrl?: string;
    }) => {
      if (!user) throw new Error('Chưa đăng nhập.');
      const path = `users/${user.uid}`;
      const assignedRole: UserRole =
        user.email === BOOTSTRAPPED_ADMIN_EMAIL && user.emailVerified ? 'admin' : data.role;

      try {
        await setDoc(doc(db, 'users', user.uid), {
          uid: user.uid,
          email: user.email || '',
          displayName: sanitizeText(data.displayName, LIMITS.displayName) || 'Người dùng',
          role: assignedRole,
          schoolName: sanitizeText(data.schoolName, LIMITS.schoolName),
          departmentOrClass: sanitizeText(data.departmentOrClass, LIMITS.departmentOrClass),
          phone: sanitizeText(data.phone || '', LIMITS.phone),
          avatarUrl: sanitizeAvatarUrl(data.avatarUrl ?? user.photoURL ?? ''),
          theme: localTheme,
          sessionHours: DEFAULT_SESSION_HOURS,
          reminderSettings: DEFAULT_REMINDER_SETTINGS,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        pushToast({
          title: 'Khởi tạo hồ sơ thành công',
          body: 'Dữ liệu của bạn đã sẵn sàng đồng bộ trên mọi thiết bị.',
          variant: 'success',
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, path);
      }
    },
    [user, localTheme, pushToast]
  );

  const updateUserProfile = useCallback(
    async (patch: {
      displayName?: string;
      role?: UserRole;
      schoolName?: string;
      departmentOrClass?: string;
      phone?: string;
      avatarUrl?: string;
      theme?: ThemePreference;
      sessionHours?: SessionHours;
      reminderSettings?: ReminderSettings;
    }) => {
      if (!uid || !profile) return;
      const payload: Record<string, unknown> = {
        updatedAt: serverTimestamp(),
      };
      if (patch.displayName !== undefined) {
        payload.displayName = sanitizeText(patch.displayName, LIMITS.displayName) || profile.displayName;
      }
      if (patch.schoolName !== undefined) {
        payload.schoolName = sanitizeText(patch.schoolName, LIMITS.schoolName);
      }
      if (patch.departmentOrClass !== undefined) {
        payload.departmentOrClass = sanitizeText(patch.departmentOrClass, LIMITS.departmentOrClass);
      }
      if (patch.phone !== undefined) {
        payload.phone = sanitizeText(patch.phone, LIMITS.phone);
      }
      if (patch.avatarUrl !== undefined) {
        payload.avatarUrl = sanitizeAvatarUrl(patch.avatarUrl);
      }
      if (patch.theme !== undefined) {
        payload.theme = patch.theme;
      }
      if (patch.sessionHours !== undefined) {
        payload.sessionHours = sanitizeSessionHours(patch.sessionHours);
      }
      if (patch.reminderSettings !== undefined) {
        payload.reminderSettings = sanitizeReminderSettings(patch.reminderSettings);
      }
      if (patch.role !== undefined && profile.role !== 'admin') {
        if (patch.role === 'teacher' || patch.role === 'student' || patch.role === 'parent') {
          payload.role = patch.role;
        }
      }

      try {
        await updateDoc(doc(db, 'users', uid), payload);
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `users/${uid}`);
      }
    },
    [uid, profile]
  );

  const createEntry = useCallback(
    async (input: Partial<TimetableEntry>) => {
      if (!uid) return { ok: false, error: 'Chưa đăng nhập.' };
      const check = validateTimetableEntryInput(input);
      if (!check.valid || !check.sanitized) {
        return { ok: false, error: check.error };
      }

      const entryId = generateDocId('ent');
      const path = `users/${uid}/entries/${entryId}`;
      try {
        await setDoc(doc(db, 'users', uid, 'entries', entryId), {
          ownerId: uid,
          ...check.sanitized,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        return { ok: true, id: entryId };
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, path);
      }
    },
    [uid]
  );

  const createManyEntries = useCallback(
    async (inputs: Array<Partial<TimetableEntry>>) => {
      if (!uid) return { ok: false, created: 0, error: 'Chưa đăng nhập.' };
      const validList: Array<Omit<TimetableEntry, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>> = [];
      for (const item of inputs) {
        const res = validateTimetableEntryInput(item);
        if (res.valid && res.sanitized) validList.push(res.sanitized);
      }
      if (validList.length === 0) {
        return { ok: false, created: 0, error: 'Không có mục lịch hợp lệ để lưu.' };
      }

      try {
        for (let i = 0; i < validList.length; i += 400) {
          const batch = writeBatch(db);
          const slice = validList.slice(i, i + 400);
          slice.forEach((sanitized) => {
            const entryId = generateDocId('ent');
            batch.set(doc(db, 'users', uid, 'entries', entryId), {
              ownerId: uid,
              ...sanitized,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          });
          await batch.commit();
        }
        return { ok: true, created: validList.length };
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, `users/${uid}/entries`);
      }
    },
    [uid]
  );

  const updateEntry = useCallback(
    async (entryId: string, input: Partial<TimetableEntry>) => {
      if (!uid) return { ok: false, error: 'Chưa đăng nhập.' };
      const current = entries.find((e) => e.id === entryId);
      if (!current) return { ok: false, error: 'Không tìm thấy lịch cần cập nhật.' };

      const merged = { ...current, ...input };
      const check = validateTimetableEntryInput(merged);
      if (!check.valid || !check.sanitized) {
        return { ok: false, error: check.error };
      }

      const path = `users/${uid}/entries/${entryId}`;
      try {
        await updateDoc(doc(db, 'users', uid, 'entries', entryId), {
          ...check.sanitized,
          updatedAt: serverTimestamp(),
        });

        if (
          input.status &&
          input.status !== current.status &&
          (input.status === 'changed' || input.status === 'cancelled')
        ) {
          void logNotification({
            title:
              input.status === 'cancelled'
                ? `Đã hủy lịch: ${check.sanitized.title}`
                : `Thay đổi thời khóa biểu: ${check.sanitized.title}`,
            body:
              input.status === 'cancelled'
                ? `Lịch lúc ${check.sanitized.startTime} đã được chuyển sang trạng thái nghỉ/hủy và dừng nhắc nhở.`
                : `Lịch đã được cập nhật sang ${check.sanitized.startTime} - ${check.sanitized.endTime}${check.sanitized.room ? ` tại phòng ${check.sanitized.room}` : ''}.`,
            type: 'schedule_change',
            channel: 'in_app',
            relatedEntryId: entryId,
            dedupeKey: `change:${entryId}:${Date.now()}`,
          });
        }
        return { ok: true };
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, path);
      }
    },
    [uid, entries, logNotification]
  );

  const reactivateEntry = useCallback(
    async (entryId: string) => {
      if (!uid) return;
      const path = `users/${uid}/entries/${entryId}`;
      try {
        await updateDoc(doc(db, 'users', uid, 'entries', entryId), {
          status: 'active',
          updatedAt: serverTimestamp(),
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, path);
      }
    },
    [uid]
  );

  const deleteEntry = useCallback(
    async (entryId: string) => {
      if (!uid) return;
      const path = `users/${uid}/entries/${entryId}`;
      try {
        await deleteDoc(doc(db, 'users', uid, 'entries', entryId));
      } catch (error) {
        handleFirestoreError(error, OperationType.DELETE, path);
      }
    },
    [uid]
  );

  const updateRecurringEntryWithScope = useCallback(
    async (
      entryId: string,
      input: Partial<TimetableEntry>,
      scope: 'this_and_following' | 'all_weeks' | 'only_this_date',
      contextDateKey: string
    ) => {
      if (!uid) return { ok: false, error: 'Chưa đăng nhập.' };
      const current = entries.find((e) => e.id === entryId);
      if (!current) return { ok: false, error: 'Không tìm thấy lịch cần cập nhật.' };

      const safeContextKey = isValidDateKey(contextDateKey)
        ? contextDateKey
        : formatDateKey(new Date());
      const contextDate = parseDateKey(safeContextKey);
      const weekMondayKey = formatDateKey(getStartOfWeek(contextDate));
      const todayMondayKey = formatDateKey(getStartOfWeek(new Date()));
      const existingFrom = isValidDateKey(current.specificDate) ? current.specificDate : '';
      const existingUntil = isValidDateKey(current.weekKey) ? current.weekKey : '';

      // If non-recurring, or user switched recurring -> one-time, or scope is all_weeks: update directly in place
      if (!current.isRecurring || input.isRecurring === false || scope === 'all_weeks') {
        const preserveRecurringBounds =
          input.isRecurring !== false && current.isRecurring
            ? {
                specificDate: input.specificDate !== undefined ? input.specificDate : existingFrom,
                weekKey: input.weekKey !== undefined ? input.weekKey : existingUntil,
              }
            : {};
        return updateEntry(entryId, { ...input, ...preserveRecurringBounds });
      }

      const merged = { ...current, ...input, isRecurring: true };
      const check = validateTimetableEntryInput(merged);
      if (!check.valid || !check.sanitized) {
        return { ok: false, error: check.error };
      }

      const createdWeekMonday = current.createdAt?.toDate
        ? formatDateKey(getStartOfWeek(current.createdAt.toDate()))
        : todayMondayKey;

      const hasHistoryBeforeWeek =
        (!existingFrom || existingFrom < weekMondayKey) &&
        (weekMondayKey > todayMondayKey || createdWeekMonday < weekMondayKey);

      try {
        if (scope === 'this_and_following') {
          if (!hasHistoryBeforeWeek) {
            // No prior historical weeks to split — update directly in-place so this week + all following weeks update seamlessly
            await updateDoc(doc(db, 'users', uid, 'entries', entryId), {
              ...check.sanitized,
              specificDate: existingFrom,
              weekKey: existingUntil,
              updatedAt: serverTimestamp(),
            });
          } else {
            // Split atomically: cap previous series before this week, create new recurring series starting this week onward
            const dayBeforeWeek = formatDateKey(addDays(parseDateKey(weekMondayKey), -1));
            const newId = generateDocId('ent');
            const batch = writeBatch(db);
            batch.update(doc(db, 'users', uid, 'entries', entryId), {
              weekKey: dayBeforeWeek,
              updatedAt: serverTimestamp(),
            });
            batch.set(doc(db, 'users', uid, 'entries', newId), {
              ownerId: uid,
              ...check.sanitized,
              isRecurring: true,
              specificDate: weekMondayKey,
              weekKey: existingUntil,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
            await batch.commit();
          }

          void logNotification({
            title: `Cập nhật lịch hàng tuần: ${check.sanitized.title}`,
            body: `Thay đổi áp dụng từ tuần ${formatVietnameseDate(parseDateKey(weekMondayKey))} trở đi (${check.sanitized.startTime}–${check.sanitized.endTime}${check.sanitized.room ? `, phòng ${check.sanitized.room}` : ''}). Các tuần tiếp theo sẽ tự động cập nhật và nhắc theo lịch mới.`,
            type: 'schedule_change',
            channel: 'in_app',
            relatedEntryId: entryId,
            dedupeKey: `recur-chg:${entryId}:${weekMondayKey}:${Date.now()}`,
          });
          return { ok: true };
        }

        // scope === 'only_this_date': isolate ONLY safeContextKey as a one-time exception while preserving past & future weeks
        const dayBefore = formatDateKey(addDays(contextDate, -1));
        const dayAfter = formatDateKey(addDays(contextDate, 1));
        const singleCheck = validateTimetableEntryInput({
          ...merged,
          isRecurring: false,
          specificDate: safeContextKey,
          dayOfWeek: getDayOfWeekMonSun(contextDate),
          weekKey: '',
        });
        if (!singleCheck.valid || !singleCheck.sanitized) {
          return { ok: false, error: singleCheck.error };
        }

        const batch = writeBatch(db);
        const singleId = generateDocId('ent');
        batch.set(doc(db, 'users', uid, 'entries', singleId), {
          ownerId: uid,
          ...singleCheck.sanitized,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });

        const hasBefore = !existingFrom || existingFrom < safeContextKey;
        const hasAfter = !existingUntil || existingUntil > safeContextKey;

        if (hasBefore && hasAfter) {
          // Cap current before safeContextKey + create continuation after safeContextKey
          batch.update(doc(db, 'users', uid, 'entries', entryId), {
            weekKey: dayBefore,
            updatedAt: serverTimestamp(),
          });
          const contCheck = validateTimetableEntryInput({
            ...current,
            isRecurring: true,
            specificDate: dayAfter,
            weekKey: existingUntil,
          });
          if (contCheck.valid && contCheck.sanitized) {
            const contId = generateDocId('ent');
            batch.set(doc(db, 'users', uid, 'entries', contId), {
              ownerId: uid,
              ...contCheck.sanitized,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          }
        } else if (!hasBefore && hasAfter) {
          // Starts on safeContextKey -> shift recurring start forward to dayAfter
          batch.update(doc(db, 'users', uid, 'entries', entryId), {
            specificDate: dayAfter,
            updatedAt: serverTimestamp(),
          });
        } else if (hasBefore && !hasAfter) {
          // Ends on safeContextKey -> cap recurring end at dayBefore
          batch.update(doc(db, 'users', uid, 'entries', entryId), {
            weekKey: dayBefore,
            updatedAt: serverTimestamp(),
          });
        } else {
          // Single-day recurring range -> replace with one-time doc
          batch.delete(doc(db, 'users', uid, 'entries', entryId));
        }

        await batch.commit();
        return { ok: true };
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, `users/${uid}/entries/${entryId}`);
      }
    },
    [uid, entries, updateEntry, logNotification]
  );

  const deleteRecurringEntryWithScope = useCallback(
    async (
      entryId: string,
      scope: 'this_and_following' | 'all_weeks' | 'only_this_date',
      contextDateKey: string
    ) => {
      if (!uid) return;
      const current = entries.find((e) => e.id === entryId);
      if (!current) return;

      if (!current.isRecurring || scope === 'all_weeks') {
        await deleteEntry(entryId);
        return;
      }

      const safeContextKey = isValidDateKey(contextDateKey)
        ? contextDateKey
        : formatDateKey(new Date());
      const contextDate = parseDateKey(safeContextKey);
      const weekMondayKey = formatDateKey(getStartOfWeek(contextDate));
      const todayMondayKey = formatDateKey(getStartOfWeek(new Date()));
      const existingFrom = isValidDateKey(current.specificDate) ? current.specificDate : '';
      const existingUntil = isValidDateKey(current.weekKey) ? current.weekKey : '';
      const createdWeekMonday = current.createdAt?.toDate
        ? formatDateKey(getStartOfWeek(current.createdAt.toDate()))
        : todayMondayKey;

      try {
        if (scope === 'this_and_following') {
          const hasHistoryBeforeWeek =
            (!existingFrom || existingFrom < weekMondayKey) &&
            (weekMondayKey > todayMondayKey || createdWeekMonday < weekMondayKey);

          if (!hasHistoryBeforeWeek) {
            await deleteDoc(doc(db, 'users', uid, 'entries', entryId));
          } else {
            const dayBeforeWeek = formatDateKey(addDays(parseDateKey(weekMondayKey), -1));
            await updateDoc(doc(db, 'users', uid, 'entries', entryId), {
              weekKey: dayBeforeWeek,
              updatedAt: serverTimestamp(),
            });
          }
          return;
        }

        // scope === 'only_this_date': remove ONLY that occurrence, preserve past and future weeks
        const dayBefore = formatDateKey(addDays(contextDate, -1));
        const dayAfter = formatDateKey(addDays(contextDate, 1));
        const hasBefore = !existingFrom || existingFrom < safeContextKey;
        const hasAfter = !existingUntil || existingUntil > safeContextKey;

        const batch = writeBatch(db);
        if (hasBefore && hasAfter) {
          batch.update(doc(db, 'users', uid, 'entries', entryId), {
            weekKey: dayBefore,
            updatedAt: serverTimestamp(),
          });
          const contCheck = validateTimetableEntryInput({
            ...current,
            isRecurring: true,
            specificDate: dayAfter,
            weekKey: existingUntil,
          });
          if (contCheck.valid && contCheck.sanitized) {
            const contId = generateDocId('ent');
            batch.set(doc(db, 'users', uid, 'entries', contId), {
              ownerId: uid,
              ...contCheck.sanitized,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          }
        } else if (!hasBefore && hasAfter) {
          batch.update(doc(db, 'users', uid, 'entries', entryId), {
            specificDate: dayAfter,
            updatedAt: serverTimestamp(),
          });
        } else if (hasBefore && !hasAfter) {
          batch.update(doc(db, 'users', uid, 'entries', entryId), {
            weekKey: dayBefore,
            updatedAt: serverTimestamp(),
          });
        } else {
          batch.delete(doc(db, 'users', uid, 'entries', entryId));
        }
        await batch.commit();
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, `users/${uid}/entries/${entryId}`);
      }
    },
    [uid, entries, deleteEntry]
  );

  const saveDailyNote = useCallback(
    async (dateKey: string, content: string) => {
      if (!uid) return;
      const path = `users/${uid}/dailyNotes/${dateKey}`;
      const clean = sanitizeText(content, LIMITS.dailyNote);
      try {
        const ref = doc(db, 'users', uid, 'dailyNotes', dateKey);
        if (dailyNotes[dateKey]) {
          await updateDoc(ref, {
            content: clean,
            updatedAt: serverTimestamp(),
          });
        } else {
          await setDoc(ref, {
            ownerId: uid,
            date: dateKey,
            content: clean,
            updatedAt: serverTimestamp(),
          });
        }
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, path);
      }
    },
    [uid, dailyNotes]
  );

  const markNotificationRead = useCallback(
    async (id: string, isRead: boolean) => {
      if (!uid) return;
      try {
        await updateDoc(doc(db, 'users', uid, 'notifications', id), { isRead });
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `users/${uid}/notifications/${id}`);
      }
    },
    [uid]
  );

  const toggleNotificationImportant = useCallback(
    async (id: string, isImportant: boolean) => {
      if (!uid) return;
      try {
        await updateDoc(doc(db, 'users', uid, 'notifications', id), { isImportant });
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `users/${uid}/notifications/${id}`);
      }
    },
    [uid]
  );

  const deleteNotification = useCallback(
    async (id: string) => {
      if (!uid) return;
      try {
        await deleteDoc(doc(db, 'users', uid, 'notifications', id));
      } catch (error) {
        handleFirestoreError(error, OperationType.DELETE, `users/${uid}/notifications/${id}`);
      }
    },
    [uid]
  );

  const markAllNotificationsRead = useCallback(async () => {
    if (!uid) return;
    const unread = notifications.filter((n) => !n.isRead);
    if (unread.length === 0) return;
    try {
      const batch = writeBatch(db);
      unread.forEach((n) => {
        batch.update(doc(db, 'users', uid, 'notifications', n.id), { isRead: true });
      });
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `users/${uid}/notifications`);
    }
  }, [uid, notifications]);

  const registerCurrentDeviceForPush = useCallback(async () => {
    if (!uid || !profile) {
      return { ok: false, message: 'Vui lòng hoàn tất hồ sơ trước khi bật thông báo.' };
    }
    const info = detectPlatformInfo();
    if (info.iosNeedsHomeScreen) {
      return {
        ok: false,
        message:
          'Trên iPhone/iPad, bạn cần nhấn nút Chia sẻ (Share) → "Thêm vào MH chính" rồi mở ứng dụng từ màn hình chính để bật thông báo đẩy Web Push.',
      };
    }

    const res = await requestAndSubscribeWebPush();
    const deviceRef = doc(db, 'users', uid, 'devices', currentDeviceId);
    const existing = devices.find((d) => d.id === currentDeviceId);

    const endpoint = res.subscription?.endpoint || '';
    try {
      if (existing) {
        await updateDoc(deviceRef, {
          deviceName: sanitizeText(info.deviceName, 120),
          platform: info.platform,
          browser: sanitizeText(info.browser, 60),
          isStandalonePWA: info.isStandalonePWA,
          permissionState: res.permission,
          pushEndpoint: sanitizeText(endpoint, 1000),
          fcmToken: sanitizeText(res.fcmToken, 500),
          enabled: res.permission === 'granted',
          revoked: false,
          lastActiveAt: serverTimestamp(),
        });
      } else {
        await setDoc(deviceRef, {
          ownerId: uid,
          deviceName: sanitizeText(info.deviceName, 120),
          platform: info.platform,
          browser: sanitizeText(info.browser, 60),
          isStandalonePWA: info.isStandalonePWA,
          permissionState: res.permission,
          pushEndpoint: sanitizeText(endpoint, 1000),
          fcmToken: sanitizeText(res.fcmToken, 500),
          enabled: res.permission === 'granted',
          revoked: false,
          lastActiveAt: serverTimestamp(),
          createdAt: serverTimestamp(),
        });
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `users/${uid}/devices/${currentDeviceId}`);
    }

    if (res.permission !== 'granted') {
      return { ok: false, message: res.error || 'Chưa được cấp quyền thông báo.' };
    }

    const effectiveReminderSettings = profile.reminderSettings.channels.push
      ? profile.reminderSettings
      : {
          ...profile.reminderSettings,
          channels: { ...profile.reminderSettings.channels, push: true },
        };

    if (!profile.reminderSettings.channels.push) {
      try {
        await updateDoc(doc(db, 'users', uid), {
          reminderSettings: sanitizeReminderSettings(effectiveReminderSettings),
          updatedAt: serverTimestamp(),
        });
      } catch {
        // Non-blocking fallback
      }
    }

    const syncRes = await syncScheduleWithPushServer({
      role: profile.role,
      reminderSettings: effectiveReminderSettings,
      entries: effectiveEntriesForReminders,
      deviceId: currentDeviceId,
      deviceName: info.deviceName,
      subscription: res.subscription,
    });

    if (res.subscription && syncRes.ok) {
      return {
        ok: true,
        message: 'Đã bật quyền thông báo và đăng ký thiết bị với máy chủ đẩy thông báo (Web Push).',
      };
    }
    return {
      ok: true,
      message:
        'Đã cấp quyền thông báo trình duyệt. Nếu trình duyệt chặn Service Worker trong khung xem trước, hãy mở ứng dụng ở tab độc lập hoặc cài đặt PWA để nhận Web Push nền.',
    };
  }, [uid, profile, devices, effectiveEntriesForReminders, currentDeviceId]);

  const removeDevice = useCallback(
    async (deviceId: string) => {
      if (!uid) return;
      await unregisterDeviceFromPushServer(deviceId);
      try {
        await deleteDoc(doc(db, 'users', uid, 'devices', deviceId));
      } catch (error) {
        handleFirestoreError(error, OperationType.DELETE, `users/${uid}/devices/${deviceId}`);
      }
    },
    [uid]
  );

  const remoteSignOutDevice = useCallback(
    async (deviceId: string) => {
      if (!uid) return;
      await unregisterDeviceFromPushServer(deviceId);
      try {
        await updateDoc(doc(db, 'users', uid, 'devices', deviceId), {
          revoked: true,
          enabled: false,
          lastActiveAt: serverTimestamp(),
        });
        if (deviceId === currentDeviceId) {
          await firebaseSignOut(auth);
        }
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `users/${uid}/devices/${deviceId}`);
      }
    },
    [uid, currentDeviceId]
  );

  const toggleDeviceEnabled = useCallback(
    async (deviceId: string, enabled: boolean) => {
      if (!uid) return;
      if (!enabled) {
        await unregisterDeviceFromPushServer(deviceId);
      }
      try {
        await updateDoc(doc(db, 'users', uid, 'devices', deviceId), {
          enabled,
          lastActiveAt: serverTimestamp(),
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `users/${uid}/devices/${deviceId}`);
      }
    },
    [uid]
  );

  // --- Teacher Share Links CRUD ---
  const createShareLink = useCallback(
    async (input: CreateShareLinkInput) => {
      if (!uid || !profile) {
        return { ok: false, error: 'Chưa đăng nhập.' };
      }
      const cleanName = sanitizeText(input.name, LIMITS.shareName);
      if (!cleanName) {
        return { ok: false, error: 'Vui lòng nhập tên liên kết chia sẻ.' };
      }

      const token = generateShareToken();
      const classFilter = sanitizeText(input.classFilter || '', LIMITS.className);
      const startDate = sanitizeText(input.startDate || '', 20);
      const endDate = sanitizeText(input.endDate || '', 20);
      const targetAudience = sanitizeText(input.targetAudience || '', LIMITS.targetAudience);
      const password = (input.password || '').trim();
      const hasPassword = password.length > 0;

      if (hasPassword && password.length < 4) {
        return { ok: false, error: 'Mật khẩu chia sẻ cần tối thiểu 4 ký tự.' };
      }

      const projected = projectEntriesForShare(entries, {
        scope: input.scope,
        classFilter,
        startDate,
        endDate,
        hidePrivateNotes: input.hidePrivateNotes,
        hideLocation: input.hideLocation,
        teacherDisplayName: profile.displayName,
      });

      let passwordSalt = '';
      let passwordHash = '';
      let encryptionIv = '';
      let encryptedPayload = '';
      let derivedKeyB64 = '';

      if (hasPassword) {
        const derived = await deriveShareKeyAndHash(password);
        passwordSalt = derived.passwordSalt;
        passwordHash = derived.passwordHash;
        derivedKeyB64 = derived.derivedKeyB64;
        const encrypted = await encryptEntriesWithRawKey(projected, derivedKeyB64);
        encryptionIv = encrypted.encryptionIv;
        encryptedPayload = encrypted.encryptedPayload;
      }

      try {
        if (hasPassword && derivedKeyB64) {
          await setDoc(doc(db, 'users', uid, 'shareKeys', token), {
            ownerId: uid,
            token,
            derivedKeyB64,
            createdAt: serverTimestamp(),
          });
          shareKeysCacheRef.current[token] = derivedKeyB64;
        }

        await setDoc(doc(db, 'share_links', token), {
          token,
          ownerId: uid,
          name: cleanName,
          teacherName: sanitizeText(profile.displayName, 100),
          schoolName: sanitizeText(profile.schoolName, 150),
          department: sanitizeText(profile.departmentOrClass, 100),
          scope: input.scope,
          classFilter,
          startDate,
          endDate,
          targetAudience,
          hidePrivateNotes: Boolean(input.hidePrivateNotes),
          hideLocation: Boolean(input.hideLocation),
          status: 'active' as ShareLinkStatus,
          hasPassword,
          passwordSalt,
          passwordHash,
          encryptionIv,
          encryptedPayload,
          entries: hasPassword ? [] : projected,
          viewCount: 0,
          expiresAt: input.expiresAt ? Timestamp.fromDate(input.expiresAt) : null,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });

        lastShareSyncDigestRef.current[token] = JSON.stringify({
          teacherName: profile.displayName,
          schoolName: profile.schoolName,
          department: profile.departmentOrClass,
          projected,
        });

        return { ok: true, token, shareUrl: buildShareUrl(token) };
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, `share_links/${token}`);
      }
    },
    [uid, profile, entries]
  );

  const updateShareLink = useCallback(
    async (token: string, patch: UpdateShareLinkInput) => {
      if (!uid || !profile) return { ok: false, error: 'Chưa đăng nhập.' };
      const existing = shareLinks.find((l) => l.token === token);
      if (!existing) return { ok: false, error: 'Không tìm thấy liên kết chia sẻ.' };

      const nextName =
        patch.name !== undefined ? sanitizeText(patch.name, LIMITS.shareName) : existing.name;
      if (!nextName) return { ok: false, error: 'Tên liên kết không được để trống.' };

      const nextScope = patch.scope ?? existing.scope;
      const nextClassFilter =
        patch.classFilter !== undefined
          ? sanitizeText(patch.classFilter, LIMITS.className)
          : existing.classFilter;
      const nextStartDate =
        patch.startDate !== undefined ? sanitizeText(patch.startDate, 20) : existing.startDate;
      const nextEndDate =
        patch.endDate !== undefined ? sanitizeText(patch.endDate, 20) : existing.endDate;
      const nextAudience =
        patch.targetAudience !== undefined
          ? sanitizeText(patch.targetAudience, LIMITS.targetAudience)
          : existing.targetAudience;
      const nextHideNotes = patch.hidePrivateNotes ?? existing.hidePrivateNotes;
      const nextHideLocation = patch.hideLocation ?? existing.hideLocation;
      const nextStatus = patch.status ?? existing.status;
      const nextExpiresAt =
        patch.expiresAt !== undefined
          ? patch.expiresAt
            ? Timestamp.fromDate(patch.expiresAt)
            : null
          : existing.expiresAt;

      const projected = projectEntriesForShare(entries, {
        scope: nextScope,
        classFilter: nextClassFilter,
        startDate: nextStartDate,
        endDate: nextEndDate,
        hidePrivateNotes: nextHideNotes,
        hideLocation: nextHideLocation,
        teacherDisplayName: profile.displayName,
      });

      let hasPassword = existing.hasPassword;
      let passwordSalt = existing.passwordSalt;
      let passwordHash = existing.passwordHash;
      let encryptionIv = existing.encryptionIv;
      let encryptedPayload = existing.encryptedPayload;
      let publicEntries = projected;

      try {
        if (patch.newPassword === null) {
          // Remove password protection
          hasPassword = false;
          passwordSalt = '';
          passwordHash = '';
          encryptionIv = '';
          encryptedPayload = '';
          publicEntries = projected;
          delete shareKeysCacheRef.current[token];
          void deleteDoc(doc(db, 'users', uid, 'shareKeys', token)).catch(() => {});
        } else if (typeof patch.newPassword === 'string' && patch.newPassword.trim().length > 0) {
          const cleanPwd = patch.newPassword.trim();
          if (cleanPwd.length < 4) {
            return { ok: false, error: 'Mật khẩu chia sẻ cần tối thiểu 4 ký tự.' };
          }
          const derived = await deriveShareKeyAndHash(cleanPwd);
          const encrypted = await encryptEntriesWithRawKey(projected, derived.derivedKeyB64);
          hasPassword = true;
          passwordSalt = derived.passwordSalt;
          passwordHash = derived.passwordHash;
          encryptionIv = encrypted.encryptionIv;
          encryptedPayload = encrypted.encryptedPayload;
          publicEntries = [];

          const keyRef = doc(db, 'users', uid, 'shareKeys', token);
          const keySnap = await getDoc(keyRef);
          if (keySnap.exists()) {
            await updateDoc(keyRef, { derivedKeyB64: derived.derivedKeyB64 });
          } else {
            await setDoc(keyRef, {
              ownerId: uid,
              token,
              derivedKeyB64: derived.derivedKeyB64,
              createdAt: serverTimestamp(),
            });
          }
          shareKeysCacheRef.current[token] = derived.derivedKeyB64;
        } else if (hasPassword) {
          // Keep existing password, re-encrypt updated projected entries
          let derivedKeyB64 = shareKeysCacheRef.current[token];
          if (!derivedKeyB64) {
            const keySnap = await getDoc(doc(db, 'users', uid, 'shareKeys', token));
            if (keySnap.exists()) {
              derivedKeyB64 = (keySnap.data() as { derivedKeyB64: string }).derivedKeyB64;
              shareKeysCacheRef.current[token] = derivedKeyB64;
            }
          }
          if (derivedKeyB64) {
            const encrypted = await encryptEntriesWithRawKey(projected, derivedKeyB64);
            encryptionIv = encrypted.encryptionIv;
            encryptedPayload = encrypted.encryptedPayload;
          }
          publicEntries = [];
        }

        await updateDoc(doc(db, 'share_links', token), {
          name: nextName,
          teacherName: sanitizeText(profile.displayName, 100),
          schoolName: sanitizeText(profile.schoolName, 150),
          department: sanitizeText(profile.departmentOrClass, 100),
          scope: nextScope,
          classFilter: nextClassFilter,
          startDate: nextStartDate,
          endDate: nextEndDate,
          targetAudience: nextAudience,
          hidePrivateNotes: nextHideNotes,
          hideLocation: nextHideLocation,
          status: nextStatus,
          hasPassword,
          passwordSalt,
          passwordHash,
          encryptionIv,
          encryptedPayload,
          entries: publicEntries,
          expiresAt: nextExpiresAt,
          updatedAt: serverTimestamp(),
        });

        lastShareSyncDigestRef.current[token] = JSON.stringify({
          teacherName: profile.displayName,
          schoolName: profile.schoolName,
          department: profile.departmentOrClass,
          projected,
        });

        return { ok: true };
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `share_links/${token}`);
      }
    },
    [uid, profile, entries, shareLinks]
  );

  const deleteShareLink = useCallback(
    async (token: string) => {
      if (!uid) return;
      try {
        await deleteDoc(doc(db, 'share_links', token));
        delete shareKeysCacheRef.current[token];
        delete lastShareSyncDigestRef.current[token];
        void deleteDoc(doc(db, 'users', uid, 'shareKeys', token)).catch(() => {});
      } catch (error) {
        handleFirestoreError(error, OperationType.DELETE, `share_links/${token}`);
      }
    },
    [uid]
  );

  // --- Student Invite Code & Parent Linking ---
  const ensureStudentInviteCode = useCallback(async (): Promise<string | null> => {
    if (!uid || !profile || profile.role !== 'student') return null;
    if (profile.inviteCode) {
      const existingSnap = await getDoc(doc(db, 'student_invites', profile.inviteCode));
      if (existingSnap.exists()) {
        return profile.inviteCode;
      }
    }

    const code = generateStudentInviteCode();
    try {
      await setDoc(doc(db, 'student_invites', code), {
        code,
        studentUid: uid,
        studentName: sanitizeText(profile.displayName, 100) || 'Học sinh',
        studentClass: sanitizeText(profile.departmentOrClass, 100),
        schoolName: sanitizeText(profile.schoolName, 150),
        active: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await updateDoc(doc(db, 'users', uid), {
        inviteCode: code,
        updatedAt: serverTimestamp(),
      });
      return code;
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `student_invites/${code}`);
    }
  }, [uid, profile]);

  const regenerateStudentInviteCode = useCallback(async (): Promise<string | null> => {
    if (!uid || !profile || profile.role !== 'student') return null;
    const oldCode = profile.inviteCode;
    const newCode = generateStudentInviteCode();
    try {
      if (oldCode) {
        void updateDoc(doc(db, 'student_invites', oldCode), {
          active: false,
          updatedAt: serverTimestamp(),
        }).catch(() => {});
      }
      await setDoc(doc(db, 'student_invites', newCode), {
        code: newCode,
        studentUid: uid,
        studentName: sanitizeText(profile.displayName, 100) || 'Học sinh',
        studentClass: sanitizeText(profile.departmentOrClass, 100),
        schoolName: sanitizeText(profile.schoolName, 150),
        active: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await updateDoc(doc(db, 'users', uid), {
        inviteCode: newCode,
        updatedAt: serverTimestamp(),
      });
      return newCode;
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `student_invites/${newCode}`);
    }
  }, [uid, profile]);

  const requestParentLinkByCode = useCallback(
    async (rawCode: string, relationship: string) => {
      if (!uid || !profile) {
        return { ok: false, message: 'Vui lòng đăng nhập trước khi thực hiện.' };
      }
      const code = sanitizeInviteCode(rawCode);
      if (code.length < 6) {
        return { ok: false, message: 'Mã liên kết học sinh không hợp lệ (ví dụ: HS-XXXX-XXXX).' };
      }
      const cleanRel = sanitizeText(relationship, LIMITS.relationship) || 'Phụ huynh';

      try {
        const inviteSnap = await getDoc(doc(db, 'student_invites', code));
        if (!inviteSnap.exists()) {
          return { ok: false, message: 'Không tìm thấy mã liên kết hoặc mã đã bị thu hồi.' };
        }
        const invite = inviteSnap.data() as {
          code: string;
          studentUid: string;
          studentName: string;
          studentClass: string;
          schoolName: string;
          active: boolean;
        };
        if (!invite.active) {
          return { ok: false, message: 'Mã liên kết này đã hết hiệu lực. Hãy xin mã mới từ học sinh.' };
        }
        if (invite.studentUid === uid) {
          return { ok: false, message: 'Bạn không thể tự liên kết với chính tài khoản của mình.' };
        }

        const linkId = `${uid}_${invite.studentUid}`;
        const linkRef = doc(db, 'parent_student_links', linkId);
        const existingSnap = await getDoc(linkRef);

        if (existingSnap.exists()) {
          const existing = existingSnap.data() as ParentStudentLink;
          if (existing.status === 'approved') {
            return { ok: true, message: `Bạn đã được liên kết với học sinh ${invite.studentName}.` };
          }
          if (existing.status === 'pending') {
            return { ok: true, message: `Yêu cầu liên kết tới ${invite.studentName} đang chờ xác nhận.` };
          }
          // Re-request after previous revocation
          await updateDoc(linkRef, {
            status: 'pending',
            inviteCode: code,
            relationship: cleanRel,
            parentName: sanitizeText(profile.displayName, 100) || 'Phụ huynh',
            updatedAt: serverTimestamp(),
          });
          return {
            ok: true,
            message: `Đã gửi lại yêu cầu theo dõi thời khóa biểu tới ${invite.studentName}.`,
          };
        }

        await setDoc(linkRef, {
          parentUid: uid,
          parentName: sanitizeText(profile.displayName, 100) || 'Phụ huynh',
          relationship: cleanRel,
          studentUid: invite.studentUid,
          studentName: sanitizeText(invite.studentName, 100) || 'Học sinh',
          studentClass: sanitizeText(invite.studentClass || '', 100),
          schoolName: sanitizeText(invite.schoolName || '', 150),
          inviteCode: code,
          status: 'pending',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });

        return {
          ok: true,
          message: `Đã gửi yêu cầu liên kết tới học sinh ${invite.studentName}. Học sinh cần chấp nhận trong mục Cài đặt để bạn xem thời khóa biểu.`,
        };
      } catch {
        return {
          ok: false,
          message: 'Không tìm thấy mã liên kết hoặc không có quyền truy cập mã này.',
        };
      }
    },
    [uid, profile]
  );

  const respondParentLink = useCallback(
    async (linkId: string, status: 'approved' | 'revoked') => {
      if (!uid || !profile) return;
      try {
        await updateDoc(doc(db, 'parent_student_links', linkId), {
          status,
          studentName: sanitizeText(profile.displayName, 100) || 'Học sinh',
          studentClass: sanitizeText(profile.departmentOrClass, 100),
          schoolName: sanitizeText(profile.schoolName, 150),
          updatedAt: serverTimestamp(),
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `parent_student_links/${linkId}`);
      }
    },
    [uid, profile]
  );

  const removeParentLink = useCallback(
    async (linkId: string) => {
      if (!uid) return;
      try {
        await deleteDoc(doc(db, 'parent_student_links', linkId));
      } catch (error) {
        handleFirestoreError(error, OperationType.DELETE, `parent_student_links/${linkId}`);
      }
    },
    [uid]
  );

  const saveSystemConfig = useCallback(
    async (cfg: Omit<SystemConfig, 'updatedAt' | 'updatedBy'>) => {
      if (!uid || !isAdmin) return;
      const ref = doc(db, 'systemConfig', 'default');
      const payload = {
        schoolName: sanitizeText(cfg.schoolName, LIMITS.schoolName),
        academicYear: sanitizeText(cfg.academicYear, 40),
        announcement: sanitizeText(cfg.announcement, LIMITS.announcement),
        defaultPeriodDuration: Math.max(15, Math.min(180, Math.round(cfg.defaultPeriodDuration))),
        allowRegistration: Boolean(cfg.allowRegistration),
        updatedAt: serverTimestamp(),
        updatedBy: uid,
      };
      try {
        if (systemConfig) {
          await updateDoc(ref, payload);
        } else {
          await setDoc(ref, payload);
        }
        setSystemConfig({ ...payload } as unknown as SystemConfig);
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, 'systemConfig/default');
      }
    },
    [uid, isAdmin, systemConfig]
  );

  const listAllUsersAdmin = useCallback(async (): Promise<UserProfile[]> => {
    if (!isAdmin) return [];
    try {
      const snap = await getDocs(query(collection(db, 'users'), limit(100)));
      return snap.docs.map((d) => d.data() as UserProfile);
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, 'users');
    }
  }, [isAdmin]);

  const updateUserRoleAdmin = useCallback(
    async (targetUid: string, newRole: UserRole) => {
      if (!isAdmin) return;
      try {
        await updateDoc(doc(db, 'users', targetUid), {
          role: newRole,
          updatedAt: serverTimestamp(),
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `users/${targetUid}`);
      }
    },
    [isAdmin]
  );

  const signOut = useCallback(async () => {
    await firebaseSignOut(auth);
  }, []);

  const refreshAuthUser = useCallback(async () => {
    if (auth.currentUser) {
      await auth.currentUser.reload();
      setUser({ ...auth.currentUser } as User);
    }
  }, []);

  const unreadCount = useMemo(
    () => notifications.filter((n) => !n.isRead).length,
    [notifications]
  );

  const value: AppContextValue = {
    user,
    authReady,
    profile,
    profileLoading,
    isAdmin,
    syncStatus,
    currentDeviceId,
    entries,
    dailyNotes,
    notifications,
    devices,
    shareLinks,
    parentLinks,
    selectedChildUid,
    setSelectedChildUid,
    linkedStudentEntries,
    systemConfig,
    unreadCount,
    theme,
    resolvedDark,
    toasts,
    pushToast,
    dismissToast,
    setThemePreference,
    createInitialProfile,
    updateUserProfile,
    createEntry,
    createManyEntries,
    updateEntry,
    updateRecurringEntryWithScope,
    reactivateEntry,
    deleteEntry,
    deleteRecurringEntryWithScope,
    saveDailyNote,
    logNotification,
    markNotificationRead,
    toggleNotificationImportant,
    deleteNotification,
    markAllNotificationsRead,
    registerCurrentDeviceForPush,
    removeDevice,
    remoteSignOutDevice,
    toggleDeviceEnabled,
    createShareLink,
    updateShareLink,
    deleteShareLink,
    ensureStudentInviteCode,
    regenerateStudentInviteCode,
    requestParentLinkByCode,
    respondParentLink,
    removeParentLink,
    saveSystemConfig,
    listAllUsersAdmin,
    updateUserRoleAdmin,
    signOut,
    refreshAuthUser,
  };

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
};

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
