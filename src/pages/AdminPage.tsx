import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  CalendarDays,
  CheckCircle2,
  CircleAlert,
  LoaderCircle,
  MapPin,
  Pencil,
  RefreshCw,
  Search,
  ShieldCheck,
  Trash2,
  UserRound,
  Users,
  X,
} from 'lucide-react';
import { TopBar } from '../components/TopBar';
import { AdminUserEditor } from '../components/AdminUserEditor';
import { AdminRunEditor } from '../components/AdminRunEditor';
import { useSession } from '../context/SessionContext';
import {
  ApiError,
  deleteAdminRun,
  deleteAdminUser,
  getAdminSummary,
  listAdminRuns,
  listAdminUsers,
} from '../lib/api';
import {
  formatBirthDate,
  formatDateShort,
  formatJoinCodeForDisplay,
  formatRelativeDay,
  formatTime,
  getInitials,
} from '../lib/format';
import { usePageSeo } from '../lib/seo';
import type { AdminRun, AdminSummary, AdminUser } from '../types';

type AdminTab = 'users' | 'runs';
type PendingDelete = { kind: 'user' | 'run'; id: string; label: string };

function errorMessage(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback;
}

export function AdminPage() {
  const navigate = useNavigate();
  const { user, loading, reload, logout } = useSession();
  const [summary, setSummary] = useState<AdminSummary | null>(null);
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [runs, setRuns] = useState<AdminRun[]>([]);
  const [loadingData, setLoadingData] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [tab, setTab] = useState<AdminTab>('users');
  const [query, setQuery] = useState('');
  const [editingUser, setEditingUser] = useState<AdminUser | null>(null);
  const [editingRun, setEditingRun] = useState<AdminRun | null>(null);
  const [pendingDelete, setPendingDelete] = useState<PendingDelete | null>(null);
  const [actionBusy, setActionBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  usePageSeo({
    title: 'แผง کنترلผู้ดูแล | ชวนวิ่ง',
    description: 'จัดการผู้ใช้ กิจกรรมวิ่ง และผู้เข้าร่วมในชวนวิ่ง',
    path: '/admin',
    noindex: true,
  });

  const loadAll = useCallback(async () => {
    setLoadingData(true);
    setLoadError(null);
    try {
      const [nextSummary, nextUsers, nextRuns] = await Promise.all([
        getAdminSummary(),
        listAdminUsers(),
        listAdminRuns(),
      ]);
      setSummary(nextSummary);
      setUsers(nextUsers);
      setRuns(nextRuns);
    } catch (error) {
      if (error instanceof ApiError && (error.status === 401 || error.status === 403)) {
        await reload();
      }
      setLoadError(errorMessage(error, 'โหลดข้อมูลผู้ดูแลระบบไม่สำเร็จ'));
    } finally {
      setLoadingData(false);
    }
  }, [reload]);

  useEffect(() => {
    if (loading) return;
    if (!user) {
      navigate(`/login?next=${encodeURIComponent('/admin')}`, { replace: true });
      return;
    }
    if (user.role !== 'admin') {
      navigate('/', { replace: true, state: { flash: 'หน้านี้สำหรับผู้ดูแลระบบเท่านั้น' } });
    }
  }, [loading, user, navigate]);

  useEffect(() => {
    if (!loading && user?.role === 'admin') void loadAll();
  }, [loading, user?.id, user?.role, loadAll]);

  const filteredUsers = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return users;
    return users.filter((account) =>
      [account.username, account.role, account.birthDate ?? '', account.running.details]
        .join(' ')
        .toLowerCase()
        .includes(needle),
    );
  }, [users, query]);

  const filteredRuns = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return runs;
    return runs.filter((run) =>
      [
        run.title,
        run.hostName,
        run.location.name,
        run.location.address,
        run.visibility,
        run.pace,
        run.joinCode ?? '',
      ]
        .join(' ')
        .toLowerCase()
        .includes(needle),
    );
  }, [runs, query]);

  async function handleUserSaved(updated: AdminUser, meta: { passwordChanged: boolean }) {
    setEditingUser(null);
    setActionError(null);
    if (updated.id === user?.id) {
      if (meta.passwordChanged) {
        logout();
        navigate('/login?next=%2Fadmin', { replace: true });
        return;
      }
      await reload();
    }
    setNotice('บันทึกข้อมูลผู้ใช้แล้ว');
    await loadAll();
  }

  async function handleRunSaved(updated: AdminRun) {
    setEditingRun(null);
    setActionError(null);
    setNotice(`บันทึกกิจกรรม “${updated.title}” แล้ว`);
    await loadAll();
  }

  function handleRunUpdated(updated: AdminRun) {
    const previous = runs.find((item) => item.id === updated.id);
    setRuns((current) => current.map((item) => (item.id === updated.id ? updated : item)));
    if (previous && previous.participantCount !== updated.participantCount) {
      setSummary((current) =>
        current
          ? {
              ...current,
              participants: current.participants + (updated.participantCount - previous.participantCount),
            }
          : current,
      );
    }
  }

  async function confirmDelete() {
    if (!pendingDelete) return;
    setActionBusy(true);
    setActionError(null);
    try {
      if (pendingDelete.kind === 'user') {
        await deleteAdminUser(pendingDelete.id);
        setNotice(`ลบผู้ใช้ “${pendingDelete.label}” และข้อมูลที่เกี่ยวข้องแล้ว`);
      } else {
        await deleteAdminRun(pendingDelete.id);
        setNotice(`ลบกิจกรรม “${pendingDelete.label}” แล้ว`);
      }
      setPendingDelete(null);
      await loadAll();
    } catch (error) {
      setActionError(errorMessage(error, 'ลบข้อมูลไม่สำเร็จ'));
      if (error instanceof ApiError && (error.status === 401 || error.status === 403)) {
        await reload();
      }
    } finally {
      setActionBusy(false);
    }
  }

  if (loading || !user || user.role !== 'admin') {
    return (
      <div className="admin-page">
        <TopBar backToMap />
        <div className="admin-shell">
          <div className="register-loading profile-loading" role="status">
            <LoaderCircle className="spin" size={24} aria-hidden="true" />
            <span>{loading ? 'กำลังตรวจสอบเซสชัน…' : 'กำลังตรวจสอบสิทธิ์ผู้ดูแลระบบ…'}</span>
          </div>
        </div>
      </div>
    );
  }

  const stats = [
    { label: 'ผู้ใช้ทั้งหมด', value: summary?.users, icon: Users },
    { label: 'ผู้ดูแลระบบ', value: summary?.admins, icon: ShieldCheck },
    { label: 'กิจกรรมทั้งหมด', value: summary?.runs, icon: MapPin },
    { label: 'กำลังจะมาถึง', value: summary?.upcomingRuns, icon: CalendarDays },
    { label: 'ผู้เข้าร่วม (ทุกกิจกรรม)', value: summary?.participants, icon: UserRound },
  ];

  return (
    <div className="admin-page">
      <TopBar backToMap />
      <div className="admin-shell">
        <header className="admin-head">
          <div>
            <span className="eyebrow">
              <span className="eyebrow__rule" aria-hidden="true" />
              ADMIN CONSOLE
            </span>
            <h1>แผงควบคุมผู้ดูแล</h1>
            <p>แก้ไขและลบข้อมูลได้ทุกส่วนในระบบ — ผู้ใช้ กิจกรรม และรายชื่อผู้เข้าร่วม</p>
          </div>
          <button
            type="button"
            className="button button--outline button--small"
            onClick={() => void loadAll()}
            disabled={loadingData}
          >
            {loadingData ? (
              <LoaderCircle className="spin" size={15} aria-hidden="true" />
            ) : (
              <RefreshCw size={15} aria-hidden="true" />
            )}
            รีเฟรชข้อมูล
          </button>
        </header>

        {notice && (
          <div className="flash admin-flash" role="status">
            <CheckCircle2 size={18} aria-hidden="true" />
            <span>{notice}</span>
            <button type="button" onClick={() => setNotice(null)} aria-label="ปิดข้อความแจ้งเตือน">
              <X size={15} aria-hidden="true" />
            </button>
          </div>
        )}

        {loadError && (
          <div className="inline-alert admin-load-error" role="alert">
            <CircleAlert size={16} aria-hidden="true" />
            <span>{loadError}</span>
            <button type="button" className="button button--outline button--small" onClick={() => void loadAll()}>
              ลองใหม่
            </button>
          </div>
        )}

        <section className="admin-stats" aria-label="สรุปภาพรวมระบบ">
          {stats.map((item) => {
            const Icon = item.icon;
            return (
              <article className="admin-stat-card" key={item.label}>
                <span className="admin-stat-card__icon" aria-hidden="true"><Icon size={18} /></span>
                <span className="admin-stat-card__label">{item.label}</span>
                <strong>{item.value ?? '…'}</strong>
              </article>
            );
          })}
        </section>

        <section className="admin-panel" aria-label="จัดการข้อมูล">
          <div className="admin-toolbar">
            <div className="filter-tabs" role="group" aria-label="เลือกประเภทข้อมูลที่จะจัดการ">
              <button
                type="button"
                className={`filter-tab${tab === 'users' ? ' is-active' : ''}`}
                aria-pressed={tab === 'users'}
                onClick={() => {
                  setTab('users');
                  setPendingDelete(null);
                }}
              >
                ผู้ใช้
                <span className="filter-tab__count">{users.length}</span>
              </button>
              <button
                type="button"
                className={`filter-tab${tab === 'runs' ? ' is-active' : ''}`}
                aria-pressed={tab === 'runs'}
                onClick={() => {
                  setTab('runs');
                  setPendingDelete(null);
                }}
              >
                กิจกรรม
                <span className="filter-tab__count">{runs.length}</span>
              </button>
            </div>
            <div className="search-box admin-search">
              <Search size={17} aria-hidden="true" />
              <input
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder={tab === 'users' ? 'ค้นหา username หรือ role' : 'ค้นหาชื่อกิจกรรม สถานที่ ผู้ชวน หรือรหัส'}
                aria-label="ค้นหาข้อมูลในแผงควบคุม"
              />
              {query && (
                <button type="button" className="search-box__clear" onClick={() => setQuery('')} aria-label="ล้างคำค้นหา">
                  <X size={14} aria-hidden="true" />
                </button>
              )}
            </div>
          </div>

          {actionError && (
            <div className="inline-alert" role="alert">
              <CircleAlert size={16} aria-hidden="true" />
              <span>{actionError}</span>
            </div>
          )}

          {loadingData && !summary ? (
            <div className="register-loading" role="status">
              <LoaderCircle className="spin" size={23} aria-hidden="true" />
              <span>กำลังโหลดข้อมูล…</span>
            </div>
          ) : tab === 'users' ? (
            filteredUsers.length === 0 ? (
              <div className="admin-empty">
                <UserRound size={24} aria-hidden="true" />
                <h3>{users.length === 0 ? 'ยังไม่มีผู้ใช้ในระบบ' : 'ไม่พบผู้ใช้ที่ตรงกับคำค้นหา'}</h3>
                <p>{users.length === 0 ? 'เมื่อมีการสมัครสมาชิก ผู้ใช้จะแสดงที่นี่' : 'ลองค้นหาด้วยคำอื่น'}</p>
              </div>
            ) : (
              <div className="admin-list">
                {filteredUsers.map((account) => {
                  const self = account.id === user.id;
                  const lastAdmin = account.role === 'admin' && (summary?.admins ?? 0) <= 1;
                  const deleteBlocked = self || lastAdmin;
                  const deleteReason = self
                    ? 'ไม่สามารถลบบัญชีของตัวเองได้'
                    : lastAdmin
                      ? 'ต้องมีผู้ดูแลระบบอย่างน้อย 1 คน'
                      : undefined;
                  const pending = pendingDelete?.kind === 'user' && pendingDelete.id === account.id;
                  return (
                    <article className="admin-row admin-user-row" key={account.id}>
                      <div className="admin-row__main">
                        <span className="admin-row__avatar" aria-hidden="true">{getInitials(account.username)}</span>
                        <div className="admin-row__copy">
                          <div className="admin-row__title-line">
                            <h3>{account.username}</h3>
                            <span className={`badge ${account.role === 'admin' ? 'badge--dark' : 'badge--soft'}`}>
                              {account.role === 'admin' ? 'ผู้ดูแลระบบ' : 'ผู้ใช้ทั่วไป'}
                            </span>
                            {self && <span className="mini-tag">คุณ</span>}
                          </div>
                          <p className="admin-row__meta">
                            วันเกิด {formatBirthDate(account.birthDate)} · สร้างกิจกรรม {account.ownedRunCount} · เข้าร่วม {account.joinedRunCount}
                          </p>
                          {account.running.details && (
                            <p className="admin-row__note">{account.running.details}</p>
                          )}
                        </div>
                      </div>
                      <div className="admin-row__actions">
                        <button
                          type="button"
                          className="button button--outline button--small"
                          onClick={() => {
                            setEditingUser(account);
                            setActionError(null);
                          }}
                        >
                          <Pencil size={14} aria-hidden="true" />
                          แก้ไข
                        </button>
                        <button
                          type="button"
                          className="button button--ghost button--small admin-delete-button"
                          onClick={() => {
                            setPendingDelete({ kind: 'user', id: account.id, label: account.username });
                            setActionError(null);
                          }}
                          disabled={deleteBlocked || pending}
                          title={deleteReason}
                        >
                          <Trash2 size={14} aria-hidden="true" />
                          ลบผู้ใช้
                        </button>
                      </div>
                      {pending && (
                        <div className="confirm-strip admin-confirm">
                          <p>ลบผู้ใช้ “{account.username}” ใช่ไหม? กิจกรรมที่ผู้ใช้นี้เป็นเจ้าของและข้อมูลที่เกี่ยวข้องจะถูกลบถาวร</p>
                          <div className="confirm-strip__actions">
                            <button
                              type="button"
                              className="button button--dark button--small"
                              onClick={() => void confirmDelete()}
                              disabled={actionBusy}
                            >
                              {actionBusy && <LoaderCircle className="spin" size={15} aria-hidden="true" />}
                              ยืนยันการลบผู้ใช้
                            </button>
                            <button
                              type="button"
                              className="button button--ghost button--small"
                              onClick={() => setPendingDelete(null)}
                              disabled={actionBusy}
                            >
                              ยกเลิก
                            </button>
                          </div>
                        </div>
                      )}
                    </article>
                  );
                })}
              </div>
            )
          ) : filteredRuns.length === 0 ? (
            <div className="admin-empty">
              <MapPin size={24} aria-hidden="true" />
              <h3>{runs.length === 0 ? 'ยังไม่มีกิจกรรมในระบบ' : 'ไม่พบกิจกรรมที่ตรงกับคำค้นหา'}</h3>
              <p>{runs.length === 0 ? 'เมื่อมีคนชวนวิ่ง กิจกรรมจะแสดงที่นี่' : 'ลองค้นหาด้วยคำอื่น'}</p>
            </div>
          ) : (
            <div className="admin-list">
              {filteredRuns.map((run) => {
                const pending = pendingDelete?.kind === 'run' && pendingDelete.id === run.id;
                return (
                  <article className="admin-row admin-run-row" key={run.id}>
                    <div className="admin-row__main">
                      <div className="admin-row__copy">
                        <div className="admin-row__title-line">
                          <h3>{run.title}</h3>
                          <span className={`badge ${run.visibility === 'private' ? 'badge--outline' : 'badge--soft'}`}>
                            {run.visibility === 'private' ? 'ส่วนตัว' : 'สาธารณะ'}
                          </span>
                          <span className={`badge ${run.isPast ? 'badge--soft' : 'badge--dark'}`}>
                            {run.isPast ? 'จบแล้ว' : formatRelativeDay(run.startsAt, run.timeZone)}
                          </span>
                        </div>
                        <p className="admin-row__meta">
                          ชวนโดย {run.hostName} · {formatDateShort(run.startsAt, run.timeZone)}{' '}
                          {formatTime(run.startsAt, run.timeZone)} · {run.location.name} · {run.participantCount} คน
                        </p>
                        <p className="admin-row__meta">
                          {run.pace} · {run.distanceKm != null ? `${run.distanceKm} กม.` : 'ไม่กำหนดระยะทาง'} · {run.durationMin != null ? `${run.durationMin} นาที` : 'ไม่กำหนดเวลา'}
                          {run.joinCode && (
                            <span className="admin-run-code">รหัส {formatJoinCodeForDisplay(run.joinCode)}</span>
                          )}
                        </p>
                      </div>
                    </div>
                    <div className="admin-row__actions">
                      <button
                        type="button"
                        className="button button--outline button--small"
                        onClick={() => {
                          setEditingRun(run);
                          setActionError(null);
                        }}
                      >
                        <Pencil size={14} aria-hidden="true" />
                        แก้ไข
                      </button>
                      <button
                        type="button"
                        className="button button--ghost button--small admin-delete-button"
                        onClick={() => {
                          setPendingDelete({ kind: 'run', id: run.id, label: run.title });
                          setActionError(null);
                        }}
                        disabled={pending}
                      >
                        <Trash2 size={14} aria-hidden="true" />
                        ลบกิจกรรม
                      </button>
                    </div>
                    {pending && (
                      <div className="confirm-strip admin-confirm">
                        <p>ลบกิจกรรม “{run.title}” ใช่ไหม? ผู้เข้าร่วมทั้งหมดจะไม่เห็นกิจกรรมนี้อีก</p>
                        <div className="confirm-strip__actions">
                          <button
                            type="button"
                            className="button button--dark button--small"
                            onClick={() => void confirmDelete()}
                            disabled={actionBusy}
                          >
                            {actionBusy && <LoaderCircle className="spin" size={15} aria-hidden="true" />}
                            ยืนยันการลบกิจกรรม
                          </button>
                          <button
                            type="button"
                            className="button button--ghost button--small"
                            onClick={() => setPendingDelete(null)}
                            disabled={actionBusy}
                          >
                            ยกเลิก
                          </button>
                        </div>
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {editingUser && (
        <AdminUserEditor
          key={editingUser.id}
          account={editingUser}
          currentAdminId={user.id}
          onClose={() => setEditingUser(null)}
          onSaved={handleUserSaved}
        />
      )}
      {editingRun && (
        <AdminRunEditor
          key={editingRun.id}
          run={editingRun}
          users={users}
          onClose={() => setEditingRun(null)}
          onSaved={handleRunSaved}
          onRunUpdated={handleRunUpdated}
        />
      )}
    </div>
  );
}
