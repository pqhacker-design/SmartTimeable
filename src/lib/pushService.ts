import { getMessaging, getToken, isSupported as isFcmSupported } from 'firebase/messaging';
import { app, auth } from './firebase';
import type {
  DevicePlatform,
  PermissionStatus,
  ReminderSettings,
  TimetableEntry,
  UserRole,
} from '../types/timetable';

export interface PlatformInfo {
  platform: DevicePlatform;
  browser: string;
  deviceName: string;
  isStandalonePWA: boolean;
  supportsNotificationAPI: boolean;
  supportsPushManager: boolean;
  supportsServiceWorker: boolean;
  permissionState: PermissionStatus;
  iosNeedsHomeScreen: boolean;
}

export function getOrCreateDeviceId(): string {
  const key = 'smart_timetable_device_id';
  try {
    const existing = localStorage.getItem(key);
    if (existing && /^[a-zA-Z0-9_-]{8,64}$/.test(existing)) return existing;
    const created = `dev_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
    localStorage.setItem(key, created);
    return created;
  } catch {
    return `dev_${Date.now().toString(36)}`;
  }
}

export function detectPlatformInfo(): PlatformInfo {
  if (typeof window === 'undefined') {
    return {
      platform: 'other',
      browser: 'Unknown',
      deviceName: 'Thiết bị Web',
      isStandalonePWA: false,
      supportsNotificationAPI: false,
      supportsPushManager: false,
      supportsServiceWorker: false,
      permissionState: 'unsupported',
      iosNeedsHomeScreen: false,
    };
  }

  const ua = navigator.userAgent;
  const uaLower = ua.toLowerCase();

  let platform: DevicePlatform = 'other';
  if (/iphone|ipad|ipod/.test(uaLower) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)) {
    platform = 'ios';
  } else if (/android/.test(uaLower)) {
    platform = 'android';
  } else if (/win/.test(uaLower)) {
    platform = 'windows';
  } else if (/mac/.test(uaLower)) {
    platform = 'macos';
  } else if (/linux/.test(uaLower)) {
    platform = 'linux';
  }

  let browser = 'Trình duyệt';
  if (/edg\//i.test(ua)) browser = 'Microsoft Edge';
  else if (/chrome|crios/i.test(ua) && !/edg/i.test(ua)) browser = 'Google Chrome';
  else if (/firefox|fxios/i.test(ua)) browser = 'Firefox';
  else if (/safari/i.test(ua) && !/chrome|crios/i.test(ua)) browser = 'Safari';

  const isStandalonePWA =
    window.matchMedia('(display-mode: standalone)').matches ||
    (window.navigator as unknown as { standalone?: boolean }).standalone === true;

  const supportsNotificationAPI = 'Notification' in window;
  const supportsServiceWorker = 'serviceWorker' in navigator;
  const supportsPushManager = 'PushManager' in window && supportsServiceWorker;

  const permissionState: PermissionStatus = supportsNotificationAPI
    ? (Notification.permission as PermissionStatus)
    : 'unsupported';

  const platformNames: Record<DevicePlatform, string> = {
    android: 'Android',
    ios: 'iPhone / iPad',
    windows: 'Windows',
    macos: 'macOS',
    linux: 'Linux',
    other: 'Thiết bị Web',
  };

  return {
    platform,
    browser,
    deviceName: `${platformNames[platform]} • ${browser}${isStandalonePWA ? ' (PWA)' : ''}`,
    isStandalonePWA,
    supportsNotificationAPI,
    supportsPushManager,
    supportsServiceWorker,
    permissionState,
    iosNeedsHomeScreen: platform === 'ios' && !isStandalonePWA,
  };
}

function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const buffer = new ArrayBuffer(rawData.length);
  const outputArray = new Uint8Array(buffer);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export async function requestAndSubscribeWebPush(): Promise<{
  permission: PermissionStatus;
  subscription: PushSubscriptionJSON | null;
  fcmToken: string;
  error?: string;
}> {
  if (!('Notification' in window)) {
    return {
      permission: 'unsupported',
      subscription: null,
      fcmToken: '',
      error: 'Trình duyệt hiện tại không hỗ trợ API thông báo.',
    };
  }

  let permission: NotificationPermission = Notification.permission;
  if (permission === 'default') {
    permission = await Notification.requestPermission();
  }

  if (permission !== 'granted') {
    return {
      permission: permission as PermissionStatus,
      subscription: null,
      fcmToken: '',
      error:
        'Quyền thông báo chưa được cấp. Hãy mở cài đặt trình duyệt hoặc thêm PWA vào màn hình chính (iOS) rồi cấp quyền.',
    };
  }

  let subscription: PushSubscriptionJSON | null = null;
  let fcmToken = '';

  // 1. Subscribe via standard W3C Web Push (VAPID) through active Service Worker
  if ('serviceWorker' in navigator && 'PushManager' in window) {
    try {
      const reg = await navigator.serviceWorker.ready;
      const keyRes = await fetch('/api/push/vapid-public-key');
      if (keyRes.ok) {
        const { publicKey } = (await keyRes.json()) as { publicKey?: string };
        if (publicKey) {
          let existingSub = await reg.pushManager.getSubscription();
          if (!existingSub) {
            existingSub = await reg.pushManager.subscribe({
              userVisibleOnly: true,
              applicationServerKey: urlBase64ToUint8Array(publicKey),
            });
          }
          subscription = existingSub.toJSON();
        }
      }
    } catch (err) {
      console.warn('Web Push subscription fallback:', err);
    }
  }

  // 2. Optional FCM registration when VITE_FIREBASE_VAPID_KEY is configured
  const fcmVapidKey = (import.meta.env.VITE_FIREBASE_VAPID_KEY || '').trim();
  if (fcmVapidKey) {
    try {
      const supported = await isFcmSupported();
      if (supported) {
        const reg = await navigator.serviceWorker.ready;
        const messaging = getMessaging(app);
        const token = await getToken(messaging, {
          vapidKey: fcmVapidKey,
          serviceWorkerRegistration: reg,
        });
        if (token) fcmToken = token;
      }
    } catch (err) {
      console.warn('FCM token skipped:', err);
    }
  }

  return {
    permission: 'granted',
    subscription,
    fcmToken,
  };
}

export async function syncScheduleWithPushServer(params: {
  role: UserRole;
  reminderSettings: ReminderSettings;
  entries: TimetableEntry[];
  deviceId?: string;
  deviceName?: string;
  subscription?: PushSubscriptionJSON | null;
}): Promise<{ ok: boolean; registeredDevices?: number; syncedEntries?: number; error?: string }> {
  const user = auth.currentUser;
  if (!user) return { ok: false, error: 'Chưa đăng nhập' };

  try {
    const idToken = await user.getIdToken();
    const res = await fetch('/api/push/sync', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify({
        role: params.role,
        tzOffsetMinutes: new Date().getTimezoneOffset(),
        reminderSettings: params.reminderSettings,
        entries: params.entries.map((e) => ({
          id: e.id,
          title: e.title,
          entryCategory: e.entryCategory,
          isRecurring: e.isRecurring,
          dayOfWeek: e.dayOfWeek,
          specificDate: e.specificDate,
          weekKey: e.weekKey,
          session: e.session,
          period: e.period,
          startTime: e.startTime,
          endTime: e.endTime,
          className: e.className,
          teacherName: e.teacherName,
          room: e.room,
          status: e.status,
        })),
        deviceId: params.deviceId,
        deviceName: params.deviceName,
        subscription: params.subscription || undefined,
      }),
    });

    if (!res.ok) {
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      return { ok: false, error: data.error || 'Đồng bộ máy chủ thất bại' };
    }
    return (await res.json()) as {
      ok: boolean;
      registeredDevices: number;
      syncedEntries: number;
    };
  } catch {
    return { ok: false, error: 'Không thể kết nối máy chủ nhắc lịch (ngoại tuyến).' };
  }
}

export async function sendServerTestPush(title?: string, body?: string): Promise<{
  ok: boolean;
  delivered?: number;
  failed?: number;
  error?: string;
}> {
  const user = auth.currentUser;
  if (!user) return { ok: false, error: 'Chưa đăng nhập' };

  try {
    const idToken = await user.getIdToken();
    const res = await fetch('/api/push/test', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify({ title, body }),
    });
    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      delivered?: number;
      failed?: number;
      error?: string;
    };
    if (!res.ok) {
      return { ok: false, error: data.error || 'Gửi thông báo đẩy thất bại' };
    }
    return { ok: Boolean(data.ok), delivered: data.delivered, failed: data.failed };
  } catch {
    return { ok: false, error: 'Mất kết nối tới máy chủ thông báo.' };
  }
}

export async function unregisterDeviceFromPushServer(deviceId: string): Promise<void> {
  const user = auth.currentUser;
  if (!user) return;
  try {
    const idToken = await user.getIdToken();
    await fetch(`/api/push/device/${encodeURIComponent(deviceId)}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${idToken}` },
    });
  } catch {
    // Ignore when offline
  }
}

export function playNotificationChime() {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    const notes = [587.33, 880]; // D5 -> A5 gentle educational chime
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.14);
      gain.gain.setValueAtTime(0.001, now + idx * 0.14);
      gain.gain.exponentialRampToValueAtTime(0.14, now + idx * 0.14 + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.14 + 0.35);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.14);
      osc.stop(now + idx * 0.14 + 0.36);
    });
  } catch {
    // Browser autoplay policy may block audio before interaction
  }
}

export function triggerDeviceVibration() {
  try {
    if ('vibrate' in navigator) {
      navigator.vibrate([180, 90, 180]);
    }
  } catch {
    // Not supported on iOS / desktop
  }
}

export function showBrowserNotification(title: string, body: string, tag?: string): boolean {
  if (typeof window === 'undefined' || !('Notification' in window)) return false;
  if (Notification.permission !== 'granted') return false;
  try {
    new Notification(title, {
      body,
      icon: '/pwa-192x192.png',
      badge: '/pwa-192x192.png',
      tag,
    });
    return true;
  } catch {
    return false;
  }
}
