import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  ArrowUpRight,
  Check,
  CircleAlert,
  Copy,
  Eye,
  EyeOff,
  LoaderCircle,
  LockKeyhole,
  LogOut,
  UserRound,
} from 'lucide-react';
import { useSession } from '../context/SessionContext';
import { ApiError, joinPost, leavePost } from '../lib/api';
import { formatJoinCodeForDisplay, getInitials } from '../lib/format';
import type { FieldErrors, RunPost } from '../types';
import { AvatarStack } from './AvatarStack';

interface JoinPanelProps {
  post: RunPost;
  onPostChange: (post: RunPost) => void;
  onRefresh: () => void;
}

function OwnerJoinCode({ code }: { code: string }) {
  const [copied, setCopied] = useState(false);
  const timerRef = useRef<number | null>(null);
  const displayCode = formatJoinCodeForDisplay(code);

  useEffect(
    () => () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    },
    [],
  );

  async function handleCopy() {
    let didCopy = false;
    try {
      await navigator.clipboard.writeText(displayCode);
      didCopy = true;
    } catch {
      const area = document.createElement('textarea');
      area.value = displayCode;
      area.setAttribute('readonly', '');
      area.style.position = 'fixed';
      area.style.opacity = '0';
      document.body.appendChild(area);
      area.select();
      didCopy = document.execCommand('copy');
      area.remove();
    }
    if (!didCopy) return;
    setCopied(true);
    if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => setCopied(false), 2200);
  }

  return (
    <div className="owner-code">
      <div className="owner-code__head">
        <span>
          <LockKeyhole size={14} aria-hidden="true" />
          รหัสเข้าร่วม
        </span>
        <span className="mini-tag">สำหรับชวนเพื่อน</span>
      </div>
      <div className="owner-code__row">
        <code className="owner-code__value" aria-label={`รหัสเข้าร่วม ${displayCode}`}>
          {displayCode}
        </code>
        <button
          type="button"
          className="button button--outline button--small owner-code__copy"
          onClick={() => void handleCopy()}
          aria-label={`คัดลอกรหัสเข้าร่วม ${displayCode}`}
        >
          {copied ? <Check size={15} aria-hidden="true" /> : <Copy size={15} aria-hidden="true" />}
          {copied ? 'คัดลอกแล้ว' : 'คัดลอก'}
        </button>
      </div>
      <p className="owner-code__hint">ส่งรหัสนี้ให้เพื่อนที่อยากมาร่วม — กรอกได้ที่หน้าแรกหรือหน้ารายละเอียดกิจกรรม</p>
    </div>
  );
}

export function JoinPanel({ post, onPostChange, onRefresh }: JoinPanelProps) {
  const location = useLocation();
  const { user, loading: sessionLoading, reload } = useSession();
  const [code, setCode] = useState('');
  const [showCode, setShowCode] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [generalError, setGeneralError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [confirmingLeave, setConfirmingLeave] = useState(false);

  const isPrivate = post.visibility === 'private';
  const nextPath = encodeURIComponent(`${location.pathname}${location.search}`);
  const loginHref = `/login?next=${nextPath}`;
  const registerHref = `/register?next=${nextPath}`;

  async function handleJoin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const errors: FieldErrors = {};
    const cleanCode = code.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');

    if (isPrivate && !/^[A-Z0-9]{4,12}$/.test(cleanCode)) {
      errors.code = 'กรุณากรอกรหัส 4–12 ตัวอักษรหรือตัวเลข';
    }
    if (Object.keys(errors).length) {
      setFieldErrors(errors);
      setGeneralError(null);
      return;
    }

    setSubmitting(true);
    setGeneralError(null);
    setFieldErrors({});
    try {
      const updated = await joinPost(post.id, isPrivate ? { code: cleanCode } : {});
      setCode('');
      onPostChange(updated);
    } catch (error) {
      if (error instanceof ApiError) {
        if (error.status === 403) {
          setFieldErrors({ code: 'รหัสเข้าร่วมไม่ถูกต้อง ลองตรวจสอบอีกครั้งหรือถามผู้ชวน' });
        } else if (error.status === 409) {
          setGeneralError(error.message);
          onRefresh();
        } else if (error.status === 401 || error.code === 'AUTH_REQUIRED') {
          setGeneralError(error.message);
          await reload();
        } else {
          setFieldErrors(error.fields);
          setGeneralError(error.message);
        }
      } else {
        setGeneralError('ทำรายการไม่สำเร็จ กรุณาลองใหม่อีกครั้ง');
      }
    } finally {
      setSubmitting(false);
    }
  }

  async function handleLeave() {
    setLeaving(true);
    setGeneralError(null);
    try {
      const updated = await leavePost(post.id);
      setConfirmingLeave(false);
      onPostChange(updated);
    } catch (error) {
      setGeneralError(error instanceof Error ? error.message : 'ออกจากกิจกรรมไม่สำเร็จ');
      onRefresh();
    } finally {
      setLeaving(false);
    }
  }

  const errorAlert = generalError ? (
    <div className="inline-alert" role="alert">
      <CircleAlert size={16} aria-hidden="true" />
      <span>{generalError}</span>
    </div>
  ) : null;

  return (
    <section className="join-card" aria-label="ผู้เข้าร่วมและการเข้าร่วมกิจกรรม">
      <div className="join-card__top">
        <div>
          <span className="eyebrow eyebrow--small">JOIN THE RUN</span>
          <div className="join-card__count">
            <strong>{post.participantCount}</strong>
            <span>คนกำลังไป</span>
          </div>
        </div>
        <AvatarStack participants={post.participants} size="lg" max={3} />
      </div>

      <ul className="participant-list" aria-label="รายชื่อผู้เข้าร่วม">
        {post.participants.map((participant, index) => (
          <li className="participant-row" key={`${participant.name}-${participant.joinedAt}-${index}`}>
            <span
              className={`participant-row__avatar${participant.isHost ? ' is-host' : ''}`}
              aria-hidden="true"
            >
              {getInitials(participant.name)}
            </span>
            <span className="participant-row__name">{participant.name}</span>
            {participant.isHost && <span className="mini-tag mini-tag--dark">ผู้ชวน</span>}
            {participant.isYou && <span className="mini-tag">คุณ</span>}
          </li>
        ))}
      </ul>

      <div className="join-card__divider" />

      {post.isPast ? (
        <div className="join-state">
          <span className="join-state__icon" aria-hidden="true">
            <Check size={21} />
          </span>
          <div>
            <h3>กิจกรรมนี้จบแล้ว</h3>
            <p>ขอบคุณทุกคนที่ออกมาวิ่งด้วยกัน เจอกันกิจกรรมหน้า</p>
          </div>
        </div>
      ) : post.isOwner ? (
        <>
          <div className="join-state">
            <span className="join-state__icon" aria-hidden="true">
              <UserRound size={21} />
            </span>
            <div>
              <h3>คุณเป็นผู้ชวนกิจกรรมนี้</h3>
              <p>
                {isPrivate
                  ? 'มีรหัสสำหรับชวนเพื่อนแล้ว — คัดลอกส่งให้เพื่อนที่อยากมาร่วมได้เลย'
                  : 'เพื่อน ๆ กดเข้าร่วมได้เลย ไม่ต้องใช้รหัส'}
              </p>
            </div>
          </div>
          {isPrivate && post.joinCode && <OwnerJoinCode code={post.joinCode} />}
        </>
      ) : post.joined ? (
        <>
          {errorAlert}
          <div className="join-state">
            <span className="join-state__icon" aria-hidden="true">
              <Check size={21} />
            </span>
            <div>
              <h3>คุณเข้าร่วมแล้ว</h3>
              <p>เจอกันที่จุดนัดพบตามวันและเวลาด้านบน เตรียมรองเท้าให้พร้อม!</p>
            </div>
          </div>
          {confirmingLeave ? (
            <div className="confirm-strip">
              <p>ต้องการออกจากกิจกรรมนี้ใช่ไหม?</p>
              <div className="confirm-strip__actions">
                <button
                  type="button"
                  className="button button--dark button--small"
                  onClick={() => void handleLeave()}
                  disabled={leaving}
                >
                  {leaving && <LoaderCircle className="spin" size={15} aria-hidden="true" />}
                  ออกจากกิจกรรม
                </button>
                <button
                  type="button"
                  className="button button--ghost button--small"
                  onClick={() => setConfirmingLeave(false)}
                  disabled={leaving}
                >
                  ยกเลิก
                </button>
              </div>
            </div>
          ) : (
            <button
              type="button"
              className="button button--outline button--block join-card__leave"
              onClick={() => setConfirmingLeave(true)}
            >
              <LogOut size={16} aria-hidden="true" />
              ออกจากกิจกรรม
            </button>
          )}
        </>
      ) : sessionLoading ? (
        <div className="join-state">
          <span className="join-state__icon" aria-hidden="true">
            <LoaderCircle className="spin" size={20} />
          </span>
          <div>
            <h3>กำลังตรวจสอบบัญชี…</h3>
            <p>อีกสักครู่เพื่อเตรียมฟอร์มเข้าร่วมกิจกรรม</p>
          </div>
        </div>
      ) : !user ? (
        <div className="register-prompt">
          <span className="register-prompt__icon" aria-hidden="true">
            <UserRound size={22} />
          </span>
          <h3>เข้าสู่ระบบก่อนเข้าร่วม</h3>
          <p>เข้าสู่ระบบเพื่อใช้ username ของคุณเป็นชื่อผู้เข้าร่วมกิจกรรมโดยไม่ต้องกรอกซ้ำ</p>
          <div className="register-prompt__actions">
            <Link className="button button--dark button--block" to={loginHref}>
              <UserRound size={16} aria-hidden="true" />
              เข้าสู่ระบบ
            </Link>
            <Link className="button button--outline button--block" to={registerHref}>
              สมัครสมาชิกใหม่
            </Link>
          </div>
        </div>
      ) : (
        <form className="join-form" onSubmit={handleJoin} noValidate>
          <h3 className="join-form__title">มาร่วมวิ่งด้วยกัน</h3>
          <p className="join-form__desc">
            {isPrivate
              ? 'กิจกรรมส่วนตัว — ใส่รหัสที่ได้รับจากผู้ชวนเพื่อเข้าร่วม'
              : 'กิจกรรมสาธารณะ — กดเข้าร่วมได้เลย ไม่ต้องใช้รหัส'}
          </p>
          <div className="join-as">
            <span className="join-as__avatar" aria-hidden="true">
              {getInitials(user.username)}
            </span>
            <span className="join-as__copy">
              <small>เข้าร่วมในชื่อ</small>
              <strong>{user.username}</strong>
            </span>
          </div>
          {errorAlert}

          {isPrivate && (
            <div className={`field${fieldErrors.code ? ' has-error' : ''}`}>
              <label className="field-label" htmlFor="join-code">
                <LockKeyhole size={14} aria-hidden="true" />
                รหัสเข้าร่วม
              </label>
              <div className="input-with-action">
                <input
                  id="join-code"
                  className="field-input code-input"
                  type={showCode ? 'text' : 'password'}
                  value={code}
                  onChange={(event) => {
                    setCode(
                      event.target.value
                        .toUpperCase()
                        .replace(/[^A-Z0-9]/g, '')
                        .slice(0, 12),
                    );
                    if (fieldErrors.code) setFieldErrors((current) => ({ ...current, code: '' }));
                    if (generalError) setGeneralError(null);
                  }}
                  placeholder="กรอกรหัสจากผู้ชวน"
                  autoComplete="off"
                  autoCapitalize="characters"
                  spellCheck={false}
                  maxLength={12}
                  aria-invalid={Boolean(fieldErrors.code)}
                  aria-describedby={fieldErrors.code ? 'join-code-error' : 'join-code-hint'}
                />
                <button
                  type="button"
                  className="input-icon-button"
                  onClick={() => setShowCode((value) => !value)}
                  aria-label={showCode ? 'ซ่อนรหัส' : 'แสดงรหัส'}
                >
                  {showCode ? <EyeOff size={17} aria-hidden="true" /> : <Eye size={17} aria-hidden="true" />}
                </button>
              </div>
              {fieldErrors.code ? (
                <p className="field-error" id="join-code-error">
                  <CircleAlert size={13} aria-hidden="true" />
                  {fieldErrors.code}
                </p>
              ) : (
                <p className="field-hint" id="join-code-hint">
                  ตัวอักษรหรือตัวเลข 4–12 ตัว · ไม่สนตัวพิมพ์เล็ก–ใหญ่
                </p>
              )}
            </div>
          )}

          <button
            type="submit"
            className="button button--dark button--large button--block join-form__submit"
            disabled={submitting}
          >
            {submitting ? (
              <LoaderCircle className="spin" size={18} aria-hidden="true" />
            ) : (
              <ArrowUpRight size={18} aria-hidden="true" />
            )}
            {submitting ? 'กำลังเข้าร่วม…' : 'เข้าร่วมกิจกรรม'}
          </button>
        </form>
      )}
    </section>
  );
}
