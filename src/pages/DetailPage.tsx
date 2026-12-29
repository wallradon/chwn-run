import { useCallback, useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowUpRight,
  CalendarDays,
  Check,
  CheckCircle2,
  CircleAlert,
  Clock,
  Footprints,
  Gauge,
  LoaderCircle,
  LockKeyhole,
  MapPin,
  Navigation,
  Pencil,
  RefreshCw,
  Route,
  Timer,
  Trash2,
  UserRound,
  Users,
} from 'lucide-react';
import { TopBar } from '../components/TopBar';
import { JoinPanel } from '../components/JoinPanel';
import { DetailMap } from '../components/DetailMap';
import { ApiError, deletePost, getPost } from '../lib/api';
import {
  formatDateLong,
  formatDistance,
  formatDuration,
  formatRelativeDay,
  formatTime,
  getInitials,
  googleMapsDirectionsUrl,
  googleMapsPlaceUrl,
} from '../lib/format';
import { displayTimeZone } from '../lib/timezone';
import { SITE_DESCRIPTION, SITE_IMAGE_URL, SITE_URL, usePageSeo } from '../lib/seo';
import type { RunPost } from '../types';

interface DetailLocationState {
  justCreated?: boolean;
  justUpdated?: boolean;
  justJoined?: boolean;
}

interface LoadFailure {
  message: string;
  status: number;
}

export function DetailPage({ postId }: { postId: string }) {
  const navigate = useNavigate();
  const location = useLocation();
  const routeState = location.state as DetailLocationState | null;
  const [post, setPost] = useState<RunPost | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<LoadFailure | null>(null);
  const [showCreated, setShowCreated] = useState(Boolean(routeState?.justCreated));
  const [showUpdated, setShowUpdated] = useState(Boolean(routeState?.justUpdated));
  const [showJoined, setShowJoined] = useState(Boolean(routeState?.justJoined));
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const eventJsonLd =
    post && post.visibility === 'public'
      ? {
          '@context': 'https://schema.org',
          '@type': 'Event',
          name: post.title,
          description: post.details,
          startDate: post.startsAt,
          eventAttendanceMode: 'https://schema.org/OfflineEventAttendanceMode',
          isAccessibleForFree: true,
          image: [SITE_IMAGE_URL],
          url: `${SITE_URL}/posts/${encodeURIComponent(post.id)}`,
          location: {
            '@type': 'Place',
            name: post.location.name,
            address: post.location.address || 'ประเทศไทย',
            geo: {
              '@type': 'GeoCoordinates',
              latitude: post.location.lat,
              longitude: post.location.lng,
            },
          },
          organizer: {
            '@type': 'Person',
            name: post.hostName,
          },
        }
      : null;
  const seoDescription = post
    ? `${post.title} • ${formatDateLong(post.startsAt, post.timeZone)} ${formatTime(post.startsAt, post.timeZone)} • ${post.location.name} — ${post.details}`
        .replace(/\s+/g, ' ')
        .slice(0, 160)
    : SITE_DESCRIPTION;
  usePageSeo({
    title: post ? `${post.title} — กิจกรรมวิ่ง | ชวนวิ่ง` : 'กิจกรรมวิ่ง | ชวนวิ่ง',
    description: seoDescription,
    path: `/posts/${encodeURIComponent(postId)}`,
    noindex: Boolean(loadError) || post?.visibility === 'private',
    jsonLd: eventJsonLd,
  });

  const load = useCallback(
    async (showSpinner = true) => {
      if (showSpinner) setLoading(true);
      setLoadError(null);
      try {
        const result = await getPost(postId);
        setPost(result);
      } catch (error) {
        if (error instanceof ApiError) {
          setLoadError({ message: error.message, status: error.status });
        } else {
          setLoadError({ message: 'โหลดรายละเอียดกิจกรรมไม่สำเร็จ', status: 0 });
        }
      } finally {
        if (showSpinner) setLoading(false);
      }
    },
    [postId],
  );

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'auto' });
    void load(true);
  }, [load]);

  useEffect(() => {
    if (routeState?.justCreated || routeState?.justUpdated || routeState?.justJoined) {
      navigate(location.pathname, { replace: true, state: null });
    }
  }, [routeState?.justCreated, routeState?.justUpdated, routeState?.justJoined, navigate, location.pathname]);

  useEffect(() => {
    if (!showCreated) return;
    const timer = window.setTimeout(() => setShowCreated(false), 6500);
    return () => window.clearTimeout(timer);
  }, [showCreated]);

  useEffect(() => {
    if (!showUpdated) return;
    const timer = window.setTimeout(() => setShowUpdated(false), 6500);
    return () => window.clearTimeout(timer);
  }, [showUpdated]);

  useEffect(() => {
    if (!showJoined) return;
    const timer = window.setTimeout(() => setShowJoined(false), 6500);
    return () => window.clearTimeout(timer);
  }, [showJoined]);

  const refreshPost = useCallback(() => {
    getPost(postId)
      .then(setPost)
      .catch(() => undefined);
  }, [postId]);

  async function handleDelete() {
    if (!post) return;
    setDeleting(true);
    setDeleteError(null);
    try {
      await deletePost(post.id);
      navigate('/', { replace: true, state: { flash: 'ลบกิจกรรมเรียบร้อยแล้ว' } });
    } catch (error) {
      setDeleteError(error instanceof Error ? error.message : 'ลบกิจกรรมไม่สำเร็จ');
      setDeleting(false);
    }
  }

  if (loading) {
    return (
      <div className="detail-page">
        <TopBar backToMap />
        <div className="detail-shell" aria-busy="true">
          <div className="detail-skeleton" aria-hidden="true">
            <div className="skeleton-line skeleton-line--short" />
            <div className="skeleton-line skeleton-line--title" />
            <div className="skeleton-line skeleton-line--medium" />
            <div className="detail-skeleton__grid">
              <div className="skeleton-block" />
              <div className="skeleton-block skeleton-block--tall" />
            </div>
          </div>
          <span className="sr-only">กำลังโหลดรายละเอียดกิจกรรม</span>
        </div>
      </div>
    );
  }

  if (loadError || !post) {
    const notFound = loadError?.status === 404;
    return (
      <div className="detail-page">
        <TopBar backToMap />
        <main className="detail-error">
          <span className="detail-error__icon" aria-hidden="true">
            <CircleAlert size={28} />
          </span>
          <span className="eyebrow">RUN NOT FOUND</span>
          <h1>{notFound ? 'ไม่พบกิจกรรมนี้' : 'โหลดรายละเอียดไม่สำเร็จ'}</h1>
          <p>
            {notFound
              ? 'กิจกรรมนี้อาจถูกลบไปแล้ว หรือลิงก์อาจไม่ถูกต้อง'
              : loadError?.message || 'กรุณาลองใหม่อีกครั้ง'}
          </p>
          <div className="detail-error__actions">
            {!notFound && (
              <button type="button" className="button button--dark" onClick={() => void load(true)}>
                <RefreshCw size={16} aria-hidden="true" />
                ลองอีกครั้ง
              </button>
            )}
            <Link className="button button--outline" to="/">
              <ArrowLeft size={16} aria-hidden="true" />
              กลับไปหน้าแผนที่
            </Link>
          </div>
        </main>
      </div>
    );
  }

  const isPrivate = post.visibility === 'private';
  const relative = formatRelativeDay(post.startsAt, post.timeZone);

  return (
    <div className="detail-page">
      <TopBar backToMap />
      <div className="detail-shell">
        <main className="detail-layout">
          <header className="detail-top">
            <Link className="back-link" to="/">
              <ArrowLeft size={16} aria-hidden="true" />
              กลับไปดูกิจกรรมบนแผนที่
            </Link>

            {showCreated && (
              <div className="flash" role="status">
                <CheckCircle2 size={18} aria-hidden="true" />
                กิจกรรมของคุณเผยแพร่แล้ว — แชร์ลิงก์หน้านี้ให้เพื่อนได้เลย
              </div>
            )}
            {showUpdated && (
              <div className="flash" role="status">
                <CheckCircle2 size={18} aria-hidden="true" />
                บันทึกการแก้ไขกิจกรรมแล้ว — ข้อมูลล่าสุดแสดงอยู่ในหน้านี้
              </div>
            )}
            {showJoined && (
              <div className="flash" role="status">
                <CheckCircle2 size={18} aria-hidden="true" />
                เข้าร่วมกิจกรรมแล้ว — เจอกันที่จุดนัดพบนะ
              </div>
            )}

            <div className="detail-hero">
              <div className="detail-hero__badges">
                <span className={`badge ${post.isPast ? 'badge--soft' : 'badge--dark'}`}>
                  {post.isPast ? 'จบแล้ว' : relative}
                </span>
                <span className="badge badge--outline">
                  {isPrivate ? (
                    <LockKeyhole size={12} strokeWidth={2.3} aria-hidden="true" />
                  ) : (
                    <Users size={12} strokeWidth={2.2} aria-hidden="true" />
                  )}
                  {isPrivate ? 'กิจกรรมส่วนตัว' : 'กิจกรรมสาธารณะ'}
                </span>
                {post.isOwner && (
                  <span className="badge badge--outline">
                    <UserRound size={12} aria-hidden="true" />
                    กิจกรรมของคุณ
                  </span>
                )}
              </div>
              <h1>{post.title}</h1>
              <p className="detail-host">
                <span className="host-avatar" aria-hidden="true">
                  {getInitials(post.hostName)}
                </span>
                <span>
                  ชวนโดย <strong>{post.hostName}</strong>
                </span>
              </p>
            </div>
          </header>

          <aside className="detail-side">
            <JoinPanel post={post} onPostChange={setPost} onRefresh={refreshPost} />
          </aside>

          <div className="detail-content">
            <section className="facts-grid" aria-label="ข้อมูลสำคัญของกิจกรรม">
              <article className="fact-card fact-card--datetime">
                <div className="fact-card__top">
                  <span className="fact-card__icon" aria-hidden="true">
                    <CalendarDays size={17} />
                  </span>
                  <span>วันและเวลา</span>
                </div>
                <div>
                  <p className="fact-card__value">{formatDateLong(post.startsAt, post.timeZone)}</p>
                  <p className="fact-card__sub">
                    <Clock size={13} aria-hidden="true" />
                    {formatTime(post.startsAt, post.timeZone)} · {displayTimeZone(post.timeZone)}
                  </p>
                </div>
              </article>

              <article className="fact-card fact-card--pace">
                <div className="fact-card__top">
                  <span className="fact-card__icon" aria-hidden="true">
                    <Gauge size={17} />
                  </span>
                  <span>ความเร็วที่ใช้</span>
                </div>
                <div>
                  <p className="fact-card__value">{post.pace}</p>
                  <p className="fact-card__sub">จังหวะการวิ่งของกลุ่มนี้</p>
                </div>
              </article>

              <article className="fact-card">
                <div className="fact-card__top">
                  <span className="fact-card__icon" aria-hidden="true">
                    <Route size={17} />
                  </span>
                  <span>ระยะทาง</span>
                </div>
                <div>
                  <p className="fact-card__value">
                    {post.distanceKm !== null ? formatDistance(post.distanceKm) : 'ไม่กำหนด'}
                  </p>
                  <p className="fact-card__sub">
                    {post.distanceKm !== null ? 'ระยะทางเป้าหมาย' : 'ผู้ชวนไม่ได้ระบุระยะทาง'}
                  </p>
                </div>
              </article>

              <article className="fact-card">
                <div className="fact-card__top">
                  <span className="fact-card__icon" aria-hidden="true">
                    <Timer size={17} />
                  </span>
                  <span>ระยะเวลา</span>
                </div>
                <div>
                  <p className="fact-card__value">
                    {post.durationMin !== null ? formatDuration(post.durationMin) : 'ไม่กำหนด'}
                  </p>
                  <p className="fact-card__sub">
                    {post.durationMin !== null ? 'เวลาโดยประมาณ' : 'ผู้ชวนไม่ได้ระบุระยะเวลา'}
                  </p>
                </div>
              </article>
            </section>

            <section className="content-card" aria-labelledby="run-details-heading">
              <div className="section-heading">
                <span className="section-heading__icon" aria-hidden="true">
                  <Footprints size={18} />
                </span>
                <h2 id="run-details-heading">รายละเอียดการวิ่ง</h2>
              </div>
              <p className="detail-text">{post.details}</p>
            </section>

            <section className="content-card" aria-labelledby="run-location-heading">
              <div className="section-heading">
                <span className="section-heading__icon" aria-hidden="true">
                  <MapPin size={18} />
                </span>
                <h2 id="run-location-heading">สถานที่นัดพบ</h2>
              </div>
              <div className="location-body">
                <div className="location-info">
                  <h3>{post.location.name}</h3>
                  {post.location.address && <p>{post.location.address}</p>}
                  <p className="location-coords">
                    พิกัด {post.location.lat.toFixed(5)}, {post.location.lng.toFixed(5)}
                  </p>
                  <a
                    className="button button--outline gmaps-button"
                    href={googleMapsDirectionsUrl(post.location.lat, post.location.lng)}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    <Navigation size={16} aria-hidden="true" />
                    นำทางด้วย Google Maps
                    <ArrowUpRight size={15} aria-hidden="true" />
                  </a>
                  <a
                    className="location-secondary-link"
                    href={googleMapsPlaceUrl(post.location.lat, post.location.lng)}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    เปิดตำแหน่งนี้ใน Google Maps
                    <ArrowUpRight size={13} aria-hidden="true" />
                  </a>
                </div>
                <div className="detail-map">
                  <DetailMap post={post} />
                </div>
              </div>
            </section>

            {post.isOwner && (
              <section className="owner-card" aria-label="จัดการกิจกรรม">
                <div className="owner-card__copy">
                  <h2>จัดการกิจกรรม</h2>
                  <p>คุณเป็นผู้ชวนกิจกรรมนี้ แก้ไขรายละเอียดหรือลบกิจกรรมออกจากแผนที่ได้</p>
                </div>
                {confirmDelete ? (
                  <div className="confirm-strip">
                    <p>ลบกิจกรรมนี้ถาวรใช่ไหม? ผู้เข้าร่วมจะไม่เห็นกิจกรรมนี้อีก</p>
                    <div className="confirm-strip__actions">
                      <button
                        type="button"
                        className="button button--dark button--small"
                        onClick={() => void handleDelete()}
                        disabled={deleting}
                      >
                        {deleting && <LoaderCircle className="spin" size={15} aria-hidden="true" />}
                        ยืนยันการลบ
                      </button>
                      <button
                        type="button"
                        className="button button--ghost button--small"
                        onClick={() => setConfirmDelete(false)}
                        disabled={deleting}
                      >
                        ยกเลิก
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="owner-card__actions">
                    <Link
                      className="button button--outline button--small"
                      to={`/posts/${post.id}/edit`}
                    >
                      <Pencil size={15} aria-hidden="true" />
                      แก้ไขกิจกรรม
                    </Link>
                    <button
                      type="button"
                      className="button button--outline button--small"
                      onClick={() => setConfirmDelete(true)}
                    >
                      <Trash2 size={15} aria-hidden="true" />
                      ลบกิจกรรม
                    </button>
                  </div>
                )}
                {deleteError && (
                  <div className="inline-alert" role="alert">
                    <CircleAlert size={16} aria-hidden="true" />
                    <span>{deleteError}</span>
                  </div>
                )}
                <div className="owner-card__done" aria-hidden="true">
                  <Check size={14} />
                </div>
              </section>
            )}
          </div>
        </main>
      </div>
    </div>
  );
}
