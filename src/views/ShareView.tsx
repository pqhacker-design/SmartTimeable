import React, { useEffect, useMemo, useRef, useState } from 'react';
import QRCode from 'qrcode';
import {
  Ban,
  CalendarClock,
  Check,
  Copy,
  Download,
  ExternalLink,
  Eye,
  KeyRound,
  Link2,
  Lock,
  Mail,
  PauseCircle,
  PlayCircle,
  Plus,
  Printer,
  QrCode,
  RefreshCw,
  Share2,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import type { ShareLink, ShareScope } from '../types/timetable';
import { SHARE_SCOPE_LABELS, SHARE_STATUS_LABELS } from '../types/timetable';
import { buildShareUrl } from '../lib/shareCrypto';

function isExpired(link: ShareLink): boolean {
  if (!link.expiresAt) return false;
  return link.expiresAt.toMillis() < Date.now();
}

function formatDateTimeVi(ts?: { toDate: () => Date } | null): string {
  if (!ts) return 'Không giới hạn';
  const d = ts.toDate();
  return d.toLocaleDateString('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
}

export const ShareView: React.FC = () => {
  const {
    profile,
    entries,
    shareLinks,
    createShareLink,
    updateShareLink,
    deleteShareLink,
    pushToast,
  } = useApp();

  // Create form state
  const [name, setName] = useState('');
  const [scope, setScope] = useState<ShareScope>('all');
  const [classFilter, setClassFilter] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [targetAudience, setTargetAudience] = useState('Học sinh & Phụ huynh');
  const [hidePrivateNotes, setHidePrivateNotes] = useState(true);
  const [hideLocation, setHideLocation] = useState(false);
  const [expiryPreset, setExpiryPreset] = useState<'never' | '7d' | '30d' | '90d' | 'custom'>('30d');
  const [customExpiryDate, setCustomExpiryDate] = useState('');
  const [usePassword, setUsePassword] = useState(false);
  const [password, setPassword] = useState('');
  const [creating, setCreating] = useState(false);

  // Active modals & states
  const [copiedToken, setCopiedToken] = useState('');
  const [qrLink, setQrLink] = useState<ShareLink | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [passwordModalLink, setPasswordModalLink] = useState<ShareLink | null>(null);
  const [newPasswordInput, setNewPasswordInput] = useState('');
  const [busyToken, setBusyToken] = useState('');
  const qrCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const distinctClasses = useMemo(() => {
    const set = new Set<string>();
    entries.forEach((e) => {
      if (e.className.trim()) set.add(e.className.trim());
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'vi'));
  }, [entries]);

  // Render crisp QR code whenever modal opens
  useEffect(() => {
    if (!qrLink) {
      setQrDataUrl('');
      return;
    }
    const url = buildShareUrl(qrLink.token);
    void QRCode.toDataURL(url, {
      width: 640,
      margin: 2,
      errorCorrectionLevel: 'H',
      color: { dark: '#0f172a', light: '#ffffff' },
    }).then((dataUrl) => setQrDataUrl(dataUrl));

    if (qrCanvasRef.current) {
      void QRCode.toCanvas(qrCanvasRef.current, url, {
        width: 260,
        margin: 2,
        errorCorrectionLevel: 'H',
        color: { dark: '#0f172a', light: '#ffffff' },
      });
    }
  }, [qrLink]);

  const computeExpiryDate = (): Date | null => {
    if (expiryPreset === 'never') return null;
    if (expiryPreset === 'custom') {
      if (!customExpiryDate) return null;
      return new Date(`${customExpiryDate}T23:59:59`);
    }
    const days = expiryPreset === '7d' ? 7 : expiryPreset === '30d' ? 30 : 90;
    const d = new Date();
    d.setDate(d.getDate() + days);
    return d;
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const defaultName =
      scope === 'class' && classFilter
        ? `Thời khóa biểu lớp ${classFilter}`
        : `TKB ${profile?.displayName || 'Giáo viên'} - ${new Date().toLocaleDateString('vi-VN')}`;
    const finalName = name.trim() || defaultName;

    setCreating(true);
    try {
      const res = await createShareLink({
        name: finalName,
        scope,
        classFilter: scope === 'class' ? classFilter : '',
        startDate: scope === 'date_range' ? startDate : '',
        endDate: scope === 'date_range' ? endDate : '',
        targetAudience,
        hidePrivateNotes,
        hideLocation,
        expiresAt: computeExpiryDate(),
        password: usePassword ? password : '',
      });
      if (!res.ok) {
        pushToast({ title: 'Không thể tạo liên kết', body: res.error, variant: 'error' });
      } else {
        setName('');
        setPassword('');
        setUsePassword(false);
        pushToast({
          title: 'Đã tạo liên kết chia sẻ thành công',
          body: 'Người nhận có thể xem thời khóa biểu ngay bằng đường dẫn hoặc mã QR.',
          variant: 'success',
        });
      }
    } finally {
      setCreating(false);
    }
  };

  const handleCopyUrl = async (token: string) => {
    const url = buildShareUrl(token);
    try {
      await navigator.clipboard.writeText(url);
      setCopiedToken(token);
      setTimeout(() => setCopiedToken(''), 2000);
      pushToast({ title: 'Đã sao chép liên kết chia sẻ', variant: 'success' });
    } catch {
      pushToast({ title: 'Không thể sao chép tự động', body: url, variant: 'warning' });
    }
  };

  const handleWebShare = async (link: ShareLink) => {
    const url = buildShareUrl(link.token);
    if (typeof navigator !== 'undefined' && navigator.share) {
      try {
        await navigator.share({
          title: link.name,
          text: `Thời khóa biểu của ${link.teacherName}${link.schoolName ? ` (${link.schoolName})` : ''}`,
          url,
        });
      } catch {
        // User cancelled share sheet
      }
    } else {
      await handleCopyUrl(link.token);
    }
  };

  const handleDownloadQrPng = () => {
    if (!qrLink || !qrDataUrl) return;
    const a = document.createElement('a');
    a.href = qrDataUrl;
    a.download = `QR-TKB-${qrLink.name.replace(/[^a-zA-Z0-9\u00C0-\u024F\u1E00-\u1EFF]+/g, '-')}.png`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  const handleExtend30Days = async (link: ShareLink) => {
    setBusyToken(link.token);
    try {
      const base =
        link.expiresAt && link.expiresAt.toMillis() > Date.now()
          ? link.expiresAt.toDate()
          : new Date();
      base.setDate(base.getDate() + 30);
      await updateShareLink(link.token, {
        expiresAt: base,
        status: link.status === 'revoked' ? 'active' : link.status,
      });
      pushToast({ title: 'Đã gia hạn thêm 30 ngày', variant: 'success' });
    } finally {
      setBusyToken('');
    }
  };

  const handleTogglePause = async (link: ShareLink) => {
    setBusyToken(link.token);
    try {
      const nextStatus = link.status === 'active' ? 'paused' : 'active';
      await updateShareLink(link.token, { status: nextStatus });
      pushToast({
        title: nextStatus === 'paused' ? 'Đã tạm dừng liên kết chia sẻ' : 'Đã kích hoạt lại liên kết',
        variant: 'info',
      });
    } finally {
      setBusyToken('');
    }
  };

  const handleRevoke = async (link: ShareLink) => {
    setBusyToken(link.token);
    try {
      await updateShareLink(link.token, { status: 'revoked' });
      pushToast({
        title: 'Đã thu hồi liên kết chia sẻ',
        body: 'Đường dẫn và mã QR cũ không còn quyền truy cập ngay lập tức.',
        variant: 'warning',
      });
    } finally {
      setBusyToken('');
    }
  };

  const handleSavePasswordChange = async (remove: boolean) => {
    if (!passwordModalLink) return;
    setBusyToken(passwordModalLink.token);
    try {
      const res = await updateShareLink(passwordModalLink.token, {
        newPassword: remove ? null : newPasswordInput,
      });
      if (!res.ok) {
        pushToast({ title: 'Không thể cập nhật mật khẩu', body: res.error, variant: 'error' });
      } else {
        pushToast({
          title: remove ? 'Đã tắt bảo vệ mật khẩu' : 'Đã cập nhật mật khẩu mã hóa AES-GCM',
          variant: 'success',
        });
        setPasswordModalLink(null);
        setNewPasswordInput('');
      }
    } finally {
      setBusyToken('');
    }
  };

  return (
    <div className="space-y-6 pb-8">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <p className="text-xs font-medium text-sky-600 dark:text-sky-400">
            Chia sẻ chỉ xem · Cập nhật trực tiếp thời gian thực
          </p>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white mt-0.5">
            Chia sẻ Thời khóa biểu & Mã QR
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1 max-w-2xl">
            Tạo đường dẫn công khai hoặc mã QR để gửi cho học sinh, phụ huynh và đồng nghiệp. Mọi chỉnh sửa trên lịch của bạn sẽ tự động đồng bộ ngay trên liên kết đã chia sẻ.
          </p>
        </div>
        <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl px-3.5 py-2.5 shrink-0">
          <ShieldCheck className="w-4 h-4 text-teal-600 shrink-0" />
          <span>Người nhận chỉ được xem, không thể chỉnh sửa</span>
        </div>
      </div>

      {/* Create Share Link Card */}
      <form
        onSubmit={handleCreate}
        className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 space-y-5"
      >
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-sky-50 dark:bg-sky-950/60 text-sky-600 dark:text-sky-400 flex items-center justify-center">
            <Link2 className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              Tạo liên kết chia sẻ mới
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Mã token ngẫu nhiên 256-bit, không lộ UID tài khoản hay thông tin nhạy cảm
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          <div className="md:col-span-2 lg:col-span-1">
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              Tên liên kết chia sẻ
            </label>
            <input
              type="text"
              maxLength={120}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="VD: Lịch dạy lớp 10A1 - HK2"
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm text-slate-900 dark:text-white focus:border-sky-500 focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              Phạm vi thời khóa biểu
            </label>
            <select
              value={scope}
              onChange={(e) => setScope(e.target.value as ShareScope)}
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm text-slate-900 dark:text-white focus:border-sky-500 focus:outline-none"
            >
              {(Object.keys(SHARE_SCOPE_LABELS) as ShareScope[]).map((s) => (
                <option key={s} value={s}>
                  {SHARE_SCOPE_LABELS[s]}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              Đối tượng chia sẻ
            </label>
            <input
              type="text"
              maxLength={120}
              value={targetAudience}
              onChange={(e) => setTargetAudience(e.target.value)}
              placeholder="Học sinh lớp 10A1, Phụ huynh..."
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm text-slate-900 dark:text-white focus:border-sky-500 focus:outline-none"
            />
          </div>
        </div>

        {/* Conditional Scope Filters */}
        {scope === 'class' && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Chọn hoặc nhập tên lớp cần chia sẻ
              </label>
              <input
                type="text"
                list="share-class-options"
                value={classFilter}
                onChange={(e) => setClassFilter(e.target.value)}
                placeholder="VD: 10A1, 11B2..."
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm text-slate-900 dark:text-white focus:border-sky-500 focus:outline-none"
              />
              <datalist id="share-class-options">
                {distinctClasses.map((cls) => (
                  <option key={cls} value={cls} />
                ))}
              </datalist>
            </div>
          </div>
        )}

        {scope === 'date_range' && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Từ ngày
              </label>
              <input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm text-slate-900 dark:text-white"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Đến ngày
              </label>
              <input
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm text-slate-900 dark:text-white"
              />
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-1 border-t border-slate-100 dark:border-slate-800">
          {/* Expiry */}
          <div className="space-y-2.5 pt-2">
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Thời hạn hiệu lực của liên kết
            </label>
            <div className="flex flex-wrap gap-2">
              {(
                [
                  { id: '7d', label: '7 ngày' },
                  { id: '30d', label: '30 ngày' },
                  { id: '90d', label: '90 ngày' },
                  { id: 'never', label: 'Không giới hạn' },
                  { id: 'custom', label: 'Chọn ngày' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setExpiryPreset(opt.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                    expiryPreset === opt.id
                      ? 'border-sky-600 bg-sky-50 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300'
                      : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
            {expiryPreset === 'custom' && (
              <input
                type="date"
                value={customExpiryDate}
                onChange={(e) => setCustomExpiryDate(e.target.value)}
                className="w-full sm:w-56 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white"
              />
            )}
          </div>

          {/* Privacy & Password */}
          <div className="space-y-2.5 pt-2">
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Quyền riêng tư & Bảo mật
            </label>
            <div className="space-y-2">
              <label className="flex items-center gap-2.5 text-sm text-slate-700 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={hidePrivateNotes}
                  onChange={(e) => setHidePrivateNotes(e.target.checked)}
                  className="w-4 h-4 rounded border-slate-300 text-sky-600 focus:ring-sky-500"
                />
                <span>Ẩn ghi chú nội bộ của giáo viên</span>
              </label>
              <label className="flex items-center gap-2.5 text-sm text-slate-700 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={hideLocation}
                  onChange={(e) => setHideLocation(e.target.checked)}
                  className="w-4 h-4 rounded border-slate-300 text-sky-600 focus:ring-sky-500"
                />
                <span>Ẩn địa điểm phụ (chỉ giữ số phòng học)</span>
              </label>
              <label className="flex items-center gap-2.5 text-sm text-slate-700 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={usePassword}
                  onChange={(e) => setUsePassword(e.target.checked)}
                  className="w-4 h-4 rounded border-slate-300 text-sky-600 focus:ring-sky-500"
                />
                <span>Đặt mật khẩu truy cập (mã hóa AES-GCM 256-bit)</span>
              </label>
              {usePassword && (
                <input
                  type="password"
                  minLength={4}
                  maxLength={64}
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Nhập mật khẩu chia sẻ (tối thiểu 4 ký tự)"
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2 text-sm text-slate-900 dark:text-white focus:border-sky-500 focus:outline-none"
                />
              )}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100 dark:border-slate-800">
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Hiện có <span className="font-semibold text-slate-800 dark:text-slate-200 font-mono-num">{entries.length}</span> mục trong thời khóa biểu cá nhân của bạn.
          </p>
          <button
            type="submit"
            disabled={creating}
            className="inline-flex items-center gap-2 rounded-xl bg-sky-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-sky-700 disabled:opacity-60 transition-colors"
          >
            <Plus className="w-4 h-4" />
            <span>{creating ? 'Đang tạo liên kết...' : 'Tạo liên kết & Mã QR'}</span>
          </button>
        </div>
      </form>

      {/* Share Links List */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-bold text-slate-900 dark:text-white">
            Danh sách liên kết đã tạo ({shareLinks.length})
          </h2>
        </div>

        {shareLinks.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 p-10 text-center space-y-2">
            <QrCode className="w-10 h-10 text-slate-400 mx-auto" />
            <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
              Chưa có liên kết chia sẻ nào
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
              Hãy tạo liên kết phía trên để nhận đường dẫn và mã QR gửi qua Zalo, Messenger hoặc dán tại lớp học.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4">
            {shareLinks.map((link) => {
              const expired = isExpired(link);
              const url = buildShareUrl(link.token);
              const mailtoHref = `mailto:?subject=${encodeURIComponent(
                `[Smart Timetable] ${link.name}`
              )}&body=${encodeURIComponent(
                `Gửi bạn đường dẫn xem Thời khóa biểu "${link.name}" của ${link.teacherName}:\n${url}`
              )}`;
              const zaloHref = `https://zalo.me/share?url=${encodeURIComponent(url)}`;
              const messengerHref = `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(url)}`;

              const statusColor =
                link.status === 'revoked'
                  ? 'text-red-700 dark:text-red-400 bg-red-50 dark:bg-red-950/50'
                  : expired
                    ? 'text-amber-700 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/50'
                    : link.status === 'paused'
                      ? 'text-slate-700 dark:text-slate-300 bg-slate-100 dark:bg-slate-800'
                      : 'text-teal-700 dark:text-teal-300 bg-teal-50 dark:bg-teal-950/50';

              const statusText =
                link.status === 'revoked'
                  ? SHARE_STATUS_LABELS.revoked
                  : expired
                    ? 'Đã hết hạn'
                    : SHARE_STATUS_LABELS[link.status];

              return (
                <div
                  key={link.token}
                  className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4"
                >
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-base font-bold text-slate-900 dark:text-white truncate">
                          {link.name}
                        </h3>
                        <span className={`px-2.5 py-0.5 rounded-md text-xs font-semibold ${statusColor}`}>
                          {statusText}
                        </span>
                        {link.hasPassword && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-medium bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300">
                            <Lock className="w-3 h-3" />
                            Có mật khẩu
                          </span>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
                        <span>
                          Phạm vi: <strong className="text-slate-700 dark:text-slate-200">{SHARE_SCOPE_LABELS[link.scope]}</strong>
                          {link.scope === 'class' && link.classFilter ? ` (${link.classFilter})` : ''}
                        </span>
                        {link.targetAudience && (
                          <span>Đối tượng: {link.targetAudience}</span>
                        )}
                        <span className="inline-flex items-center gap-1 font-mono-num">
                          <Eye className="w-3.5 h-3.5" />
                          {link.viewCount} lượt xem
                        </span>
                        <span>Tạo: {formatDateTimeVi(link.createdAt)}</span>
                        <span>Hạn: {formatDateTimeVi(link.expiresAt)}</span>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => void handleCopyUrl(link.token)}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-sky-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-sky-700 transition-colors"
                      >
                        {copiedToken === link.token ? (
                          <>
                            <Check className="w-3.5 h-3.5" />
                            Đã chép
                          </>
                        ) : (
                          <>
                            <Copy className="w-3.5 h-3.5" />
                            Sao chép link
                          </>
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => setQrLink(link)}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
                      >
                        <QrCode className="w-3.5 h-3.5 text-sky-600" />
                        Mã QR
                      </button>
                      <a
                        href={url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        Xem thử
                      </a>
                    </div>
                  </div>

                  {/* URL Box */}
                  <div className="flex items-center gap-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 px-3 py-2">
                    <Link2 className="w-4 h-4 text-slate-400 shrink-0" />
                    <code className="text-xs text-slate-700 dark:text-slate-300 truncate flex-1 select-all">
                      {url}
                    </code>
                  </div>

                  {/* Quick Share Channels + Lifecycle Controls */}
                  <div className="flex flex-wrap items-center justify-between gap-3 pt-1 border-t border-slate-100 dark:border-slate-800">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs text-slate-500 dark:text-slate-400 mr-1">Gửi nhanh:</span>
                      <a
                        href={zaloHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="px-2.5 py-1.5 rounded-lg text-xs font-medium border border-sky-200 dark:border-sky-900 bg-sky-50/70 dark:bg-sky-950/40 text-sky-700 dark:text-sky-300 hover:bg-sky-100 dark:hover:bg-sky-950/70"
                      >
                        Zalo
                      </a>
                      <a
                        href={messengerHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="px-2.5 py-1.5 rounded-lg text-xs font-medium border border-blue-200 dark:border-blue-900 bg-blue-50/70 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 hover:bg-blue-100 dark:hover:bg-blue-950/70"
                      >
                        Messenger / FB
                      </a>
                      <a
                        href={mailtoHref}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                      >
                        <Mail className="w-3 h-3" />
                        Email
                      </a>
                      <button
                        type="button"
                        onClick={() => void handleWebShare(link)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                      >
                        <Share2 className="w-3 h-3" />
                        Chia sẻ
                      </button>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      {link.status !== 'revoked' && (
                        <button
                          type="button"
                          disabled={busyToken === link.token}
                          onClick={() => void handleTogglePause(link)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50"
                        >
                          {link.status === 'active' ? (
                            <>
                              <PauseCircle className="w-3.5 h-3.5 text-amber-600" />
                              Tạm dừng
                            </>
                          ) : (
                            <>
                              <PlayCircle className="w-3.5 h-3.5 text-teal-600" />
                              Mở lại
                            </>
                          )}
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={busyToken === link.token}
                        onClick={() => void handleExtend30Days(link)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50"
                      >
                        <RefreshCw className="w-3.5 h-3.5 text-sky-600" />
                        +30 ngày
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setPasswordModalLink(link);
                          setNewPasswordInput('');
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                      >
                        <KeyRound className="w-3.5 h-3.5 text-indigo-600" />
                        Mật khẩu
                      </button>
                      {link.status !== 'revoked' && (
                        <button
                          type="button"
                          disabled={busyToken === link.token}
                          onClick={() => void handleRevoke(link)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium border border-amber-200 dark:border-amber-900 text-amber-700 dark:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-950/50 disabled:opacity-50"
                        >
                          <Ban className="w-3.5 h-3.5" />
                          Thu hồi
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={busyToken === link.token}
                        onClick={() => void deleteShareLink(link.token)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium border border-red-200 dark:border-red-900 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/50 disabled:opacity-50"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        Xóa
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* QR Code Modal (Printable & Downloadable PNG) */}
      {qrLink && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5 shadow-xl">
            <div className="flex items-start justify-between gap-3 no-print">
              <div>
                <h3 className="text-lg font-bold text-slate-900 dark:text-white">
                  Mã QR Thời khóa biểu
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Quét bằng camera điện thoại hoặc Zalo để xem trực tiếp
                </p>
              </div>
              <button
                type="button"
                onClick={() => setQrLink(null)}
                className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Printable Card Area */}
            <div className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-white p-6 text-center space-y-4">
              <div className="flex items-center justify-center gap-2 text-sky-700 font-bold text-sm">
                <CalendarClock className="w-4 h-4" />
                <span>SMART TIMETABLE</span>
              </div>
              <div>
                <div className="text-base font-bold text-slate-900">{qrLink.name}</div>
                <div className="text-xs text-slate-600 mt-0.5">
                  GV: {qrLink.teacherName}
                  {qrLink.schoolName ? ` · ${qrLink.schoolName}` : ''}
                </div>
              </div>
              <div className="flex justify-center">
                <canvas ref={qrCanvasRef} className="rounded-xl border border-slate-100" />
              </div>
              <p className="text-[11px] text-slate-500 break-all">
                {buildShareUrl(qrLink.token)}
              </p>
              <p className="text-xs text-slate-600">
                Quét mã để xem thời khóa biểu mới nhất (tự động cập nhật khi có thay đổi)
              </p>
            </div>

            <div className="grid grid-cols-3 gap-2.5 no-print">
              <button
                type="button"
                onClick={handleDownloadQrPng}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-sky-600 px-3 py-2.5 text-xs font-semibold text-white hover:bg-sky-700 transition-colors"
              >
                <Download className="w-4 h-4" />
                Tải PNG
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-2.5 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
              >
                <Printer className="w-4 h-4" />
                In phiếu QR
              </button>
              <button
                type="button"
                onClick={() => void handleCopyUrl(qrLink.token)}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-2.5 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
              >
                <Copy className="w-4 h-4" />
                Chép link
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Password Management Modal */}
      {passwordModalLink && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4 shadow-xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  Mật khẩu bảo vệ liên kết
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {passwordModalLink.name}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPasswordModalLink(null)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-2">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                {passwordModalLink.hasPassword ? 'Đặt mật khẩu mới' : 'Nhập mật khẩu bảo vệ'}
              </label>
              <input
                type="password"
                minLength={4}
                maxLength={64}
                value={newPasswordInput}
                onChange={(e) => setNewPasswordInput(e.target.value)}
                placeholder="Tối thiểu 4 ký tự"
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm text-slate-900 dark:text-white focus:border-sky-500 focus:outline-none"
              />
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Nội dung lịch được mã hóa AES-GCM 256-bit bằng khóa dẫn xuất PBKDF2-SHA256; mật khẩu gốc không bao giờ được lưu trên máy chủ.
              </p>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2 pt-2">
              {passwordModalLink.hasPassword && (
                <button
                  type="button"
                  disabled={busyToken === passwordModalLink.token}
                  onClick={() => void handleSavePasswordChange(true)}
                  className="mr-auto rounded-xl border border-red-200 dark:border-red-900 px-3.5 py-2 text-xs font-semibold text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40"
                >
                  Tắt mật khẩu
                </button>
              )}
              <button
                type="button"
                onClick={() => setPasswordModalLink(null)}
                className="rounded-xl border border-slate-200 dark:border-slate-700 px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-300"
              >
                Hủy
              </button>
              <button
                type="button"
                disabled={busyToken === passwordModalLink.token || newPasswordInput.trim().length < 4}
                onClick={() => void handleSavePasswordChange(false)}
                className="rounded-xl bg-sky-600 px-4 py-2 text-xs font-semibold text-white hover:bg-sky-700 disabled:opacity-50"
              >
                Lưu mật khẩu
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
