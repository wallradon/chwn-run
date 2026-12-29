import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { CircleAlert, KeyRound, LoaderCircle, X } from 'lucide-react';
import { useSession } from '../context/SessionContext';
import { ApiError, joinPostByCode } from '../lib/api';
import {
  isValidJoinCode,
  normalizeJoinCodeInput,
  PENDING_JOIN_CODE_KEY,
} from '../lib/joinCode';

interface JoinByCodeDialogProps {
  initialCode?: string;
  autoSubmit?: boolean;
  onClose: () => void;
}

export function JoinByCodeDialog({ initialCode, autoSubmit = false, onClose }: JoinByCodeDialogProps) {
  const navigate = useNavigate();
  const { user, loading: sessionLoading } = useSession();
  const [code, setCode] = useState(() => normalizeJoinCodeInput(initialCode ?? ''));
  const [fieldError, setFieldError] = useState('');
  const [generalError, setGeneralError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const autoSubmittedRef = useRef(false);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !submitting) onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose, submitting]);

  async function attemptJoin(cleanCode: string) {
    setSubmitting(true);
    setFieldError('');
    setGeneralError(null);
    try {
      const post = await joinPostByCode(cleanCode);
      navigate(`/posts/${encodeURIComponent(post.id)}`, {
        state: { justJoined: true },
      });
    } catch (error) {
      if (error instanceof ApiError) {
        if (error.fields.code) setFieldError(error.fields.code);
        else if (error.code === 'INVALID_JOIN_CODE') {
          setFieldError('รหัสเข้าร่วมไม่ถูกต้อง ลองตรวจสอบอีกครั้งหรือถามผู้ชวน');
        } else {
          setGeneralError(error.message);
        }
      } else {
        setGeneralError('เข้าร่วมไม่สำเร็จ กรุณาลองใหม่อีกครั้ง');
      }
      setSubmitting(false);
    }
  }

  useEffect(() => {
    if (!autoSubmit || !initialCode || !user || autoSubmittedRef.current) return;
    const cleanCode = normalizeJoinCodeInput(initialCode);
    if (!isValidJoinCode(cleanCode)) return;
    autoSubmittedRef.current = true;
    void attemptJoin(cleanCode);
  }, [autoSubmit, initialCode, user]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const cleanCode = normalizeJoinCodeInput(code);
    if (!isValidJoinCode(cleanCode)) {
      setFieldError('กรุณากรอกรหัส 4–12 ตัวอักษรหรือตัวเลข');
      setGeneralError(null);
      return;
    }
    if (sessionLoading) return;
    if (!user) {
      try {
        window.sessionStorage.setItem(PENDING_JOIN_CODE_KEY, cleanCode);
      } catch {
        // Browsers with blocked storage can still log in and re-enter the code.
      }
      navigate(`/login?next=${encodeURIComponent('/')}`);
      return;
    }
    await attemptJoin(cleanCode);
  }

  return (
    <div
      className="join-code-dialog"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !submitting) onClose();
      }}
    >
      <div
        className="join-code-dialog__panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby="join-code-dialog-title"
      >
        <div className="join-code-dialog__head">
          <span className="join-code-dialog__icon" aria-hidden="true">
            <KeyRound size={21} />
          </span>
          <div>
            <span className="eyebrow eyebrow--small">RUN TOGETHER</span>
            <h2 id="join-code-dialog-title">มีรหัสชวนเพื่อนไหม?</h2>
            <p>กรอกรหัสเพื่อเข้าห้องส่วนตัวได้เลย</p>
          </div>
          <button
            type="button"
            className="join-code-dialog__close"
            aria-label="ปิดหน้าต่างเข้าร่วมด้วยรหัส"
            onClick={onClose}
            disabled={submitting}
          >
            <X size={19} aria-hidden="true" />
          </button>
        </div>

        <form className="join-code-dialog__form" onSubmit={handleSubmit} noValidate>
          {generalError && (
            <div className="form-alert" role="alert">
              <CircleAlert size={17} aria-hidden="true" />
              <span>{generalError}</span>
            </div>
          )}

          <div className={`field${fieldError ? ' has-error' : ''}`}>
            <label className="field-label" htmlFor="home-join-code">
              <KeyRound size={14} aria-hidden="true" />
              รหัสเข้าร่วม
            </label>
            <input
              ref={inputRef}
              id="home-join-code"
              className="field-input code-input"
              type="text"
              value={code}
              onChange={(event) => {
                setCode(normalizeJoinCodeInput(event.target.value));
                if (fieldError) setFieldError('');
                if (generalError) setGeneralError(null);
              }}
              placeholder="กรอกรหัสจากเพื่อน"
              autoComplete="off"
              autoCapitalize="characters"
              spellCheck={false}
              maxLength={12}
              aria-invalid={Boolean(fieldError)}
              aria-describedby={fieldError ? 'home-join-code-error' : 'home-join-code-hint'}
            />
            {fieldError ? (
              <p className="field-error" id="home-join-code-error">
                <CircleAlert size={13} aria-hidden="true" />
                {fieldError}
              </p>
            ) : (
              <p className="field-hint" id="home-join-code-hint">
                รหัส 4–12 ตัวอักษรหรือตัวเลข · ไม่ต้องพิมพ์ขีดก็ได้
              </p>
            )}
          </div>

          <button
            type="submit"
            className="button button--dark button--large button--block"
            disabled={submitting || sessionLoading}
          >
            {submitting && <LoaderCircle className="spin" size={18} aria-hidden="true" />}
            {submitting ? 'กำลังพาเข้าห้อง…' : user ? 'เข้าร่วมห้องส่วนตัว' : 'เข้าสู่ระบบแล้วเข้าร่วม'}
          </button>
          {!user && !sessionLoading && (
            <p className="join-code-dialog__hint">
              เข้าสู่บัญชีก่อน แล้วเราจะพาเข้าห้องส่วนตัวให้ทันที
            </p>
          )}
        </form>
      </div>
    </div>
  );
}
