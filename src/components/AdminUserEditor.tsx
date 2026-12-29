import { useState, type FormEvent } from 'react';
import {
  CircleAlert,
  Eye,
  EyeOff,
  LoaderCircle,
  Save,
  ShieldCheck,
  UserRound,
  X,
} from 'lucide-react';
import { ApiError, updateAdminUser } from '../lib/api';
import type { AdminUser, AdminUserUpdate, FieldErrors, PaceKey, RunningPaces, UserRole } from '../types';
import { RunningStatsFields, type ZoneFormValue } from './RunningStatsFields';

interface AdminUserEditorProps {
  account: AdminUser;
  currentAdminId: string;
  onClose: () => void;
  onSaved: (user: AdminUser, meta: { passwordChanged: boolean }) => void | Promise<void>;
}

function initialZones(account: AdminUser): ZoneFormValue[] {
  return Array.from({ length: 5 }, (_, index) => {
    const zone = account.running.heartRateZones[index];
    return {
      min: zone?.min == null ? '' : String(zone.min),
      max: zone?.max == null ? '' : String(zone.max),
    };
  });
}

export function AdminUserEditor({ account, currentAdminId, onClose, onSaved }: AdminUserEditorProps) {
  const [username, setUsername] = useState(account.username);
  const [role, setRole] = useState<UserRole>(account.role);
  const [birthDate, setBirthDate] = useState(account.birthDate ?? '');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [paces, setPaces] = useState<RunningPaces>({ ...account.running.paces });
  const [zones, setZones] = useState<ZoneFormValue[]>(() => initialZones(account));
  const [details, setDetails] = useState(account.running.details ?? '');
  const [errors, setErrors] = useState<FieldErrors>({});
  const [generalError, setGeneralError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const isSelf = account.id === currentAdminId;
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Bangkok' }).format(new Date());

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
    setPaces((current) => ({ ...current, [key]: value }));
    clearError(`pace${key.charAt(0).toUpperCase()}${key.slice(1)}`);
  }

  function updateZone(index: number, side: 'min' | 'max', value: string) {
    setZones((current) =>
      current.map((zone, zoneIndex) => (zoneIndex === index ? { ...zone, [side]: value } : zone)),
    );
    clearError(`zone${index + 1}Min`, `zone${index + 1}Max`);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitting(true);
    setErrors({});
    setGeneralError(null);
    try {
      const payload: AdminUserUpdate = {
        username: username.trim(),
        role,
        birthDate: birthDate || null,
        running: {
          paces: { ...paces },
          heartRateZones: zones.map((zone) => ({
            min: zone.min.trim() === '' ? null : Number(zone.min),
            max: zone.max.trim() === '' ? null : Number(zone.max),
          })),
          details: details.trim(),
        },
      };
      if (password !== '') payload.password = password;
      const updated = await updateAdminUser(account.id, payload);
      await onSaved(updated, { passwordChanged: password !== '' });
    } catch (error) {
      if (error instanceof ApiError) {
        if (Object.keys(error.fields).length) setErrors(error.fields);
        setGeneralError(error.message);
      } else {
        setGeneralError('บันทึกข้อมูลผู้ใช้ไม่สำเร็จ กรุณาลองใหม่อีกครั้ง');
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className="admin-modal"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !submitting) onClose();
      }}
    >
      <div className="admin-modal__panel" role="dialog" aria-modal="true" aria-labelledby="admin-user-editor-title">
        <div className="admin-modal__head">
          <div>
            <span className="eyebrow eyebrow--small">ADMIN · USER ACCOUNT</span>
            <h2 id="admin-user-editor-title">แก้ไขผู้ใช้</h2>
            <p>@{account.username}</p>
          </div>
          <button
            type="button"
            className="admin-modal__close"
            onClick={onClose}
            aria-label="ปิดหน้าต่างแก้ไขผู้ใช้"
            disabled={submitting}
          >
            <X size={20} aria-hidden="true" />
          </button>
        </div>

        <form className="admin-modal__form" onSubmit={handleSubmit} noValidate>
          {generalError && (
            <div className="form-alert" role="alert">
              <CircleAlert size={17} aria-hidden="true" />
              <span>{generalError}</span>
            </div>
          )}

          <section className="form-card">
            <div className="form-card__head">
              <span className="form-card__step">01</span>
              <h2>บัญชีและสิทธิ์การใช้งาน</h2>
            </div>
            <div className="form-fields">
              <div className={`field${errors.username ? ' has-error' : ''}`}>
                <label className="field-label" htmlFor="admin-user-username">
                  <UserRound size={14} aria-hidden="true" />
                  Username
                </label>
                <input
                  id="admin-user-username"
                  className="field-input"
                  type="text"
                  value={username}
                  onChange={(event) => {
                    setUsername(event.target.value);
                    clearError('username');
                  }}
                  maxLength={24}
                  autoComplete="off"
                  aria-invalid={Boolean(errors.username)}
                />
                {errors.username ? (
                  <p className="field-error">
                    <CircleAlert size={13} aria-hidden="true" />
                    {errors.username}
                  </p>
                ) : (
                  <p className="field-hint">เปลี่ยนแล้วชื่อผู้ชวนและชื่อในรายชื่อผู้เข้าร่วมจะอัปเดตตาม</p>
                )}
              </div>

              <div className="form-row">
                <div className={`field${errors.role ? ' has-error' : ''}`}>
                  <label className="field-label" htmlFor="admin-user-role">
                    <ShieldCheck size={14} aria-hidden="true" />
                    Role
                  </label>
                  <select
                    id="admin-user-role"
                    className="field-input"
                    value={role}
                    onChange={(event) => {
                      setRole(event.target.value as UserRole);
                      clearError('role');
                    }}
                    disabled={isSelf || submitting}
                  >
                    <option value="user">ผู้ใช้ทั่วไป (user)</option>
                    <option value="admin">ผู้ดูแลระบบ (admin)</option>
                  </select>
                  {isSelf ? (
                    <p className="field-hint">ไม่สามารถลดสิทธิ์บัญชีตัวเองได้</p>
                  ) : (
                    errors.role && (
                      <p className="field-error">
                        <CircleAlert size={13} aria-hidden="true" />
                        {errors.role}
                      </p>
                    )
                  )}
                </div>

                <div className={`field${errors.birthDate ? ' has-error' : ''}`}>
                  <div className="field-label-row">
                    <label className="field-label" htmlFor="admin-user-birth-date">
                      วันเดือนปีเกิด
                    </label>
                    <span className="field-optional">ไม่บังคับ</span>
                  </div>
                  <input
                    id="admin-user-birth-date"
                    className="field-input"
                    type="date"
                    value={birthDate}
                    max={today}
                    onChange={(event) => {
                      setBirthDate(event.target.value);
                      clearError('birthDate');
                    }}
                    aria-invalid={Boolean(errors.birthDate)}
                  />
                  {errors.birthDate && (
                    <p className="field-error">
                      <CircleAlert size={13} aria-hidden="true" />
                      {errors.birthDate}
                    </p>
                  )}
                </div>
              </div>

              <div className={`field${errors.password ? ' has-error' : ''}`}>
                <div className="field-label-row">
                  <label className="field-label" htmlFor="admin-user-password">
                    ตั้งรหัสผ่านใหม่
                  </label>
                  <span className="field-optional">เว้นว่าง = ไม่เปลี่ยน</span>
                </div>
                <div className="input-with-action">
                  <input
                    id="admin-user-password"
                    className="field-input"
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(event) => {
                      setPassword(event.target.value);
                      clearError('password');
                    }}
                    placeholder="อย่างน้อย 8 ตัวอักษร"
                    autoComplete="new-password"
                    maxLength={128}
                    aria-invalid={Boolean(errors.password)}
                  />
                  <button
                    type="button"
                    className="input-icon-button"
                    onClick={() => setShowPassword((value) => !value)}
                    aria-label={showPassword ? 'ซ่อนรหัสผ่านใหม่' : 'แสดงรหัสผ่านใหม่'}
                  >
                    {showPassword ? <EyeOff size={17} aria-hidden="true" /> : <Eye size={17} aria-hidden="true" />}
                  </button>
                </div>
                {errors.password ? (
                  <p className="field-error">
                    <CircleAlert size={13} aria-hidden="true" />
                    {errors.password}
                  </p>
                ) : (
                  <p className="field-hint">
                    {isSelf
                      ? 'ถ้าเปลี่ยนรหัสผ่านของตัวเอง ระบบจะออกจากระบบและให้เข้าสู่ระบบใหม่'
                      : 'ตั้งรหัสใหม่แล้ว เซสชันเดิมของผู้ใช้นี้จะถูกตัดทันที'}
                  </p>
                )}
              </div>
            </div>
          </section>

          <RunningStatsFields
            paces={paces}
            zones={zones}
            details={details}
            errors={errors}
            idPrefix="admin-user"
            stepStart={2}
            onPaceChange={updatePace}
            onZoneChange={updateZone}
            onDetailsChange={(value) => {
              setDetails(value);
              clearError('details');
            }}
          />

          <div className="admin-modal__actions">
            <button
              type="button"
              className="button button--outline button--large"
              onClick={onClose}
              disabled={submitting}
            >
              ยกเลิก
            </button>
            <button type="submit" className="button button--dark button--large" disabled={submitting}>
              {submitting ? (
                <LoaderCircle className="spin" size={18} aria-hidden="true" />
              ) : (
                <Save size={18} aria-hidden="true" />
              )}
              {submitting ? 'กำลังบันทึก…' : 'บันทึกการแก้ไขผู้ใช้'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
