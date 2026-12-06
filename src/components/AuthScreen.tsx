import React, { useState } from 'react';
import {
  createUserWithEmailAndPassword,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  updateProfile,
} from 'firebase/auth';
import {
  ArrowRight,
  BookOpen,
  CalendarClock,
  CheckCircle2,
  GraduationCap,
  KeyRound,
  LogOut,
  Mail,
  Moon,
  RefreshCw,
  ShieldCheck,
  Sun,
  Users,
} from 'lucide-react';
import { auth, googleProvider } from '../lib/firebase';
import { useApp } from '../contexts/AppContext';
import { PWAInstallButton } from './PWAInstallButton';

type AuthMode = 'login' | 'register' | 'reset';

function mapFirebaseAuthError(code: string): string {
  switch (code) {
    case 'auth/invalid-email':
      return 'Địa chỉ email không đúng định dạng.';
    case 'auth/user-not-found':
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
      return 'Email hoặc mật khẩu chưa chính xác.';
    case 'auth/email-already-in-use':
      return 'Email này đã được đăng ký. Vui lòng đăng nhập.';
    case 'auth/weak-password':
      return 'Mật khẩu cần tối thiểu 6 ký tự.';
    case 'auth/too-many-requests':
      return 'Quá nhiều lần thử. Vui lòng chờ vài phút rồi thử lại.';
    case 'auth/popup-closed-by-user':
      return 'Cửa sổ đăng nhập Google đã bị đóng trước khi hoàn tất.';
    case 'auth/operation-not-allowed':
      return 'Phương thức Email/Mật khẩu chưa được bật trong Firebase Console (Authentication → Sign-in method → Email/Password). Bạn có thể đăng nhập ngay bằng Google hoặc bật Email/Password trong Firebase Console.';
    default:
      return 'Không thể hoàn tất xác thực. Vui lòng kiểm tra kết nối mạng và thử lại.';
  }
}

export const AuthScreen: React.FC = () => {
  const {
    user,
    profile,
    profileLoading,
    resolvedDark,
    setThemePreference,
    createInitialProfile,
    signOut,
    refreshAuthUser,
    pushToast,
  } = useApp();

  const [mode, setMode] = useState<AuthMode>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [infoMsg, setInfoMsg] = useState('');

  // Onboarding state (after sign-in, before profile exists)
  const [role, setRole] = useState<'teacher' | 'student' | 'parent'>('teacher');
  const [displayName, setDisplayName] = useState(user?.displayName || '');
  const [schoolName, setSchoolName] = useState('');
  const [departmentOrClass, setDepartmentOrClass] = useState('');
  const [phone, setPhone] = useState('');

  const handleGoogleSignIn = async () => {
    setBusy(true);
    setErrorMsg('');
    setInfoMsg('');
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code || '';
      setErrorMsg(mapFirebaseAuthError(code));
    } finally {
      setBusy(false);
    }
  };

  const handleEmailAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setInfoMsg('');
    const trimmedEmail = email.trim();
    if (!trimmedEmail) {
      setErrorMsg('Vui lòng nhập địa chỉ email.');
      return;
    }

    setBusy(true);
    try {
      if (mode === 'reset') {
        await sendPasswordResetEmail(auth, trimmedEmail);
        setInfoMsg('Đã gửi liên kết khôi phục mật khẩu đến email của bạn. Vui lòng kiểm tra hộp thư.');
      } else if (mode === 'login') {
        if (!password) {
          setErrorMsg('Vui lòng nhập mật khẩu.');
          return;
        }
        await signInWithEmailAndPassword(auth, trimmedEmail, password);
      } else {
        if (password.length < 6) {
          setErrorMsg('Mật khẩu phải có ít nhất 6 ký tự.');
          return;
        }
        const cred = await createUserWithEmailAndPassword(auth, trimmedEmail, password);
        if (fullName.trim()) {
          await updateProfile(cred.user, { displayName: fullName.trim() });
        }
        await sendEmailVerification(cred.user);
        setInfoMsg('Đăng ký thành công! Vui lòng kiểm tra email để xác thực tài khoản trước khi sử dụng.');
      }
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code || '';
      setErrorMsg(mapFirebaseAuthError(code));
    } finally {
      setBusy(false);
    }
  };

  const handleCompleteOnboarding = async (e: React.FormEvent) => {
    e.preventDefault();
    const finalName = (displayName || user?.displayName || '').trim();
    if (!finalName) {
      setErrorMsg('Vui lòng nhập họ và tên.');
      return;
    }
    setBusy(true);
    setErrorMsg('');
    try {
      await createInitialProfile({
        displayName: finalName,
        role,
        schoolName: schoolName.trim(),
        departmentOrClass: departmentOrClass.trim(),
        phone: phone.trim(),
        avatarUrl: user?.photoURL || '',
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Không thể tạo hồ sơ. Vui lòng thử lại.');
    } finally {
      setBusy(false);
    }
  };

  // Case 1: Signed in via Email/Password, email not yet verified
  if (user && !user.emailVerified) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex items-center justify-center p-4">
        <div className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 sm:p-8 space-y-5">
          <div className="w-12 h-12 rounded-xl bg-sky-50 dark:bg-sky-950/60 flex items-center justify-center text-sky-600 dark:text-sky-400">
            <Mail className="w-6 h-6" />
          </div>
          <div className="space-y-2">
            <h1 className="text-xl font-bold text-slate-900 dark:text-white">
              Xác thực email tài khoản
            </h1>
            <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              Để đảm bảo bảo mật dữ liệu thời khóa biểu, vui lòng mở liên kết xác thực đã gửi tới{' '}
              <span className="font-semibold text-slate-900 dark:text-white">{user.email}</span>.
            </p>
          </div>
          {infoMsg && (
            <p className="text-xs text-teal-700 dark:text-teal-300 bg-teal-50 dark:bg-teal-950/50 rounded-xl p-3">
              {infoMsg}
            </p>
          )}
          <div className="space-y-2.5">
            <button
              type="button"
              onClick={async () => {
                setBusy(true);
                await refreshAuthUser();
                setBusy(false);
                if (!auth.currentUser?.emailVerified) {
                  pushToast({
                    title: 'Email chưa được xác thực',
                    body: 'Vui lòng nhấn liên kết trong hộp thư rồi thử lại.',
                    variant: 'warning',
                  });
                }
              }}
              disabled={busy}
              className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-sky-600 py-2.5 px-4 text-sm font-semibold text-white hover:bg-sky-700 transition-colors"
            >
              <RefreshCw className={`w-4 h-4 ${busy ? 'animate-spin' : ''}`} />
              Tôi đã xác thực – Tiếp tục
            </button>
            <button
              type="button"
              onClick={async () => {
                try {
                  await sendEmailVerification(user);
                  setInfoMsg('Đã gửi lại email xác thực. Hãy kiểm tra cả hộp thư Spam.');
                } catch {
                  setInfoMsg('Vui lòng đợi một lát trước khi gửi lại email.');
                }
              }}
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 py-2.5 px-4 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
            >
              Gửi lại email xác thực
            </button>
            <button
              type="button"
              onClick={() => void signOut()}
              className="w-full inline-flex items-center justify-center gap-1.5 py-2 text-xs font-medium text-slate-500 hover:text-slate-700 dark:hover:text-slate-300"
            >
              <LogOut className="w-3.5 h-3.5" />
              Đăng xuất và dùng tài khoản khác
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Case 2: Signed in, profile doesn't exist yet -> Role & Profile Setup
  if (user && !profileLoading && !profile) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex items-center justify-center p-4">
        <div className="w-full max-w-lg rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 sm:p-8 space-y-6">
          <div className="space-y-1.5">
            <p className="text-xs font-medium text-sky-600 dark:text-sky-400">
              Hoàn tất hồ sơ cá nhân · {user.email}
            </p>
            <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
              Chọn vai trò sử dụng của bạn
            </h1>
            <p className="text-sm text-slate-600 dark:text-slate-300">
              Giao diện và các loại lịch nhắc nhở sẽ được tối ưu theo vai trò bạn chọn.
            </p>
          </div>

          <form onSubmit={handleCompleteOnboarding} className="space-y-5">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <button
                type="button"
                onClick={() => setRole('teacher')}
                className={`rounded-xl border p-3.5 text-left transition-colors ${
                  role === 'teacher'
                    ? 'border-sky-600 bg-sky-50/70 dark:bg-sky-950/40 text-slate-900 dark:text-white'
                    : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/50'
                }`}
              >
                <BookOpen className="w-5 h-5 text-sky-600 dark:text-sky-400 mb-2" />
                <div className="font-semibold text-sm">Giáo viên</div>
                <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Lịch dạy, chia sẻ TKB & mã QR
                </div>
              </button>

              <button
                type="button"
                onClick={() => setRole('student')}
                className={`rounded-xl border p-3.5 text-left transition-colors ${
                  role === 'student'
                    ? 'border-teal-600 bg-teal-50/70 dark:bg-teal-950/40 text-slate-900 dark:text-white'
                    : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/50'
                }`}
              >
                <GraduationCap className="w-5 h-5 text-teal-600 dark:text-teal-400 mb-2" />
                <div className="font-semibold text-sm">Học sinh</div>
                <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Lịch học, kiểm tra, bài tập
                </div>
              </button>

              <button
                type="button"
                onClick={() => setRole('parent')}
                className={`rounded-xl border p-3.5 text-left transition-colors ${
                  role === 'parent'
                    ? 'border-indigo-600 bg-indigo-50/70 dark:bg-indigo-950/40 text-slate-900 dark:text-white'
                    : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/50'
                }`}
              >
                <Users className="w-5 h-5 text-indigo-600 dark:text-indigo-400 mb-2" />
                <div className="font-semibold text-sm">Phụ huynh</div>
                <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Theo dõi lịch học của con
                </div>
              </button>
            </div>

            <div className="space-y-3.5">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  Họ và tên *
                </label>
                <input
                  type="text"
                  required
                  maxLength={100}
                  value={displayName || user.displayName || ''}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="Nguyễn Văn Minh"
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm text-slate-900 dark:text-white focus:border-sky-500 focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    Trường học
                  </label>
                  <input
                    type="text"
                    maxLength={150}
                    value={schoolName}
                    onChange={(e) => setSchoolName(e.target.value)}
                    placeholder="THPT / THCS..."
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm text-slate-900 dark:text-white focus:border-sky-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    {role === 'teacher' ? 'Tổ chuyên môn' : role === 'parent' ? 'Ghi chú (VD: Phụ huynh lớp 10A1)' : 'Lớp học'}
                  </label>
                  <input
                    type="text"
                    maxLength={100}
                    value={departmentOrClass}
                    onChange={(e) => setDepartmentOrClass(e.target.value)}
                    placeholder={role === 'teacher' ? 'Tổ Toán - Tin' : role === 'parent' ? 'Phụ huynh em Minh' : 'Lớp 10A1'}
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm text-slate-900 dark:text-white focus:border-sky-500 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  Số điện thoại (tùy chọn)
                </label>
                <input
                  type="tel"
                  maxLength={30}
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="09xx xxx xxx"
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm text-slate-900 dark:text-white focus:border-sky-500 focus:outline-none"
                />
              </div>
            </div>

            {errorMsg && (
              <div className="rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 p-3 text-xs text-red-700 dark:text-red-300">
                {errorMsg}
              </div>
            )}

            <div className="flex items-center justify-between gap-3 pt-1">
              <button
                type="button"
                onClick={() => void signOut()}
                className="text-xs font-medium text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
              >
                Đăng xuất
              </button>
              <button
                type="submit"
                disabled={busy}
                className="inline-flex items-center gap-2 rounded-xl bg-sky-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-sky-700 disabled:opacity-60 transition-colors"
              >
                <span>Bắt đầu sử dụng</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </form>
        </div>
      </div>
    );
  }

  // Case 3: Unauthenticated Login / Register / Forgot Password
  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex flex-col">
      <header className="w-full max-w-6xl mx-auto px-4 sm:px-6 py-4 flex items-center justify-between gap-4">
        <div className="flex items-center gap-2.5 whitespace-nowrap shrink-0">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-sky-600 to-teal-600 flex items-center justify-center text-white">
            <CalendarClock className="w-5 h-5" />
          </div>
          <span className="font-bold text-base sm:text-lg tracking-tight text-slate-900 dark:text-white">
            Smart Timetable
          </span>
        </div>

        <div className="flex items-center gap-2.5">
          <PWAInstallButton compact />
          <button
            type="button"
            onClick={() => void setThemePreference(resolvedDark ? 'light' : 'dark')}
            aria-label="Đổi giao diện sáng tối"
            className="p-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
          >
            {resolvedDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>
        </div>
      </header>

      <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 py-6 sm:py-12 grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
        {/* Left column: Value proposition */}
        <div className="lg:col-span-6 space-y-6">
          <div className="space-y-3">
            <p className="text-sm font-medium text-sky-600 dark:text-sky-400">
              Thời khóa biểu thông minh · Giáo viên & Học sinh
            </p>
            <h1 className="text-3xl sm:text-4xl lg:text-[2.75rem] font-extrabold tracking-tight text-slate-900 dark:text-white leading-[1.15] text-balance">
              Chủ động mọi tiết học, nhắc lịch đúng giờ trên mọi thiết bị
            </h1>
            <p className="text-base text-slate-600 dark:text-slate-300 leading-relaxed max-w-xl">
              Nhập thời khóa biểu theo ngày, theo tuần hoặc từ tệp Excel. Đồng bộ trực tuyến thời gian thực qua Cloud Firestore và nhận thông báo đẩy trước mỗi buổi sáng, chiều, tối.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-1.5">
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
                <CheckCircle2 className="w-4 h-4 text-sky-600 shrink-0" />
                Nhắc buổi & từng tiết
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                Tùy chỉnh nhiều mốc trước 5, 10, 15, 30 phút, 1–2 giờ cùng Web Push từ máy chủ.
              </p>
            </div>
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-1.5">
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
                <ShieldCheck className="w-4 h-4 text-teal-600 shrink-0" />
                Đồng bộ & Ngoại tuyến
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                Cài đặt PWA trên Windows, macOS, Android, iOS; xem lịch ngay cả khi mất Internet.
              </p>
            </div>
          </div>
        </div>

        {/* Right column: Auth Card */}
        <div className="lg:col-span-6 w-full max-w-md mx-auto lg:ml-auto lg:mr-0">
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 sm:p-8 space-y-6">
            <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800">
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setErrorMsg('');
                  setInfoMsg('');
                }}
                className={`flex-1 py-2 text-xs sm:text-sm font-semibold rounded-lg transition-colors ${
                  mode === 'login'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                Đăng nhập
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('register');
                  setErrorMsg('');
                  setInfoMsg('');
                }}
                className={`flex-1 py-2 text-xs sm:text-sm font-semibold rounded-lg transition-colors ${
                  mode === 'register'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                Đăng ký
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('reset');
                  setErrorMsg('');
                  setInfoMsg('');
                }}
                className={`flex-1 py-2 text-xs sm:text-sm font-semibold rounded-lg transition-colors ${
                  mode === 'reset'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                Quên MK
              </button>
            </div>

            <button
              type="button"
              onClick={() => void handleGoogleSignIn()}
              disabled={busy}
              className="w-full inline-flex items-center justify-center gap-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-4 py-3 text-sm font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors disabled:opacity-60"
            >
              <svg className="w-5 h-5" viewBox="0 0 24 24">
                <path
                  fill="#4285F4"
                  d="M23.49 12.27c0-.79-.07-1.54-.2-2.27H12v4.3h6.45a5.52 5.52 0 0 1-2.39 3.62v3h3.87c2.26-2.08 3.56-5.15 3.56-8.65z"
                />
                <path
                  fill="#34A853"
                  d="M12 24c3.24 0 5.95-1.07 7.93-2.91l-3.87-3c-1.07.72-2.45 1.15-4.06 1.15-3.12 0-5.77-2.11-6.72-4.96H1.29v3.1A12 12 0 0 0 12 24z"
                />
                <path
                  fill="#FBBC05"
                  d="M5.28 14.28a7.2 7.2 0 0 1 0-4.56v-3.1H1.29a12 12 0 0 0 0 10.76l3.99-3.1z"
                />
                <path
                  fill="#EA4335"
                  d="M12 4.77c1.76 0 3.34.61 4.58 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.29 6.62l3.99 3.1c.95-2.85 3.6-4.95 6.72-4.95z"
                />
              </svg>
              Tiếp tục với tài khoản Google
            </button>

            <div className="relative">
              <div className="absolute inset-0 flex items-center">
                <div className="w-full border-t border-slate-200 dark:border-slate-800" />
              </div>
              <div className="relative flex justify-center text-xs">
                <span className="bg-white dark:bg-slate-900 px-3 text-slate-500">
                  hoặc dùng Email cá nhân
                </span>
              </div>
            </div>

            <form onSubmit={handleEmailAuth} className="space-y-4">
              {mode === 'register' && (
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    Họ và tên
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={100}
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Nguyễn Văn Minh"
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm text-slate-900 dark:text-white focus:border-sky-500 focus:outline-none"
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  Địa chỉ Email
                </label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="tenban@truonghoc.edu.vn"
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm text-slate-900 dark:text-white focus:border-sky-500 focus:outline-none"
                />
              </div>

              {mode !== 'reset' && (
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    Mật khẩu
                  </label>
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Tối thiểu 6 ký tự"
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm text-slate-900 dark:text-white focus:border-sky-500 focus:outline-none"
                  />
                </div>
              )}

              {errorMsg && (
                <div className="rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 p-3 text-xs text-red-700 dark:text-red-300 leading-relaxed">
                  {errorMsg}
                </div>
              )}

              {infoMsg && (
                <div className="rounded-xl bg-teal-50 dark:bg-teal-950/40 border border-teal-200 dark:border-teal-900 p-3 text-xs text-teal-800 dark:text-teal-200 leading-relaxed">
                  {infoMsg}
                </div>
              )}

              <button
                type="submit"
                disabled={busy}
                className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-sky-600 px-4 py-3 text-sm font-semibold text-white hover:bg-sky-700 disabled:opacity-60 transition-colors"
              >
                <KeyRound className="w-4 h-4" />
                <span>
                  {mode === 'login'
                    ? 'Đăng nhập bằng Email'
                    : mode === 'register'
                      ? 'Tạo tài khoản mới'
                      : 'Gửi liên kết đặt lại mật khẩu'}
                </span>
              </button>
            </form>
          </div>
        </div>
      </main>
    </div>
  );
};
