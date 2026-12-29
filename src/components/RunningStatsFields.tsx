import { CircleAlert } from 'lucide-react';
import type { FieldErrors, PaceKey, RunningPaces } from '../types';

export interface ZoneFormValue {
  min: string;
  max: string;
}

export const PACE_FIELDS: { key: PaceKey; english: string; thai: string; placeholder: string }[] = [
  { key: 'easy', english: 'Easy Run', thai: 'วิ่งสบาย', placeholder: 'เช่น 6:30–7:00' },
  { key: 'long', english: 'Long Run', thai: 'วิ่งระยะยาว', placeholder: 'เช่น 6:45–7:30' },
  { key: 'tempo', english: 'Tempo Run', thai: 'วิ่งเทมโป', placeholder: 'เช่น 5:45–6:15' },
  { key: 'interval', english: 'Interval', thai: 'วิ่งเป็นช่วง', placeholder: 'เช่น 5:00–5:30' },
  { key: 'recovery', english: 'Recovery Run', thai: 'วิ่งฟื้นตัว', placeholder: 'เช่น 7:15–8:00' },
];

export const ZONE_INFO = [
  { level: 1, title: 'ฟื้นตัวเบา ๆ', hint: 'Very light' },
  { level: 2, title: 'เผาผลาญไขมัน', hint: 'Light' },
  { level: 3, title: 'แอโรบิก', hint: 'Moderate' },
  { level: 4, title: 'เทมโป', hint: 'Hard' },
  { level: 5, title: 'ความเข้มสูงสุด', hint: 'Maximum' },
];

interface RunningStatsFieldsProps {
  paces: RunningPaces;
  zones: ZoneFormValue[];
  details: string;
  errors: FieldErrors;
  idPrefix: string;
  stepStart?: number;
  onPaceChange: (key: PaceKey, value: string) => void;
  onZoneChange: (index: number, side: 'min' | 'max', value: string) => void;
  onDetailsChange: (value: string) => void;
}

/**
 * The three reusable running-stat cards used by both the member profile page
 * and the admin user editor. Input ids are derived from idPrefix so the two
 * screens can coexist without duplicate DOM ids.
 */
export function RunningStatsFields({
  paces,
  zones,
  details,
  errors,
  idPrefix,
  stepStart = 2,
  onPaceChange,
  onZoneChange,
  onDetailsChange,
}: RunningStatsFieldsProps) {
  const stepNumber = (index: number) => String(stepStart + index).padStart(2, '0');
  const pacesId = `${idPrefix}-paces-heading`;
  const zonesId = `${idPrefix}-zones-heading`;
  const detailsId = `${idPrefix}-details-heading`;

  return (
    <>
      <section className="form-card" aria-labelledby={pacesId}>
        <div className="form-card__head">
          <span className="form-card__step">{stepNumber(0)}</span>
          <h2 id={pacesId}>ความเร็วแต่ละรูปแบบการวิ่ง</h2>
        </div>
        <p className="profile-section-desc">
          กรอกเป็นนาทีต่อกิโลเมตร เช่น <strong>6:30–7:00</strong> หรือ <strong>6:30</strong> — เว้นว่างได้หากยังไม่กำหนด
        </p>
        <div className="profile-pace-grid">
          {PACE_FIELDS.map((field) => {
            const errorKey = `pace${field.key.charAt(0).toUpperCase()}${field.key.slice(1)}`;
            const error = errors[errorKey];
            const id = `${idPrefix}-pace-${field.key}`;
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
                    value={paces[field.key]}
                    onChange={(event) => onPaceChange(field.key, event.target.value)}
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

      <section className="form-card" aria-labelledby={zonesId}>
        <div className="form-card__head">
          <span className="form-card__step">{stepNumber(1)}</span>
          <h2 id={zonesId}>โซนหัวใจ 1–5</h2>
        </div>
        <p className="profile-section-desc">
          ระบุช่วงอัตราการเต้นของหัวใจ (bpm) ของแต่ละโซน — กรอกทั้งช่วงต่ำสุดและสูงสุด หรือเว้นว่างทั้งคู่
        </p>
        <div className="zone-editor">
          {ZONE_INFO.map((zone, index) => {
            const prefix = `zone${index + 1}`;
            const error = errors[`${prefix}Min`] || errors[`${prefix}Max`];
            const minId = `${idPrefix}-zone-${index + 1}-min`;
            const maxId = `${idPrefix}-zone-${index + 1}-max`;
            const errorId = `${idPrefix}-zone-${index + 1}-error`;
            const values = zones[index] ?? { min: '', max: '' };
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
                      onZoneChange(index, 'min', event.target.value.replace(/[^\d]/g, '').slice(0, 3))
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
                      onZoneChange(index, 'max', event.target.value.replace(/[^\d]/g, '').slice(0, 3))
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

      <section className="form-card" aria-labelledby={detailsId}>
        <div className="form-card__head">
          <span className="form-card__step">{stepNumber(2)}</span>
          <h2 id={detailsId}>รายละเอียดเกี่ยวกับการวิ่ง</h2>
        </div>
        <div className={`field${errors.details ? ' has-error' : ''}`}>
          <div className="field-label-row">
            <label className="field-label" htmlFor={`${idPrefix}-details`}>
              ประสบการณ์ เป้าหมาย และสิ่งที่ควรรู้
            </label>
            <span className="field-counter">{details.length.toLocaleString('th-TH')} / 1,000</span>
          </div>
          <textarea
            id={`${idPrefix}-details`}
            className="field-textarea"
            value={details}
            onChange={(event) => onDetailsChange(event.target.value)}
            placeholder="เช่น วิ่งมาแล้ว 2 ปี เป้าหมายคือ 10K ใน 60 นาที ถนัดวิ่งเช้าหรือเย็น จุดที่ต้องระวัง..."
            rows={5}
            maxLength={1000}
            aria-invalid={Boolean(errors.details)}
            aria-describedby={errors.details ? `${idPrefix}-details-error` : undefined}
          />
          {errors.details && (
            <p className="field-error" id={`${idPrefix}-details-error`}>
              <CircleAlert size={13} aria-hidden="true" />
              {errors.details}
            </p>
          )}
        </div>
      </section>
    </>
  );
}
