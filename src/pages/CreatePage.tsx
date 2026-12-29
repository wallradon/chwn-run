import { useEffect, useState, type FormEvent, type KeyboardEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowUpRight,
  CircleAlert,
  Info,
  LoaderCircle,
  LocateFixed,
  LockKeyhole,
  MapPin,
  Search,
  UserRound,
  Users,
} from 'lucide-react';
import { TopBar } from '../components/TopBar';
import { LocationPicker } from '../components/LocationPicker';
import { useSession } from '../context/SessionContext';
import { ApiError, createPost, getPost, updatePost } from '../lib/api';
import {
  defaultRunStartValue,
  getInitials,
  toZonedInputValue,
  zonedInputToIso,
} from '../lib/format';
import { paceFromDurationAndDistance } from '../lib/pace';
import { usePageSeo } from '../lib/seo';
import { displayTimeZone, timeZoneForPoint } from '../lib/timezone';
import type {
  CreatePostInput,
  FieldErrors,
  GeoFocus,
  GeoPoint,
  RunPost,
  Visibility,
} from '../types';

interface FormState {
  title: string;
  startsAt: string;
  details: string;
  pace: string;
  distanceKm: string;
  durationMin: string;
  locationName: string;
  locationAddress: string;
  visibility: Visibility;
}

interface GeoResult {
  id: string;
  name: string;
  displayName: string;
  lat: number;
  lng: number;
}

interface NominatimItem {
  place_id?: number;
  name?: string;
  display_name?: string;
  lat?: string;
  lon?: string;
}

const FIELD_IDS: Record<string, string> = {
  title: 'run-title',
  startsAt: 'run-starts-at',
  details: 'run-details',
  pace: 'run-pace',
  distanceKm: 'run-distance',
  durationMin: 'run-duration',
  locationName: 'run-location-name',
  locationAddress: 'run-location-address',
  lat: 'location-picker',
  lng: 'location-picker',
  visibility: 'visibility-public',
};

function round6(value: number): number {
  return Math.round(value * 1_000_000) / 1_000_000;
}

function focusFirstError(errors: FieldErrors) {
  const firstKey = Object.keys(errors)[0];
  if (!firstKey) return;
  const id = FIELD_IDS[firstKey];
  if (!id) return;
  window.requestAnimationFrame(() => {
    const element = document.getElementById(id);
    if (!element) return;
    element.scrollIntoView({ block: 'center', behavior: 'smooth' });
    element.focus({ preventScroll: true });
  });
}

export function CreatePage({ editPostId }: { editPostId?: string } = {}) {
  const navigate = useNavigate();
  const location = useLocation();
  const { user, loading: sessionLoading } = useSession();
  const isEdit = Boolean(editPostId);
  const [originalPost, setOriginalPost] = useState<RunPost | null>(null);
  const [editLoading, setEditLoading] = useState(Boolean(editPostId));
  const [editLoadError, setEditLoadError] = useState<string | null>(null);
  const [form, setForm] = useState<FormState>(() => ({
    title: '',
    startsAt: defaultRunStartValue(),
    details: '',
    pace: '',
    distanceKm: '',
    durationMin: '',
    locationName: '',
    locationAddress: '',
    visibility: 'public',
  }));
  const [point, setPoint] = useState<GeoPoint | null>(null);
  const [geoFocus, setGeoFocus] = useState<GeoFocus | null>(null);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [geoQuery, setGeoQuery] = useState('');
  const [geoResults, setGeoResults] = useState<GeoResult[]>([]);
  const [geoLoading, setGeoLoading] = useState(false);
  const [geoMessage, setGeoMessage] = useState<string | null>(null);
  const [locating, setLocating] = useState(false);
  const [locationMessage, setLocationMessage] = useState<string | null>(null);
  usePageSeo({
    title: isEdit ? 'แก้ไขกิจกรรมวิ่ง | ชวนวิ่ง' : 'สร้างกิจกรรมชวนวิ่ง | ชวนวิ่ง',
    description: isEdit
      ? 'แก้ไขรายละเอียดกิจกรรมวิ่ง วันเวลา จุดนัดพบ และจังหวะการวิ่งในชวนวิ่ง'
      : 'สร้างกิจกรรมชวนวิ่งฟรี เลือกวันเวลา สถานที่นัดพบ และจังหวะการวิ่ง แล้วชวนเพื่อนออกวิ่งด้วยกัน',
    path: isEdit && editPostId ? `/posts/${encodeURIComponent(editPostId)}/edit` : '/create',
    noindex: true,
  });

  useEffect(() => {
    if (!sessionLoading && !user) {
      navigate(`/login?next=${encodeURIComponent(location.pathname)}`, { replace: true });
    }
  }, [sessionLoading, user, navigate, location.pathname]);

  useEffect(() => {
    if (!isEdit || !editPostId || sessionLoading || !user) return;
    let cancelled = false;
    setEditLoading(true);
    setEditLoadError(null);
    getPost(editPostId)
      .then((post) => {
        if (cancelled) return;
        if (!post.isOwner) {
          setEditLoadError('เฉพาะเจ้าของกิจกรรมนี้เท่านั้นที่แก้ไขได้');
          setEditLoading(false);
          return;
        }
        setOriginalPost(post);
        setForm({
          title: post.title,
          startsAt: toZonedInputValue(new Date(post.startsAt), post.timeZone),
          details: post.details,
          pace: post.pace,
          distanceKm: post.distanceKm === null ? '' : String(post.distanceKm),
          durationMin: post.durationMin === null ? '' : String(post.durationMin),
          locationName: post.location.name,
          locationAddress: post.location.address,
          visibility: post.visibility,
        });
        setPoint({ lat: post.location.lat, lng: post.location.lng });
        setGeoQuery(post.location.name);
        setGeoFocus({ lat: post.location.lat, lng: post.location.lng, nonce: Date.now() });
        setEditLoading(false);
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        setEditLoadError(error instanceof Error ? error.message : 'โหลดข้อมูลกิจกรรมไม่สำเร็จ');
        setEditLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [isEdit, editPostId, sessionLoading, user]);

  function clearErrors(...keys: string[]) {
    setErrors((current) => {
      if (!keys.some((key) => key in current)) return current;
      const next = { ...current };
      for (const key of keys) delete next[key];
      return next;
    });
    if (formError) setFormError(null);
  }

  function updateField<K extends keyof FormState>(key: K, value: FormState[K], errorKeys?: string[]) {
    setForm((current) => ({ ...current, [key]: value }));
    clearErrors(...(errorKeys ?? [String(key)]));
  }

  function handlePointChange(nextPoint: GeoPoint) {
    setPoint(nextPoint);
    clearErrors('lat', 'lng');
    setLocationMessage(null);
  }

  function handleGeoQueryChange(value: string) {
    setGeoQuery(value);
    setGeoResults([]);
    setGeoMessage(null);
  }

  async function searchPlaces() {
    const query = geoQuery.trim();
    if (query.length < 2) {
      setGeoMessage('พิมพ์ชื่อสถานที่อย่างน้อย 2 ตัวอักษร');
      setGeoResults([]);
      return;
    }
    setGeoLoading(true);
    setGeoMessage(null);
    setGeoResults([]);
    try {
      const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&addressdetails=1&limit=5&accept-language=th&q=${encodeURIComponent(query)}`;
      const response = await fetch(url, { headers: { Accept: 'application/json' } });
      if (!response.ok) throw new Error(`Place search failed with ${response.status}`);
      const raw = (await response.json()) as unknown;
      if (!Array.isArray(raw)) throw new Error('Unexpected place search response');
      const results: GeoResult[] = raw.flatMap((entry, index) => {
        if (!entry || typeof entry !== 'object') return [];
        const item = entry as NominatimItem;
        const lat = Number(item.lat);
        const lng = Number(item.lon);
        const displayName = typeof item.display_name === 'string' ? item.display_name.trim() : '';
        if (!Number.isFinite(lat) || !Number.isFinite(lng) || !displayName) return [];
        const shortName = (typeof item.name === 'string' && item.name.trim()) || displayName.split(',')[0].trim();
        return [
          {
            id: String(item.place_id ?? `${lat}-${lng}-${index}`),
            name: shortName.slice(0, 120),
            displayName: displayName.slice(0, 200),
            lat: round6(lat),
            lng: round6(lng),
          },
        ];
      });
      setGeoResults(results);
      if (results.length === 0) {
        setGeoMessage('ไม่พบสถานที่นี้ ลองใช้คำค้นอื่น หรือคลิกบนแผนที่เพื่อปักหมุดเอง');
      }
    } catch {
      setGeoMessage('ค้นหาสถานที่ไม่ได้ในขณะนี้ — คลิกบนแผนที่เพื่อปักหมุดเองได้เลย');
    } finally {
      setGeoLoading(false);
    }
  }

  function handleGeoKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Enter') {
      event.preventDefault();
      void searchPlaces();
    }
  }

  function chooseGeoResult(result: GeoResult) {
    const nextPoint = { lat: result.lat, lng: result.lng };
    setPoint(nextPoint);
    setGeoFocus({ ...nextPoint, nonce: Date.now() });
    setForm((current) => ({
      ...current,
      locationName: result.name,
      locationAddress: result.displayName,
    }));
    setGeoResults([]);
    setGeoMessage(null);
    setGeoQuery(result.name);
    setLocationMessage(null);
    clearErrors('lat', 'lng', 'locationName', 'locationAddress');
  }

  function useCurrentLocation() {
    if (!('geolocation' in navigator)) {
      setLocationMessage('เบราว์เซอร์นี้ไม่รองรับการระบุตำแหน่ง กรุณาคลิกบนแผนที่');
      return;
    }
    setLocating(true);
    setLocationMessage(null);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const nextPoint = {
          lat: round6(position.coords.latitude),
          lng: round6(position.coords.longitude),
        };
        setPoint(nextPoint);
        setGeoFocus({ ...nextPoint, nonce: Date.now() });
        setForm((current) => ({
          ...current,
          locationName: current.locationName.trim() || 'ตำแหน่งปัจจุบันของฉัน',
        }));
        clearErrors('lat', 'lng', 'locationName');
        setLocating(false);
        setLocationMessage('ปักหมุดที่ตำแหน่งปัจจุบันแล้ว — คลิกแผนที่หรือลากหมุดเพื่อปรับตำแหน่งได้');
      },
      (error) => {
        setLocating(false);
        setLocationMessage(
          error.code === 1
            ? 'ยังไม่ได้อนุญาตให้ใช้ตำแหน่ง — คลิกบนแผนที่เพื่อปักหมุดได้เลย'
            : 'ไม่สามารถเข้าถึงตำแหน่งได้ กรุณาคลิกบนแผนที่เพื่อปักหมุด',
        );
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 },
    );
  }

  const effectiveTimeZone = timeZoneForPoint(point?.lat ?? null, point?.lng ?? null);
  const previewDistance =
    form.distanceKm.trim() === '' ? null : Number(form.distanceKm);
  const previewDuration =
    form.durationMin.trim() === '' ? null : Number(form.durationMin);
  const autoPacePreview =
    form.pace.trim() === '' &&
    previewDistance !== null &&
    Number.isFinite(previewDistance) &&
    previewDistance >= 0.1 &&
    previewDistance <= 500 &&
    previewDuration !== null &&
    Number.isInteger(previewDuration) &&
    previewDuration >= 5 &&
    previewDuration <= 1440
      ? paceFromDurationAndDistance(previewDuration, previewDistance)
      : null;

  function validate(): { errors: FieldErrors; payload: CreatePostInput | null } {
    const nextErrors: FieldErrors = {};
    const title = form.title.trim();
    const details = form.details.trim();
    const pace = form.pace.trim();
    const locationName = form.locationName.trim();
    const locationAddress = form.locationAddress.trim();
    if (title.length < 3 || title.length > 80) {
      nextErrors.title = 'ชื่อกิจกรรมต้องมีความยาว 3–80 ตัวอักษร';
    }
    if (details.length < 10 || details.length > 1200) {
      nextErrors.details = 'รายละเอียดต้องมีความยาว 10–1,200 ตัวอักษร';
    }
    if (pace.length > 40) {
      nextErrors.pace = 'ความเร็วต้องไม่เกิน 40 ตัวอักษร';
    }

    const startsAtIso = zonedInputToIso(form.startsAt, effectiveTimeZone);
    if (!startsAtIso) {
      nextErrors.startsAt = 'กรุณาเลือกวันและเวลาที่จะวิ่ง';
    } else if (Date.parse(startsAtIso) <= Date.now() + 60_000) {
      nextErrors.startsAt = 'เวลากิจกรรมต้องอยู่หลังเวลาปัจจุบัน';
    }

    let distanceKm: number | null = null;
    if (form.distanceKm.trim() !== '') {
      const value = Number(form.distanceKm);
      if (!Number.isFinite(value) || value < 0.1 || value > 500) {
        nextErrors.distanceKm = 'ระยะทางต้องอยู่ระหว่าง 0.1–500 กม.';
      } else {
        distanceKm = Math.round(value * 10) / 10;
      }
    }

    let durationMin: number | null = null;
    if (form.durationMin.trim() !== '') {
      const value = Number(form.durationMin);
      if (!Number.isFinite(value) || !Number.isInteger(value) || value < 5 || value > 1440) {
        nextErrors.durationMin = 'ระยะเวลาต้องเป็นจำนวนเต็ม 5–1,440 นาที';
      } else {
        durationMin = value;
      }
    }

    if (
      !nextErrors.distanceKm &&
      !nextErrors.durationMin &&
      distanceKm === null &&
      durationMin === null
    ) {
      nextErrors.distanceKm = 'กรุณาระบุระยะทางหรือระยะเวลาอย่างน้อยหนึ่งอย่าง';
    }

    if (!pace && !nextErrors.pace) {
      const autoPace = paceFromDurationAndDistance(durationMin, distanceKm);
      if (
        autoPace &&
        distanceKm !== null &&
        durationMin !== null &&
        !nextErrors.distanceKm &&
        !nextErrors.durationMin
      ) {
        // The server derives the same pace from these two values.
      } else {
        nextErrors.pace = 'กรุณาระบุความเร็วที่ใช้ หรือระบุทั้งระยะทางและระยะเวลาเพื่อคำนวณให้อัตโนมัติ';
      }
    }

    if (locationName.length < 2 || locationName.length > 120) {
      nextErrors.locationName = 'กรุณาระบุชื่อสถานที่นัดพบ (2–120 ตัวอักษร)';
    }
    if (locationAddress.length > 200) {
      nextErrors.locationAddress = 'รายละเอียดที่อยู่ต้องไม่เกิน 200 ตัวอักษร';
    }
    if (!point) {
      nextErrors.lat = 'กรุณาปักหมุดจุดนัดพบบนแผนที่';
    }

    if (Object.keys(nextErrors).length || !point || !startsAtIso) {
      return { errors: nextErrors, payload: null };
    }

    const payload: CreatePostInput = {
      title,
      startsAt: startsAtIso,
      details,
      pace,
      distanceKm,
      durationMin,
      locationName,
      locationAddress,
      lat: point.lat,
      lng: point.lng,
      visibility: form.visibility,
    };
    return { errors: {}, payload };
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const result = validate();
    if (!result.payload) {
      setErrors(result.errors);
      setFormError('กรุณาตรวจสอบช่องที่ทำเครื่องหมายไว้ แล้วลองอีกครั้ง');
      focusFirstError(result.errors);
      return;
    }

    setSubmitting(true);
    setErrors({});
    setFormError(null);
    try {
      const saved =
        isEdit && originalPost
          ? await updatePost(originalPost.id, result.payload)
          : await createPost(result.payload);
      navigate(`/posts/${encodeURIComponent(saved.id)}`, {
        replace: true,
        state: isEdit ? { justUpdated: true } : { justCreated: true },
      });
    } catch (error) {
      if (error instanceof ApiError) {
        if (Object.keys(error.fields).length) {
          setErrors(error.fields);
          focusFirstError(error.fields);
        }
        setFormError(error.message);
      } else {
        setFormError(
          isEdit ? 'บันทึกการแก้ไขกิจกรรมไม่สำเร็จ กรุณาลองใหม่อีกครั้ง' : 'เผยแพร่กิจกรรมไม่สำเร็จ กรุณาลองใหม่อีกครั้ง',
        );
      }
      setSubmitting(false);
    }
  }

  const coordinatesError = errors.lat || errors.lng;

  if (sessionLoading || !user) {
    return (
      <div className="create-page">
        <TopBar backToMap showCreate={false} />
        <div className="create-shell">
          <div className="register-loading create-auth-loading" role="status">
            <LoaderCircle className="spin" size={24} aria-hidden="true" />
            <span>
              {sessionLoading
                ? 'กำลังตรวจสอบเซสชัน…'
                : 'กำลังพาไปหน้าเข้าสู่ระบบก่อนชวนวิ่ง…'}
            </span>
          </div>
        </div>
      </div>
    );
  }

  if (isEdit && editLoading) {
    return (
      <div className="create-page">
        <TopBar backToMap showCreate={false} />
        <div className="create-shell">
          <div className="register-loading create-auth-loading" role="status">
            <LoaderCircle className="spin" size={24} aria-hidden="true" />
            <span>กำลังโหลดข้อมูลกิจกรรม…</span>
          </div>
        </div>
      </div>
    );
  }

  if (isEdit && editLoadError) {
    return (
      <div className="detail-page">
        <TopBar backToMap showCreate={false} />
        <main className="detail-error">
          <span className="detail-error__icon" aria-hidden="true">
            <CircleAlert size={28} />
          </span>
          <span className="eyebrow">CANNOT EDIT</span>
          <h1>แก้ไขกิจกรรมไม่ได้</h1>
          <p>{editLoadError}</p>
          <div className="detail-error__actions">
            <Link className="button button--dark" to={editPostId ? `/posts/${editPostId}` : '/'}>
              <ArrowLeft size={16} aria-hidden="true" />
              กลับไปดูกิจกรรม
            </Link>
          </div>
        </main>
      </div>
    );
  }

  return (
    <div className="create-page">
      <TopBar backToMap showCreate={false} />
      <div className="create-shell">
        <header className="create-head">
          <Link className="back-link" to={isEdit && editPostId ? `/posts/${editPostId}` : '/'}>
            <ArrowLeft size={16} aria-hidden="true" />
            {isEdit ? 'กลับไปดูกิจกรรม' : 'กลับไปดูกิจกรรมบนแผนที่'}
          </Link>
          <span className="eyebrow">
            <span className="eyebrow__rule" aria-hidden="true" />
            {isEdit ? 'EDIT RUN · แก้ไขกิจกรรมของคุณ' : 'CREATE A RUN · ใช้เวลาแค่ 2 นาที'}
          </span>
          <h1>{isEdit ? 'แก้ไขกิจกรรม' : 'ชวนเพื่อนออกวิ่ง'}</h1>
          <p>
            {isEdit
              ? 'ปรับรายละเอียด วันเวลา หรือจุดนัดพบ แล้วบันทึกให้เพื่อนเห็นข้อมูลล่าสุด'
              : 'บอกวัน เวลา และจุดเจอกัน ให้แผนที่พาเพื่อนมาหาเรา'}
          </p>
        </header>

        <form className="create-layout" onSubmit={handleSubmit} noValidate>
          <div className="create-main">
            <section className="form-card" aria-labelledby="create-basic-heading">
              <div className="form-card__head">
                <span className="form-card__step">01</span>
                <h2 id="create-basic-heading">กิจกรรมของคุณ</h2>
              </div>
              <div className="form-fields">
                <div className={`field${errors.title ? ' has-error' : ''}`}>
                  <label className="field-label" htmlFor="run-title">
                    ชื่อกิจกรรม
                  </label>
                  <input
                    id="run-title"
                    className="field-input"
                    type="text"
                    value={form.title}
                    onChange={(event) => updateField('title', event.target.value)}
                    placeholder="เช่น ชวนวิ่งอ่างแก้ว มช"
                    maxLength={80}
                    autoComplete="off"
                    aria-required="true"
                    aria-invalid={Boolean(errors.title)}
                    aria-describedby={errors.title ? 'run-title-error' : undefined}
                  />
                  {errors.title && (
                    <p className="field-error" id="run-title-error">
                      <CircleAlert size={13} aria-hidden="true" />
                      {errors.title}
                    </p>
                  )}
                </div>

                <div className={`field${errors.startsAt ? ' has-error' : ''}`}>
                  <label className="field-label" htmlFor="run-starts-at">
                    วันและเวลา
                  </label>
                  <input
                    id="run-starts-at"
                    className="field-input"
                    type="datetime-local"
                    value={form.startsAt}
                    onChange={(event) => updateField('startsAt', event.target.value)}
                    aria-required="true"
                    aria-invalid={Boolean(errors.startsAt)}
                    aria-describedby={errors.startsAt ? 'run-starts-at-error' : 'run-starts-at-hint'}
                  />
                  {errors.startsAt ? (
                    <p className="field-error" id="run-starts-at-error">
                      <CircleAlert size={13} aria-hidden="true" />
                      {errors.startsAt}
                    </p>
                  ) : (
                    <p className="field-hint" id="run-starts-at-hint">
                      เวลาของสถานที่ที่เลือก: <strong>{displayTimeZone(effectiveTimeZone)}</strong>
                      {!point && ' (ค่าเริ่มต้น — จะเปลี่ยนตามหมุดที่เลือก)'}
                    </p>
                  )}
                </div>

                <div className={`field${errors.details ? ' has-error' : ''}`}>
                  <div className="field-label-row">
                    <label className="field-label" htmlFor="run-details">
                      รายละเอียดการวิ่ง
                    </label>
                    <span className="field-counter" aria-hidden="true">
                      {form.details.length.toLocaleString('th-TH')} / 1,200
                    </span>
                  </div>
                  <textarea
                    id="run-details"
                    className="field-textarea"
                    value={form.details}
                    onChange={(event) => updateField('details', event.target.value)}
                    placeholder="บอกแนวเส้นทาง จุดรวมพล และบรรยากาศที่อยากให้เป็น เช่น วิ่งสบาย ๆ ไม่ทิ้งกัน"
                    rows={5}
                    maxLength={1200}
                    aria-required="true"
                    aria-invalid={Boolean(errors.details)}
                    aria-describedby={errors.details ? 'run-details-error' : undefined}
                  />
                  {errors.details && (
                    <p className="field-error" id="run-details-error">
                      <CircleAlert size={13} aria-hidden="true" />
                      {errors.details}
                    </p>
                  )}
                </div>
              </div>
            </section>

            <section className="form-card" aria-labelledby="create-run-heading">
              <div className="form-card__head">
                <span className="form-card__step">02</span>
                <h2 id="create-run-heading">รายละเอียดการวิ่ง</h2>
              </div>
              <div className="form-fields">
                <div className={`field${errors.pace ? ' has-error' : ''}`}>
                  <label className="field-label" htmlFor="run-pace">
                    ความเร็วที่ใช้
                  </label>
                  <input
                    id="run-pace"
                    className="field-input"
                    type="text"
                    value={form.pace}
                    onChange={(event) => updateField('pace', event.target.value)}
                    placeholder="เช่น 6:30–7:15 นาที/กม."
                    maxLength={40}
                    autoComplete="off"
                    aria-invalid={Boolean(errors.pace)}
                    aria-describedby={errors.pace ? 'run-pace-error' : 'run-pace-hint'}
                  />
                  {errors.pace ? (
                    <p className="field-error" id="run-pace-error">
                      <CircleAlert size={13} aria-hidden="true" />
                      {errors.pace}
                    </p>
                  ) : (
                    <p className="field-hint" id="run-pace-hint">
                      {autoPacePreview ? (
                        <>
                          ไม่กรอกความเร็วก็ได้ — ระบบจะคำนวณจากเวลาและระยะทางให้ ≈{' '}
                          <strong>{autoPacePreview}</strong> เมื่อบันทึก
                        </>
                      ) : (
                        'ระบุเป็นนาทีต่อกิโลเมตร หรือช่วงความเร็วที่กลุ่มวิ่งด้วยกัน — เว้นว่างได้ถ้ากรอกทั้งระยะเวลาและระยะทาง'
                      )}
                    </p>
                  )}
                </div>

                <div>
                  <div className="form-row">
                    <div className={`field${errors.distanceKm ? ' has-error' : ''}`}>
                      <label className="field-label" htmlFor="run-distance">
                        ระยะทาง
                      </label>
                      <div className="input-with-unit">
                        <input
                          id="run-distance"
                          className="field-input"
                          type="number"
                          inputMode="decimal"
                          min="0.1"
                          max="500"
                          step="0.1"
                          value={form.distanceKm}
                          onChange={(event) =>
                            updateField('distanceKm', event.target.value, ['distanceKm', 'durationMin'])
                          }
                          placeholder="เช่น 5"
                          aria-invalid={Boolean(errors.distanceKm)}
                          aria-describedby={errors.distanceKm ? 'run-distance-error' : 'run-measure-hint'}
                        />
                        <span className="input-unit" aria-hidden="true">
                          กม.
                        </span>
                      </div>
                      {errors.distanceKm && (
                        <p className="field-error" id="run-distance-error">
                          <CircleAlert size={13} aria-hidden="true" />
                          {errors.distanceKm}
                        </p>
                      )}
                    </div>

                    <div className={`field${errors.durationMin ? ' has-error' : ''}`}>
                      <label className="field-label" htmlFor="run-duration">
                        ระยะเวลา
                      </label>
                      <div className="input-with-unit">
                        <input
                          id="run-duration"
                          className="field-input"
                          type="number"
                          inputMode="numeric"
                          min="5"
                          max="1440"
                          step="1"
                          value={form.durationMin}
                          onChange={(event) =>
                            updateField('durationMin', event.target.value, ['distanceKm', 'durationMin'])
                          }
                          placeholder="เช่น 45"
                          aria-invalid={Boolean(errors.durationMin)}
                          aria-describedby={errors.durationMin ? 'run-duration-error' : 'run-measure-hint'}
                        />
                        <span className="input-unit" aria-hidden="true">
                          นาที
                        </span>
                      </div>
                      {errors.durationMin && (
                        <p className="field-error" id="run-duration-error">
                          <CircleAlert size={13} aria-hidden="true" />
                          {errors.durationMin}
                        </p>
                      )}
                    </div>
                  </div>
                  {!errors.distanceKm && !errors.durationMin && (
                    <p className="field-hint form-row__hint" id="run-measure-hint">
                      กรอกอย่างน้อยหนึ่งช่อง — ระยะทางหรือระยะเวลา
                    </p>
                  )}
                </div>
              </div>
            </section>

            <section className="form-card" aria-labelledby="create-place-heading">
              <div className="form-card__head">
                <span className="form-card__step">03</span>
                <h2 id="create-place-heading">จุดนัดพบ</h2>
              </div>
              <div className="form-fields">
                <div className={`field${errors.locationName ? ' has-error' : ''}`}>
                  <label className="field-label" htmlFor="run-location-name">
                    ชื่อสถานที่นัดพบ
                  </label>
                  <input
                    id="run-location-name"
                    className="field-input"
                    type="text"
                    value={form.locationName}
                    onChange={(event) => updateField('locationName', event.target.value)}
                    placeholder="เช่น ลานหน้าอ่างแก้ว มช"
                    maxLength={120}
                    autoComplete="off"
                    aria-required="true"
                    aria-invalid={Boolean(errors.locationName)}
                    aria-describedby={errors.locationName ? 'run-location-name-error' : undefined}
                  />
                  {errors.locationName && (
                    <p className="field-error" id="run-location-name-error">
                      <CircleAlert size={13} aria-hidden="true" />
                      {errors.locationName}
                    </p>
                  )}
                </div>

                <div className={`field${errors.locationAddress ? ' has-error' : ''}`}>
                  <div className="field-label-row">
                    <label className="field-label" htmlFor="run-location-address">
                      ที่อยู่หรือจุดสังเกต
                    </label>
                    <span className="field-optional">ไม่บังคับ</span>
                  </div>
                  <input
                    id="run-location-address"
                    className="field-input"
                    type="text"
                    value={form.locationAddress}
                    onChange={(event) => updateField('locationAddress', event.target.value)}
                    placeholder="เช่น หน้าโรงอาหารกลาง มช"
                    maxLength={200}
                    autoComplete="off"
                    aria-invalid={Boolean(errors.locationAddress)}
                    aria-describedby={errors.locationAddress ? 'run-location-address-error' : undefined}
                  />
                  {errors.locationAddress && (
                    <p className="field-error" id="run-location-address-error">
                      <CircleAlert size={13} aria-hidden="true" />
                      {errors.locationAddress}
                    </p>
                  )}
                </div>

                <div className="field">
                  <div className="field-label-row">
                    <label className="field-label" htmlFor="location-search">
                      ค้นหาสถานที่บนแผนที่
                    </label>
                    <span className="field-optional">ไม่บังคับ</span>
                  </div>
                  <div className="geo-search">
                    <div className="geo-search__box">
                      <Search size={17} aria-hidden="true" />
                      <input
                        id="location-search"
                        type="search"
                        value={geoQuery}
                        onChange={(event) => handleGeoQueryChange(event.target.value)}
                        onKeyDown={handleGeoKeyDown}
                        placeholder="ลองค้นหา «อ่างแก้ว มช» หรือ «ประตูท่าแพ»"
                        autoComplete="off"
                        aria-describedby="geo-search-hint"
                      />
                    </div>
                    <button
                      type="button"
                      className="button button--outline geo-search__button"
                      onClick={() => void searchPlaces()}
                      disabled={geoLoading}
                    >
                      {geoLoading ? (
                        <LoaderCircle className="spin" size={16} aria-hidden="true" />
                      ) : (
                        <Search size={16} aria-hidden="true" />
                      )}
                      {geoLoading ? 'กำลังค้นหา…' : 'ค้นหา'}
                    </button>

                    {geoResults.length > 0 && (
                      <ul className="geo-results" aria-label="ผลการค้นหาสถานที่">
                        {geoResults.map((result) => (
                          <li key={result.id}>
                            <button
                              type="button"
                              className="geo-result"
                              onClick={() => chooseGeoResult(result)}
                            >
                              <MapPin size={16} aria-hidden="true" />
                              <span>
                                <strong>{result.name}</strong>
                                <small>{result.displayName}</small>
                              </span>
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                  <p className="field-hint" id="geo-search-hint" aria-live="polite">
                    {geoMessage ?? 'เลือกผลลัพธ์เพื่อปักหมุดและกรอกชื่อสถานที่ให้อัตโนมัติ'}
                  </p>
                </div>

                <div className="picker">
                  <div className="picker-toolbar">
                    <div className="picker-toolbar__label">
                      <span className="picker-toolbar__icon" aria-hidden="true">
                        <MapPin size={18} />
                      </span>
                      <div>
                        <strong>ปักหมุดจุดนัดพบ</strong>
                        <span>คลิกบนแผนที่ หรือค้นหาสถานที่ด้านบน</span>
                      </div>
                    </div>
                    <button
                      type="button"
                      className="button button--outline button--small"
                      onClick={useCurrentLocation}
                      disabled={locating}
                    >
                      {locating ? (
                        <LoaderCircle className="spin" size={15} aria-hidden="true" />
                      ) : (
                        <LocateFixed size={15} aria-hidden="true" />
                      )}
                      {locating ? 'กำลังหาตำแหน่ง…' : 'ใช้ตำแหน่งปัจจุบัน'}
                    </button>
                  </div>
                  <div
                    id="location-picker"
                    tabIndex={-1}
                    className={`location-picker-wrap${coordinatesError ? ' has-error' : ''}`}
                  >
                    <LocationPicker value={point} focus={geoFocus} onChange={handlePointChange} />
                  </div>
                  {coordinatesError && (
                    <p className="field-error">
                      <CircleAlert size={13} aria-hidden="true" />
                      {coordinatesError}
                    </p>
                  )}
                  {locationMessage && (
                    <p className="field-hint" role="status">
                      {locationMessage}
                    </p>
                  )}
                </div>
              </div>
            </section>
          </div>

          <aside className="create-aside">
            <section className="form-card form-card--settings" aria-labelledby="create-settings-heading">
              <div className="form-card__head">
                <span className="form-card__step">04</span>
                <h2 id="create-settings-heading">การเข้าร่วม</h2>
              </div>

              <fieldset className="visibility-fieldset">
                <legend className="field-label">ใครเข้าร่วมได้บ้าง?</legend>
                <div className="visibility-options">
                  <label className={`visibility-option${form.visibility === 'public' ? ' is-active' : ''}`}>
                    <input
                      id="visibility-public"
                      type="radio"
                      name="visibility"
                      value="public"
                      checked={form.visibility === 'public'}
                      onChange={() => updateField('visibility', 'public', ['visibility'])}
                    />
                    <span className="visibility-option__icon" aria-hidden="true">
                      <Users size={18} />
                    </span>
                    <span className="visibility-option__copy">
                      <strong>สาธารณะ</strong>
                      <small>ใครก็กดเข้าร่วมได้ ไม่ต้องใช้รหัส</small>
                    </span>
                    <span className="visibility-option__radio" aria-hidden="true" />
                  </label>
                  <label className={`visibility-option${form.visibility === 'private' ? ' is-active' : ''}`}>
                    <input
                      id="visibility-private"
                      type="radio"
                      name="visibility"
                      value="private"
                      checked={form.visibility === 'private'}
                      onChange={() => updateField('visibility', 'private', ['visibility'])}
                    />
                    <span className="visibility-option__icon" aria-hidden="true">
                      <LockKeyhole size={18} />
                    </span>
                    <span className="visibility-option__copy">
                      <strong>ส่วนตัว</strong>
                        <small>ไม่แสดงบนแผนที่รวม — เห็นเฉพาะเจ้าของกับผู้ที่ใช้รหัสเข้าร่วม</small>
                    </span>
                    <span className="visibility-option__radio" aria-hidden="true" />
                  </label>
                </div>
                {errors.visibility && (
                  <p className="field-error">
                    <CircleAlert size={13} aria-hidden="true" />
                    {errors.visibility}
                  </p>
                )}
              </fieldset>

              {form.visibility === 'private' && (
                <div className="create-code-auto" role="note">
                  <span className="create-code-auto__icon" aria-hidden="true">
                    <LockKeyhole size={18} />
                  </span>
                  <div>
                    <strong>{isEdit ? 'รหัสเข้าร่วมสำหรับกิจกรรมส่วนตัว' : 'สุ่มรหัสเข้าร่วมให้อัตโนมัติ'}</strong>
                    <p>
                      {isEdit
                        ? 'ระบบจะคงรหัสเดิมไว้ หรือสร้างรหัสใหม่ให้ถ้ากิจกรรมนี้ยังไม่มีรหัส'
                        : 'หลังเผยแพร่ ระบบจะแสดงรหัสให้คุณคัดลอกส่งให้เพื่อนที่อยากมาร่วม'}
                    </p>
                  </div>
                </div>
              )}

              <div className="field create-host-field">
                <span className="field-label">
                  <UserRound size={14} aria-hidden="true" />
                  ชื่อผู้ชวน
                </span>
                <div className="create-host-preview">
                  <span className="create-host-preview__avatar" aria-hidden="true">
                    {getInitials(user.username)}
                  </span>
                  <span className="create-host-preview__copy">
                    <strong>{user.username}</strong>
                    <small>จากบัญชีที่คุณเข้าสู่ระบบ</small>
                  </span>
                  <span className="mini-tag mini-tag--dark">โปรไฟล์</span>
                </div>
                <p className="field-hint">ระบบใช้ username ของคุณเป็นชื่อผู้ชวนโดยอัตโนมัติ</p>
              </div>

              <div className="create-note">
                <Info size={16} aria-hidden="true" />
                <span>
                  {form.visibility === 'private'
                    ? 'กิจกรรมส่วนตัวจะไม่แสดงบนแผนที่รวม — แสดงเฉพาะคุณกับผู้ที่เข้าร่วมแล้ว และคุณแก้ไขหรือลบได้ภายหลัง'
                    : 'กิจกรรมสาธารณะจะขึ้นบนแผนที่ทันทีหลังเผยแพร่ และคุณแก้ไขหรือลบได้ภายหลัง'}
                </span>
              </div>

              {formError && (
                <div className="form-alert" role="alert">
                  <CircleAlert size={17} aria-hidden="true" />
                  <span>{formError}</span>
                </div>
              )}

              <div className="create-submit">
                <button
                  type="submit"
                  className="button button--dark button--large button--block"
                  disabled={submitting}
                >
                  {submitting ? (
                    <LoaderCircle className="spin" size={18} aria-hidden="true" />
                  ) : (
                    <ArrowUpRight size={18} aria-hidden="true" />
                  )}
                  {submitting
                    ? isEdit
                      ? 'กำลังบันทึก…'
                      : 'กำลังเผยแพร่…'
                    : isEdit
                      ? 'บันทึกการแก้ไข'
                      : 'เผยแพร่กิจกรรม'}
                </button>
                <Link
                  className="button button--ghost button--block"
                  to={isEdit && editPostId ? `/posts/${editPostId}` : '/'}
                >
                  ยกเลิก
                </Link>
              </div>
            </section>
          </aside>
        </form>
      </div>
    </div>
  );
}
