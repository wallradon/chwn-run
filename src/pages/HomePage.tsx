import { useCallback, useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  Check,
  CircleAlert,
  KeyRound,
  Maximize2,
  Plus,
  RefreshCw,
  Search,
  SearchX,
  X,
} from 'lucide-react';
import { TopBar } from '../components/TopBar';
import { EventCard } from '../components/EventCard';
import { HomeMap } from '../components/HomeMap';
import { MapPreviewCard } from '../components/MapPreviewCard';
import { JoinByCodeDialog } from '../components/JoinByCodeDialog';
import { useSession } from '../context/SessionContext';
import { listPosts } from '../lib/api';
import { PENDING_JOIN_CODE_KEY } from '../lib/joinCode';
import { usePageSeo } from '../lib/seo';
import type { GeoPoint, RunPost } from '../types';

type VisibilityFilter = 'all' | 'public' | 'private';

interface HomeLocationState {
  flash?: string;
}

export function HomePage() {
  const navigate = useNavigate();
  const location = useLocation();
  const { user } = useSession();
  const [posts, setPosts] = useState<RunPost[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [query, setQuery] = useState(
    () => new URLSearchParams(window.location.search).get('q') ?? '',
  );
  const [filter, setFilter] = useState<VisibilityFilter>('all');
  const [previewId, setPreviewId] = useState<string | null>(null);
  const [fitToken, setFitToken] = useState(0);
  const [flash, setFlash] = useState<string | null>(null);
  const [userLocation, setUserLocation] = useState<GeoPoint | null>(null);
  const [joinCodeDialog, setJoinCodeDialog] = useState<{
    initialCode?: string;
    autoSubmit?: boolean;
  } | null>(null);
  usePageSeo({ path: '/' });

  useEffect(() => {
    const state = location.state as HomeLocationState | null;
    if (state?.flash) {
      setFlash(state.flash);
      navigate(location.pathname, { replace: true, state: null });
    }
  }, [location.state, location.pathname, navigate]);

  useEffect(() => {
    if (!flash) return;
    const timer = window.setTimeout(() => setFlash(null), 4500);
    return () => window.clearTimeout(timer);
  }, [flash]);

  const load = useCallback(async () => {
    setPosts(null);
    setLoadError(null);
    try {
      const result = await listPosts();
      setPosts(result);
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : 'โหลดกิจกรรมไม่สำเร็จ กรุณาลองใหม่อีกครั้ง');
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!('geolocation' in navigator)) return;
    let cancelled = false;
    navigator.geolocation.getCurrentPosition(
      (position) => {
        if (cancelled) return;
        setUserLocation({
          lat: position.coords.latitude,
          lng: position.coords.longitude,
        });
      },
      () => {
        // Permission denied/unavailable: keep the country-wide fallback view.
      },
      { enableHighAccuracy: false, timeout: 8000, maximumAge: 300000 },
    );
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!user || joinCodeDialog) return;
    let pendingCode = '';
    try {
      pendingCode = window.sessionStorage.getItem(PENDING_JOIN_CODE_KEY) ?? '';
      if (pendingCode) window.sessionStorage.removeItem(PENDING_JOIN_CODE_KEY);
    } catch {
      // Storage can be unavailable; the visitor can still enter the code after login.
    }
    if (pendingCode) setJoinCodeDialog({ initialCode: pendingCode, autoSubmit: true });
  }, [user, joinCodeDialog]);

  const upcomingPosts = useMemo(() => (posts ?? []).filter((post) => !post.isPast), [posts]);

  const counts = useMemo(
    () => ({
      all: upcomingPosts.length,
      public: upcomingPosts.filter((post) => post.visibility === 'public').length,
      private: upcomingPosts.filter((post) => post.visibility === 'private').length,
    }),
    [upcomingPosts],
  );

  const filteredPosts = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return upcomingPosts.filter((post) => {
      if (filter !== 'all' && post.visibility !== filter) return false;
      if (!needle) return true;
      return [post.title, post.details, post.location.name, post.location.address, post.pace, post.hostName]
        .join(' ')
        .toLowerCase()
        .includes(needle);
    });
  }, [upcomingPosts, filter, query]);

  useEffect(() => {
    setPreviewId((current) =>
      current && !filteredPosts.some((post) => post.id === current) ? null : current,
    );
  }, [filteredPosts]);

  const activePost = previewId ? filteredPosts.find((post) => post.id === previewId) ?? null : null;

  const handleActivate = useCallback((id: string) => setPreviewId(id), []);
  const handleDismiss = useCallback(() => setPreviewId(null), []);
  const openPost = useCallback(
    (id: string) => navigate(`/posts/${encodeURIComponent(id)}`),
    [navigate],
  );

  const clearFilters = () => {
    setQuery('');
    setFilter('all');
    setPreviewId(null);
    setFitToken((value) => value + 1);
  };

  const isLoading = posts === null && !loadError;
  const hasFilters = query.trim().length > 0 || filter !== 'all';

  useEffect(() => {
    if (!previewId) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setPreviewId(null);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [previewId]);

  return (
    <div className="home-page">
      <TopBar />
      <main className="home-grid">
        <section className="home-intro" aria-labelledby="home-heading">
          <span className="eyebrow">
            <span className="eyebrow__rule" aria-hidden="true" />
            RUN TOGETHER
          </span>
          <h1 id="home-heading">
            วิ่งด้วยกัน
            <br />
            <span className="headline-chip">มั้ย</span>
          </h1>
          <p className="home-intro__lead">
            เปิดแผนที่ เลือกจังหวะที่ใช่ แล้วออกไปวิ่งด้วยกัน{' '}
            <br />
            ไม่ต้องเร็ว แค่ไม่ทิ้งกันก็พอ
          </p>

          <div className="search-box">
            <Search size={18} strokeWidth={2.1} aria-hidden="true" />
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="ค้นหากิจกรรม สถานที่ หรือความเร็ว"
              aria-label="ค้นหากิจกรรม สถานที่ หรือความเร็ว"
            />
            {query && (
              <button
                type="button"
                className="search-box__clear"
                onClick={() => setQuery('')}
                aria-label="ล้างคำค้นหา"
              >
                <X size={14} aria-hidden="true" />
              </button>
            )}
          </div>

          <div className="filter-tabs" role="group" aria-label="กรองตามประเภทกิจกรรม">
            {(
              [
                ['all', 'ทั้งหมด'],
                ['public', 'สาธารณะ'],
                ['private', 'ส่วนตัว'],
              ] as [VisibilityFilter, string][]
            ).map(([value, label]) => (
              <button
                key={value}
                type="button"
                className={`filter-tab${filter === value ? ' is-active' : ''}`}
                aria-pressed={filter === value}
                onClick={() => setFilter(value)}
              >
                {label}
                <span className="filter-tab__count">{counts[value]}</span>
              </button>
            ))}
          </div>
          <button
            type="button"
            className="home-join-code-button"
            onClick={() => setJoinCodeDialog({})}
            aria-haspopup="dialog"
          >
            <KeyRound size={15} aria-hidden="true" />
            มีรหัสชวนเพื่อน? เข้าร่วมห้องส่วนตัว
          </button>
        </section>

        <section className="map-panel" aria-label="แผนที่กิจกรรมวิ่ง">
          <HomeMap
            posts={filteredPosts}
            activeId={previewId}
            fitToken={fitToken}
            userLocation={userLocation}
            onActivate={handleActivate}
            onDismiss={handleDismiss}
          />
          <div className="map-summary" aria-live="polite">
            <span className="map-summary__dot" aria-hidden="true" />
            <span>กิจกรรมบนแผนที่</span>
            <strong>{isLoading ? '…' : filteredPosts.length}</strong>
          </div>
          <button
            type="button"
            className="map-fit-button"
            onClick={() => setFitToken((value) => value + 1)}
            aria-label="แสดงทุกกิจกรรมบนแผนที่"
            title="แสดงทุกกิจกรรมบนแผนที่"
          >
            <Maximize2 size={17} aria-hidden="true" />
          </button>

          {activePost && (
            <MapPreviewCard post={activePost} onClose={() => setPreviewId(null)} onOpen={openPost} />
          )}

          {!isLoading && !loadError && filteredPosts.length === 0 && (
            <div className="map-empty-overlay">
              <span className="empty-state__icon" aria-hidden="true">
                <SearchX size={22} />
              </span>
              <h3>{hasFilters ? 'ไม่พบหมุดที่ตรงกัน' : 'ยังไม่มีกิจกรรมบนแผนที่'}</h3>
              <p>
                {hasFilters
                  ? 'ลองค้นด้วยคำอื่น หรือล้างตัวกรองเพื่อดูทุกกิจกรรม'
                  : 'มาเป็นคนแรกที่ชวนเพื่อนออกวิ่งกันเลย'}
              </p>
              {hasFilters ? (
                <button type="button" className="button button--dark button--small" onClick={clearFilters}>
                  ล้างตัวกรอง
                </button>
              ) : (
                <button
                  type="button"
                  className="button button--dark button--small"
                  onClick={() => navigate('/create')}
                >
                  <Plus size={16} aria-hidden="true" />
                  สร้างกิจกรรม
                </button>
              )}
            </div>
          )}
        </section>

        <section className="list-panel" aria-label="รายการกิจกรรมวิ่ง" aria-busy={isLoading}>
          <div className="list-head">
            <h2>กิจกรรมที่เปิดรับ</h2>
            <span className="list-head__count" aria-live="polite">
              {isLoading ? 'กำลังโหลด…' : `${filteredPosts.length} รายการ`}
            </span>
          </div>

          {isLoading && (
            <div className="event-list" aria-hidden="true">
              {[0, 1, 2].map((item) => (
                <div className="skeleton-card" key={item} />
              ))}
            </div>
          )}

          {loadError && (
            <div className="load-error" role="alert">
              <span className="load-error__icon" aria-hidden="true">
                <CircleAlert size={21} />
              </span>
              <h3>โหลดกิจกรรมไม่สำเร็จ</h3>
              <p>{loadError}</p>
              <button type="button" className="button button--dark button--small" onClick={() => void load()}>
                <RefreshCw size={15} aria-hidden="true" />
                ลองอีกครั้ง
              </button>
            </div>
          )}

          {posts !== null && !loadError && filteredPosts.length === 0 && (
            <div className="empty-state">
              <span className="empty-state__icon" aria-hidden="true">
                <SearchX size={22} />
              </span>
              <h3>{hasFilters ? 'ยังไม่เจอกิจกรรมที่ใช่' : 'ยังไม่มีใครชวนวิ่ง'}</h3>
              <p>
                {hasFilters
                  ? 'ลองเปลี่ยนคำค้นหา หรือล้างตัวกรองเพื่อดูกิจกรรมทั้งหมดบนแผนที่'
                  : 'เริ่มต้นคอมมูนิตี้ด้วยกิจกรรมแรกของคุณได้เลย'}
              </p>
              {hasFilters ? (
                <button type="button" className="button button--outline button--small" onClick={clearFilters}>
                  ล้างตัวกรอง
                </button>
              ) : (
                <button
                  type="button"
                  className="button button--dark button--small"
                  onClick={() => navigate('/create')}
                >
                  <Plus size={16} aria-hidden="true" />
                  ชวนวิ่งเป็นคนแรก
                </button>
              )}
            </div>
          )}

          {posts !== null && !loadError && filteredPosts.length > 0 && (
            <div className="event-list">
              {filteredPosts.map((post) => (
                <EventCard key={post.id} post={post} />
              ))}
            </div>
          )}

          <section className="home-seo-copy" aria-labelledby="home-seo-heading">
            <h2 id="home-seo-heading">ชวนวิ่ง — ชวนเพื่อนออกวิ่ง หาที่วิ่ง และหากิจกรรมวิ่งทั่วประเทศ</h2>
            <p>
              ชวนวิ่งคือพื้นที่สำหรับคนรักการวิ่ง ใช้แผนที่ค้นหากิจกรรมวิ่ง หาที่วิ่ง และหาคนวิ่งที่จังหวะเดียวกัน
              ดูวันเวลา จุดนัดพบ ความเร็ว และรายชื่อผู้เข้าร่วมได้ก่อนตัดสินใจ
            </p>
            <p>
              ไม่ว่าจะเริ่มวิ่งครั้งแรกหรือกำลังเตรียมซ้อม วิ่งเพื่อสุขภาพ วิ่งเทรล หรือวิ่งกลุ่ม
              คุณสมัครและเข้าร่วมกิจกรรมวิ่งได้ฟรี หรือจะสร้างกิจกรรมชวนวิ่งของตัวเองก็ได้เช่นกัน
            </p>
          </section>
        </section>
      </main>

      {flash && (
        <div className="toast" role="status">
          <Check size={16} strokeWidth={2.6} aria-hidden="true" />
          <span>{flash}</span>
        </div>
      )}
      {joinCodeDialog && (
        <JoinByCodeDialog
          initialCode={joinCodeDialog.initialCode}
          autoSubmit={joinCodeDialog.autoSubmit}
          onClose={() => setJoinCodeDialog(null)}
        />
      )}
    </div>
  );
}
