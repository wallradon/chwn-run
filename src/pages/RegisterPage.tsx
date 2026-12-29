import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  ArrowUpRight,
  CircleAlert,
  Eye,
  EyeOff,
  LoaderCircle,
  UserRound,
} from 'lucide-react';
import { AuthShell } from '../components/AuthShell';
import { useSession } from '../context/SessionContext';
import { ApiError } from '../lib/api';
import { safeNextPath } from '../lib/navigation';
import { usePageSeo } from '../lib/seo';
import type { FieldErrors } from '../types';

const USERNAME_PATTERN = /^[\p{L}\p{N}._-]{3,24}$/u;

function focusFirstError(errors: FieldErrors) {
  const map: Record<string, string> = {
    username: 'register-username',
    password: 'register-password',
    confirmPassword: 'register-confirm-password',
    birthDate: 'register-birth-date',
  };
  const first = Object.keys(errors)[0];
  const id = map[first];
  if (!id) return;
  window.requestAnimationFrame(() => document.getElementById(id)?.focus());
}

export function RegisterPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const nextParam = searchParams.get('next');
  const destination = nextParam ? safeNextPath(nextParam, '/profile') : '/profile';
  const { user, loading, register } = useSession();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [birthDate, setBirthDate] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [generalError, setGeneralError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  usePageSeo({
    title: 'สมัครสมาชิก | ชวนวิ่ง',
    description: 'สมัครสมาชิกชวนวิ่งฟรี บันทึกสถิติการวิ่ง สร้างกิจกรรมชวนวิ่ง และเข้าร่วมกิจกรรมวิ่งทั่วประเทศ',
    path: '/register',
    noindex: true,
  });

  useEffect(() => {
    if (!loading && user) navigate(destination, { replace: true });
  }, [loading, user, destination, navigate]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const errors: FieldErrors = {};
    const cleanUsername = username.trim();
    if (!USERNAME_PATTERN.test(cleanUsername)) {
      errors.username = 'username ต้องมี 3–24 ตัวอักษร ใช้ตัวอักษร ตัวเลข จุด ขีดล่าง หรือขีดกลาง';
    }
    if (password.length < 8 || password.length > 128) {
      errors.password = 'รหัสผ่านต้องมี 8–128 ตัวอักษร';
    }
    if (confirmPassword !== password) {
      errors.confirmPassword = 'รหัสผ่านยืนยันไม่ตรงกัน';
    }
    if (Object.keys(errors).length) {
      setFieldErrors(errors);
      setGeneralError(null);
      focusFirstError(errors);
      return;
    }

    setSubmitting(true);
    setFieldErrors({});
    setGeneralError(null);
    try {
      await register({
        username: cleanUsername,
        password,
        birthDate: birthDate || null,
      });
      // The session effect above redirects once the user is saved.
    } catch (error) {
      if (error instanceof ApiError) {
        if (Object.keys(error.fields).length) {
          setFieldErrors(error.fields);
          focusFirstError(error.fields);
        }
        setGeneralError(error.message);
      } else {
        setGeneralError('สมัครสมาชิกไม่สำเร็จ กรุณาลองใหม่อีกครั้ง');
      }
      setSubmitting(false);
    }
  }

  if (loading || user) {
    return (
      <AuthShell mode="register">
        <div className="register-loading" role="status">
          <LoaderCircle className="spin" size={24} aria-hidden="true" />
          <span>{loading ? 'กำลังตรวจสอบเซสชัน…' : 'กำลังพาไปหน้าถัดไป…'}</span>
        </div>
      </AuthShell>
    );
  }

  const loginHref = nextParam ? `/login?next=${encodeURIComponent(destination)}` : '/login';
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Bangkok' }).format(new Date());

  return (
    <AuthShell mode="register">
      <form className="register-form" onSubmit={handleSubmit} noValidate>
        <span className="eyebrow eyebrow--small">NEW MEMBER</span>
        <h2>สร้างบัญชีนักวิ่ง</h2>
        <p className="register-form__desc">
          จำเป็นต้องกรอก username และรหัสผ่าน — ชื่อผู้ใช้ของคุณจะแสดงเป็นชื่อผู้ชวนและชื่อผู้เข้าร่วมกิจกรรม
        </p>

        {generalError && (
          <div className="inline-alert" role="alert">
            <CircleAlert size={16} aria-hidden="true" />
            <span>{generalError}</span>
          </div>
        )}

        <div className={`field${fieldErrors.username ? ' has-error' : ''}`}>
          <label className="field-label" htmlFor="register-username">
            <UserRound size={14} aria-hidden="true" />
            Username
          </label>
          <input
            id="register-username"
            className="field-input"
            type="text"
            value={username}
            onChange={(event) => {
              setUsername(event.target.value);
              if (fieldErrors.username) setFieldErrors((current) => ({ ...current, username: '' }));
              if (generalError) setGeneralError(null);
            }}
            placeholder="เช่น ploy.run"
            autoComplete="username"
            autoCapitalize="none"
            spellCheck={false}
            maxLength={24}
            aria-required="true"
            aria-invalid={Boolean(fieldErrors.username)}
            aria-describedby={fieldErrors.username ? 'register-username-error' : 'register-username-hint'}
          />
          {fieldErrors.username ? (
            <p className="field-error" id="register-username-error">
              <CircleAlert size={13} aria-hidden="true" />
              {fieldErrors.username}
            </p>
          ) : (
            <p className="field-hint" id="register-username-hint">
              3–24 ตัวอักษร ใช้ตัวอักษร ตัวเลข จุด (.) ขีดล่าง (_) หรือขีดกลาง (-)
            </p>
          )}
        </div>

        <div className={`field${fieldErrors.password ? ' has-error' : ''}`}>
          <label className="field-label" htmlFor="register-password">
            รหัสผ่าน
          </label>
          <div className="input-with-action">
            <input
              id="register-password"
              className="field-input"
              type={showPassword ? 'text' : 'password'}
              value={password}
              onChange={(event) => {
                setPassword(event.target.value);
                if (fieldErrors.password) setFieldErrors((current) => ({ ...current, password: '' }));
                if (generalError) setGeneralError(null);
              }}
              placeholder="อย่างน้อย 8 ตัวอักษร"
              autoComplete="new-password"
              maxLength={128}
              aria-required="true"
              aria-invalid={Boolean(fieldErrors.password)}
              aria-describedby={fieldErrors.password ? 'register-password-error' : 'register-password-hint'}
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
          {fieldErrors.password ? (
            <p className="field-error" id="register-password-error">
              <CircleAlert size={13} aria-hidden="true" />
              {fieldErrors.password}
            </p>
          ) : (
            <p className="field-hint" id="register-password-hint">
              8–128 ตัวอักษร · ระบบเก็บเป็นรหัสแฮช ไม่เก็บรหัสผ่านจริง
            </p>
          )}
        </div>

        <div className={`field${fieldErrors.confirmPassword ? ' has-error' : ''}`}>
          <label className="field-label" htmlFor="register-confirm-password">
            ยืนยันรหัสผ่าน
          </label>
          <input
            id="register-confirm-password"
            className="field-input"
            type={showPassword ? 'text' : 'password'}
            value={confirmPassword}
            onChange={(event) => {
              setConfirmPassword(event.target.value);
              if (fieldErrors.confirmPassword) {
                setFieldErrors((current) => ({ ...current, confirmPassword: '' }));
              }
            }}
            placeholder="พิมพ์รหัสผ่านอีกครั้ง"
            autoComplete="new-password"
            maxLength={128}
            aria-required="true"
            aria-invalid={Boolean(fieldErrors.confirmPassword)}
            aria-describedby={fieldErrors.confirmPassword ? 'register-confirm-error' : undefined}
          />
          {fieldErrors.confirmPassword && (
            <p className="field-error" id="register-confirm-error">
              <CircleAlert size={13} aria-hidden="true" />
              {fieldErrors.confirmPassword}
            </p>
          )}
        </div>

        <div className={`field${fieldErrors.birthDate ? ' has-error' : ''}`}>
          <div className="field-label-row">
            <label className="field-label" htmlFor="register-birth-date">
              วันเดือนปีเกิด
            </label>
            <span className="field-optional">ไม่บังคับ</span>
          </div>
          <input
            id="register-birth-date"
            className="field-input"
            type="date"
            value={birthDate}
            max={today}
            onChange={(event) => {
              setBirthDate(event.target.value);
              if (fieldErrors.birthDate) setFieldErrors((current) => ({ ...current, birthDate: '' }));
            }}
            aria-invalid={Boolean(fieldErrors.birthDate)}
            aria-describedby={fieldErrors.birthDate ? 'register-birth-error' : 'register-birth-hint'}
          />
          {fieldErrors.birthDate ? (
            <p className="field-error" id="register-birth-error">
              <CircleAlert size={13} aria-hidden="true" />
              {fieldErrors.birthDate}
            </p>
          ) : (
            <p className="field-hint" id="register-birth-hint">
              ไม่กรอกก็ได้ — ใช้แสดงอายุในสถิติการวิ่งของคุณ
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
          {submitting ? 'กำลังสร้างบัญชี…' : 'สมัครสมาชิกและเริ่มใช้งาน'}
        </button>

        <p className="auth-switch">
          มีบัญชีอยู่แล้ว? <Link to={loginHref}>เข้าสู่ระบบ</Link>
        </p>
      </form>
    </AuthShell>
  );
}
