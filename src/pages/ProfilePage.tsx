import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  CheckCircle2,
  CircleAlert,
  HeartPulse,
  Info,
  LoaderCircle,
  LogOut,
  Save,
  ShieldCheck,
  Timer,
  UserRound,
} from 'lucide-react';
import { TopBar } from '../components/TopBar';
import { useSession } from '../context/SessionContext';
import { ApiError } from '../lib/api';
import {
  calculateAge,
  formatBirthDate,
  formatMemberSince,
  getInitials,
} from '../lib/format';
import { usePageSeo } from '../lib/seo';
import type { FieldErrors, PaceKey, RunningPaces, RunningProfileInput, User } from '../types';

const PACE_FIELDS: { key: PaceKey; english: string; thai: string; placeholder: string }[] = [
  { key: 'easy', english: 'Easy Run', thai: 'วิ่งสบาย', placeholder: 'เช่น 6:30–7:00' },
  { key: 'long', english: 'Long Run', thai: 'วิ่งระยะยาว', placeholder: 'เช่น 6:45–7:30' },
  { key: 'tempo', english: 'Tempo Run', thai: 'วิ่งเทมโป', placeholder: 'เช่น 5:45–6:15' },
  { key: 'interval', english: 'Interval', thai: 'วิ่งเป็นช่วง', placeholder: 'เช่น 5:00–5:30' },
  { key: 'recovery', english: 'Recovery Run', thai: 'วิ่งฟื้นตัว', placeholder: 'เช่น 7:15–8:00' },
];

const ZONE_INFO = [
  { level: 1, title: 'ฟื้นตัวเบา ๆ', hint: 'Very light' },
  { level: 2, title: 'เผาผลาญไขมัน', hint: 'Light' },
  { level: 3, title: 'แอโรบิก', hint: 'Moderate' },
  { level: 4, title: 'เทมโป', hint: 'Hard' },
  { level: 5, title: 'ความเข้มสูงสุด', hint: 'Maximum' },
];

interface ZoneFormValue {
  min: string;
  max: string;
}

interface ProfileFormState {
  birthDate: string;
  paces: RunningPaces;
  zones: ZoneFormValue[];
  details: string;
}

function formFromUser(user: User): ProfileFormState {
  return {
    birthDate: user.birthDate ?? '',
    paces: { ...user.running.paces },
    zones: Array.from({ length: 5 }, (_, index) => {
      const zone = user.running.heartRateZones[index];
      return {
        min: zone?.min === null || zone?.min === undefined ? '' : String(zone.min),
        max: zone?.max === null || zone?.max === undefined ? '' : String(zone.max),
      };
    }),
    details: user.running.details ?? '',
  };
}

const EMPTY_FORM: ProfileFormState = {
  birthDate: '',
  paces: { easy: '', long: '', tempo: '', interval: '', recovery: '' },
  zones: Array.from({ length: 5 }, () => ({ min: '', max: '' })),
  details: '',
};

function focusFirstError(errors: FieldErrors) {
  const first = Object.keys(errors)[0];
  if (!first) return;
  let id: string | null = null;
  if (first === 'birthDate') id = 'profile-birth-date';
  else if (first === 'details') id = 'profile-details';
  else if (first.startsWith('pace')) {
    id = `profile-pace-${first.slice(4).toLowerCase()}`;
  } else {
    const match = /^zone(\d)(Min|Max)$/.exec(first);
    if (match) id = `profile-zone-${match[1]}-${match[2].toLowerCase()}`;
  }
  if (!id) return;
  window.requestAnimationFrame(() => document.getElementById(id)?.focus());
}

export function ProfilePage() {
  const navigate = useNavigate();
  const { user, loading, logout, updateRunning, reload } = useSession();
  const [form, setForm] = useState<ProfileFormState>(() => (user ? formFromUser(user) : EMPTY_FORM));
  const [errors, setErrors] = useState<FieldErrors>({});
  const [generalError, setGeneralError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [saved, setSaved] = useState(false);
  const savedTimer = useRef<number | null>(null);
  const loggingOut = useRef(false);
  usePageSeo({
    title: 'สถิติการวิ่งของฉัน | ชวนวิ่ง',
    description: 'บันทึกเป้าหมายความเร็ว โซนหัวใจ และข้อมูลการวิ่งของคุณในชวนวิ่ง',
    path: '/profile',
    noindex: true,
  });

  useEffect(() => {
    if (!loading && !user && !loggingOut.current) {
      navigate(`/login?next=${encodeURIComponent('/profile')}`, { replace: true });
    }
  }, [loading, user, navigate]);

  useEffect(() => {
    if (user) setForm(formFromUser(user));
  }, [user?.id, user?.updatedAt]);

  useEffect(
    () => () => {
      if (savedTimer.current !== null) window.clearTimeout(savedTimer.current);
    },
    [],
  );

  function clearError(...keys: string[]) {
    setErrors((current) => {
      if (!keys.some((key) => key in current)) return current;
      const next = { ...current };
      for (const key of keys) delete next[key];
      return next;
    });
    if (generalError) setGeneralError(null);
  }

  function updatePace(key: PaceKey, value: string) {
    setForm((current) => ({ ...current, paces: { ...current.paces, [key]: value } }));
    clearError(`pace${key.charAt(0).toUpperCase()}${key.slice(1)}`);
  }

  function updateZone(index: number, side: 'min' | 'max', value: string) {
    setForm((current) => ({
      ...current,
      zones: current.zones.map((zone, zoneIndex) =>
        zoneIndex === index ? { ...zone, [side]: value } : zone,
      ),
    }));
    clearError(`zone${index + 1}Min`, `zone${index + 1}Max`);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const payload: RunningProfileInput = {
      birthDate: form.birthDate || null,
      running: {
        paces: { ...form.paces },
        heartRateZones: form.zones.map((zone) => ({
          min: zone.min.trim() === '' ? null : Number(zone.min),
          max: zone.max.trim() === '' ? null : Number(zone.max),
        })),
        details: form.details.trim(),
      },
    };

    setSubmitting(true);
    setErrors({});
    setGeneralError(null);
    setSaved(false);
    try {
      await updateRunning(payload);
      setSaved(true);
      if (savedTimer.current !== null) window.clearTimeout(savedTimer.current);
      savedTimer.current = window.setTimeout(() => setSaved(false), 3500);
    } catch (error) {
      if (error instanceof ApiError) {
        if (error.status === 401 || error.code === 'AUTH_REQUIRED') {
          await reload();
          return;
        }
        if (Object.keys(error.fields).length) {
          setErrors(error.fields);
          focusFirstError(error.fields);
        }
        setGeneralError(error.message);
      } else {
        setGeneralError('บันทึกสถิติการวิ่งไม่สำเร็จ กรุณาลองใหม่อีกครั้ง');
      }
    } finally {
      setSubmitting(false);
    }
  }

  function handleLogout() {
    loggingOut.current = true;
    logout();
    navigate('/', { replace: true });
  }

  if (loading || !user) {
    return (
      <div className="profile-page">
        <TopBar backToMap />
        <div className="profile-shell">
          <div className="register-loading profile-loading" role="status">
            <LoaderCircle className="spin" size={24} aria-hidden="true" />
            <span>{loading ? 'กำลังตรวจสอบเซสชัน…' : 'กำลังพาไปหน้าเข้าสู่ระบบ…'}</span>
          </div>
        </div>
      </div>
    );
  }

  const age = calculateAge(user.birthDate);
  const savedZones = user.running.heartRateZones;
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Bangkok' }).format(new Date());

  return (
    <div className="profile-page">
      <TopBar backToMap />
      <div className="profile-shell">
        <main className="profile-layout">
          <header className="profile-head">
            <Link className="back-link" to="/">
              <ArrowLeft size={16} aria-hidden="true" />
              กลับไปดูแผนที่กิจกรรม
            </Link>
            <span className="eyebrow">
              <span className="eyebrow__rule" aria-hidden="true" />
              RUNNER PROFILE · MY STATS
            </span>
            <div className="profile-head__row">
              <div>
                <h1>สถิติการวิ่งของฉัน</h1>
                <p>
                  @{user.username} · แก้ไขความเร็ว โซนหัวใจ และรายละเอียดการวิ่งของคุณได้ตลอดเวลา
                </p>
              </div>
              <button
                type="button"
                className="button button--outline button--small profile-logout"
                onClick={handleLogout}
              >
                <LogOut size={15} aria-hidden="true" />
                ออกจากระบบ
              </button>
            </div>
            {user.role === 'admin' && (
              <Link className="button button--dark profile-admin-link" to="/admin">
                <ShieldCheck size={16} aria-hidden="true" />
                เปิดแผงควบคุมผู้ดูแล
              </Link>
            )}
          </header>

          <aside className="profile-side">
            <section className="runner-summary" aria-label="สรุปสถิติการวิ่งปัจจุบัน">
              <div className="runner-summary__top">
                <span className="runner-summary__avatar" aria-hidden="true">
                  {getInitials(user.username)}
                </span>
                <div>
                  <span className="eyebrow eyebrow--small">MEMBER</span>
                  <h2>{user.username}</h2>
                  <p>สมาชิกตั้งแต่ {formatMemberSince(user.createdAt)}</p>
                </div>
              </div>

              <div className="runner-summary__dob">
                <span>วันเดือนปีเกิด</span>
                <strong>{formatBirthDate(user.birthDate)}</strong>
                {age !== null && <small>อายุ {age} ปี</small>}
              </div>

              <div className="runner-summary__section">
                <h3>
                  <Timer size={15} aria-hidden="true" />
                  ความเร็วตามรูปแบบการวิ่ง
                </h3>
                <dl className="runner-pace-list">
                  {PACE_FIELDS.map((field) => (
                    <div key={field.key}>
                      <dt>
                        {field.english} <span>{field.thai}</span>
                      </dt>
                      <dd>{user.running.paces[field.key] || '—'}</dd>
                    </div>
                  ))}
                </dl>
                <p className="runner-summary__unit">หน่วยความเร็ว: นาทีต่อกิโลเมตร</p>
              </div>

              <div className="runner-summary__section">
                <h3>
                  <HeartPulse size={15} aria-hidden="true" />
                  โซนหัวใจ 1–5
                </h3>
                <div className="runner-zone-list">
                  {ZONE_INFO.map((zone, index) => {
                    const savedZone = savedZones[index];
                    const hasRange = savedZone?.min != null && savedZone?.max != null;
                    return (
                      <div className="runner-zone-row" key={zone.level}>
                        <span className={`zone-badge zone-badge--${zone.level}`}>Z{zone.level}</span>
                        <span className="runner-zone-row__name">{zone.title}</span>
                        <strong>{hasRange ? `${savedZone.min}–${savedZone.max} bpm` : 'ยังไม่ระบุ'}</strong>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="runner-summary__section">
                <h3>
                  <UserRound size={15} aria-hidden="true" />
                  เกี่ยวกับการวิ่งของฉัน
                </h3>
                <p className="runner-summary__details">
                  {user.running.details || 'ยังไม่ได้เพิ่มรายละเอียดเกี่ยวกับการวิ่ง'}
                </p>
              </div>

              <p className="runner-summary__foot">บันทึกในบัญชี @{user.username}</p>
            </section>
          </aside>

          <form className="profile-form" onSubmit={handleSubmit} noValidate>
            {saved && (
              <div className="flash profile-saved" role="status">
                <CheckCircle2 size={18} aria-hidden="true" />
                บันทึกสถิติการวิ่งแล้ว — การ์ดสรุปด้านข้างอัปเดตเรียบร้อย
              </div>
            )}

            <section className="form-card" aria-labelledby="profile-basic-heading">
              <div className="form-card__head">
                <span className="form-card__step">01</span>
                <h2 id="profile-basic-heading">ข้อมูลนักวิ่ง</h2>
              </div>
              <div className="form-fields">
                <div className="profile-account-row">
                  <span className="profile-account-row__avatar" aria-hidden="true">
                    {getInitials(user.username)}
                  </span>
                  <span className="profile-account-row__copy">
                    <small>username</small>
                    <strong>{user.username}</strong>
                  </span>
                  <span className="mini-tag">ใช้เป็นชื่อผู้ชวน</span>
                </div>

                <div className={`field${errors.birthDate ? ' has-error' : ''}`}>
                  <div className="field-label-row">
                    <label className="field-label" htmlFor="profile-birth-date">
                      วันเดือนปีเกิด
                    </label>
                    <span className="field-optional">ไม่บังคับ</span>
                  </div>
                  <input
                    id="profile-birth-date"
                    className="field-input"
                    type="date"
                    value={form.birthDate}
                    max={today}
                    onChange={(event) => {
                      setForm((current) => ({ ...current, birthDate: event.target.value }));
                      clearError('birthDate');
                    }}
                    aria-invalid={Boolean(errors.birthDate)}
                    aria-describedby={errors.birthDate ? 'profile-birth-error' : 'profile-birth-hint'}
                  />
                  {errors.birthDate ? (
                    <p className="field-error" id="profile-birth-error">
                      <CircleAlert size={13} aria-hidden="true" />
                      {errors.birthDate}
                    </p>
                  ) : (
                    <p className="field-hint" id="profile-birth-hint">
                      ใช้แสดงอายุในสรุปด้านข้าง — เว้นว่างได้หากไม่สะดวกให้ข้อมูล
                    </p>
                  )}
                </div>
              </div>
            </section>

            <section className="form-card" aria-labelledby="profile-paces-heading">
              <div className="form-card__head">
                <span className="form-card__step">02</span>
                <h2 id="profile-paces-heading">ความเร็วแต่ละรูปแบบการวิ่ง</h2>
              </div>
              <p className="profile-section-desc">
                กรอกเป็นนาทีต่อกิโลเมตร เช่น <strong>6:30–7:00</strong> หรือ <strong>6:30</strong> — เว้นว่างได้หากยังไม่กำหนด
              </p>
              <div className="profile-pace-grid">
                {PACE_FIELDS.map((field) => {
                  const errorKey = `pace${field.key.charAt(0).toUpperCase()}${field.key.slice(1)}`;
                  const error = errors[errorKey];
                  const id = `profile-pace-${field.key}`;
                  return (
                    <div className={`field profile-pace-field${error ? ' has-error' : ''}`} key={field.key}>
                      <label className="field-label" htmlFor={id}>
                        {field.english}
                        <span className="field-optional">{field.thai}</span>
                      </label>
                      <div className="input-with-unit">
                        <input
                          id={id}
                          className="field-input"
                          type="text"
                          value={form.paces[field.key]}
                          onChange={(event) => updatePace(field.key, event.target.value)}
                          placeholder={field.placeholder}
                          maxLength={30}
                          autoComplete="off"
                          aria-invalid={Boolean(error)}
                          aria-describedby={error ? `${id}-error` : undefined}
                        />
                        <span className="input-unit" aria-hidden="true">
                          นาที/กม.
                        </span>
                      </div>
                      {error && (
                        <p className="field-error" id={`${id}-error`}>
                          <CircleAlert size={13} aria-hidden="true" />
                          {error}
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>

            <section className="form-card" aria-labelledby="profile-zones-heading">
              <div className="form-card__head">
                <span className="form-card__step">03</span>
                <h2 id="profile-zones-heading">โซนหัวใจ 1–5</h2>
              </div>
              <p className="profile-section-desc">
                ระบุช่วงอัตราการเต้นของหัวใจ (bpm) ของแต่ละโซน — กรอกทั้งช่วงต่ำสุดและสูงสุด หรือเว้นว่างทั้งคู่
              </p>
              <div className="zone-editor">
                {ZONE_INFO.map((zone, index) => {
                  const prefix = `zone${index + 1}`;
                  const error = errors[`${prefix}Min`] || errors[`${prefix}Max`];
                  const minId = `profile-zone-${index + 1}-min`;
                  const maxId = `profile-zone-${index + 1}-max`;
                  const errorId = `profile-zone-${index + 1}-error`;
                  const values = form.zones[index];
                  return (
                    <div className={`zone-row${error ? ' has-error' : ''}`} key={zone.level}>
                      <span className={`zone-badge zone-badge--${zone.level}`} aria-hidden="true">
                        Z{zone.level}
                      </span>
                      <span className="zone-row__copy">
                        <strong>{zone.title}</strong>
                        <small>{zone.hint}</small>
                      </span>
                      <span className="zone-inputs">
                        <input
                          id={minId}
                          className="zone-input"
                          type="text"
                          inputMode="numeric"
                          value={values.min}
                          onChange={(event) =>
                            updateZone(index, 'min', event.target.value.replace(/[^\d]/g, '').slice(0, 3))
                          }
                          placeholder="ต่ำสุด"
                          maxLength={3}
                          aria-label={`โซน ${zone.level} ค่าต่ำสุด (bpm)`}
                          aria-invalid={Boolean(errors[`${prefix}Min`] || error)}
                          aria-describedby={error ? errorId : undefined}
                        />
                        <span aria-hidden="true">–</span>
                        <input
                          id={maxId}
                          className="zone-input"
                          type="text"
                          inputMode="numeric"
                          value={values.max}
                          onChange={(event) =>
                            updateZone(index, 'max', event.target.value.replace(/[^\d]/g, '').slice(0, 3))
                          }
                          placeholder="สูงสุด"
                          maxLength={3}
                          aria-label={`โซน ${zone.level} ค่าสูงสุด (bpm)`}
                          aria-invalid={Boolean(errors[`${prefix}Max`] || error)}
                          aria-describedby={error ? errorId : undefined}
                        />
                        <span className="zone-inputs__unit" aria-hidden="true">
                          bpm
                        </span>
                      </span>
                      {error && (
                        <p className="field-error zone-row__error" id={errorId}>
                          <CircleAlert size={13} aria-hidden="true" />
                          {error}
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>

            <section className="form-card" aria-labelledby="profile-details-heading">
              <div className="form-card__head">
                <span className="form-card__step">04</span>
                <h2 id="profile-details-heading">รายละเอียดเกี่ยวกับการวิ่ง</h2>
              </div>
              <div className={`field${errors.details ? ' has-error' : ''}`}>
                <div className="field-label-row">
                  <label className="field-label" htmlFor="profile-details">
                    ประสบการณ์ เป้าหมาย และสิ่งที่ควรรู้
                  </label>
                  <span className="field-counter">{form.details.length.toLocaleString('th-TH')} / 1,000</span>
                </div>
                <textarea
                  id="profile-details"
                  className="field-textarea"
                  value={form.details}
                  onChange={(event) => {
                    setForm((current) => ({ ...current, details: event.target.value }));
                    clearError('details');
                  }}
                  placeholder="เช่น วิ่งมาแล้ว 2 ปี เป้าหมายคือ 10K ใน 60 นาที ถนัดวิ่งเช้าหรือเย็น จุดที่ต้องระวัง..."
                  rows={5}
                  maxLength={1000}
                  aria-invalid={Boolean(errors.details)}
                  aria-describedby={errors.details ? 'profile-details-error' : undefined}
                />
                {errors.details && (
                  <p className="field-error" id="profile-details-error">
                    <CircleAlert size={13} aria-hidden="true" />
                    {errors.details}
                  </p>
                )}
              </div>
            </section>

            {generalError && (
              <div className="form-alert" role="alert">
                <CircleAlert size={17} aria-hidden="true" />
                <span>{generalError}</span>
              </div>
            )}

            <div className="profile-submit">
              <button
                type="submit"
                className="button button--dark button--large button--block"
                disabled={submitting}
              >
                {submitting ? (
                  <LoaderCircle className="spin" size={18} aria-hidden="true" />
                ) : (
                  <Save size={18} aria-hidden="true" />
                )}
                {submitting ? 'กำลังบันทึก…' : 'บันทึกสถิติการวิ่ง'}
              </button>
              <p className="profile-submit__hint">
                <Info size={14} aria-hidden="true" />
                ข้อมูลทุกช่องไม่บังคับ — กรอกเท่าที่คุณสะดวก แล้วกลับมาแก้ไขได้ตลอด
              </p>
            </div>
          </form>
        </main>
      </div>
    </div>
  );
}
