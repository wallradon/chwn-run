import { useState, type FormEvent } from 'react';
import {
  CircleAlert,
  LoaderCircle,
  MapPin,
  Plus,
  RefreshCw,
  Save,
  UserRound,
  Users,
  X,
} from 'lucide-react';
import {
  addAdminParticipant,
  ApiError,
  removeAdminParticipant,
  updateAdminRun,
} from '../lib/api';
import { toZonedInputValue, zonedInputToIso } from '../lib/format';
import { displayTimeZone, timeZoneForPoint } from '../lib/timezone';
import type {
  AdminRun,
  AdminRunUpdate,
  AdminUser,
  FieldErrors,
  GeoPoint,
  Visibility,
} from '../types';
import { LocationPicker } from './LocationPicker';

interface AdminRunEditorProps {
  run: AdminRun;
  users: AdminUser[];
  onClose: () => void;
  onSaved: (run: AdminRun) => void | Promise<void>;
  onRunUpdated: (run: AdminRun) => void;
}

export function AdminRunEditor({ run, users, onClose, onSaved, onRunUpdated }: AdminRunEditorProps) {
  const [currentRun, setCurrentRun] = useState(run);
  const [title, setTitle] = useState(run.title);
  const [startsAt, setStartsAt] = useState(() =>
    toZonedInputValue(new Date(run.startsAt), run.timeZone),
  );
  const [details, setDetails] = useState(run.details);
  const [pace, setPace] = useState(run.pace);
  const [distanceKm, setDistanceKm] = useState(run.distanceKm == null ? '' : String(run.distanceKm));
  const [durationMin, setDurationMin] = useState(run.durationMin == null ? '' : String(run.durationMin));
  const [locationName, setLocationName] = useState(run.location.name);
  const [locationAddress, setLocationAddress] = useState(run.location.address ?? '');
  const [point, setPoint] = useState<GeoPoint>({ lat: run.location.lat, lng: run.location.lng });
  const [visibility, setVisibility] = useState<Visibility>(run.visibility);
  const [joinCode, setJoinCode] = useState(run.joinCode ?? '');
  const [regenerate, setRegenerate] = useState(false);
  const [ownerId, setOwnerId] = useState(run.ownerId ?? '');
  const [hostName, setHostName] = useState(run.hostName);
  const [addUserId, setAddUserId] = useState('');
  const [errors, setErrors] = useState<FieldErrors>({});
  const [generalError, setGeneralError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [participantBusy, setParticipantBusy] = useState(false);
  const [participantError, setParticipantError] = useState<string | null>(null);
  const [participantNotice, setParticipantNotice] = useState<string | null>(null);

  const availableUsers = users.filter(
    (account) => !currentRun.participants.some((participant) => participant.userId === account.id),
  );
  const ownerAccount = ownerId ? users.find((account) => account.id === ownerId) : null;
  const effectiveTimeZone = timeZoneForPoint(point.lat, point.lng);
  const realOwnerIsHost = (participant: (typeof currentRun.participants)[number]) =>
    Boolean(participant.userId) && currentRun.ownerId === participant.userId;

  function clearError(...keys: string[]) {
    setErrors((current) => {
      if (!keys.some((key) => key in current)) return current;
      const next = { ...current };
      for (const key of keys) delete next[key];
      return next;
    });
    if (generalError) setGeneralError(null);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const startsAtIso = zonedInputToIso(startsAt, effectiveTimeZone);
    if (!startsAtIso) {
      setErrors({ startsAt: 'กรุณาเลือกวันและเวลา' });
      setGeneralError('กรุณาตรวจสอบข้อมูลกิจกรรมอีกครั้ง');
      return;
    }
    const payload: AdminRunUpdate = {
      title: title.trim(),
      startsAt: startsAtIso,
      details: details.trim(),
      pace: pace.trim(),
      distanceKm: distanceKm.trim() === '' ? null : Number(distanceKm),
      durationMin: durationMin.trim() === '' ? null : Number(durationMin),
      locationName: locationName.trim(),
      locationAddress: locationAddress.trim(),
      lat: point.lat,
      lng: point.lng,
      visibility,
    };
    if (visibility === 'private') {
      if (regenerate) payload.regenerateJoinCode = true;
      else if (joinCode.trim() !== '') payload.joinCode = joinCode.trim();
    }
    if (ownerId) {
      payload.ownerId = ownerId;
    } else {
      payload.ownerId = null;
      payload.hostName = hostName.trim();
    }

    setSubmitting(true);
    setErrors({});
    setGeneralError(null);
    try {
      const updated = await updateAdminRun(run.id, payload);
      await onSaved(updated);
    } catch (error) {
      if (error instanceof ApiError) {
        if (Object.keys(error.fields).length) setErrors(error.fields);
        setGeneralError(error.message);
      } else {
        setGeneralError('บันทึกกิจกรรมไม่สำเร็จ กรุณาลองใหม่อีกครั้ง');
      }
    } finally {
      setSubmitting(false);
    }
  }

  async function handleAddParticipant() {
    if (!addUserId) return;
    setParticipantBusy(true);
    setParticipantError(null);
    setParticipantNotice(null);
    try {
      const updated = await addAdminParticipant(run.id, addUserId);
      setCurrentRun(updated);
      setAddUserId('');
      setParticipantNotice('เพิ่มผู้เข้าร่วมกิจกรรมแล้ว');
      onRunUpdated(updated);
    } catch (error) {
      setParticipantError(error instanceof Error ? error.message : 'เพิ่มผู้เข้าร่วมไม่สำเร็จ');
    } finally {
      setParticipantBusy(false);
    }
  }

  async function handleRemoveParticipant(participantKey: string) {
    setParticipantBusy(true);
    setParticipantError(null);
    setParticipantNotice(null);
    try {
      const updated = await removeAdminParticipant(run.id, participantKey);
      setCurrentRun(updated);
      setParticipantNotice('ลบผู้เข้าร่วมออกจากกิจกรรมแล้ว');
      onRunUpdated(updated);
    } catch (error) {
      setParticipantError(error instanceof Error ? error.message : 'ลบผู้เข้าร่วมไม่สำเร็จ');
    } finally {
      setParticipantBusy(false);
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
      <div className="admin-modal__panel admin-modal__panel--wide" role="dialog" aria-modal="true" aria-labelledby="admin-run-editor-title">
        <div className="admin-modal__head">
          <div>
            <span className="eyebrow eyebrow--small">ADMIN · RUN INVITATION</span>
            <h2 id="admin-run-editor-title">แก้ไขกิจกรรมชวนวิ่ง</h2>
            <p>{run.id}</p>
          </div>
          <button
            type="button"
            className="admin-modal__close"
            onClick={onClose}
            aria-label="ปิดหน้าต่างแก้ไขกิจกรรม"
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
              <h2>ข้อมูลกิจกรรม</h2>
            </div>
            <div className="form-fields">
              <div className={`field${errors.title ? ' has-error' : ''}`}>
                <label className="field-label" htmlFor="admin-run-title">ชื่อกิจกรรม</label>
                <input
                  id="admin-run-title"
                  className="field-input"
                  type="text"
                  value={title}
                  onChange={(event) => {
                    setTitle(event.target.value);
                    clearError('title');
                  }}
                  maxLength={80}
                  aria-invalid={Boolean(errors.title)}
                />
                {errors.title && (
                  <p className="field-error"><CircleAlert size={13} aria-hidden="true" />{errors.title}</p>
                )}
              </div>

              <div className="form-row">
                <div className={`field${errors.startsAt ? ' has-error' : ''}`}>
                  <label className="field-label" htmlFor="admin-run-starts-at">วันและเวลา</label>
                  <input
                    id="admin-run-starts-at"
                    className="field-input"
                    type="datetime-local"
                    value={startsAt}
                    onChange={(event) => {
                      setStartsAt(event.target.value);
                      clearError('startsAt');
                    }}
                    aria-invalid={Boolean(errors.startsAt)}
                  />
                  {errors.startsAt ? (
                    <p className="field-error"><CircleAlert size={13} aria-hidden="true" />{errors.startsAt}</p>
                  ) : (
                    <p className="field-hint">
                      เวลาของสถานที่: <strong>{displayTimeZone(effectiveTimeZone)}</strong> — แก้เป็นวันในอดีตได้
                    </p>
                  )}
                </div>
                <div className={`field${errors.pace ? ' has-error' : ''}`}>
                  <label className="field-label" htmlFor="admin-run-pace">ความเร็วที่ใช้</label>
                  <input
                    id="admin-run-pace"
                    className="field-input"
                    type="text"
                    value={pace}
                    onChange={(event) => {
                      setPace(event.target.value);
                      clearError('pace');
                    }}
                    maxLength={40}
                    aria-invalid={Boolean(errors.pace)}
                  />
                  {errors.pace && (
                    <p className="field-error"><CircleAlert size={13} aria-hidden="true" />{errors.pace}</p>
                  )}
                </div>
              </div>

              <div className={`field${errors.details ? ' has-error' : ''}`}>
                <label className="field-label" htmlFor="admin-run-details">รายละเอียดการวิ่ง</label>
                <textarea
                  id="admin-run-details"
                  className="field-textarea"
                  value={details}
                  onChange={(event) => {
                    setDetails(event.target.value);
                    clearError('details');
                  }}
                  rows={4}
                  maxLength={1200}
                  aria-invalid={Boolean(errors.details)}
                />
                {errors.details && (
                  <p className="field-error"><CircleAlert size={13} aria-hidden="true" />{errors.details}</p>
                )}
              </div>

              <div className="form-row">
                <div className={`field${errors.distanceKm ? ' has-error' : ''}`}>
                  <label className="field-label" htmlFor="admin-run-distance">ระยะทาง (กม.)</label>
                  <input
                    id="admin-run-distance"
                    className="field-input"
                    type="number"
                    step="0.1"
                    min="0.1"
                    max="500"
                    value={distanceKm}
                    onChange={(event) => {
                      setDistanceKm(event.target.value);
                      clearError('distanceKm', 'durationMin');
                    }}
                    placeholder="เว้นว่างได้"
                    aria-invalid={Boolean(errors.distanceKm)}
                  />
                  {errors.distanceKm && (
                    <p className="field-error"><CircleAlert size={13} aria-hidden="true" />{errors.distanceKm}</p>
                  )}
                </div>
                <div className={`field${errors.durationMin ? ' has-error' : ''}`}>
                  <label className="field-label" htmlFor="admin-run-duration">ระยะเวลา (นาที)</label>
                  <input
                    id="admin-run-duration"
                    className="field-input"
                    type="number"
                    step="1"
                    min="5"
                    max="1440"
                    value={durationMin}
                    onChange={(event) => {
                      setDurationMin(event.target.value);
                      clearError('durationMin', 'distanceKm');
                    }}
                    placeholder="เว้นว่างได้"
                    aria-invalid={Boolean(errors.durationMin)}
                  />
                  {errors.durationMin && (
                    <p className="field-error"><CircleAlert size={13} aria-hidden="true" />{errors.durationMin}</p>
                  )}
                </div>
              </div>
              <p className="field-hint">ต้องมีระยะทางหรือระยะเวลาอย่างน้อยหนึ่งอย่าง</p>
            </div>
          </section>

          <section className="form-card">
            <div className="form-card__head">
              <span className="form-card__step">02</span>
              <h2>การเข้าร่วมและเจ้าของกิจกรรม</h2>
            </div>

            <fieldset className="visibility-fieldset">
              <legend className="field-label">ใครเข้าร่วมได้บ้าง?</legend>
              <div className="visibility-options visibility-options--inline">
                <label className={`visibility-option${visibility === 'public' ? ' is-active' : ''}`}>
                  <input
                    type="radio"
                    name="admin-run-visibility"
                    value="public"
                    checked={visibility === 'public'}
                    onChange={() => {
                      setVisibility('public');
                      clearError('visibility', 'joinCode');
                    }}
                  />
                  <span className="visibility-option__icon" aria-hidden="true"><Users size={18} /></span>
                  <span className="visibility-option__copy">
                    <strong>สาธารณะ</strong>
                    <small>ไม่ต้องใช้รหัส</small>
                  </span>
                  <span className="visibility-option__radio" aria-hidden="true" />
                </label>
                <label className={`visibility-option${visibility === 'private' ? ' is-active' : ''}`}>
                  <input
                    type="radio"
                    name="admin-run-visibility"
                    value="private"
                    checked={visibility === 'private'}
                    onChange={() => {
                      setVisibility('private');
                      clearError('visibility', 'joinCode');
                    }}
                  />
                  <span className="visibility-option__icon" aria-hidden="true"><RefreshCw size={18} /></span>
                  <span className="visibility-option__copy">
                    <strong>ส่วนตัว</strong>
                    <small>ต้องใช้รหัสเข้าร่วม</small>
                  </span>
                  <span className="visibility-option__radio" aria-hidden="true" />
                </label>
              </div>
            </fieldset>

            {visibility === 'private' && (
              <div className={`field admin-run-code-field${errors.joinCode ? ' has-error' : ''}`}>
                <div className="field-label-row">
                  <label className="field-label" htmlFor="admin-run-join-code">รหัสเข้าร่วม</label>
                  <span className="field-optional">4–12 ตัวอักษร/ตัวเลข</span>
                </div>
                <div className="admin-run-code-row">
                  <input
                    id="admin-run-join-code"
                    className="field-input code-input"
                    type="text"
                    value={regenerate ? '' : joinCode}
                    onChange={(event) => {
                      setJoinCode(event.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12));
                      setRegenerate(false);
                      clearError('joinCode');
                    }}
                    placeholder={regenerate ? 'จะสร้างรหัสใหม่เมื่อบันทึก' : 'เว้นว่างเพื่อสร้างรหัสใหม่'}
                    maxLength={12}
                    autoComplete="off"
                    spellCheck={false}
                    aria-invalid={Boolean(errors.joinCode)}
                  />
                  <button
                    type="button"
                    className="button button--outline button--small"
                    onClick={() => {
                      setRegenerate(true);
                      setJoinCode('');
                      clearError('joinCode');
                    }}
                  >
                    <RefreshCw size={14} aria-hidden="true" />
                    สุ่มรหัสใหม่
                  </button>
                </div>
                {errors.joinCode ? (
                  <p className="field-error"><CircleAlert size={13} aria-hidden="true" />{errors.joinCode}</p>
                ) : (
                  <p className="field-hint">
                    {regenerate
                      ? 'ระบบจะสุ่มรหัสใหม่ให้เมื่อกดบันทึก'
                      : 'แก้ไขรหัสเดิมได้ หรือกด “สุ่มรหัสใหม่” เพื่อสร้างรหัสใหม่'}
                  </p>
                )}
              </div>
            )}

            <div className="form-row admin-run-owner-row">
              <div className={`field${errors.ownerId ? ' has-error' : ''}`}>
                <label className="field-label" htmlFor="admin-run-owner">เจ้าของกิจกรรม</label>
                <select
                  id="admin-run-owner"
                  className="field-input"
                  value={ownerId}
                  onChange={(event) => {
                    setOwnerId(event.target.value);
                    clearError('ownerId', 'hostName');
                  }}
                >
                  {run.ownerId === null && <option value="">ไม่มีเจ้าของ (กิจกรรมตัวอย่าง)</option>}
                  {users.map((account) => (
                    <option value={account.id} key={account.id}>
                      {account.username} {account.role === 'admin' ? '(admin)' : ''}
                    </option>
                  ))}
                </select>
                {errors.ownerId ? (
                  <p className="field-error"><CircleAlert size={13} aria-hidden="true" />{errors.ownerId}</p>
                ) : (
                  <p className="field-hint">
                    {ownerId
                      ? 'โอนเจ้าของแล้วชื่อผู้ชวนจะใช้ username ของเจ้าของใหม่ และเพิ่มเป็นผู้เข้าร่วมหลัก'
                      : 'กิจกรรมตัวอย่างที่ไม่มีบัญชีเจ้าของ'}
                  </p>
                )}
              </div>
              <div className={`field${errors.hostName ? ' has-error' : ''}`}>
                <label className="field-label" htmlFor="admin-run-host-name">ชื่อผู้ชวน</label>
                <input
                  id="admin-run-host-name"
                  className="field-input"
                  type="text"
                  value={ownerAccount ? ownerAccount.username : hostName}
                  onChange={(event) => {
                    setHostName(event.target.value);
                    clearError('hostName');
                  }}
                  disabled={Boolean(ownerId)}
                  maxLength={40}
                  aria-invalid={Boolean(errors.hostName)}
                />
                {errors.hostName ? (
                  <p className="field-error"><CircleAlert size={13} aria-hidden="true" />{errors.hostName}</p>
                ) : (
                  <p className="field-hint">
                    {ownerId ? 'ใช้ username ของเจ้าของอัตโนมัติ' : 'แก้ไขได้เฉพาะกิจกรรมที่ไม่มีเจ้าของ'}
                  </p>
                )}
              </div>
            </div>
          </section>

          <section className="form-card">
            <div className="form-card__head">
              <span className="form-card__step">03</span>
              <h2>สถานที่นัดพบ</h2>
            </div>
            <div className="form-fields">
              <div className={`field${errors.locationName ? ' has-error' : ''}`}>
                <label className="field-label" htmlFor="admin-run-location-name">ชื่อสถานที่</label>
                <input
                  id="admin-run-location-name"
                  className="field-input"
                  type="text"
                  value={locationName}
                  onChange={(event) => {
                    setLocationName(event.target.value);
                    clearError('locationName');
                  }}
                  maxLength={120}
                  aria-invalid={Boolean(errors.locationName)}
                />
                {errors.locationName && (
                  <p className="field-error"><CircleAlert size={13} aria-hidden="true" />{errors.locationName}</p>
                )}
              </div>
              <div className="field">
                <label className="field-label" htmlFor="admin-run-location-address">ที่อยู่หรือจุดสังเกต</label>
                <input
                  id="admin-run-location-address"
                  className="field-input"
                  type="text"
                  value={locationAddress}
                  onChange={(event) => {
                    setLocationAddress(event.target.value);
                    clearError('locationAddress');
                  }}
                  maxLength={200}
                />
              </div>
              <div className="field">
                <span className="field-label"><MapPin size={14} aria-hidden="true" />พิกัดจุดนัดพบ</span>
                <LocationPicker
                  value={point}
                  focus={null}
                  onChange={(nextPoint) => {
                    setPoint(nextPoint);
                    clearError('lat', 'lng');
                  }}
                />
                {(errors.lat || errors.lng) && (
                  <p className="field-error"><CircleAlert size={13} aria-hidden="true" />{errors.lat || errors.lng}</p>
                )}
                <p className="field-hint">คลิกบนแผนที่หรือลากหมุดเพื่อเปลี่ยนพิกัด</p>
              </div>
            </div>
          </section>

          <section className="form-card">
            <div className="form-card__head">
              <span className="form-card__step">04</span>
              <h2>ผู้เข้าร่วมกิจกรรม</h2>
              <span className="admin-count-pill">{currentRun.participants.length} คน</span>
            </div>
            <div className="admin-participants">
              {currentRun.participants.map((participant) => {
                const cannotRemove = participant.isHost && realOwnerIsHost(participant);
                return (
                  <div className="admin-participant-row" key={participant.key}>
                    <span className="admin-participant-row__avatar" aria-hidden="true">
                      {Array.from(participant.name)[0] ?? '?'}
                    </span>
                    <span className="admin-participant-row__copy">
                      <strong>{participant.name}</strong>
                      <small>{participant.userId ? 'บัญชีผู้ใช้' : 'ผู้ร่วมตัวอย่าง (เดโม)'}</small>
                    </span>
                    {participant.isHost && <span className="mini-tag mini-tag--dark">ผู้ชวน</span>}
                    <button
                      type="button"
                      className="button button--ghost button--small"
                      onClick={() => void handleRemoveParticipant(participant.key)}
                      disabled={participantBusy || cannotRemove || submitting}
                      title={cannotRemove ? 'ต้องโอนเจ้าของหรือลบกิจกรรมก่อน' : undefined}
                    >
                      ลบออก
                    </button>
                  </div>
                );
              })}
            </div>
            <div className="admin-add-participant">
              <label className="field-label" htmlFor="admin-run-add-user">
                <UserRound size={14} aria-hidden="true" />
                เพิ่มผู้ใช้ที่ลงทะเบียนแล้ว
              </label>
              <div className="admin-add-participant__row">
                <select
                  id="admin-run-add-user"
                  className="field-input"
                  value={addUserId}
                  onChange={(event) => setAddUserId(event.target.value)}
                  disabled={participantBusy || submitting}
                >
                  <option value="">เลือกผู้ใช้ที่จะเพิ่ม…</option>
                  {availableUsers.map((account) => (
                    <option value={account.id} key={account.id}>{account.username}</option>
                  ))}
                </select>
                <button
                  type="button"
                  className="button button--outline button--small"
                  onClick={() => void handleAddParticipant()}
                  disabled={!addUserId || participantBusy || submitting}
                >
                  {participantBusy ? (
                    <LoaderCircle className="spin" size={15} aria-hidden="true" />
                  ) : (
                    <Plus size={15} aria-hidden="true" />
                  )}
                  เพิ่มผู้เข้าร่วม
                </button>
              </div>
              {participantError && (
                <div className="inline-alert" role="alert">
                  <CircleAlert size={16} aria-hidden="true" />
                  <span>{participantError}</span>
                </div>
              )}
              {participantNotice && <p className="field-hint" role="status">{participantNotice}</p>}
            </div>
          </section>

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
              {submitting ? 'กำลังบันทึก…' : 'บันทึกการแก้ไขกิจกรรม'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
