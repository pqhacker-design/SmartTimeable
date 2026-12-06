import express, { type Request, type Response, type NextFunction } from 'express';
import http from 'http';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import {
  generateVAPIDKeys,
  sendNotification,
  setVapidDetails,
  type PushSubscription,
} from 'web-push';
import { createRemoteJWKSet, jwtVerify } from 'jose';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Load Firebase project ID from provisioned config for cryptographic token verification
interface FirebaseAppletConfig {
  projectId: string;
}

const configPath = path.resolve(__dirname, 'firebase-applet-config.json');
let firebaseProjectId = '';
if (fs.existsSync(configPath)) {
  try {
    const parsed = JSON.parse(fs.readFileSync(configPath, 'utf-8')) as FirebaseAppletConfig;
    firebaseProjectId = parsed.projectId || '';
  } catch {
    firebaseProjectId = '';
  }
}

const FIREBASE_JWKS = createRemoteJWKSet(
  new URL('https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com')
);

// Initialize Web Push VAPID keys (from env or ephemeral in-memory fallback)
let vapidPublicKey = (process.env.VAPID_PUBLIC_KEY || '').trim();
let vapidPrivateKey = (process.env.VAPID_PRIVATE_KEY || '').trim();
const vapidSubject = (process.env.VAPID_SUBJECT || 'mailto:admin@smarttimetable.edu.vn').trim();
const isPersistentVapid = Boolean(vapidPublicKey && vapidPrivateKey);

if (!isPersistentVapid) {
  const generated = generateVAPIDKeys();
  vapidPublicKey = generated.publicKey;
  vapidPrivateKey = generated.privateKey;
}

setVapidDetails(vapidSubject, vapidPublicKey, vapidPrivateKey);

// --- Server-Side Push Scheduler State ---
interface SyncedEntry {
  id: string;
  title: string;
  entryCategory: string;
  isRecurring: boolean;
  dayOfWeek: number; // 1=Mon .. 7=Sun
  specificDate: string; // YYYY-MM-DD (one-time date OR recurring effectiveFrom) or ''
  weekKey?: string; // YYYY-MM-DD (recurring effectiveUntil) or ''
  session: 'morning' | 'afternoon' | 'evening';
  period: number;
  startTime: string; // HH:mm
  endTime: string; // HH:mm
  className: string;
  teacherName: string;
  room: string;
  status: 'active' | 'changed' | 'cancelled' | 'completed';
}

interface SyncedReminderSettings {
  enabled: boolean;
  morningSessionReminder: boolean;
  afternoonSessionReminder: boolean;
  eveningSessionReminder: boolean;
  morningTime: string;
  afternoonTime: string;
  eveningTime: string;
  offsetsMinutes: number[];
  soundEnabled: boolean;
  vibrationEnabled: boolean;
  channels: {
    inApp: boolean;
    browser: boolean;
    push: boolean;
  };
}

interface SyncedDevice {
  deviceId: string;
  deviceName: string;
  subscription: PushSubscription;
  updatedAt: number;
}

interface UserScheduleState {
  uid: string;
  role: 'teacher' | 'student' | 'admin';
  tzOffsetMinutes: number; // e.g., -420 for UTC+7 (JS getTimezoneOffset)
  reminderSettings: SyncedReminderSettings;
  entries: SyncedEntry[];
  devices: Map<string, SyncedDevice>;
  updatedAt: number;
}

const userSchedules = new Map<string, UserScheduleState>();
const sentPushDedupe = new Map<string, number>();

const SERVER_DATE_KEY_REGEX = /^\d{4}-\d{2}-\d{2}$/;

function formatUtcDateKey(date: Date): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getUserLocalParts(nowMs: number, tzOffsetMinutes: number) {
  const localDate = new Date(nowMs - tzOffsetMinutes * 60 * 1000);
  const year = localDate.getUTCFullYear();
  const month = String(localDate.getUTCMonth() + 1).padStart(2, '0');
  const day = String(localDate.getUTCDate()).padStart(2, '0');
  const hours = localDate.getUTCHours();
  const minutes = localDate.getUTCMinutes();
  const jsDay = localDate.getUTCDay(); // 0=Sun..6=Sat
  const dayOfWeek = jsDay === 0 ? 7 : jsDay; // 1=Mon..7=Sun

  // Compute Monday..Sunday dateKeys for the current local week
  const weekStart = new Date(Date.UTC(year, localDate.getUTCMonth(), localDate.getUTCDate() - (dayOfWeek - 1)));
  const weekDays: Array<{ dateKey: string; dayOfWeek: number }> = [];
  for (let i = 0; i < 7; i++) {
    const d = new Date(weekStart.getTime() + i * 86_400_000);
    weekDays.push({ dateKey: formatUtcDateKey(d), dayOfWeek: i + 1 });
  }

  return {
    dateKey: `${year}-${month}-${day}`,
    dayOfWeek,
    minutesOfDay: hours * 60 + minutes,
    timeStr: `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`,
    weekStartKey: weekDays[0].dateKey,
    weekEndKey: weekDays[6].dateKey,
    weekDays,
  };
}

function parseTimeToMinutes(hhmm: string): number {
  const [hStr, mStr] = hhmm.split(':');
  const h = Number(hStr);
  const m = Number(mStr);
  if (Number.isNaN(h) || Number.isNaN(m)) return -1;
  return h * 60 + m;
}

function getEntriesForDate(entries: SyncedEntry[], dateKey: string, dayOfWeek: number): SyncedEntry[] {
  return entries.filter((entry) => {
    if (entry.status === 'cancelled') return false;
    if (entry.isRecurring) {
      if (entry.dayOfWeek !== dayOfWeek) return false;
      if (entry.specificDate && SERVER_DATE_KEY_REGEX.test(entry.specificDate) && dateKey < entry.specificDate) {
        return false;
      }
      if (entry.weekKey && SERVER_DATE_KEY_REGEX.test(entry.weekKey) && dateKey > entry.weekKey) {
        return false;
      }
      return true;
    }
    return entry.specificDate === dateKey;
  });
}

async function sendWebPushToUser(
  state: UserScheduleState,
  payload: { title: string; body: string; tag: string; url?: string }
): Promise<{ delivered: number; failed: number; removed: number }> {
  let delivered = 0;
  let failed = 0;
  let removed = 0;

  const vibrate = state.reminderSettings.vibrationEnabled ? [200, 100, 200] : [];
  const silent = !state.reminderSettings.soundEnabled;
  const serialized = JSON.stringify({
    ...payload,
    vibrate,
    silent,
  });

  for (const [deviceId, device] of state.devices.entries()) {
    try {
      await sendNotification(device.subscription, serialized, {
        TTL: 300,
        urgency: 'high',
      });
      delivered += 1;
    } catch (err: unknown) {
      failed += 1;
      const statusCode =
        typeof err === 'object' && err !== null && 'statusCode' in err
          ? Number((err as { statusCode?: number }).statusCode)
          : 0;
      if (statusCode === 404 || statusCode === 410) {
        state.devices.delete(deviceId);
        removed += 1;
      }
    }
  }

  return { delivered, failed, removed };
}

async function runSchedulerTick() {
  const nowMs = Date.now();

  // Prune old dedupe entries (keep weekly digest keys for 8 days, daily keys for 36 hours)
  for (const [key, ts] of sentPushDedupe.entries()) {
    const ttl = key.startsWith('weekly:') ? 8 * 24 * 60 * 60 * 1000 : 36 * 60 * 60 * 1000;
    if (nowMs - ts > ttl) {
      sentPushDedupe.delete(key);
    }
  }

  for (const state of userSchedules.values()) {
    if (!state.reminderSettings.enabled || !state.reminderSettings.channels.push) continue;
    if (state.devices.size === 0) continue;

    const local = getUserLocalParts(nowMs, state.tzOffsetMinutes);
    const isTeacher = state.role === 'teacher';

    // 0. Automatic Weekly Schedule Repeat Summary every Monday at morning reminder time
    if (local.dayOfWeek === 1 && state.reminderSettings.morningSessionReminder) {
      const morningMin = parseTimeToMinutes(state.reminderSettings.morningTime);
      if (morningMin >= 0 && local.minutesOfDay >= morningMin && local.minutesOfDay <= morningMin + 1) {
        const weeklyDedupeKey = `weekly:${state.uid}:${local.weekStartKey}`;
        if (!sentPushDedupe.has(weeklyDedupeKey)) {
          let weekTotal = 0;
          let weekRecurring = 0;
          const changedIds = new Set<string>();
          for (const wd of local.weekDays) {
            const items = getEntriesForDate(state.entries, wd.dateKey, wd.dayOfWeek);
            for (const item of items) {
              weekTotal += 1;
              if (item.isRecurring) {
                weekRecurring += 1;
                if (
                  item.specificDate &&
                  SERVER_DATE_KEY_REGEX.test(item.specificDate) &&
                  item.specificDate >= local.weekStartKey &&
                  item.specificDate <= local.weekEndKey
                ) {
                  changedIds.add(item.id);
                }
              }
            }
          }
          if (weekTotal > 0) {
            sentPushDedupe.set(weeklyDedupeKey, nowMs);
            const fmtDM = (k: string) => `${k.slice(8, 10)}/${k.slice(5, 7)}`;
            const title = `Lịch tuần mới (${fmtDM(local.weekStartKey)} – ${fmtDM(local.weekEndKey)})`;
            const body =
              changedIds.size > 0
                ? `Tuần này có ${weekTotal} lịch (gồm ${changedIds.size} thay đổi mới áp dụng từ tuần này trở đi). Hệ thống tự động nhắc theo lịch mới.`
                : `Giữ nguyên ${weekRecurring} lịch lặp hàng tuần (tổng ${weekTotal} lịch). Hệ thống tiếp tục tự động nhắc mỗi tuần.`;
            await sendWebPushToUser(state, { title, body, tag: weeklyDedupeKey, url: '/' });
          }
        }
      }
    }

    const todayEntries = getEntriesForDate(state.entries, local.dateKey, local.dayOfWeek);
    if (todayEntries.length === 0) continue;

    // 1. Session-level reminders (Morning / Afternoon / Evening)
    const sessionChecks: Array<{
      session: 'morning' | 'afternoon' | 'evening';
      enabled: boolean;
      triggerTime: string;
      label: string;
    }> = [
      {
        session: 'morning',
        enabled: state.reminderSettings.morningSessionReminder,
        triggerTime: state.reminderSettings.morningTime,
        label: 'buổi sáng',
      },
      {
        session: 'afternoon',
        enabled: state.reminderSettings.afternoonSessionReminder,
        triggerTime: state.reminderSettings.afternoonTime,
        label: 'buổi chiều',
      },
      {
        session: 'evening',
        enabled: state.reminderSettings.eveningSessionReminder,
        triggerTime: state.reminderSettings.eveningTime,
        label: 'buổi tối',
      },
    ];

    for (const sc of sessionChecks) {
      if (!sc.enabled) continue;
      const sessionEntries = todayEntries.filter((e) => e.session === sc.session);
      if (sessionEntries.length === 0) continue;

      const triggerMin = parseTimeToMinutes(sc.triggerTime);
      if (triggerMin < 0) continue;

      if (local.minutesOfDay >= triggerMin && local.minutesOfDay <= triggerMin + 1) {
        const dedupeKey = `session:${state.uid}:${local.dateKey}:${sc.session}`;
        if (!sentPushDedupe.has(dedupeKey)) {
          sentPushDedupe.set(dedupeKey, nowMs);
          const sorted = [...sessionEntries].sort((a, b) => a.startTime.localeCompare(b.startTime));
          const first = sorted[0];
          const title = isTeacher
            ? `Nhắc lịch dạy ${sc.label}`
            : `Nhắc lịch học ${sc.label}`;
          const body = `Hôm nay bạn có ${sorted.length} lịch ${sc.label}. Bắt đầu lúc ${first.startTime}: ${first.title}${first.room ? ` (${first.room})` : ''}.`;
          await sendWebPushToUser(state, { title, body, tag: dedupeKey, url: '/' });
        }
      }
    }

    // 2. Per-period reminders with custom offsets
    const offsets = state.reminderSettings.offsetsMinutes || [];
    for (const entry of todayEntries) {
      const startMin = parseTimeToMinutes(entry.startTime);
      if (startMin < 0) continue;

      for (const offset of offsets) {
        const triggerMin = startMin - offset;
        if (local.minutesOfDay >= triggerMin && local.minutesOfDay <= triggerMin + 1) {
          const dedupeKey = `entry:${state.uid}:${local.dateKey}:${entry.id}:${entry.startTime}:${offset}`;
          if (!sentPushDedupe.has(dedupeKey)) {
            sentPushDedupe.set(dedupeKey, nowMs);
            const offsetLabel = offset >= 60 ? `${offset / 60} giờ` : `${offset} phút`;
            const periodLabel = entry.period > 0 ? `tiết ${entry.period} ` : '';
            const classInfo = entry.className ? ` lớp ${entry.className}` : '';
            const roomInfo = entry.room ? ` tại phòng ${entry.room}` : '';
            const actionVerb = isTeacher ? 'dạy' : 'học';
            const title = `Sắp đến giờ ${actionVerb} (${offsetLabel} nữa)`;
            const body = `Bạn sắp có ${periodLabel}${entry.title}${classInfo} vào lúc ${entry.startTime}${roomInfo}.`;
            await sendWebPushToUser(state, { title, body, tag: dedupeKey, url: '/' });
          }
        }
      }
    }
  }
}

// Run scheduler check every 30 seconds
setInterval(() => {
  void runSchedulerTick();
}, 30_000);

// --- Express Auth Middleware ---
interface AuthedRequest extends Request {
  authUser?: {
    uid: string;
    email: string;
    emailVerified: boolean;
  };
}

async function verifyFirebaseAuth(req: AuthedRequest, res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Thiếu token xác thực Firebase.' });
    return;
  }

  if (!firebaseProjectId) {
    res.status(503).json({ error: 'Hệ thống chưa cấu hình Firebase Project ID.' });
    return;
  }

  const token = authHeader.slice('Bearer '.length).trim();
  try {
    const { payload } = await jwtVerify(token, FIREBASE_JWKS, {
      issuer: `https://securetoken.google.com/${firebaseProjectId}`,
      audience: firebaseProjectId,
    });

    const uid = typeof payload.sub === 'string' ? payload.sub : '';
    const email = typeof payload.email === 'string' ? payload.email : '';
    const emailVerified = payload.email_verified === true;

    if (!uid) {
      res.status(401).json({ error: 'Token xác thực không hợp lệ.' });
      return;
    }

    req.authUser = { uid, email, emailVerified };
    next();
  } catch {
    res.status(401).json({ error: 'Phiên đăng nhập không hợp lệ hoặc đã hết hạn.' });
  }
}

const ALLOWED_PUSH_HOST_SUFFIXES = [
  'fcm.googleapis.com',
  'android.googleapis.com',
  'push.apple.com',
  'push.services.mozilla.com',
  'notify.windows.com',
];

function isAllowedPushHost(hostname: string): boolean {
  const host = hostname.toLowerCase();
  if (
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host === '::1' ||
    host === '169.254.169.254' ||
    /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(host)
  ) {
    return false;
  }
  return ALLOWED_PUSH_HOST_SUFFIXES.some(
    (suffix) => host === suffix || host.endsWith(`.${suffix}`)
  );
}

function isValidPushSubscription(sub: unknown): sub is PushSubscription {
  if (!sub || typeof sub !== 'object') return false;
  const s = sub as Record<string, unknown>;
  if (typeof s.endpoint !== 'string' || s.endpoint.length > 1000) return false;
  try {
    const parsed = new URL(s.endpoint);
    if (parsed.protocol !== 'https:' || !isAllowedPushHost(parsed.hostname)) {
      return false;
    }
  } catch {
    return false;
  }
  if (!s.keys || typeof s.keys !== 'object') return false;
  const keys = s.keys as Record<string, unknown>;
  return (
    typeof keys.p256dh === 'string' &&
    keys.p256dh.length > 0 &&
    keys.p256dh.length <= 256 &&
    typeof keys.auth === 'string' &&
    keys.auth.length > 0 &&
    keys.auth.length <= 256
  );
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '512kb' }));

  // Public VAPID key endpoint (safe public key only)
  app.get('/api/push/vapid-public-key', (_req, res) => {
    res.json({
      publicKey: vapidPublicKey,
      persistent: isPersistentVapid,
      schedulerActive: true,
    });
  });

  // Sync user schedule & optional Web Push subscription to server-side scheduler
  app.post('/api/push/sync', verifyFirebaseAuth, (req: AuthedRequest, res: Response) => {
    const uid = req.authUser!.uid;
    const body = req.body as {
      role?: 'teacher' | 'student' | 'admin';
      tzOffsetMinutes?: number;
      reminderSettings?: SyncedReminderSettings;
      entries?: SyncedEntry[];
      deviceId?: string;
      deviceName?: string;
      subscription?: unknown;
    };

    if (!body || typeof body !== 'object') {
      res.status(400).json({ error: 'Dữ liệu đồng bộ không hợp lệ.' });
      return;
    }

    const existingState = userSchedules.get(uid);
    const devices = existingState ? existingState.devices : new Map<string, SyncedDevice>();

    if (
      typeof body.deviceId === 'string' &&
      body.deviceId.length > 0 &&
      body.deviceId.length <= 128 &&
      isValidPushSubscription(body.subscription)
    ) {
      devices.set(body.deviceId, {
        deviceId: body.deviceId,
        deviceName:
          typeof body.deviceName === 'string' ? body.deviceName.slice(0, 120) : 'Thiết bị Web',
        subscription: body.subscription,
        updatedAt: Date.now(),
      });
    }

    const safeEntries = Array.isArray(body.entries) ? body.entries.slice(0, 300) : existingState?.entries || [];
    const safeReminder: SyncedReminderSettings = body.reminderSettings || existingState?.reminderSettings || {
      enabled: true,
      morningSessionReminder: true,
      afternoonSessionReminder: true,
      eveningSessionReminder: false,
      morningTime: '06:00',
      afternoonTime: '12:30',
      eveningTime: '18:00',
      offsetsMinutes: [15],
      soundEnabled: true,
      vibrationEnabled: true,
      channels: { inApp: true, browser: true, push: true },
    };

    userSchedules.set(uid, {
      uid,
      role: body.role === 'teacher' || body.role === 'student' || body.role === 'admin' ? body.role : 'student',
      tzOffsetMinutes: typeof body.tzOffsetMinutes === 'number' ? body.tzOffsetMinutes : -420,
      reminderSettings: safeReminder,
      entries: safeEntries,
      devices,
      updatedAt: Date.now(),
    });

    res.json({
      ok: true,
      registeredDevices: devices.size,
      syncedEntries: safeEntries.length,
    });
  });

  // Unregister a device from server push
  app.delete('/api/push/device/:deviceId', verifyFirebaseAuth, (req: AuthedRequest, res: Response) => {
    const uid = req.authUser!.uid;
    const deviceId = String(req.params.deviceId || '').slice(0, 128);
    const state = userSchedules.get(uid);
    if (state && deviceId) {
      state.devices.delete(deviceId);
    }
    res.json({ ok: true, registeredDevices: state ? state.devices.size : 0 });
  });

  // Send immediate test push notification from server to user's subscribed devices
  app.post('/api/push/test', verifyFirebaseAuth, async (req: AuthedRequest, res: Response) => {
    const uid = req.authUser!.uid;
    const state = userSchedules.get(uid);

    if (!state || state.devices.size === 0) {
      res.status(400).json({
        error: 'Chưa có thiết bị nào đăng ký nhận thông báo đẩy từ máy chủ. Hãy bật quyền thông báo trước.',
      });
      return;
    }

    const customTitle =
      typeof req.body?.title === 'string' && req.body.title.trim()
        ? req.body.title.trim().slice(0, 120)
        : 'Smart Timetable – Kiểm tra thông báo đẩy';
    const customBody =
      typeof req.body?.body === 'string' && req.body.body.trim()
        ? req.body.body.trim().slice(0, 300)
        : 'Máy chủ đã gửi thông báo đẩy thành công qua Service Worker đến thiết bị của bạn.';

    const result = await sendWebPushToUser(state, {
      title: customTitle,
      body: customBody,
      tag: `test-${Date.now()}`,
      url: '/',
    });

    res.json({ ok: result.delivered > 0, ...result });
  });

  // Server push status for current authenticated user
  app.get('/api/push/status', verifyFirebaseAuth, (req: AuthedRequest, res: Response) => {
    const uid = req.authUser!.uid;
    const state = userSchedules.get(uid);
    res.json({
      registeredDevices: state ? state.devices.size : 0,
      syncedEntries: state ? state.entries.length : 0,
      persistentVapid: isPersistentVapid,
      lastSyncedAt: state ? state.updatedAt : null,
    });
  });

  const httpServer = http.createServer(app);

  // Vite middleware (dev) or static dist serving (prod)
  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const hmrDisabled = process.env.DISABLE_HMR === 'true';
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: hmrDisabled ? false : { server: httpServer },
      },
      appType: 'spa',
    });

    if (hmrDisabled) {
      app.get('/@vite/client', (_req, res) => {
        res.type('application/javascript').send(`
const sheetsMap = new Map();
export function updateStyle(id, content) {
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement('style');
    style.setAttribute('type', 'text/css');
    style.setAttribute('data-vite-dev-id', id);
    style.textContent = content;
    document.head.appendChild(style);
    sheetsMap.set(id, style);
  } else if (style.textContent !== content) {
    style.textContent = content;
  }
}
export function removeStyle(id) {
  const style = sheetsMap.get(id);
  if (style) {
    style.remove();
    sheetsMap.delete(id);
  }
}
export function injectQuery(url, queryToInject) {
  if (url[0] !== '.' && url[0] !== '/') return url;
  const pathname = url.replace(/[?#].*$/, '');
  const { search, hash } = new URL(url, 'http://vite.dev');
  return pathname + '?' + queryToInject + (search ? '&' + search.slice(1) : '') + (hash || '');
}
export function createHotContext() {
  return {
    data: {},
    accept() {},
    acceptExports() {},
    dispose() {},
    prune() {},
    decline() {},
    invalidate() {},
    on() {},
    off() {},
    send() {},
  };
}
export class ErrorOverlay extends HTMLElement {}
`);
      });
    }

    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const PORT = 3000;
  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Smart Timetable server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
