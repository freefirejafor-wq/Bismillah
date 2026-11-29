import React, { useState } from 'react';
import {
  createUserWithEmailAndPassword,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  BookOpen,
  CheckCircle2,
  Eye,
  EyeOff,
  FileText,
  KeyRound,
  Mail,
  Package,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import { auth, googleProvider } from '../firebase.ts';
import { PWAInstallButton } from './PWAInstallButton.tsx';

interface AuthGateProps {
  pendingVerificationUser?: User | null;
  onCheckVerification?: () => Promise<boolean>;
}

function mapFirebaseAuthError(err: unknown): string {
  const code = (err as { code?: string } | null)?.code ?? '';
  switch (code) {
    case 'auth/operation-not-allowed':
      return 'Firebase Console > Authentication > Sign-in method থেকে Email/Password চালু করা নেই। নিচের নির্দেশনা দেখে চালু করুন অথবা Google দিয়ে প্রবেশ করুন।';
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'ইমেইল বা পাসওয়ার্ড সঠিক নয়।';
    case 'auth/email-already-in-use':
      return 'এই ইমেইলে আগেই অ্যাকাউন্ট তৈরি করা আছে। "লগইন" ট্যাবে গিয়ে পাসওয়ার্ড দিয়ে প্রবেশ করুন।';
    case 'auth/weak-password':
      return 'পাসওয়ার্ড কমপক্ষে ৬ অক্ষরের হতে হবে।';
    case 'auth/invalid-email':
      return 'সঠিক ইমেইল ঠিকানা লিখুন।';
    case 'auth/too-many-requests':
      return 'অনেকবার চেষ্টা করা হয়েছে। কিছুক্ষণ পর আবার চেষ্টা করুন।';
    case 'auth/popup-closed-by-user':
      return 'Google সাইন-ইন পপআপ বন্ধ হয়ে গেছে। আবার চেষ্টা করুন।';
    default:
      return err instanceof Error ? err.message : 'সাইন-ইন করা যায়নি।';
  }
}

export function AuthGate({
  pendingVerificationUser,
  onCheckVerification,
}: AuthGateProps) {
  const [authMode, setAuthMode] = useState<'login' | 'signup'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [loadingGoogle, setLoadingGoogle] = useState(false);
  const [loadingEmail, setLoadingEmail] = useState(false);
  const [checkingVerify, setCheckingVerify] = useState(false);
  const [resendingVerify, setResendingVerify] = useState(false);

  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const handleGoogleSignIn = async () => {
    setLoadingGoogle(true);
    setError(null);
    setNotice(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      setError(mapFirebaseAuthError(err));
    } finally {
      setLoadingGoogle(false);
    }
  };

  const handleEmailAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanEmail = email.trim();
    if (!cleanEmail) {
      setError('ইমেইল ঠিকানা লিখুন।');
      return;
    }
    if (password.length < 6) {
      setError('পাসওয়ার্ড কমপক্ষে ৬ অক্ষরের হতে হবে।');
      return;
    }

    setLoadingEmail(true);
    setError(null);
    setNotice(null);
    try {
      if (authMode === 'login') {
        await signInWithEmailAndPassword(auth, cleanEmail, password);
      } else {
        const cred = await createUserWithEmailAndPassword(auth, cleanEmail, password);
        await sendEmailVerification(cred.user);
        setNotice('অ্যাকাউন্ট তৈরি হয়েছে! আপনার ইমেইলে পাঠানো ভেরিফিকেশন লিংকে ক্লিক করুন।');
      }
    } catch (err) {
      setError(mapFirebaseAuthError(err));
    } finally {
      setLoadingEmail(false);
    }
  };

  const handleForgotPassword = async () => {
    const cleanEmail = email.trim();
    if (!cleanEmail) {
      setError('পাসওয়ার্ড রিসেট করতে আগে আপনার ইমেইল লিখুন।');
      return;
    }
    setError(null);
    setNotice(null);
    try {
      await sendPasswordResetEmail(auth, cleanEmail);
      setNotice('পাসওয়ার্ড রিসেট করার লিংক আপনার ইমেইলে পাঠানো হয়েছে।');
    } catch (err) {
      setError(mapFirebaseAuthError(err));
    }
  };

  const handleVerifyCheck = async () => {
    if (!onCheckVerification) return;
    setCheckingVerify(true);
    setError(null);
    setNotice(null);
    try {
      const ok = await onCheckVerification();
      if (!ok) {
        setError('ইমেইল এখনো ভেরিফাই হয়নি। ইনবক্স (বা Spam ফোল্ডার) থেকে লিংকে ক্লিক করে আবার চাপুন।');
      }
    } catch (err) {
      setError(mapFirebaseAuthError(err));
    } finally {
      setCheckingVerify(false);
    }
  };

  const handleResendVerification = async () => {
    if (!pendingVerificationUser) return;
    setResendingVerify(true);
    setError(null);
    setNotice(null);
    try {
      await sendEmailVerification(pendingVerificationUser);
      setNotice('নতুন ভেরিফিকেশন লিংক পাঠানো হয়েছে। ইনবক্স বা Spam চেক করুন।');
    } catch (err) {
      setError(mapFirebaseAuthError(err));
    } finally {
      setResendingVerify(false);
    }
  };

  if (pendingVerificationUser) {
    return (
      <div className="min-h-screen bg-[#F4F5F7] flex items-center justify-center p-4">
        <div className="max-w-md w-full bg-white border border-zinc-200/90 rounded-3xl p-6 sm:p-8 space-y-5 surface-card">
          <div className="space-y-2">
            <p className="text-xs font-bold text-[#B91C1C]">ইমেইল ভেরিফিকেশন প্রয়োজন</p>
            <h2 className="font-display-bn text-2xl font-bold text-zinc-900">
              আপনার ইমেইল নিশ্চিত করুন
            </h2>
            <p className="text-sm text-zinc-600 leading-relaxed">
              ডাটা নিরাপত্তার জন্য <strong className="text-zinc-900">{pendingVerificationUser.email}</strong> ঠিকানায় একটি ভেরিফিকেশন লিংক পাঠানো হয়েছে। ইমেইলের লিংকে ক্লিক করে নিচের বাটনে চাপুন।
            </p>
          </div>

          {error && (
            <div className="p-3 bg-rose-50 border border-rose-200 rounded-2xl text-xs font-medium text-rose-700">
              {error}
            </div>
          )}
          {notice && (
            <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-2xl text-xs font-medium text-emerald-800">
              {notice}
            </div>
          )}

          <div className="space-y-2.5">
            <button
              type="button"
              onClick={handleVerifyCheck}
              disabled={checkingVerify}
              className="w-full py-3.5 px-4 bg-[#B91C1C] hover:bg-[#991B1B] disabled:opacity-60 text-white text-sm font-bold rounded-full inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>{checkingVerify ? 'যাচাই হচ্ছে...' : 'ভেরিফাই সম্পন্ন, খাতায় প্রবেশ করুন'}</span>
            </button>

            <button
              type="button"
              onClick={handleResendVerification}
              disabled={resendingVerify}
              className="w-full py-2.5 px-4 bg-zinc-100 hover:bg-zinc-200 text-zinc-800 text-xs font-bold rounded-full inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>{resendingVerify ? 'পাঠানো হচ্ছে...' : 'পুনরায় ভেরিফিকেশন লিংক পাঠান'}</span>
            </button>

            <button
              type="button"
              onClick={() => void signOut(auth)}
              className="w-full py-2.5 px-4 bg-white hover:bg-zinc-50 border border-zinc-300 text-zinc-700 text-xs font-semibold rounded-full cursor-pointer"
            >
              লগআউট করে Google / অন্য ইমেইল দিয়ে ঢুকুন
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#F4F5F7] flex flex-col justify-center py-6 sm:py-10 px-4 sm:px-6 lg:px-8">
      <div className="max-w-5xl w-full mx-auto bg-white border border-zinc-200/90 rounded-3xl overflow-hidden grid grid-cols-1 lg:grid-cols-12 surface-card">
        {/* Left Royal Crimson Lal-Khata Showcase Panel */}
        <div className="lg:col-span-7 bg-gradient-to-br from-[#B91C1C] via-[#9E1019] to-[#7F0B13] bg-heritage-grid text-white p-7 sm:p-10 flex flex-col justify-between gap-8">
          <div className="space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <img
                  src="./halkhata-icon-192.png"
                  alt="বিসমিল্লাহ এন্টারপ্রাইজ"
                  referrerPolicy="no-referrer"
                  className="w-12 h-12 rounded-2xl object-cover ring-2 ring-[#FCE89C]/55 shadow-md shrink-0"
                />
                <div className="min-w-0">
                  <p className="font-display-bn text-base sm:text-lg font-bold text-white leading-tight truncate">
                    বিসমিল্লাহ এন্টারপ্রাইজ
                  </p>
                  <p className="text-[11px] font-semibold text-[#FCE89C] truncate mt-0.5">
                    প্রোঃ মোঃ আব্দুল জব্বার · বাদৈর বাজার, কসবা, ব্রাহ্মণবাড়িয়া
                  </p>
                </div>
              </div>
              <PWAInstallButton />
            </div>

            <h1 className="font-display-bn text-3xl sm:text-4xl font-bold text-white leading-tight pt-1">
              দোকানের বাকি, নগদ আদায় ও হালখাতার স্মার্ট লাল-খাতা
            </h1>
            <p className="text-sm sm:text-base text-red-100/90 leading-relaxed max-w-xl">
              দিলাম/পেলাম হিসাব, ইট-বালু-রড-সিমেন্ট-কনক্রিট-রিং সিলেকশন, ক্যাশবক্স, গ্রুপ তাগাদা এবং ঝকঝকে A4 PDF প্রিন্ট — সবকিছু একদম হাতের মুঠোয়।
            </p>
          </div>

          <div className="space-y-4 border-t border-white/15 pt-6">
            <div className="flex items-start gap-3.5">
              <div className="p-2.5 rounded-2xl bg-white/10 border border-white/10 shrink-0">
                <Package className="w-4 h-4 text-[#FCE89C]" />
              </div>
              <div>
                <p className="text-sm font-bold text-white">দিলাম / পেলাম ও মালামাল সিলেকশন</p>
                <p className="text-xs text-red-100/80 mt-0.5 leading-relaxed">
                  কাস্টমারের নামের ওপর ট্যাপ করলেই দিলাম/পেলাম কার্ড, আর নতুন টাকা জমা দিলেই আগের টাকার সাথে স্বয়ংক্রিয়ভাবে যোগ হবে।
                </p>
              </div>
            </div>

            <div className="flex items-start gap-3.5">
              <div className="p-2.5 rounded-2xl bg-white/10 border border-white/10 shrink-0">
                <FileText className="w-4 h-4 text-[#FCE89C]" />
              </div>
              <div>
                <p className="text-sm font-bold text-white">হাতে লেখার ফাঁকা ঘরসহ রঙিন A4 PDF</p>
                <p className="text-xs text-red-100/80 mt-0.5 leading-relaxed">
                  প্রতি পেইজে ১৮ জন করে বড় স্পষ্ট অক্ষরে A4 PDF শিট, কলমে লেখার ফাঁকা বাকি ঘর এবং আলাদা কাস্টমার রসিদ।
                </p>
              </div>
            </div>

            <div className="flex items-start gap-3.5">
              <div className="p-2.5 rounded-2xl bg-white/10 border border-white/10 shrink-0">
                <BookOpen className="w-4 h-4 text-[#FCE89C]" />
              </div>
              <div>
                <p className="text-sm font-bold text-white">ক্লাউড সিঙ্ক, অফলাইন মোড ও ১-ট্যাপ SMS / WhatsApp</p>
                <p className="text-xs text-red-100/80 mt-0.5 leading-relaxed">
                  ইন্টারনেট না থাকলেও হিসাব চলবে, আর এক ট্যাপে কল, সাধারণ SMS বা WhatsApp-এ হিসাব পাঠানো যাবে।
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Right Clean White Auth Panel */}
        <div className="lg:col-span-5 p-7 sm:p-9 bg-white flex flex-col justify-center space-y-5">
          <div className="space-y-1">
            <h2 className="font-display-bn text-xl font-bold text-zinc-900">
              দোকানের খাতায় প্রবেশ করুন
            </h2>
            <p className="text-xs text-zinc-500">
              Google অথবা আপনার নিজস্ব ইমেইল ও পাসওয়ার্ড দিয়ে নিরাপদ লগইন করুন।
            </p>
          </div>

          {error && (
            <div className="p-3 bg-rose-50 border border-rose-200 rounded-2xl text-xs font-medium text-rose-700 leading-relaxed">
              {error}
            </div>
          )}
          {notice && (
            <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-2xl text-xs font-medium text-emerald-800 leading-relaxed">
              {notice}
            </div>
          )}

          <button
            type="button"
            onClick={handleGoogleSignIn}
            disabled={loadingGoogle || loadingEmail}
            className="w-full py-3.5 px-4 bg-[#B91C1C] hover:bg-[#991B1B] disabled:opacity-60 text-white text-sm font-bold rounded-full transition-colors flex items-center justify-center gap-2 cursor-pointer"
          >
            <ShieldCheck className="w-4 h-4 text-[#FCE89C]" />
            <span>{loadingGoogle ? 'প্রবেশ করা হচ্ছে...' : 'Google / Gmail দিয়ে প্রবেশ করুন'}</span>
          </button>

          <div className="relative flex items-center py-0.5">
            <div className="flex-grow border-t border-zinc-200" />
            <span className="shrink mx-3 text-[11px] font-semibold text-zinc-400">
              অথবা ইমেইল ও পাসওয়ার্ড
            </span>
            <div className="flex-grow border-t border-zinc-200" />
          </div>

          <div className="grid grid-cols-2 gap-1 p-1 bg-zinc-100 rounded-full text-xs font-bold">
            <button
              type="button"
              onClick={() => {
                setAuthMode('login');
                setError(null);
                setNotice(null);
              }}
              className={`py-2 rounded-full cursor-pointer transition-colors ${
                authMode === 'login' ? 'bg-white text-zinc-900 shadow-sm' : 'text-zinc-600'
              }`}
            >
              লগইন করুন
            </button>
            <button
              type="button"
              onClick={() => {
                setAuthMode('signup');
                setError(null);
                setNotice(null);
              }}
              className={`py-2 rounded-full cursor-pointer transition-colors ${
                authMode === 'signup' ? 'bg-white text-[#B91C1C] shadow-sm' : 'text-zinc-600'
              }`}
            >
              নতুন অ্যাকাউন্ট
            </button>
          </div>

          <form onSubmit={handleEmailAuth} className="space-y-3">
            <div>
              <label className="block text-xs font-semibold text-zinc-700 mb-1">
                ইমেইল ঠিকানা
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@example.com"
                  className="w-full pl-10 pr-3 py-2.5 text-sm bg-white border border-zinc-300 rounded-2xl focus:outline-none focus:ring-2 focus:ring-[#B91C1C]"
                />
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-xs font-semibold text-zinc-700">পাসওয়ার্ড</label>
                {authMode === 'login' && (
                  <button
                    type="button"
                    onClick={handleForgotPassword}
                    className="text-[11px] font-semibold text-[#B91C1C] hover:underline cursor-pointer"
                  >
                    পাসওয়ার্ড ভুলে গেছেন?
                  </button>
                )}
              </div>
              <div className="relative">
                <KeyRound className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="কমপক্ষে ৬ অক্ষর"
                  className="w-full pl-10 pr-10 py-2.5 text-sm bg-white border border-zinc-300 rounded-2xl focus:outline-none focus:ring-2 focus:ring-[#B91C1C]"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'পাসওয়ার্ড লুকান' : 'পাসওয়ার্ড দেখুন'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-zinc-500 hover:text-zinc-800 cursor-pointer"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={loadingEmail || loadingGoogle}
              className="w-full py-3 px-4 bg-zinc-900 hover:bg-zinc-800 disabled:opacity-60 text-white text-sm font-bold rounded-full transition-colors cursor-pointer"
            >
              {loadingEmail
                ? 'অপেক্ষা করুন...'
                : authMode === 'login'
                ? 'ইমেইল দিয়ে লগইন করুন'
                : 'ইমেইল দিয়ে অ্যাকাউন্ট খুলুন'}
            </button>
          </form>

          <p className="text-[11px] text-zinc-500 leading-relaxed">
            আপনার আগের Google অ্যাকাউন্টের হিসাব ঠিক রাখতে চাইলে আগে Google দিয়ে ঢুকে সেটিংস থেকে পাসওয়ার্ড সেট করে নিতে পারবেন।
          </p>
        </div>
      </div>
    </div>
  );
}
