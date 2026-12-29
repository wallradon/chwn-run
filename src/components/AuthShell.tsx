import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, Gauge, LockKeyhole, MapPin, UserRound } from 'lucide-react';
import { TopBar } from './TopBar';

interface AuthShellProps {
  mode: 'login' | 'register';
  children: ReactNode;
}

export function AuthShell({ mode, children }: AuthShellProps) {
  const isRegister = mode === 'register';
  return (
    <div className="register-page">
      <TopBar showCreate={false} showAccount={false} />
      <main className="register-shell">
        <section className="register-intro" aria-labelledby="auth-heading">
          <Link className="back-link" to="/">
            <ArrowLeft size={16} aria-hidden="true" />
            กลับไปดูแผนที่กิจกรรม
          </Link>
          <span className="eyebrow">
            <span className="eyebrow__rule" aria-hidden="true" />
            RUNNER ACCOUNT
          </span>
          <h1 id="auth-heading">
            {isRegister ? 'สมัครสมาชิก' : 'เข้าสู่ระบบ'}
            <br />
            <span className="headline-chip">แล้วออกวิ่ง</span>
          </h1>
          <p className="register-intro__lead">
            {isRegister
              ? 'สร้างบัญชีด้วย username และรหัสผ่าน เก็บสถิติการวิ่งของคุณ แล้วออกไปวิ่งด้วยกันกับคอมมูนิตี้'
              : 'กลับมาดูสถิติการวิ่ง จัดการกิจกรรมของคุณ และออกไปวิ่งด้วยกันต่อ'}
          </p>

          <ul className="register-benefits">
            <li>
              <span className="register-benefits__icon" aria-hidden="true">
                <UserRound size={19} />
              </span>
              <div>
                <strong>บัญชีของคุณเอง</strong>
                <p>username ใช้เป็นชื่อผู้ชวนและชื่อผู้เข้าร่วมกิจกรรมโดยไม่ต้องกรอกซ้ำ</p>
              </div>
            </li>
            <li>
              <span className="register-benefits__icon" aria-hidden="true">
                <Gauge size={19} />
              </span>
              <div>
                <strong>สถิติการวิ่งครบในที่เดียว</strong>
                <p>ความเร็วแต่ละรูปแบบการวิ่ง โซนหัวใจ 1–5 และบันทึกประสบการณ์การวิ่งของคุณ</p>
              </div>
            </li>
            <li>
              <span className="register-benefits__icon" aria-hidden="true">
                <LockKeyhole size={19} />
              </span>
              <div>
                <strong>ยืนยันตัวตนด้วย JWT</strong>
                <p>รหัสผ่านถูกแฮชก่อนบันทึก และเซสชันเข้าสู่ระบบใช้โทเคน JWT</p>
              </div>
            </li>
            <li>
              <span className="register-benefits__icon" aria-hidden="true">
                <MapPin size={19} />
              </span>
              <div>
                <strong>กิจกรรมส่วนตัวมีรหัสสุ่มให้</strong>
                <p>สร้างกิจกรรมส่วนตัวได้โดยระบบสุ่มรหัสให้และแสดงเฉพาะเจ้าของ</p>
              </div>
            </li>
          </ul>
        </section>

        <section className="register-card">{children}</section>
      </main>
    </div>
  );
}
