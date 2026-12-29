import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  ArrowUpRight,
  CircleAlert,
  Eye,
  EyeOff,
  LoaderCircle,
  LockKeyhole,
  UserRound,
} from 'lucide-react';
import { AuthShell } from '../components/AuthShell';
import { useSession } from '../context/SessionContext';
import { ApiError } from '../lib/api';
import { safeNextPath } from '../lib/navigation';
import { usePageSeo } from '../lib/seo';
import type { FieldErrors } from '../types';

export function LoginPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const nextParam = searchParams.get('next');
  const destination = safeNextPath(nextParam, '/');
  const { user, loading, login } = useSession();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [generalError, setGeneralError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  usePageSeo({
    title: 'เข้าสู่ระบบ | ชวนวิ่ง',
    description: 'เข้าสู่ระบบชวนวิ่งเพื่อสร้าง เข้าร่วม และจัดการกิจกรรมวิ่งของคุณ',
    path: '/login',
    noindex: true,
  });

  useEffect(() => {
    if (!loading && user) {
      const target = nextParam ? destination : user.role === 'admin' ? '/admin' : '/';
      navigate(target, { replace: true });
    }
  }, [loading, user, destination, navigate, nextParam]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const errors: FieldErrors = {};
    if (!username.trim()) errors.username = 'กรุณากรอก username';
    if (!password) errors.password = 'กรุณากรอกรหัสผ่าน';
    if (Object.keys(errors).length) {
      setFieldErrors(errors);
      setGeneralError(null);
      window.requestAnimationFrame(() => {
        document.getElementById(errors.username ? 'login-username' : 'login-password')?.focus();
      });
      return;
    }

    setSubmitting(true);
    setFieldErrors({});
    setGeneralError(null);
    try {
      await login({ username: username.trim(), password });
    } catch (error) {
      if (error instanceof ApiError) {
        if (Object.keys(error.fields).length) setFieldErrors(error.fields);
        setGeneralError(error.message);
      } else {
        setGeneralError('เข้าสู่ระบบไม่สำเร็จ กรุณาลองใหม่อีกครั้ง');
      }
      setSubmitting(false);
    }
  }

  if (loading || user) {
    return (
      <AuthShell mode="login">
        <div className="register-loading" role="status">
          <LoaderCircle className="spin" size={24} aria-hidden="true" />
          <span>{loading ? 'กำลังตรวจสอบเซสชัน…' : 'กำลังพาไปหน้าถัดไป…'}</span>
        </div>
      </AuthShell>
    );
  }

  const registerHref = nextParam ? `/register?next=${encodeURIComponent(destination)}` : '/register';

  return (
    <AuthShell mode="login">
      <form className="register-form" onSubmit={handleSubmit} noValidate>
        <span className="eyebrow eyebrow--small">WELCOME BACK</span>
        <h2>เข้าสู่ระบบ</h2>
        <p className="register-form__desc">ใช้ username และรหัสผ่านที่คุณสมัครไว้ เพื่อกลับมาดูสถิติและกิจกรรมของคุณ</p>

        {generalError && (
          <div className="inline-alert" role="alert">
            <CircleAlert size={16} aria-hidden="true" />
            <span>{generalError}</span>
          </div>
        )}

        <div className={`field${fieldErrors.username ? ' has-error' : ''}`}>
          <label className="field-label" htmlFor="login-username">
            <UserRound size={14} aria-hidden="true" />
            Username
          </label>
          <input
            id="login-username"
            className="field-input"
            type="text"
            value={username}
            onChange={(event) => {
              setUsername(event.target.value);
              if (fieldErrors.username) setFieldErrors((current) => ({ ...current, username: '' }));
              if (generalError) setGeneralError(null);
            }}
            placeholder="username ของคุณ"
            autoComplete="username"
            autoCapitalize="none"
            spellCheck={false}
            maxLength={24}
            autoFocus
            aria-required="true"
            aria-invalid={Boolean(fieldErrors.username)}
            aria-describedby={fieldErrors.username ? 'login-username-error' : undefined}
          />
          {fieldErrors.username && (
            <p className="field-error" id="login-username-error">
              <CircleAlert size={13} aria-hidden="true" />
              {fieldErrors.username}
            </p>
          )}
        </div>

        <div className={`field${fieldErrors.password ? ' has-error' : ''}`}>
          <label className="field-label" htmlFor="login-password">
            <LockKeyhole size={14} aria-hidden="true" />
            รหัสผ่าน
          </label>
          <div className="input-with-action">
            <input
              id="login-password"
              className="field-input"
              type={showPassword ? 'text' : 'password'}
              value={password}
              onChange={(event) => {
                setPassword(event.target.value);
                if (fieldErrors.password) setFieldErrors((current) => ({ ...current, password: '' }));
                if (generalError) setGeneralError(null);
              }}
              placeholder="รหัสผ่านของคุณ"
              autoComplete="current-password"
              maxLength={128}
              aria-required="true"
              aria-invalid={Boolean(fieldErrors.password)}
              aria-describedby={fieldErrors.password ? 'login-password-error' : undefined}
            />
            <button
              type="button"
              className="input-icon-button"
              onClick={() => setShowPassword((value) => !value)}
              aria-label={showPassword ? 'ซ่อนรหัสผ่าน' : 'แสดงรหัสผ่าน'}
            >
              {showPassword ? <EyeOff size={17} aria-hidden="true" /> : <Eye size={17} aria-hidden="true" />}
            </button>
          </div>
          {fieldErrors.password && (
            <p className="field-error" id="login-password-error">
              <CircleAlert size={13} aria-hidden="true" />
              {fieldErrors.password}
            </p>
          )}
        </div>

        <button
          className="button button--dark button--large button--block register-form__submit"
          type="submit"
          disabled={submitting}
        >
          {submitting ? (
            <LoaderCircle className="spin" size={18} aria-hidden="true" />
          ) : (
            <ArrowUpRight size={18} aria-hidden="true" />
          )}
          {submitting ? 'กำลังเข้าสู่ระบบ…' : 'เข้าสู่ระบบ'}
        </button>

        <p className="auth-switch">
          ยังไม่มีบัญชี? <Link to={registerHref}>สมัครสมาชิก</Link>
        </p>
      </form>
    </AuthShell>
  );
}
