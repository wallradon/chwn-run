import { ArrowLeft, Plus, UserRound } from 'lucide-react';
import { Link, useLocation } from 'react-router-dom';
import { useSession } from '../context/SessionContext';
import { getInitials } from '../lib/format';

interface TopBarProps {
  backToMap?: boolean;
  showCreate?: boolean;
  showAccount?: boolean;
}

export function BrandMark({ size = 38 }: { size?: number }) {
  return (
    <span className="brand__mark" style={{ width: size, height: size }} aria-hidden="true">
      <svg viewBox="0 0 32 32" width={size - 10} height={size - 10}>
        <g fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round">
          <path d="M7 23 13.5 9" />
          <path d="M15 23 21.5 9" />
          <path d="M23 23 26.5 15.5" />
        </g>
      </svg>
    </span>
  );
}

export function TopBar({ backToMap = false, showCreate = true, showAccount = true }: TopBarProps) {
  const location = useLocation();
  const { user, loading } = useSession();
  const currentPath = `${location.pathname}${location.search}`;
  const loginHref = `/login?next=${encodeURIComponent(currentPath)}`;
  const createHref = user ? '/create' : `/login?next=${encodeURIComponent('/create')}`;

  return (
    <header className="topbar">
      <Link className="brand" to="/" aria-label="ชวนวิ่ง — กลับหน้าแรก">
        <BrandMark />
        <span className="brand__copy">
          <span className="brand__name">ชวนวิ่ง</span>
        </span>
      </Link>
      <div className="topbar__actions">
        {backToMap && (
          <Link className="topbar__back" to="/">
            <ArrowLeft size={16} aria-hidden="true" />
            <span>กลับไปแผนที่</span>
          </Link>
        )}
        {showAccount && !loading && (
          user ? (
            <Link
              className="user-chip"
              to="/profile"
              aria-label={`โปรไฟล์และสถิติการวิ่งของคุณ ${user.username}`}
              title="โปรไฟล์และสถิติการวิ่ง"
            >
              <span className="user-chip__avatar" aria-hidden="true">
                {getInitials(user.username)}
              </span>
              <span className="user-chip__copy">
                <small>{user.role === 'admin' ? 'ADMIN · สถิติ' : 'โปรไฟล์ & สถิติ'}</small>
                <strong>{user.username}</strong>
              </span>
            </Link>
          ) : (
            <Link className="button button--outline button--small topbar__auth" to={loginHref}>
              <UserRound size={15} aria-hidden="true" />
              <span>เข้าสู่ระบบ</span>
            </Link>
          )
        )}
        {showCreate && (
          <Link className="button button--dark button--small topbar__cta" to={createHref}>
            <Plus size={17} strokeWidth={2.4} aria-hidden="true" />
            <span>ชวนวิ่ง</span>
          </Link>
        )}
      </div>
    </header>
  );
}
