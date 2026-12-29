import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, rm } from 'node:fs/promises';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const artifactsDir = path.join(root, 'test-results', 'e2e');
const dataFile = path.join(artifactsDir, 'db.json');
const baseUrlEnv = process.env.E2E_BASE_URL;
const E2E_JWT_SECRET = 'e2e-jwt-secret-for-chuan-wing-tests-only-1234567890-abcdef';

if (!baseUrlEnv && !existsSync(path.join(root, 'dist', 'index.html'))) {
  throw new Error('ยังไม่ได้ build หน้าเว็บ — รัน npm run build ก่อน แล้วค่อยรัน npm run test:e2e');
}

function findBrowser() {
  const candidates = [
    process.env.CHROME_PATH,
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  ];
  const found = candidates.filter(Boolean).find((candidate) => existsSync(candidate));
  if (!found) throw new Error('ไม่พบ Chrome หรือ Edge — ตั้งค่า CHROME_PATH ให้ชี้ไปที่เบราว์เซอร์ที่ติดตั้งไว้');
  return found;
}

function getFreePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      const port = typeof address === 'object' && address ? address.port : 0;
      server.close(() => resolve(port));
    });
  });
}

async function waitForHealth(baseUrl, timeoutMs = 15000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(`${baseUrl}/api/health`);
      if (response.ok) return;
    } catch {
      // Server is still starting.
    }
    await new Promise((resolve) => setTimeout(resolve, 150));
  }
  throw new Error('เซิร์ฟเวอร์ทดสอบไม่ตอบสนองภายในเวลาที่กำหนด');
}

async function stopServer(server) {
  if (!server || server.exitCode !== null) return;
  await new Promise((resolve) => {
    const timer = setTimeout(() => {
      server.kill('SIGKILL');
      resolve();
    }, 3000);
    server.once('exit', () => {
      clearTimeout(timer);
      resolve();
    });
    server.kill('SIGTERM');
  });
}

let serverProcess = null;
let browser = null;
let usingExternalServer = Boolean(baseUrlEnv);
let baseUrl = baseUrlEnv || '';
const serverLogs = [];

async function setup() {
  await mkdir(artifactsDir, { recursive: true });
  if (!usingExternalServer) {
    await rm(dataFile, { force: true });
    const port = await getFreePort();
    baseUrl = `http://127.0.0.1:${port}`;
    serverProcess = spawn(process.execPath, ['server/index.mjs'], {
      cwd: root,
      env: {
        ...process.env,
        PORT: String(port),
        HOST: '127.0.0.1',
        RUN_DATA_FILE: dataFile,
        DATA_BACKEND: 'json',
        SUPABASE_URL: '',
        SUPABASE_SERVICE_ROLE_KEY: '',
        SUPABASE_SECRET_KEY: '',
        JWT_SECRET: E2E_JWT_SECRET,
        JWT_EXPIRES_IN: '1h',
        ADMIN_USERNAME: 'admin.e2e',
        ADMIN_PASSWORD: 'AdminE2ePass123!',
      },
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
    });
    serverProcess.stdout.on('data', (chunk) => serverLogs.push(String(chunk)));
    serverProcess.stderr.on('data', (chunk) => serverLogs.push(String(chunk)));
    await waitForHealth(baseUrl);
  } else {
    await waitForHealth(baseUrl);
  }

  browser = await chromium.launch({
    executablePath: findBrowser(),
    headless: true,
    args: ['--no-sandbox'],
  });
}

async function cleanup() {
  if (browser) await browser.close().catch(() => undefined);
  if (!usingExternalServer) await stopServer(serverProcess);
}

const pageErrors = [];

async function openPage(context) {
  const page = await context.newPage();
  page.on('pageerror', (error) => pageErrors.push(`${page.url()} :: ${error.stack || error.message}`));
  page.on('console', (message) => {
    if (message.type() === 'error' && !message.text().includes('Failed to load resource')) {
      pageErrors.push(`console: ${message.text()}`);
    }
  });
  return page;
}

function desktopContext() {
  return browser.newContext({
    viewport: { width: 1440, height: 900 },
    locale: 'th-TH',
    timezoneId: 'Asia/Bangkok',
  });
}

function mobileContext() {
  return browser.newContext({
    viewport: { width: 390, height: 844 },
    locale: 'th-TH',
    timezoneId: 'Asia/Bangkok',
    isMobile: true,
    hasTouch: true,
  });
}

async function expectNoHorizontalOverflow(page) {
  const dimensions = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }));
  assert.equal(
    dimensions.scrollWidth,
    dimensions.clientWidth,
    `พบการเลื่อนแนวนอน: ${dimensions.scrollWidth} > ${dimensions.clientWidth}`,
  );
}

async function waitForPath(page, pathname, next) {
  await page.waitForURL(
    (url) =>
      url.pathname === pathname &&
      (next === undefined || url.searchParams.get('next') === next),
    { timeout: 15000 },
  );
}

async function expectLoggedIn(page, username) {
  await page.locator('.user-chip').waitFor({ state: 'visible', timeout: 10000 });
  assert.ok((await page.locator('.user-chip').innerText()).includes(username));
  const token = await page.evaluate(() => window.localStorage.getItem('chuanwing:jwt'));
  assert.ok(token && token.split('.').length === 3, 'ต้องมี JWT ถูกเก็บไว้หลังเข้าสู่ระบบ');
}

async function fillRegistration(page, { username, password, confirmPassword = password, birthDate = '' }) {
  await page.locator('#register-username').fill(username);
  await page.locator('#register-password').fill(password);
  await page.locator('#register-confirm-password').fill(confirmPassword);
  if (birthDate) await page.locator('#register-birth-date').fill(birthDate);
}

async function submitRegistration(page, data) {
  await fillRegistration(page, data);
  await page.getByRole('button', { name: 'สมัครสมาชิกและเริ่มใช้งาน' }).click();
}

async function submitLogin(page, username, password) {
  await page.locator('#login-username').fill(username);
  await page.locator('#login-password').fill(password);
  await page.getByRole('button', { name: 'เข้าสู่ระบบ', exact: true }).click();
}

async function apiCall(pathname, { method = 'GET', body, token } = {}) {
  const headers = { Accept: 'application/json' };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = `Bearer ${token}`;
  const response = await fetch(`${baseUrl}${pathname}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await response.text();
  let payload = null;
  try {
    payload = text ? JSON.parse(text) : null;
  } catch {
    payload = text;
  }
  return { status: response.status, payload, headers: response.headers };
}

let stepNumber = 0;
async function step(name, fn) {
  stepNumber += 1;
  const started = Date.now();
  try {
    await fn();
    console.log(`✓ ${String(stepNumber).padStart(2, '0')} ${name} (${Date.now() - started} ms)`);
  } catch (error) {
    console.error(`✗ ${String(stepNumber).padStart(2, '0')} ${name}`);
    try {
      const active = browser?.contexts().at(-1)?.pages().at(-1);
      if (active) await active.screenshot({ path: path.join(artifactsDir, 'failure.png'), fullPage: true });
    } catch {
      // Best-effort failure screenshot only.
    }
    throw error;
  }
}

async function run() {
  await setup();
  let geosearchWorked = false;

  // -------------------------------------------------------------------------
  // Public homepage: map, search, filters, preview
  // -------------------------------------------------------------------------
  const homeCtx = await desktopContext();
  const home = await openPage(homeCtx);

  await step('หน้าแรกแสดงแผนที่เฉพาะกิจกรรมสาธารณะ 4 รายการ (ซ่อนส่วนตัว) และปุ่มเข้าสู่ระบบสำหรับผู้ยังไม่มีบัญชี', async () => {
    await home.goto(`${baseUrl}/`, { waitUntil: 'networkidle', timeout: 60000 });
    await home.locator('.event-card').first().waitFor();
    await home.waitForTimeout(1200);
    assert.equal((await home.locator('h1').innerText()).replace(/\s+/g, ' ').trim(), 'วิ่งด้วยกัน มั้ย');
    const brandLogo = home.locator('.brand__mark img');
    assert.equal(await brandLogo.count(), 1);
    assert.equal(await brandLogo.getAttribute('src'), '/logo-runner.png');
    await home.waitForFunction(() => {
      const img = document.querySelector('.brand__mark img');
      return img instanceof HTMLImageElement && img.complete && img.naturalWidth > 0;
    });
    assert.equal(await home.title(), 'ชวนวิ่ง | หาคนวิ่ง หาที่วิ่ง กิจกรรมวิ่งทั่วประเทศ');
    assert.equal(await home.locator('meta[property="og:title"]').getAttribute('content'), 'ชวนวิ่ง');
    assert.match(
      (await home.locator('meta[property="og:description"]').getAttribute('content')) ?? '',
      /หาที่วิ่ง/,
    );
    assert.equal(await home.locator('meta[name="twitter:card"]').getAttribute('content'), 'summary_large_image');
    assert.equal(
      await home.locator('meta[property="og:image"]').getAttribute('content'),
      'https://chwn-run.vercel.app/og-image.png',
    );
    assert.equal(
      await home.locator('link[rel="canonical"]').getAttribute('href'),
      'https://chwn-run.vercel.app/',
    );
    assert.match(await home.locator('.home-seo-copy').innerText(), /หาที่วิ่ง/);
    assert.equal(await home.locator('.event-card').count(), 4);
    assert.equal(await home.locator('.run-pin').count(), 4);
    assert.equal(await home.locator('.run-pin--private').count(), 0);
    assert.equal(await home.locator('.event-card', { hasText: 'Private Long Run' }).count(), 0);
    assert.equal(await home.locator('.run-cluster').count(), 0);
    assert.ok((await home.locator('.leaflet-tile-loaded').count()) > 0);
    assert.match(await home.locator('.topbar__auth').innerText(), /เข้าสู่ระบบ/);
    assert.equal(await home.locator('.user-chip').count(), 0);
    assert.match(
      await home.locator('.topbar__cta').getAttribute('href'),
      /^\/login\?next=%2Fcreate$/,
    );
    await expectNoHorizontalOverflow(home);
    await home.screenshot({ path: path.join(artifactsDir, '01-home-desktop.png') });
  });

  await step('ค้นหา กรองประเภทกิจกรรม และล้างตัวกรองได้ — ผู้เยี่ยมชมไม่เห็นกิจกรรมส่วนตัว', async () => {
    const privateTab = home.locator('.filter-tab', { hasText: 'ส่วนตัว' });
    assert.equal((await privateTab.locator('.filter-tab__count').innerText()).trim(), '0');
    await privateTab.click();
    await home.waitForFunction(() => document.querySelectorAll('.event-card').length === 0);
    assert.equal(await home.locator('.run-pin--private').count(), 0);
    await home.locator('.filter-tab', { hasText: 'ทั้งหมด' }).click();
    await home.waitForFunction(() => document.querySelectorAll('.event-card').length === 4);

    await home.locator('.filter-tab', { hasText: 'ทั้งหมด' }).click();
    await home.locator('.search-box input').fill('ท่าแพ');
    await home.waitForFunction(() => document.querySelectorAll('.event-card').length === 1);
    assert.match(await home.locator('.event-card__title').innerText(), /Tempo 8K/);

    await home.locator('.search-box input').fill('ไม่มีกิจกรรมชื่อนี้แน่นอน');
    await home.locator('.empty-state').waitFor({ state: 'visible' });
    assert.equal(await home.locator('.event-card').count(), 0);
    await home.locator('.map-empty-overlay').waitFor({ state: 'visible' });

    await home.locator('.empty-state').getByRole('button', { name: 'ล้างตัวกรอง' }).click();
    await home.waitForFunction(() => document.querySelectorAll('.event-card').length === 4);
    assert.equal(await home.locator('.run-pin').count(), 4);
    assert.equal(await home.locator('.search-box input').inputValue(), '');
  });

  await step('คลิกหมุดแล้วเปิดการ์ดตัวอย่าง และกด Esc เพื่อปิดได้', async () => {
    await home.locator('.leaflet-marker-icon[title^="ชวนวิ่งอ่างแก้ว"]').click();
    await home.locator('.map-preview').waitFor({ state: 'visible' });
    assert.equal(await home.locator('.map-preview__title').innerText(), 'ชวนวิ่งอ่างแก้ว มช');
    assert.match(await home.locator('.map-preview__facts').innerText(), /6:30–7:15/);
    await home.keyboard.press('Escape');
    await home.locator('.map-preview').waitFor({ state: 'hidden' });

    assert.equal(await home.locator('.leaflet-marker-icon[title^="Private Long Run"]').count(), 0);
    await home.getByTitle('แสดงทุกกิจกรรมบนแผนที่').click();
    await home.waitForTimeout(700);
  });
  await homeCtx.close();

  // -------------------------------------------------------------------------
  // Geolocation: the initial home map should center on the user's position
  // -------------------------------------------------------------------------
  const geoHomeCtx = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    locale: 'th-TH',
    timezoneId: 'Asia/Bangkok',
    geolocation: { latitude: 13.7563, longitude: 100.5018 },
    permissions: ['geolocation'],
  });
  const geoHome = await openPage(geoHomeCtx);
  await step('หน้าแผนที่เริ่มต้นที่ตำแหน่งของผู้ใช้และแสดงหมุดตำแหน่งปัจจุบัน', async () => {
    await geoHome.goto(`${baseUrl}/`, { waitUntil: 'networkidle', timeout: 60000 });
    await geoHome.locator('.event-card').first().waitFor();
    await geoHome.locator('.user-location-pulse').waitFor({ state: 'visible', timeout: 10000 });
    await geoHome.waitForTimeout(900);
    const mapBox = await geoHome.locator('.map-canvas').boundingBox();
    const dotBox = await geoHome.locator('.user-location-pulse').boundingBox();
    assert.ok(mapBox && dotBox, 'ต้องเห็นทั้งแผนที่และหมุดตำแหน่งผู้ใช้');
    const dx = Math.abs(dotBox.x + dotBox.width / 2 - (mapBox.x + mapBox.width / 2));
    const dy = Math.abs(dotBox.y + dotBox.height / 2 - (mapBox.y + mapBox.height / 2));
    assert.ok(dx < 24 && dy < 24, `แผนที่ต้องตั้งกึ่งกลางที่ตำแหน่งผู้ใช้ (dx=${dx}, dy=${dy})`);
    await expectNoHorizontalOverflow(geoHome);
    await geoHome.screenshot({ path: path.join(artifactsDir, '03b-user-location.png') });
  });
  await geoHomeCtx.close();

  // -------------------------------------------------------------------------
  // Public event: login prompt → register → JWT session → join / leave
  // -------------------------------------------------------------------------
  const runnerCtx = await desktopContext();
  const runner = await openPage(runnerCtx);
  const publicPath = '/posts/ang-kaew-morning';

  await step('หน้ารายละเอียดแสดงข้อมูลครบ รวมลิงก์ Google Maps และผู้ยังไม่เข้าสู่ระบบเห็นปุ่มเข้าสู่ระบบ/สมัครสมาชิก', async () => {
    await runner.goto(`${baseUrl}${publicPath}`, { waitUntil: 'networkidle', timeout: 60000 });
    await runner.waitForTimeout(700);
    assert.equal(await runner.locator('.detail-top h1').innerText(), 'ชวนวิ่งอ่างแก้ว มช');
    assert.match(await runner.title(), /ชวนวิ่งอ่างแก้ว มช.*ชวนวิ่ง/);
    assert.equal(await runner.locator('script[data-seo="page"]').count(), 1);
    assert.match(await runner.locator('script[data-seo="page"]').innerText(), /"@type":"Event"/);
    assert.equal(
      await runner.locator('link[rel="canonical"]').getAttribute('href'),
      'https://chwn-run.vercel.app/posts/ang-kaew-morning',
    );
    assert.deepEqual(await runner.locator('.fact-card__top').allInnerTexts(), [
      'วันและเวลา',
      'ความเร็วที่ใช้',
      'ระยะทาง',
      'ระยะเวลา',
    ]);
    const facts = await runner.locator('.fact-card').allInnerTexts();
    assert.match(facts[0], /05:45 น\./);
    assert.match(facts[1], /6:30–7:15 นาที\/กม\./);
    assert.match(facts[2], /5 กม\./);
    assert.match(facts[3], /45 นาที/);
    assert.match(await runner.locator('.detail-text').innerText(), /จ็อกกิ้งสบาย/);
    assert.match(await runner.locator('.location-info').innerText(), /อ่างแก้ว/);

    const mapLinks = await runner
      .locator('a[href*="google.com/maps"]')
      .evaluateAll((links) => links.map((link) => ({ href: link.getAttribute('href'), target: link.getAttribute('target') })));
    assert.equal(mapLinks.length, 2);
    assert.ok(mapLinks.some((link) => link.href.includes('/maps/dir/') && link.href.includes('travelmode=walking')));
    assert.ok(mapLinks.some((link) => link.href.includes('/maps/search/')));
    assert.ok(mapLinks.every((link) => link.target === '_blank'));
    assert.equal(await runner.locator('.join-card__count strong').innerText(), '5');
    assert.equal(await runner.locator('.register-prompt h3').innerText(), 'เข้าสู่ระบบก่อนเข้าร่วม');
    assert.equal(await runner.locator('.join-form').count(), 0);
    assert.equal(await runner.locator('.register-prompt').getByRole('link', { name: 'เข้าสู่ระบบ', exact: true }).count(), 1);
    assert.equal(await runner.locator('.register-prompt').getByRole('link', { name: 'สมัครสมาชิกใหม่' }).count(), 1);
  });

  await step('สมัครสมาชิกจากหน้ารายละเอียด: username/password จำเป็น, วันเกิดไม่บังคับ, ได้ JWT และกลับมาที่กิจกรรมเดิม', async () => {
    await runner.locator('.register-prompt').getByRole('link', { name: 'สมัครสมาชิกใหม่' }).click();
    await waitForPath(runner, '/register', publicPath);
    await runner.locator('#register-username').waitFor({ state: 'visible' });
    assert.equal(await runner.locator('.register-form h2').innerText(), 'สร้างบัญชีนักวิ่ง');
    await runner.screenshot({ path: path.join(artifactsDir, '12-register-desktop.png') });

    await runner.getByRole('button', { name: 'สมัครสมาชิกและเริ่มใช้งาน' }).click();
    await runner.locator('#register-username-error').waitFor({ state: 'visible' });
    await runner.locator('#register-password-error').waitFor({ state: 'visible' });
    assert.match(await runner.locator('#register-username-error').innerText(), /3–24/);
    assert.match(await runner.locator('#register-password-error').innerText(), /8–128/);
    assert.ok(runner.url().includes('/register?next='));

    await fillRegistration(runner, {
      username: 'mali.run',
      password: 'StrongPass1',
      confirmPassword: 'MismatchPass1',
    });
    await runner.getByRole('button', { name: 'สมัครสมาชิกและเริ่มใช้งาน' }).click();
    await runner.locator('#register-confirm-error').waitFor({ state: 'visible' });
    assert.match(await runner.locator('#register-confirm-error').innerText(), /ไม่ตรงกัน/);

    await runner.locator('#register-confirm-password').fill('StrongPass1');
    await runner.getByRole('button', { name: 'แสดงรหัสผ่าน' }).click();
    assert.equal(await runner.locator('#register-password').getAttribute('type'), 'text');
    assert.equal(await runner.locator('#register-confirm-password').getAttribute('type'), 'text');
    assert.equal(await runner.locator('#register-birth-date').inputValue(), '');
    await runner.getByRole('button', { name: 'สมัครสมาชิกและเริ่มใช้งาน' }).click();

    await waitForPath(runner, publicPath);
    await runner.locator('.join-form').waitFor({ state: 'visible', timeout: 10000 });
    await expectLoggedIn(runner, 'mali.run');
    assert.match(await runner.locator('.join-as').innerText(), /mali\.run/);
    assert.equal(await runner.locator('#join-name').count(), 0);
  });

  await step('ผู้ใช้ที่สมัครแล้วเข้าร่วมกิจกรรมสาธารณะด้วย username รีโหลดแล้วยังอยู่ และออกได้', async () => {
    await runner.getByRole('button', { name: 'เข้าร่วมกิจกรรม' }).click();
    await runner.locator('.join-state h3').waitFor({ state: 'visible', timeout: 10000 });
    assert.equal(await runner.locator('.join-state h3').innerText(), 'คุณเข้าร่วมแล้ว');
    assert.equal(await runner.locator('.join-card__count strong').innerText(), '6');
    assert.ok((await runner.locator('.participant-row__name').allInnerTexts()).includes('mali.run'));

    await runner.reload({ waitUntil: 'networkidle' });
    await runner.locator('.join-state h3').waitFor({ state: 'visible', timeout: 10000 });
    assert.equal(await runner.locator('.join-state h3').innerText(), 'คุณเข้าร่วมแล้ว');
    assert.equal(await runner.locator('.join-card__count strong').innerText(), '6');
    await expectLoggedIn(runner, 'mali.run');

    await runner.getByRole('button', { name: 'ออกจากกิจกรรม' }).click();
    await runner.locator('.confirm-strip').getByRole('button', { name: 'ออกจากกิจกรรม' }).click();
    await runner.locator('.join-form').waitFor({ state: 'visible', timeout: 10000 });
    assert.equal(await runner.locator('.join-card__count strong').innerText(), '5');
    assert.match(await runner.locator('.join-as').innerText(), /mali\.run/);
    assert.equal(await runner.locator('#join-name').count(), 0);
  });

  await step('มีรหัสชวนเพื่อน? กรอกจากหน้าแรกเพื่อเข้าห้องส่วนตัวได้ รหัสผิดไม่พาเข้า รหัสถูกพาเข้าห้องทันที', async () => {
    await runner.goto(`${baseUrl}/`, { waitUntil: 'networkidle', timeout: 60000 });
    await runner.locator('.event-card').first().waitFor();
    assert.equal(await runner.locator('.event-card', { hasText: 'Private Long Run' }).count(), 0);

    await runner.locator('.home-join-code-button').click();
    await runner.locator('.join-code-dialog').waitFor({ state: 'visible' });
    assert.equal(await runner.locator('#home-join-code').evaluate((el) => el === document.activeElement), true);
    await runner.locator('#home-join-code').fill('NOPE1');
    await runner.getByRole('button', { name: 'เข้าร่วมห้องส่วนตัว', exact: true }).click();
    await runner.locator('#home-join-code-error').waitFor({ state: 'visible', timeout: 10000 });
    assert.match(await runner.locator('#home-join-code-error').innerText(), /รหัสเข้าร่วมไม่ถูกต้อง/);
    assert.equal(await runner.locator('.join-code-dialog').count(), 1);
    await runner.screenshot({ path: path.join(artifactsDir, '03c-home-join-code.png') });

    await runner.locator('#home-join-code').fill('chrun-70');
    await runner.getByRole('button', { name: 'เข้าร่วมห้องส่วนตัว', exact: true }).click();
    await waitForPath(runner, '/posts/nimman-long-run');
    await runner.locator('.join-state h3').waitFor({ state: 'visible', timeout: 10000 });
    assert.equal(await runner.locator('.join-state h3').innerText(), 'คุณเข้าร่วมแล้ว');
    assert.equal(await runner.locator('.join-card__count strong').innerText(), '4');
    assert.match(await runner.locator('.flash').innerText(), /เข้าร่วมกิจกรรมแล้ว/);

    await runner.goto(`${baseUrl}/`, { waitUntil: 'networkidle', timeout: 60000 });
    await runner.locator('.event-card').first().waitFor();
    await runner.waitForTimeout(800);
    assert.equal(await runner.locator('.event-card').count(), 5);
    assert.equal(await runner.locator('.event-card', { hasText: 'Private Long Run' }).count(), 1);
    assert.equal(await runner.locator('.run-pin--private').count(), 1);

    await runner.locator('.event-card', { hasText: 'Private Long Run' }).click();
    await waitForPath(runner, '/posts/nimman-long-run');
    await runner.locator('.join-state h3').waitFor({ state: 'visible', timeout: 10000 });
    await runner.getByRole('button', { name: 'ออกจากกิจกรรม', exact: true }).click();
    await runner.locator('.confirm-strip').getByRole('button', { name: 'ออกจากกิจกรรม', exact: true }).click();
    await runner.locator('.join-form').waitFor({ state: 'visible', timeout: 10000 });
    assert.equal(await runner.locator('.join-card__count strong').innerText(), '3');
  });
  await runnerCtx.close();

  // -------------------------------------------------------------------------
  // Anonymous visitors can enter a code, sign in, then the room opens itself
  // -------------------------------------------------------------------------
  const codeRedirectCtx = await desktopContext();
  const codeRedirect = await openPage(codeRedirectCtx);
  await step('ผู้เยี่ยมชมกรอกรหัสก่อนเข้าสู่ระบบ: ส่งรหัสต่อผ่านหน้า login แล้วพาเข้าห้องส่วนตัวทันที', async () => {
    await codeRedirect.goto(`${baseUrl}/`, { waitUntil: 'networkidle', timeout: 60000 });
    await codeRedirect.locator('.event-card').first().waitFor();
    await codeRedirect.locator('.home-join-code-button').click();
    await codeRedirect.locator('#home-join-code').fill('chrun70');
    await codeRedirect.getByRole('button', { name: 'เข้าสู่ระบบแล้วเข้าร่วม', exact: true }).click();
    await waitForPath(codeRedirect, '/login', '/');
    await codeRedirect.locator('#login-username').waitFor({ state: 'visible' });
    await submitLogin(codeRedirect, 'mali.run', 'StrongPass1');
    await codeRedirect.waitForURL((url) => url.pathname === '/posts/nimman-long-run', { timeout: 20000 });
    await codeRedirect.locator('.join-state h3').waitFor({ state: 'visible', timeout: 10000 });
    assert.equal(await codeRedirect.locator('.join-state h3').innerText(), 'คุณเข้าร่วมแล้ว');
    assert.equal(await codeRedirect.locator('.join-card__count strong').innerText(), '4');
    assert.match(await codeRedirect.locator('.flash').innerText(), /เข้าร่วมกิจกรรมแล้ว/);
    await expectLoggedIn(codeRedirect, 'mali.run');
    await codeRedirect.getByRole('button', { name: 'ออกจากกิจกรรม', exact: true }).click();
    await codeRedirect.locator('.confirm-strip').getByRole('button', { name: 'ออกจากกิจกรรม', exact: true }).click();
    await codeRedirect.locator('.join-form').waitFor({ state: 'visible', timeout: 10000 });
    assert.equal(await codeRedirect.locator('.join-card__count strong').innerText(), '3');
  });
  await codeRedirectCtx.close();

  // -------------------------------------------------------------------------
  // Mobile account: private event with generated code + running stats profile
  // -------------------------------------------------------------------------
  const mobileCtx = await mobileContext();
  const mobile = await openPage(mobileCtx);

  await step('กิจกรรมส่วนตัวบนมือถือ: สมัครสมาชิกก่อน แล้วรหัสผิดถูกปฏิเสธ รหัสถูก (ไม่สนตัวพิมพ์/ขีด) จึงเข้าร่วมได้', async () => {
    await mobile.goto(`${baseUrl}/posts/nimman-long-run`, { waitUntil: 'networkidle', timeout: 60000 });
    await mobile.waitForTimeout(700);
    await expectNoHorizontalOverflow(mobile);
    assert.equal(await mobile.locator('.register-prompt h3').innerText(), 'เข้าสู่ระบบก่อนเข้าร่วม');
    await mobile.locator('.register-prompt').getByRole('link', { name: 'สมัครสมาชิกใหม่' }).click();
    await waitForPath(mobile, '/register', '/posts/nimman-long-run');
    await submitRegistration(mobile, {
      username: 'tonkla.run',
      password: 'RunnerPass1',
      confirmPassword: 'RunnerPass1',
      birthDate: '1995-03-14',
    });
    await waitForPath(mobile, '/posts/nimman-long-run');
    await mobile.locator('#join-code').waitFor({ state: 'visible', timeout: 10000 });
    await expectLoggedIn(mobile, 'tonkla.run');
    assert.equal(await mobile.locator('#join-code').getAttribute('type'), 'password');
    assert.match(await mobile.locator('.join-as').innerText(), /tonkla\.run/);
    await expectNoHorizontalOverflow(mobile);

    await mobile.locator('#join-code').fill('NOPE1');
    await mobile.getByRole('button', { name: 'เข้าร่วมกิจกรรม' }).click();
    await mobile.locator('#join-code-error').waitFor({ state: 'visible', timeout: 10000 });
    assert.equal(await mobile.locator('.join-card__count strong').innerText(), '3');

    await mobile.locator('button[aria-label="แสดงรหัส"]').click();
    assert.equal(await mobile.locator('#join-code').getAttribute('type'), 'text');
    await mobile.locator('#join-code').fill('chrun70');
    await mobile.getByRole('button', { name: 'เข้าร่วมกิจกรรม' }).click();
    await mobile.locator('.join-state h3').waitFor({ state: 'visible', timeout: 10000 });
    assert.equal(await mobile.locator('.join-state h3').innerText(), 'คุณเข้าร่วมแล้ว');
    assert.equal(await mobile.locator('.join-card__count strong').innerText(), '4');
    assert.ok((await mobile.locator('.participant-row__name').allInnerTexts()).includes('tonkla.run'));
    await mobile.evaluate(() => window.scrollTo(0, 0));
    await mobile.waitForTimeout(300);
    await mobile.screenshot({ path: path.join(artifactsDir, '03-private-mobile-joined.png'), fullPage: true });

    // A private run appears on the combined map only for members.
    await mobile.goto(`${baseUrl}/`, { waitUntil: 'networkidle', timeout: 60000 });
    await mobile.locator('.event-card').first().waitFor();
    await mobile.waitForTimeout(900);
    assert.equal(await mobile.locator('.event-card').count(), 5);
    assert.equal(await mobile.locator('.event-card', { hasText: 'Private Long Run' }).count(), 1);
    assert.equal(await mobile.locator('.run-pin--private').count(), 1);
    await mobile.locator('.event-card', { hasText: 'Private Long Run' }).click();
    await waitForPath(mobile, '/posts/nimman-long-run');
    await mobile.locator('.join-state h3').waitFor({ state: 'visible', timeout: 10000 });

    await mobile.reload({ waitUntil: 'networkidle' });
    await mobile.locator('.join-state h3').waitFor({ state: 'visible', timeout: 10000 });
    assert.equal(await mobile.locator('.join-state h3').innerText(), 'คุณเข้าร่วมแล้ว');
    assert.equal(await mobile.locator('.join-card__count strong').innerText(), '4');
    await expectLoggedIn(mobile, 'tonkla.run');
    await mobile.getByRole('button', { name: 'ออกจากกิจกรรม' }).click();
    await mobile.locator('.confirm-strip').getByRole('button', { name: 'ออกจากกิจกรรม' }).click();
    await mobile.locator('.join-form').waitFor({ state: 'visible', timeout: 10000 });
    assert.equal(await mobile.locator('.join-card__count strong').innerText(), '3');
    await mobile.goto(`${baseUrl}/`, { waitUntil: 'networkidle', timeout: 60000 });
    await mobile.locator('.event-card').first().waitFor();
    await mobile.waitForTimeout(500);
    assert.equal(await mobile.locator('.event-card').count(), 4);
    assert.equal(await mobile.locator('.event-card', { hasText: 'Private Long Run' }).count(), 0);
    assert.equal(await mobile.locator('.run-pin--private').count(), 0);
  });

  await step('หน้าสถิติการวิ่ง: บันทึกความเร็ว 5 รูปแบบ โซนหัวใจ 1–5 รายละเอียด และวันเกิดที่กรอกไว้', async () => {
    await mobile.locator('.user-chip').click();
    await waitForPath(mobile, '/profile');
    await mobile.locator('#profile-pace-easy').waitFor({ state: 'visible' });
    await expectNoHorizontalOverflow(mobile);
    assert.equal((await mobile.locator('#profile-birth-date').inputValue()), '1995-03-14');
    assert.equal(await mobile.locator('.runner-summary').innerText().then((text) => text.includes('ยังไม่ระบุ')), true);

    const paces = {
      easy: '6:30–7:00',
      long: '6:45–7:30',
      tempo: '5:45–6:15',
      interval: '5:00–5:30',
      recovery: '7:15–8:00',
    };
    for (const [key, value] of Object.entries(paces)) {
      await mobile.locator(`#profile-pace-${key}`).fill(value);
    }

    // Invalid zones first: max <= min, and a half-filled zone.
    await mobile.locator('#profile-zone-1-min').fill('120');
    await mobile.locator('#profile-zone-1-max').fill('110');
    await mobile.locator('#profile-zone-2-min').fill('100');
    await mobile.getByRole('button', { name: 'บันทึกสถิติการวิ่ง' }).click();
    await mobile.locator('#profile-zone-1-error').waitFor({ state: 'visible', timeout: 10000 });
    assert.match(await mobile.locator('#profile-zone-1-error').innerText(), /มากกว่าค่าต่ำสุด/);
    assert.match(await mobile.locator('#profile-zone-2-error').innerText(), /กรอกช่วงต่ำสุดและสูงสุดให้ครบ/);
    assert.equal(await mobile.locator('.profile-saved').count(), 0);

    const zones = [
      [93, 112],
      [112, 131],
      [131, 150],
      [150, 169],
      [169, 188],
    ];
    for (let index = 0; index < zones.length; index += 1) {
      await mobile.locator(`#profile-zone-${index + 1}-min`).fill(String(zones[index][0]));
      await mobile.locator(`#profile-zone-${index + 1}-max`).fill(String(zones[index][1]));
    }
    const details = 'วิ่งมาแล้ว 2 ปี เป้าหมายคือ 10K ใน 60 นาที และอยากวิ่งเทรลให้สนุกขึ้น';
    await mobile.locator('#profile-details').fill(details);
    await mobile.getByRole('button', { name: 'บันทึกสถิติการวิ่ง' }).click();
    await mobile.locator('.profile-saved').waitFor({ state: 'visible', timeout: 10000 });

    const summaryText = await mobile.locator('.runner-summary').innerText();
    for (const value of Object.values(paces)) assert.ok(summaryText.includes(value), `summary missing ${value}`);
    for (const value of ['93–112 bpm', '112–131 bpm', '131–150 bpm', '150–169 bpm', '169–188 bpm']) {
      assert.ok(summaryText.includes(value), `summary missing ${value}`);
    }
    assert.ok(summaryText.includes(details));
    assert.match(summaryText, /อายุ \d+ ปี/);
    assert.match(summaryText, /14 มีนาคม 2538/);
    await mobile.evaluate(() => window.scrollTo(0, 0));
    await mobile.waitForTimeout(250);
    await mobile.screenshot({ path: path.join(artifactsDir, '13-profile-mobile.png'), fullPage: true });

    await mobile.reload({ waitUntil: 'networkidle' });
    await mobile.locator('.runner-summary').waitFor({ state: 'visible', timeout: 10000 });
    const persisted = await mobile.locator('.runner-summary').innerText();
    for (const value of Object.values(paces)) assert.ok(persisted.includes(value), `persisted summary missing ${value}`);
    assert.ok(persisted.includes('93–112 bpm'));
    assert.ok(persisted.includes(details));
    await expectLoggedIn(mobile, 'tonkla.run');

    const serverUser = await mobile.evaluate(async () => {
      const token = window.localStorage.getItem('chuanwing:jwt');
      const response = await fetch('/api/auth/me', { headers: { Authorization: `Bearer ${token}` } });
      return (await response.json()).user;
    });
    assert.equal(serverUser.username, 'tonkla.run');
    assert.equal(serverUser.birthDate, '1995-03-14');
    assert.deepEqual(serverUser.running.paces, paces);
    assert.deepEqual(serverUser.running.heartRateZones, zones.map(([min, max]) => ({ min, max })));
    assert.equal(serverUser.running.details, details);
    assert.equal(Object.hasOwn(serverUser, 'passwordHash'), false);

    await mobile.getByRole('button', { name: 'ออกจากระบบ' }).click();
    await waitForPath(mobile, '/');
    await mobile.locator('.topbar__auth').waitFor({ state: 'visible' });
    assert.equal(await mobile.locator('.user-chip').count(), 0);
    assert.equal(await mobile.evaluate(() => window.localStorage.getItem('chuanwing:jwt')), null);
  });
  await mobileCtx.close();

  // -------------------------------------------------------------------------
  // Create public event as a registered host, cluster & delete
  // -------------------------------------------------------------------------
  const hostCtx = await desktopContext();
  const host = await openPage(hostCtx);
  let publicCreatedUrl = '';

  await step('ยังไม่เข้าสู่ระบบ: เข้าหน้าสร้างกิจกรรมจะพาไปหน้า login และลิงก์ไปสมัครสมาชิกยังคง next=/create ไว้', async () => {
    await host.goto(`${baseUrl}/create`, { waitUntil: 'networkidle', timeout: 60000 });
    await waitForPath(host, '/login', '/create');
    await host.locator('#login-username').waitFor({ state: 'visible' });
    assert.equal(await host.locator('.register-form h2').innerText(), 'เข้าสู่ระบบ');
    assert.equal(await host.locator('.register-benefits').count(), 0);
    assert.deepEqual(await host.locator('.auth-slogan p').allInnerTexts(), [
      'ไม่ต้องเร็ว แค่ไม่ทิ้งกันก็พอ',
      'วิ่งคนเดียวก็ได้ แต่วิ่งด้วยกันสนุกกว่า',
      'ชวนเพื่อนออกวิ่ง วันธรรมดาก็มีความหมาย',
      'ไม่ต้องเก่ง ไม่ต้องพร้อม แค่ชวนกันออกไปวิ่ง',
    ]);
    assert.equal((await host.locator('.auth-slogans').innerText()).includes('JWT'), false);
    assert.equal(/JWT|แฮช|เซสชัน|API|เซิร์ฟเวอร์|ฐานข้อมูล/.test(await host.locator('body').innerText()), false);
    await host.screenshot({ path: path.join(artifactsDir, '12b-login-desktop.png') });
    await host.locator('.auth-switch').getByRole('link', { name: 'สมัครสมาชิก' }).click();
    await waitForPath(host, '/register', '/create');
    assert.equal(await host.locator('.register-benefits').count(), 0);
    assert.equal(await host.locator('.auth-slogan').count(), 4);
    assert.equal((await host.locator('.auth-slogans').innerText()).includes('JWT'), false);
    assert.equal(/JWT|แฮช|เซสชัน|API|เซิร์ฟเวอร์|ฐานข้อมูล/.test(await host.locator('body').innerText()), false);
    await submitRegistration(host, {
      username: 'host.run',
      password: 'HostPass123',
      confirmPassword: 'HostPass123',
    });
    await waitForPath(host, '/create');
    await host.locator('#run-title').waitFor({ state: 'visible' });
    await expectLoggedIn(host, 'host.run');
    assert.equal(await host.locator('#run-host-name').count(), 0);
    assert.match(await host.locator('.create-host-preview').innerText(), /host\.run/);
    assert.match(await host.locator('.create-host-preview').innerText(), /จากบัญชีที่คุณเข้าสู่ระบบ/);
  });

  await step('ฟอร์มสร้างกิจกรรมตรวจช่องบังคับ จัดลำดับความสำคัญ และโฟกัสช่องแรกที่ผิด', async () => {
    assert.match(await host.locator('#run-starts-at-hint').innerText(), /Asia\/Bangkok/);
    await host.getByRole('button', { name: 'เผยแพร่กิจกรรม' }).click();
    await host.locator('.form-alert').waitFor({ state: 'visible' });
    assert.equal(await host.locator('.field-error').count(), 6);
    const errors = await host.locator('.field-error').allInnerTexts();
    for (const phrase of ['ชื่อกิจกรรม', 'รายละเอียด', 'ความเร็ว', 'ระยะทางหรือระยะเวลา', 'สถานที่', 'ปักหมุด']) {
      assert.ok(errors.some((text) => text.includes(phrase)), `missing validation phrase ${phrase}`);
    }
    assert.equal(await host.evaluate(() => document.activeElement?.id), 'run-title');
    await host.screenshot({ path: path.join(artifactsDir, '04-create-validation.png') });
  });

  await step('สร้างกิจกรรมสาธารณะในชื่อ username และค้นหาสถานที่จากNominatimได้', async () => {
    await host.locator('#run-title').fill('ชวนวิ่งทดสอบรอบเช้า');
    await host.locator('#run-details').fill('วิ่งสบาย ๆ รอบสวน พบกันที่ลานด้านหน้า ไม่ทิ้งกันเลยนะ');
    await host.locator('#run-pace').fill('6:30–7:00 นาที/กม.');
    await host.locator('#run-distance').fill('5');

    // Nominatim is an external free service; if it is unavailable the flow
    // still works by clicking the map instead.
    await host.locator('#location-search').fill('อ่างแก้ว มช');
    await host.getByRole('button', { name: 'ค้นหา', exact: true }).click();
    try {
      await host.locator('.geo-result').first().waitFor({ state: 'visible', timeout: 15000 });
      geosearchWorked = true;
    } catch {
      geosearchWorked = false;
    }
    if (geosearchWorked) {
      assert.match(await host.locator('.geo-result').first().innerText(), /อ่างแก้ว/);
      await host.locator('.geo-result').first().click();
      assert.ok((await host.locator('#run-location-name').inputValue()).length >= 2);
      assert.ok((await host.locator('#run-location-address').inputValue()).length >= 2);
    } else {
      console.warn('  (ข้ามการค้นหาสถานที่ออนไลน์ เพราะบริการภายนอกไม่ตอบสนอง)');
    }

    if ((await host.locator('.location-picker .run-pin').count()) === 0) {
      await host.locator('.location-picker__canvas').click({ position: { x: 310, y: 170 } });
    }
    await host.locator('.location-picker__coords').waitFor({ state: 'visible' });
    assert.equal(await host.locator('.location-picker .run-pin').count(), 1);
    await host.locator('#run-location-name').fill('ลานทดสอบริมสวน');

    await host.getByRole('button', { name: 'เผยแพร่กิจกรรม' }).click();
    await host.waitForURL(/\/posts\/[0-9a-f-]+$/, { timeout: 15000 });
    publicCreatedUrl = host.url();
    await host.waitForLoadState('networkidle');
    await host.waitForTimeout(700);

    assert.match(await host.locator('.flash').innerText(), /เผยแพร่แล้ว/);
    assert.equal(await host.locator('.detail-top h1').innerText(), 'ชวนวิ่งทดสอบรอบเช้า');
    assert.match(await host.locator('.detail-host').innerText(), /ชวนโดย\s+host\.run/);
    assert.equal(await host.locator('.join-state h3').innerText(), 'คุณเป็นผู้ชวนกิจกรรมนี้');
    assert.equal(await host.locator('.join-card__count strong').innerText(), '1');
    assert.equal(await host.locator('.owner-code').count(), 0);
    assert.match(await host.locator('.fact-card').nth(2).innerText(), /5 กม\./);
    assert.match(await host.locator('.fact-card').nth(3).innerText(), /ไม่กำหนด/);
    assert.match(await host.locator('.fact-card').nth(0).innerText(), /Asia\/Bangkok/);
    await host.screenshot({ path: path.join(artifactsDir, '05-detail-owner-created.png'), fullPage: true });
  });

  await step('กิจกรรมใหม่ขึ้นบนหน้าแรกทันที และหมุดที่ใกล้กันถูกรวมเป็นคลัสเตอร์', async () => {
    await host.locator('.back-link').first().click();
    await waitForPath(host, '/');
    await host.locator('.event-card').first().waitFor();
    await host.waitForTimeout(1500);
    assert.equal(await host.locator('.event-card').count(), 5);
    assert.equal(await host.getByRole('heading', { name: 'ชวนวิ่งทดสอบรอบเช้า' }).count(), 1);
    if (geosearchWorked) {
      assert.equal(await host.locator('.run-cluster').count(), 1);
      assert.equal(await host.locator('.run-cluster').innerText(), '2');
      await host.screenshot({ path: path.join(artifactsDir, '06-home-with-cluster.png') });
      await host.locator('.run-cluster-shell').click();
      await host.waitForTimeout(900);
      assert.ok((await host.locator('.run-pin').count()) >= 2);
    } else {
      assert.ok((await host.locator('.run-pin').count()) >= 4);
    }
  });

  await step('เจ้าของแก้ไขรายละเอียดกิจกรรมของตัวเองได้ ความเร็วเว้นว่างถูกคำนวณจากเวลาและระยะทาง', async () => {
    await host.locator('.event-card', { hasText: 'ชวนวิ่งทดสอบรอบเช้า' }).click();
    await host.waitForURL(publicCreatedUrl);
    await host.waitForLoadState('networkidle');
    await host.waitForTimeout(500);

    const editLink = host.locator('.owner-card').getByRole('link', { name: 'แก้ไขกิจกรรม' });
    assert.equal(await editLink.count(), 1);
    const editPath = `${new URL(publicCreatedUrl).pathname}/edit`;
    await editLink.click();
    await waitForPath(host, editPath);
    await host.locator('#run-title').waitFor({ state: 'visible' });
    assert.equal(await host.locator('#run-title').inputValue(), 'ชวนวิ่งทดสอบรอบเช้า');
    assert.equal(await host.locator('#run-distance').inputValue(), '5');
    assert.equal(await host.locator('#run-duration').inputValue(), '');
    assert.match(await host.locator('#run-starts-at-hint').innerText(), /Asia\/Bangkok/);
    assert.match(await host.locator('.create-head h1').innerText(), /แก้ไขกิจกรรม/);

    await host.locator('#run-title').fill('ชวนวิ่งทดสอบรอบเช้า (แก้ไขแล้ว)');
    await host.locator('#run-details').fill('รายละเอียดกิจกรรมที่เจ้าของแก้ไขเอง วิ่งสบาย ๆ ไม่ทิ้งกัน');
    await host.locator('#run-pace').fill('');
    await host.locator('#run-distance').fill('4');
    await host.locator('#run-duration').fill('32');
    assert.match(await host.locator('#run-pace-hint').innerText(), /8:00 นาที\/กม\./);
    await host.screenshot({ path: path.join(artifactsDir, '05b-owner-edit.png'), fullPage: true });

    await host.getByRole('button', { name: 'บันทึกการแก้ไข' }).click();
    await host.waitForURL(publicCreatedUrl, { timeout: 15000 });
    await host.waitForLoadState('networkidle');
    await host.locator('.detail-top h1').waitFor({ state: 'visible' });
    assert.equal(await host.locator('.detail-top h1').innerText(), 'ชวนวิ่งทดสอบรอบเช้า (แก้ไขแล้ว)');
    assert.match(await host.locator('.detail-text').innerText(), /เจ้าของแก้ไขเอง/);
    const editedFacts = await host.locator('.fact-card').allInnerTexts();
    assert.match(editedFacts[0], /Asia\/Bangkok/);
    assert.match(editedFacts[1], /8:00 นาที\/กม\./);
    assert.match(editedFacts[2], /4 กม\./);
    assert.match(editedFacts[3], /32 นาที/);
    assert.match(await host.locator('.flash').innerText(), /บันทึกการแก้ไขกิจกรรมแล้ว/);
    await host.screenshot({ path: path.join(artifactsDir, '05c-owner-edited-detail.png'), fullPage: true });

    await host.locator('.back-link').first().click();
    await waitForPath(host, '/');
    await host.locator('.event-card').first().waitFor({ state: 'visible' });
    assert.equal(await host.locator('.event-card', { hasText: 'ชวนวิ่งทดสอบรอบเช้า (แก้ไขแล้ว)' }).count(), 1);
  });

  await step('เจ้าของลบกิจกรรมของตัวเอง รีโหลดหน้าแล้ว และออกจากระบบ/เข้าสู่ระบบด้วย username+password ได้', async () => {
    await host.locator('.event-card', { hasText: 'ชวนวิ่งทดสอบรอบเช้า' }).click();
    await host.waitForURL(publicCreatedUrl);
    await host.waitForLoadState('networkidle');
    await host.waitForTimeout(500);
    await host.getByRole('button', { name: 'ลบกิจกรรม' }).click();
    await host.getByRole('button', { name: 'ยืนยันการลบ' }).click();
    await waitForPath(host, '/');
    await host.locator('.toast').waitFor({ state: 'visible' });
    await host.waitForTimeout(900);
    assert.equal(await host.locator('.event-card').count(), 4);
    assert.equal(await host.locator('.run-pin').count(), 4);
    assert.equal(await host.locator('.run-cluster').count(), 0);

    await host.locator('.user-chip').click();
    await waitForPath(host, '/profile');
    await host.getByRole('button', { name: 'ออกจากระบบ' }).click();
    await waitForPath(host, '/');
    await host.locator('.topbar__auth').waitFor({ state: 'visible' });
    assert.equal(await host.locator('.user-chip').count(), 0);

    await host.goto(`${baseUrl}/login?next=%2Fprofile`, { waitUntil: 'networkidle', timeout: 60000 });
    await host.locator('#login-username').waitFor({ state: 'visible' });
    await submitLogin(host, 'host.run', 'WrongPass999');
    await host.locator('.inline-alert').waitFor({ state: 'visible', timeout: 10000 });
    assert.match(await host.locator('.inline-alert').innerText(), /username หรือรหัสผ่านไม่ถูกต้อง/);
    assert.ok(host.url().includes('/login?next='));
    await submitLogin(host, 'HOST.RUN', 'HostPass123');
    await waitForPath(host, '/profile');
    await host.locator('#profile-pace-easy').waitFor({ state: 'visible' });
    await expectLoggedIn(host, 'host.run');
  });
  await hostCtx.close();

  // -------------------------------------------------------------------------
  // Private event: automatic code, owner-only reveal, copy, mobile join
  // -------------------------------------------------------------------------
  const privateHostCtx = await desktopContext();
  await privateHostCtx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: baseUrl });
  const privateHost = await openPage(privateHostCtx);
  let createdPrivateUrl = '';
  let privateJoinCode = '';

  await step('สมัครสมาชิกเจ้าของกิจกรรมผ่านหน้า login/register ก่อนเข้าฟอร์มสร้างกิจกรรม', async () => {
    await privateHost.goto(`${baseUrl}/create`, { waitUntil: 'networkidle', timeout: 60000 });
    await waitForPath(privateHost, '/login', '/create');
    await privateHost.locator('.auth-switch').getByRole('link', { name: 'สมัครสมาชิก' }).click();
    await waitForPath(privateHost, '/register', '/create');
    await submitRegistration(privateHost, {
      username: 'private.host',
      password: 'PrivatePass1',
      confirmPassword: 'PrivatePass1',
    });
    await waitForPath(privateHost, '/create');
    await privateHost.locator('.create-host-preview').waitFor({ state: 'visible' });
    assert.match(await privateHost.locator('.create-host-preview').innerText(), /private\.host/);
  });

  await step('สร้างกิจกรรมส่วนตัว: ไม่มีช่องตั้งรหัสเอง ระบบสุ่มรหัส แสดงเฉพาะเจ้าของ และคัดลอกได้', async () => {
    await privateHost.locator('#run-title').fill('Private Tempo ทดสอบระบบ');
    await privateHost.locator('#run-details').fill('ซ้อมเทมโปแบบกลุ่มปิด วิ่งด้วยกันเป็นเพื่อน ไม่ทิ้งกัน');
    await privateHost.locator('#run-pace').fill('5:45–6:15 นาที/กม.');
    await privateHost.locator('#run-duration').fill('40');
    await privateHost.locator('#run-location-name').fill('ลานหน้าประตูท่าแพ');
    await privateHost.locator('.location-picker__canvas').click({ position: { x: 380, y: 160 } });
    await privateHost.locator('.location-picker__coords').waitFor({ state: 'visible' });

    await privateHost.locator('label.visibility-option', { hasText: 'ส่วนตัว' }).click();
    assert.equal(await privateHost.locator('#run-join-code').count(), 0);
    await privateHost.locator('.create-code-auto').waitFor({ state: 'visible' });
    assert.match(await privateHost.locator('.create-code-auto').innerText(), /มีรหัสสำหรับชวนเพื่อน/);
    await privateHost.evaluate(() => window.scrollTo(0, 0));
    await privateHost.waitForTimeout(250);
    await privateHost.screenshot({ path: path.join(artifactsDir, '07-create-private.png'), fullPage: true });

    await privateHost.getByRole('button', { name: 'เผยแพร่กิจกรรม' }).click();
    await privateHost.waitForURL(/\/posts\/[0-9a-f-]+$/, { timeout: 15000 });
    createdPrivateUrl = privateHost.url();
    await privateHost.waitForLoadState('networkidle');
    await privateHost.waitForTimeout(700);
    assert.match(await privateHost.locator('.detail-host').innerText(), /ชวนโดย\s+private\.host/);
    assert.equal(await privateHost.locator('.join-state h3').innerText(), 'คุณเป็นผู้ชวนกิจกรรมนี้');
    assert.match(await privateHost.locator('.detail-hero__badges').innerText(), /กิจกรรมส่วนตัว/);
    assert.equal(await privateHost.locator('.join-card__count strong').innerText(), '1');

    const displayedCode = (await privateHost.locator('.owner-code__value').innerText()).trim();
    assert.match(displayedCode, /^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{4}-[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{4}$/);
    privateJoinCode = displayedCode.replace('-', '');
    await privateHost.locator('.owner-code__copy').click();
    await privateHost.locator('.owner-code__copy', { hasText: 'คัดลอกแล้ว' }).waitFor({ state: 'visible' });
    assert.equal(await privateHost.evaluate(() => navigator.clipboard.readText()), displayedCode);

    const ownerPost = await privateHost.evaluate(async (id) => {
      const token = window.localStorage.getItem('chuanwing:jwt');
      const response = await fetch(`/api/posts/${id}`, { headers: { Authorization: `Bearer ${token}` } });
      return (await response.json()).post;
    }, createdPrivateUrl.split('/').pop());
    assert.equal(ownerPost.joinCode, privateJoinCode);

    const publicFeed = await (await fetch(`${baseUrl}/api/posts`)).json();
    assert.equal(publicFeed.posts.some((post) => Object.hasOwn(post, 'joinCode')), false);
    assert.equal(JSON.stringify(publicFeed).includes(privateJoinCode), false);
    await privateHost.screenshot({ path: path.join(artifactsDir, '08-detail-private-owner.png'), fullPage: true });
  });

  const visitorCtx = await mobileContext();
  const visitor = await openPage(visitorCtx);

  await step('ผู้เยี่ยมชมมือถือยังไม่เข้าสู่ระบบ: เห็นปุ่มเข้าสู่ระบบ/สมัครสมาชิก และสมัครแล้วกลับมาที่กิจกรรมเดิม', async () => {
    await visitor.goto(createdPrivateUrl, { waitUntil: 'networkidle', timeout: 60000 });
    await visitor.waitForTimeout(600);
    await expectNoHorizontalOverflow(visitor);
    assert.equal(await visitor.locator('.register-prompt h3').innerText(), 'เข้าสู่ระบบก่อนเข้าร่วม');
    assert.equal(await visitor.locator('.join-form').count(), 0);
    assert.equal(await visitor.locator('#join-code').count(), 0);
    assert.equal(await visitor.locator('.owner-card').count(), 0);
    assert.equal(await visitor.locator('.owner-code').count(), 0);

    const privatePath = new URL(createdPrivateUrl).pathname;
    await visitor.locator('.register-prompt').getByRole('link', { name: 'สมัครสมาชิกใหม่' }).click();
    await waitForPath(visitor, '/register', privatePath);
    await submitRegistration(visitor, {
      username: 'visitor.run',
      password: 'VisitorPass1',
      confirmPassword: 'VisitorPass1',
    });
    await waitForPath(visitor, privatePath);
    await visitor.locator('#join-code').waitFor({ state: 'visible', timeout: 10000 });
    await visitor.waitForTimeout(300);
    await expectNoHorizontalOverflow(visitor);
    await expectLoggedIn(visitor, 'visitor.run');
    assert.match(await visitor.locator('.join-as').innerText(), /visitor\.run/);
  });

  await step('ใช้รหัสที่ระบบสุ่มให้: รหัสผิดถูกปฏิเสธ และรหัสถูกแบบมีขีด/ตัวพิมพ์เล็กก็เข้าร่วมได้', async () => {
    await visitor.locator('#join-code').fill('WRONG');
    await visitor.getByRole('button', { name: 'เข้าร่วมกิจกรรม' }).click();
    await visitor.locator('#join-code-error').waitFor({ state: 'visible', timeout: 10000 });
    assert.equal(await visitor.locator('.join-card__count strong').innerText(), '1');

    const formattedLower = `${privateJoinCode.slice(0, 4).toLowerCase()}-${privateJoinCode.slice(4).toLowerCase()}`;
    await visitor.locator('#join-code').fill(formattedLower);
    assert.equal(await visitor.locator('#join-code').inputValue(), privateJoinCode);
    await visitor.getByRole('button', { name: 'เข้าร่วมกิจกรรม' }).click();
    await visitor.locator('.join-state h3').waitFor({ state: 'visible', timeout: 10000 });
    assert.equal(await visitor.locator('.join-state h3').innerText(), 'คุณเข้าร่วมแล้ว');
    assert.equal(await visitor.locator('.join-card__count strong').innerText(), '2');
    assert.ok((await visitor.locator('.participant-row__name').allInnerTexts()).includes('visitor.run'));
    await visitor.evaluate(() => window.scrollTo(0, 0));
    await visitor.waitForTimeout(300);
    await visitor.screenshot({ path: path.join(artifactsDir, '09-private-joined-mobile.png'), fullPage: true });
  });

  await step('เจ้าของเห็นจำนวนอัปเดต รหัสสุ่มยังแสดงหลังรีโหลด และลบกิจกรรมได้', async () => {
    await privateHost.reload({ waitUntil: 'networkidle' });
    await privateHost.locator('.owner-code__value').waitFor({ state: 'visible', timeout: 10000 });
    assert.equal(await privateHost.locator('.join-card__count strong').innerText(), '2');
    assert.ok((await privateHost.locator('.participant-row__name').allInnerTexts()).includes('visitor.run'));
    const formattedCode = `${privateJoinCode.slice(0, 4)}-${privateJoinCode.slice(4)}`;
    assert.equal((await privateHost.locator('.owner-code__value').innerText()).trim(), formattedCode);
    await privateHost.screenshot({ path: path.join(artifactsDir, '09b-owner-private-after-join.png'), fullPage: true });

    await privateHost.getByRole('button', { name: 'ลบกิจกรรม' }).click();
    await privateHost.getByRole('button', { name: 'ยืนยันการลบ' }).click();
    await waitForPath(privateHost, '/');
    await privateHost.locator('.toast').waitFor({ state: 'visible' });
    await privateHost.waitForTimeout(600);
    assert.equal(await privateHost.locator('.event-card').count(), 4);

    await visitor.reload({ waitUntil: 'networkidle' });
    await visitor.locator('.detail-error h1').waitFor({ state: 'visible', timeout: 10000 });
    assert.equal(await visitor.locator('.detail-error h1').innerText(), 'ไม่พบกิจกรรมนี้');
  });
  await visitorCtx.close();
  await privateHostCtx.close();

  // -------------------------------------------------------------------------
  // Admin console: bootstrap account, user/run editing, cascade delete, guards
  // -------------------------------------------------------------------------
  const disposableSuffix = Date.now().toString(36).slice(-5);
  const disposableUsername = `delete.${disposableSuffix}`;
  const disposableRenamed = `renamed.${disposableSuffix}`;
  const disposableRegistration = await apiCall('/api/auth/register', {
    method: 'POST',
    body: { username: disposableUsername, password: 'DeleteMePass1', birthDate: '1994-02-03' },
  });
  assert.equal(disposableRegistration.status, 201);
  const disposableToken = disposableRegistration.payload.token;
  const disposableUserId = disposableRegistration.payload.user.id;
  const disposableRun = await apiCall('/api/posts', {
    method: 'POST',
    token: disposableToken,
    body: {
      title: 'Admin delete target',
      startsAt: new Date(Date.now() + 10 * 86400000).toISOString(),
      details: 'กิจกรรมของบัญชีที่จะถูกผู้ดูแลระบบลบเพื่อทดสอบ cascade',
      pace: '6:40 นาที/กม.',
      distanceKm: 3,
      durationMin: 25,
      locationName: 'ลานทดสอบ cascade',
      locationAddress: 'จังหวัดปทุมธานี',
      lat: 18.791,
      lng: 98.981,
      visibility: 'public',
    },
  });
  assert.equal(disposableRun.status, 201);
  const disposableRunId = disposableRun.payload.post.id;

  const adminCtx = await desktopContext();
  const admin = await openPage(adminCtx);
  let adminToken = '';
  let directDeleteRunId = '';

  await step('Admin login สำเร็จและเข้า /admin อัตโนมัติ พร้อม summary และปุ่มลบตัวเองถูกปิด', async () => {
    await admin.goto(`${baseUrl}/login`, { waitUntil: 'networkidle', timeout: 60000 });
    await admin.locator('#login-username').fill('admin.e2e');
    await admin.locator('#login-password').fill('AdminE2ePass123!');
    await admin.getByRole('button', { name: 'เข้าสู่ระบบ', exact: true }).click();
    await waitForPath(admin, '/admin');
    await admin.locator('.admin-head h1').waitFor({ state: 'visible', timeout: 10000 });
    assert.equal(await admin.locator('.admin-head h1').innerText(), 'แผงควบคุมผู้ดูแล');
    await expectLoggedIn(admin, 'admin.e2e');
    assert.match(await admin.locator('.user-chip').innerText(), /ADMIN/);
    adminToken = await admin.evaluate(() => window.localStorage.getItem('chuanwing:jwt'));
    assert.ok(adminToken);
    await admin.waitForTimeout(700);
    const statValues = await admin.locator('.admin-stat-card strong').allInnerTexts();
    assert.deepEqual(statValues, ['7', '1', '6', '6', '22']);
    const selfRow = admin.locator('.admin-user-row', { hasText: 'admin.e2e' });
    assert.equal(await selfRow.getByRole('button', { name: 'ลบผู้ใช้' }).isDisabled(), true);
    await admin.screenshot({ path: path.join(artifactsDir, '14-admin-desktop.png'), fullPage: true });

    const directRun = await apiCall('/api/posts', {
      method: 'POST',
      token: adminToken,
      body: {
        title: 'Admin direct delete',
        startsAt: new Date(Date.now() + 11 * 86400000).toISOString(),
        details: 'กิจกรรมชั่วคราวสำหรับทดสอบการลบกิจกรรมโดยตรงของผู้ดูแลระบบ',
        pace: '6:50 นาที/กม.',
        distanceKm: 4,
        durationMin: 30,
        locationName: 'ลานทดสอบการลบ',
        locationAddress: 'จังหวัดปทุมธานี',
        lat: 18.793,
        lng: 98.983,
        visibility: 'public',
      },
    });
    assert.equal(directRun.status, 201);
    directDeleteRunId = directRun.payload.post.id;
  });

  await step('Admin แก้ username/รหัสผ่าน/สถิติผู้ใช้ และการเปลี่ยนชื่อสะท้อนไปยังกิจกรรมที่เป็นเจ้าของ', async () => {
    const row = admin.locator('.admin-user-row', { hasText: disposableUsername });
    await row.getByRole('button', { name: 'แก้ไข' }).click();
    await admin.locator('#admin-user-username').waitFor({ state: 'visible' });
    await admin.screenshot({ path: path.join(artifactsDir, '14b-admin-user-editor.png') });
    await admin.locator('#admin-user-username').fill(disposableRenamed);
    await admin.locator('#admin-user-password').fill('NewDeletePass1');
    await admin.locator('#admin-user-pace-easy').fill('6:30–7:00');
    await admin.getByRole('button', { name: 'บันทึกการแก้ไขผู้ใช้' }).click();
    await admin.locator('.admin-modal').waitFor({ state: 'detached', timeout: 10000 });
    await admin.locator('.admin-user-row', { hasText: disposableRenamed }).waitFor({ state: 'visible' });
    assert.equal(await admin.locator('.admin-user-row', { hasText: disposableUsername }).count(), 0);
    assert.match(await admin.locator('.admin-flash').innerText(), /บันทึกข้อมูลผู้ใช้แล้ว/);

    const stale = await apiCall('/api/auth/me', { token: disposableToken });
    assert.equal(stale.status, 401, 'password reset by admin revokes the user’s old JWT');
    const relogin = await apiCall('/api/auth/login', {
      method: 'POST',
      body: { username: disposableRenamed, password: 'NewDeletePass1' },
    });
    assert.equal(relogin.status, 200);
    const newToken = relogin.payload.token;
    const me = await apiCall('/api/auth/me', { token: newToken });
    assert.equal(me.payload.user.username, disposableRenamed);
    assert.equal(me.payload.user.running.paces.easy, '6:30–7:00');

    const publicFeed = await apiCall('/api/posts');
    const renamedEvent = publicFeed.payload.posts.find((post) => post.id === disposableRunId);
    assert.equal(renamedEvent.hostName, disposableRenamed);
  });

  await step('Admin แก้กิจกรรมตัวอย่าง เพิ่ม/ลบผู้เข้าร่วม และลบกิจกรรมใดก็ได้ผ่านหน้าเว็บ', async () => {
    await admin.locator('.filter-tab', { hasText: 'กิจกรรม' }).click();
    await admin.locator('.admin-run-row', { hasText: 'Tempo 8K ประตูท่าแพ' }).waitFor({ state: 'visible' });
    const seedRow = admin.locator('.admin-run-row', { hasText: 'Tempo 8K ประตูท่าแพ' });
    await seedRow.getByRole('button', { name: 'แก้ไข' }).click();
    await admin.locator('#admin-run-title').waitFor({ state: 'visible' });
    await admin.screenshot({ path: path.join(artifactsDir, '14c-admin-run-editor.png') });
    await admin.locator('#admin-run-title').fill('Tempo 8K แก้ไขโดยผู้ดูแล');
    await admin.locator('#admin-run-pace').fill('5:40–6:05 นาที/กม.');
    await admin.getByRole('button', { name: 'บันทึกการแก้ไขกิจกรรม' }).click();
    await admin.locator('.admin-modal').waitFor({ state: 'detached', timeout: 10000 });
    await admin.locator('.admin-run-row', { hasText: 'Tempo 8K แก้ไขโดยผู้ดูแล' }).waitFor({ state: 'visible' });
    const editedFeed = await apiCall('/api/posts');
    const editedSeed = editedFeed.payload.posts.find((post) => post.id === 'tha-phae-tempo');
    assert.equal(editedSeed.title, 'Tempo 8K แก้ไขโดยผู้ดูแล');
    assert.equal(editedSeed.pace, '5:40–6:05 นาที/กม.');

    // Refresh so the run created via API is visible in the admin list.
    await admin.getByRole('button', { name: 'รีเฟรชข้อมูล' }).click();
    const deleteTargetRow = admin.locator('.admin-run-row', { hasText: 'Admin delete target' });
    await deleteTargetRow.waitFor({ state: 'visible' });
    await deleteTargetRow.getByRole('button', { name: 'แก้ไข' }).click();
    await admin.locator('#admin-run-add-user').waitFor({ state: 'visible' });
    await admin.locator('#admin-run-add-user').selectOption({ label: 'mali.run' });
    await admin.getByRole('button', { name: 'เพิ่มผู้เข้าร่วม' }).click();
    const addedParticipant = admin.locator('.admin-participant-row', { hasText: 'mali.run' });
    await addedParticipant.waitFor({ state: 'visible', timeout: 10000 });
    assert.match(await admin.locator('.admin-count-pill').innerText(), /2 คน/);
    await addedParticipant.getByRole('button', { name: 'ลบออก' }).click();
    await addedParticipant.waitFor({ state: 'detached', timeout: 10000 });
    assert.match(await admin.locator('.admin-count-pill').innerText(), /1 คน/);
    await admin.locator('.admin-modal__close').click();
    await admin.locator('.admin-modal').waitFor({ state: 'detached' });

    const directRow = admin.locator('.admin-run-row', { hasText: 'Admin direct delete' });
    await directRow.getByRole('button', { name: 'ลบกิจกรรม' }).click();
    await directRow.getByRole('button', { name: 'ยืนยันการลบกิจกรรม' }).click();
    await directRow.waitFor({ state: 'detached', timeout: 10000 });
    const afterDeleteRun = await apiCall('/api/posts');
    assert.equal(afterDeleteRun.payload.posts.some((post) => post.id === directDeleteRunId), false);
  });

  await step('Admin ลบผู้ใช้แล้วกิจกรรมที่เขาเป็นเจ้าของถูกลบตาม ส่วนบัญชีอื่นและกิจกรรมหลักยังอยู่', async () => {
    await admin.locator('.filter-tab', { hasText: 'ผู้ใช้' }).click();
    const row = admin.locator('.admin-user-row', { hasText: disposableRenamed });
    await row.waitFor({ state: 'visible' });
    await row.getByRole('button', { name: 'ลบผู้ใช้' }).click();
    await admin.locator('.admin-user-row', { hasText: disposableRenamed }).getByRole('button', { name: 'ยืนยันการลบผู้ใช้' }).click();
    await admin.locator('.admin-user-row', { hasText: disposableRenamed }).waitFor({ state: 'detached', timeout: 10000 });
    assert.equal(await admin.locator('.admin-user-row').count(), 6);
    const feed = await apiCall('/api/posts');
    assert.equal(feed.payload.posts.some((post) => post.id === disposableRunId), false);
    assert.equal(feed.payload.posts.length, 4);
    const missingUser = await apiCall(`/api/admin/users/${disposableUserId}`, { token: adminToken });
    assert.equal(missingUser.status, 404);
  });

  await step('ผู้ใช้ทั่วไปไม่เห็น/เข้าแผงควบคุมไม่ได้ และเรียก API ของ admin ไม่ได้', async () => {
    const regularCtx = await desktopContext();
    const regular = await openPage(regularCtx);
    await regular.goto(`${baseUrl}/login`, { waitUntil: 'networkidle', timeout: 60000 });
    await submitLogin(regular, 'mali.run', 'StrongPass1');
    await waitForPath(regular, '/');
    await regular.locator('.event-card').first().waitFor();
    assert.equal(await regular.locator('.profile-admin-link').count(), 0);
    // Do not wait for map tiles/network idle here: the redirect toast lasts a
    // few seconds and can disappear while a nationwide map is still loading.
    await regular.goto(`${baseUrl}/admin`, { waitUntil: 'commit', timeout: 60000 });
    await waitForPath(regular, '/');
    await regular.locator('.toast').waitFor({ state: 'visible', timeout: 10000 });
    assert.match(await regular.locator('.toast').innerText(), /สำหรับผู้ดูแลระบบเท่านั้น/);
    const token = await regular.evaluate(() => window.localStorage.getItem('chuanwing:jwt'));
    const forbidden = await apiCall('/api/admin/summary', { token });
    assert.equal(forbidden.status, 403);
    assert.equal(forbidden.payload.code, 'ADMIN_REQUIRED');
    await regularCtx.close();
  });

  await step('แผงควบคุมผู้ดูแลบนมือถือใช้งานได้และไม่มีการเลื่อนแนวนอน', async () => {
    const adminMobileCtx = await mobileContext();
    const adminMobile = await openPage(adminMobileCtx);
    await adminMobile.goto(`${baseUrl}/login?next=%2Fadmin`, { waitUntil: 'networkidle', timeout: 60000 });
    await adminMobile.locator('#login-username').fill('admin.e2e');
    await adminMobile.locator('#login-password').fill('AdminE2ePass123!');
    await adminMobile.getByRole('button', { name: 'เข้าสู่ระบบ', exact: true }).click();
    await waitForPath(adminMobile, '/admin');
    await adminMobile.locator('.admin-head h1').waitFor({ state: 'visible', timeout: 10000 });
    await adminMobile.waitForTimeout(600);
    await expectNoHorizontalOverflow(adminMobile);
    assert.equal(await adminMobile.locator('.admin-stat-card').count(), 5);
    await adminMobile.screenshot({ path: path.join(artifactsDir, '15-admin-mobile.png'), fullPage: true });
    await adminMobileCtx.close();
  });
  await adminCtx.close();

  // -------------------------------------------------------------------------
  // Mobile public homepage + final consistency check
  // -------------------------------------------------------------------------
  const mobileHomeCtx = await mobileContext();
  const mobileHome = await openPage(mobileHomeCtx);

  await step('หน้าแรกบนมือถืออ่านง่าย ไม่มีการเลื่อนแนวนอน และแสดงเฉพาะกิจกรรมสาธารณะ 4 รายการ', async () => {
    await mobileHome.goto(`${baseUrl}/`, { waitUntil: 'networkidle', timeout: 60000 });
    await mobileHome.locator('.event-card').first().waitFor();
    await mobileHome.waitForTimeout(1400);
    await expectNoHorizontalOverflow(mobileHome);
    assert.equal(await mobileHome.locator('.event-card').count(), 4);
    assert.equal(await mobileHome.locator('.run-pin').count(), 4);
    assert.equal(await mobileHome.locator('.topbar__auth').count(), 1);
    assert.equal(await mobileHome.locator('.user-chip').count(), 0);
    const mapBox = await mobileHome.locator('.map-panel').boundingBox();
    assert.ok(mapBox && mapBox.height >= 360);
    await mobileHome.screenshot({ path: path.join(artifactsDir, '11-home-mobile.png'), fullPage: true });
    await mobileHome.locator('.event-card').first().click();
    await waitForPath(mobileHome, publicPath);
    await mobileHome.locator('.detail-top h1').waitFor({ state: 'visible' });
    assert.equal(await mobileHome.locator('.register-prompt h3').innerText(), 'เข้าสู่ระบบก่อนเข้าร่วม');
  });
  await mobileHomeCtx.close();

  await step('ตรวจสถานะสุดท้าย: ฟีดสาธารณะ 4 รายการ ซ่อนกิจกรรมส่วนตัว และไม่มีรหัส/รหัสผ่านหลุด', async () => {
    const response = await fetch(`${baseUrl}/api/posts`);
    assert.equal(response.status, 200);
    const data = await response.json();
    assert.equal(data.posts.length, 4);
    assert.ok(!data.posts.some((post) => post.title.includes('ทดสอบ')));
    assert.equal(data.posts.find((post) => post.id === 'ang-kaew-morning').participantCount, 5);
    assert.equal(data.posts.some((post) => post.id === 'nimman-long-run'), false);
    const privateDetail = await (await fetch(`${baseUrl}/api/posts/nimman-long-run`)).json();
    assert.equal(privateDetail.post.participantCount, 3);
    assert.equal(privateDetail.post.visibility, 'private');
    assert.equal('joinCode' in privateDetail.post, false);
    assert.equal(data.posts.some((post) => Object.hasOwn(post, 'joinCode')), false);
    const serialized = JSON.stringify(data);
    for (const secret of ['"joinCode"', 'CHRUN70', 'joinCodeHash', 'joinCodeSalt', 'ownerId', 'passwordHash']) {
      assert.equal(serialized.includes(secret), false, `public feed must not include ${secret}`);
    }
    const usersOnDisk = JSON.parse(await (await import('node:fs/promises')).readFile(dataFile, 'utf8')).users;
    assert.equal(Object.keys(usersOnDisk).length, 6, 'should have 5 registered users + 1 admin');
    assert.equal(
      Object.values(usersOnDisk).filter((account) => account.role === 'admin').length,
      1,
      'should have exactly one bootstrap admin',
    );
    const serializedUsers = JSON.stringify(usersOnDisk);
    for (const password of [
      'StrongPass1',
      'RunnerPass1',
      'HostPass123',
      'PrivatePass1',
      'VisitorPass1',
      'AdminE2ePass123!',
      'DeleteMePass1',
      'NewDeletePass1',
    ]) {
      assert.equal(serializedUsers.includes(password), false, 'passwords must never be stored in plaintext');
    }
  });

  assert.deepEqual(pageErrors, [], `พบ JavaScript error ในเบราว์เซอร์: ${pageErrors.join(' | ')}`);
  console.log(`\nผ่านทั้งหมด ${stepNumber} ขั้นตอน — ภาพหน้าจอและข้อมูลทดสอบอยู่ใน test-results/e2e/`);
}

try {
  await run();
} catch (error) {
  console.error('\nE2E ล้มเหลว:', error);
  if (serverLogs.length) console.error('\n--- server logs ---\n' + serverLogs.join(''));
  process.exitCode = 1;
} finally {
  await cleanup();
}
