import { useEffect } from 'react';
import { BrowserRouter, Link, matchPath, useLocation } from 'react-router-dom';
import { ArrowLeft, MapPin } from 'lucide-react';
import { HomePage } from './pages/HomePage';
import { DetailPage } from './pages/DetailPage';
import { CreatePage } from './pages/CreatePage';
import { RegisterPage } from './pages/RegisterPage';
import { LoginPage } from './pages/LoginPage';
import { ProfilePage } from './pages/ProfilePage';
import { AdminPage } from './pages/AdminPage';
import { TopBar } from './components/TopBar';
import { SessionProvider } from './context/SessionContext';
import { usePageSeo } from './lib/seo';

function ScrollToTop() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, [pathname]);
  return null;
}

function NotFoundPage() {
  usePageSeo({
    title: 'ไม่พบหน้านี้ | ชวนวิ่ง',
    description: 'ไม่พบหน้านี้ในชวนวิ่ง กลับไปหาแผนที่กิจกรรมวิ่งได้ที่หน้าแรก',
    path: '/',
    noindex: true,
  });
  return (
    <div className="detail-page">
      <TopBar backToMap />
      <main className="detail-error">
        <span className="detail-error__icon" aria-hidden="true">
          <MapPin size={28} />
        </span>
        <span className="eyebrow">OFF THE ROUTE</span>
        <h1>ไม่พบหน้านี้</h1>
        <p>ลิงก์นี้อาจเปลี่ยนไปแล้ว กลับไปเริ่มหาคนวิ่งข้างกันจากหน้าแผนที่ได้เลย</p>
        <div className="detail-error__actions">
          <Link className="button button--dark" to="/">
            <ArrowLeft size={16} aria-hidden="true" />
            กลับไปหน้าแผนที่
          </Link>
        </div>
      </main>
    </div>
  );
}

function AppRoutes() {
  const location = useLocation();

  if (location.pathname === '/create') return <CreatePage />;
  if (location.pathname === '/login') return <LoginPage />;
  if (location.pathname === '/register') return <RegisterPage />;
  if (location.pathname === '/profile') return <ProfilePage />;
  if (location.pathname === '/admin') return <AdminPage />;

  const editMatch = matchPath('/posts/:postId/edit', location.pathname);
  if (editMatch?.params.postId) {
    return <CreatePage key={`edit-${editMatch.params.postId}`} editPostId={editMatch.params.postId} />;
  }

  const detailMatch = matchPath('/posts/:postId', location.pathname);
  if (detailMatch?.params.postId) {
    return <DetailPage key={detailMatch.params.postId} postId={detailMatch.params.postId} />;
  }

  if (location.pathname === '/' || location.pathname === '') return <HomePage />;

  return <NotFoundPage />;
}

export default function App() {
  return (
    <BrowserRouter>
      <SessionProvider>
        <ScrollToTop />
        <AppRoutes />
      </SessionProvider>
    </BrowserRouter>
  );
}
