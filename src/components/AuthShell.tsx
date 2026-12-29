import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { TopBar } from './TopBar';

interface AuthShellProps {
  mode: 'login' | 'register';
  children: ReactNode;
}

const LOGIN_SLOGANS = [
  'ไม่ต้องเร็ว แค่ไม่ทิ้งกันก็พอ',
  'วิ่งคนเดียวก็ได้ แต่วิ่งด้วยกันสนุกกว่า',
  'ชวนเพื่อนออกวิ่ง วันธรรมดาก็มีความหมาย',
  'ไม่ต้องเก่ง ไม่ต้องพร้อม แค่ชวนกันออกไปวิ่ง',
];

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

          <ul className="auth-slogans" aria-label="สโลแกนชวนวิ่ง">
            {LOGIN_SLOGANS.map((slogan, index) => (
              <li
                className={`auth-slogan${index === 0 ? ' auth-slogan--dark' : ''}`}
                key={slogan}
              >
                <span className="auth-slogan__index" aria-hidden="true">
                  {String(index + 1).padStart(2, '0')}
                </span>
                <p>{slogan}</p>
              </li>
            ))}
          </ul>
        </section>

        <section className="register-card">{children}</section>
      </main>
    </div>
  );
}
