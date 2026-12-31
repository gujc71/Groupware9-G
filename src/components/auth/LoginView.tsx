import React, { useEffect, useState } from 'react';
import { KeyRound, Lock, ShieldCheck } from 'lucide-react';
import { api, setAuthToken } from '../../api';
import type { PublicUser, SiteConfig } from '../../types';
import { useFeedback } from '../ui/FeedbackContext';

export function LoginView({
  siteConfig,
  hasLogo,
  onLoginSuccess,
}: {
  siteConfig: SiteConfig;
  hasLogo: boolean;
  onLoginSuccess: (payload: {
    token: string;
    user: PublicUser;
    userConfig: Record<string, string>;
    needPasswordChange: boolean;
  }) => void;
}) {
  const [userId, setUserId] = useState('');
  const [password, setPassword] = useState('');
  const [remember, setRemember] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  // OTP state
  const [otpStep, setOtpStep] = useState<{
    token: string;
    enrolled: boolean;
    setupSecret?: string;
  } | null>(null);
  const [otpCode, setOtpCode] = useState('');

  useEffect(() => {
    const saved = localStorage.getItem('gw9_remember_id');
    if (saved) {
      setUserId(saved);
      setRemember(true);
    }
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await api<{
        token: string;
        needOtp?: boolean;
        otpEnrolled?: boolean;
        setupSecret?: string;
        user: PublicUser;
        userConfig: Record<string, string>;
        needPasswordChange: boolean;
      }>('/api/auth/login', {
        body: { userId, password },
        skipAuthRedirect: true,
      });

      if (remember) localStorage.setItem('gw9_remember_id', userId);
      else localStorage.removeItem('gw9_remember_id');

      if (res.needOtp) {
        setAuthToken(res.token);
        setOtpStep({ token: res.token, enrolled: Boolean(res.otpEnrolled), setupSecret: res.setupSecret });
      } else {
        onLoginSuccess(res);
      }
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  const handleOtpSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await api<{
        token: string;
        user: PublicUser;
        userConfig: Record<string, string>;
        needPasswordChange: boolean;
      }>('/api/auth/otp', { body: { code: otpCode }, skipAuthRedirect: true });
      onLoginSuccess(res);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center p-4 bg-[var(--gw-page)]">
      <div className="w-full max-w-[440px]">
        <div className="gw-surface border border-[var(--gw-line)] rounded-[4px] p-7">
          <div className="flex flex-col items-center text-center mb-6">
            {hasLogo ? (
              <img src="/api/site/image/logo" alt={siteConfig['ui.name']} className="max-h-10 mb-3 object-contain" />
            ) : (
              <div className="w-11 h-11 rounded-[4px] gw-btn-primary flex items-center justify-center font-bold text-lg mb-3">
                G9
              </div>
            )}
            <h1 className="text-[18px] font-semibold">{siteConfig['ui.name'] || 'Groupware9-G'}</h1>
            {siteConfig['ui.login'] && (
              <p className="text-xs text-[var(--gw-muted)] mt-1.5 max-w-[340px] leading-relaxed">
                {siteConfig['ui.login']}
              </p>
            )}
          </div>

          {error && (
            <div className="mb-4 px-3.5 py-2.5 rounded-[4px] bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-800 text-xs text-red-700 dark:text-red-200">
              {error}
            </div>
          )}

          {otpStep ? (
            <form onSubmit={handleOtpSubmit} className="space-y-4">
              <div className="flex items-center gap-2 text-sm font-medium">
                <ShieldCheck className="w-4 h-4 gw-text-primary" />
                <span>2단계 인증 (TOTP)</span>
              </div>
              {!otpStep.enrolled && otpStep.setupSecret && (
                <div className="p-3 rounded-[4px] gw-soft border text-xs space-y-1.5">
                  <p className="font-medium">인증 앱(Google Authenticator 등)에 아래 키를 등록하세요.</p>
                  <p className="font-mono select-all break-all text-center py-1.5 bg-white dark:bg-slate-900 rounded border">
                    {otpStep.setupSecret}
                  </p>
                </div>
              )}
              <div>
                <label className="block text-xs font-medium mb-1">6자리 인증번호</label>
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  autoFocus
                  value={otpCode}
                  onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, ''))}
                  placeholder="000000"
                  className="w-full px-3 py-2 text-center text-lg font-mono tracking-[0.3em] border rounded-[4px] gw-surface gw-ring-primary"
                />
              </div>
              <button
                type="submit"
                disabled={loading || otpCode.length !== 6}
                className="w-full py-2.5 rounded-[4px] text-sm font-medium gw-btn-primary disabled:opacity-50"
              >
                {loading ? '확인 중...' : '인증 확인'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setOtpStep(null);
                  setAuthToken('');
                }}
                className="w-full py-2 text-xs text-[var(--gw-muted)] hover:underline"
              >
                로그인 화면으로 돌아가기
              </button>
            </form>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label htmlFor="login-id" className="block text-xs font-medium mb-1">아이디</label>
                <input
                  id="login-id"
                  type="text"
                  autoFocus
                  autoComplete="username"
                  value={userId}
                  onChange={(e) => setUserId(e.target.value)}
                  placeholder="아이디 입력 (예: admin)"
                  className="w-full px-3.5 py-2 text-sm border rounded-[4px] gw-surface gw-ring-primary"
                />
              </div>
              <div>
                <label htmlFor="login-pw" className="block text-xs font-medium mb-1">비밀번호</label>
                <input
                  id="login-pw"
                  type="password"
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="비밀번호 입력"
                  className="w-full px-3.5 py-2 text-sm border rounded-[4px] gw-surface gw-ring-primary"
                />
              </div>
              <div className="flex items-center text-xs">
                <label className="flex items-center gap-2 cursor-pointer text-[var(--gw-muted)]">
                  <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} />
                  <span>아이디 저장</span>
                </label>
              </div>
              <button
                type="submit"
                disabled={loading}
                className="w-full py-2.5 rounded-[4px] text-sm font-medium gw-btn-primary disabled:opacity-50"
              >
                {loading ? '로그인 중...' : '로그인'}
              </button>
            </form>
          )}

        </div>
      </div>
    </div>
  );
}

export function PasswordChangeView({
  user,
  onDone,
  onLogout,
}: {
  user: PublicUser;
  onDone: (u: PublicUser) => void;
  onLogout: () => void;
}) {
  const { notify } = useFeedback();
  const [newPassword, setNewPassword] = useState('');
  const [confirmPw, setConfirmPw] = useState('');
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (newPassword !== confirmPw) {
      setError('새 비밀번호 확인이 일치하지 않습니다.');
      return;
    }
    try {
      const res = await api<{ user: PublicUser }>('/api/auth/password', {
        body: { newPassword },
      });
      notify('비밀번호가 변경되었습니다.', 'success');
      onDone(res.user);
    } catch (err) {
      setError((err as Error).message);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center p-4 bg-[var(--gw-page)]">
      <div className="gw-surface border border-[var(--gw-line)] rounded-[4px] p-7 w-full max-w-[420px]">
        <div className="flex items-center gap-2.5 mb-2">
          <Lock className="w-5 h-5 gw-text-primary" />
          <h1 className="text-lg font-bold">비밀번호 변경 필요</h1>
        </div>
        <p className="text-xs text-[var(--gw-muted)] mb-5 leading-relaxed">
          {user.userNm}({user.userId})님의 보안을 위해 최초 로그인 시 비밀번호를 변경해야 다른 화면을 이용할 수 있습니다.
          영문자와 숫자를 포함한 8자 이상으로 설정해 주세요.
        </p>
        {error && (
          <div className="mb-4 px-3 py-2 rounded-[4px] bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-800 text-xs text-red-700 dark:text-red-200">
            {error}
          </div>
        )}
        <form onSubmit={handleSubmit} className="space-y-3.5">
          <div>
            <label className="block text-xs font-medium mb-1">새 비밀번호</label>
            <input
              type="password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className="w-full px-3 py-2 text-sm border rounded-[4px] gw-surface"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">새 비밀번호 확인</label>
            <input
              type="password"
              value={confirmPw}
              onChange={(e) => setConfirmPw(e.target.value)}
              className="w-full px-3 py-2 text-sm border rounded-[4px] gw-surface"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={onLogout} className="px-4 py-2 text-sm border rounded-[4px] gw-soft">
              로그아웃
            </button>
            <button type="submit" className="px-4 py-2 text-sm font-medium rounded-[4px] gw-btn-primary inline-flex items-center gap-1.5">
              <KeyRound className="w-3.5 h-3.5" />
              변경하기
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
