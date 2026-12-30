import assert from 'node:assert/strict';
import { execSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const PORT = process.env.VERIFY_PORT || '3115';
const BASE_URL = `http://127.0.0.1:${PORT}`;
const SKIP_STATIC_GATES = process.env.VERIFY_SKIP_STATIC === '1';

function runGate(label, cmd) {
  console.log(`\n==> [verify-auth] Running ${label}...`);
  execSync(cmd, { stdio: 'inherit' });
}

async function waitForReady(timeoutMs = 15000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(`${BASE_URL}/login`);
      if (res.ok) return;
    } catch {
      // Server still starting
    }
    await new Promise((r) => setTimeout(r, 300));
  }
  throw new Error(`Next.js server did not become ready on ${BASE_URL} within ${timeoutMs}ms`);
}

function extractSessionCookie(res) {
  const setCookie = res.headers.get('set-cookie') || '';
  const match = /apparealflow_session=[^;]+/.exec(setCookie);
  if (!match) {
    throw new Error(`Expected apparealflow_session cookie in login response; got: ${setCookie}`);
  }
  return match[0];
}

async function loginAs(email, password) {
  const res = await fetch(`${BASE_URL}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  assert.equal(
    res.status,
    200,
    `Expected HTTP 200 for ${email} login, got ${res.status}: ${await res.clone().text()}`
  );
  return extractSessionCookie(res);
}

async function main() {
  if (!SKIP_STATIC_GATES) {
    const tscBin = process.platform === 'win32' ? '.\\node_modules\\.bin\\tsc.cmd' : './node_modules/.bin/tsc';
    const npmBin = process.platform === 'win32' ? 'npm.cmd' : 'npm';
    runGate('typecheck', `${tscBin} --noEmit`);
    runGate('lint', `${npmBin} run lint`);
    runGate('unit tests', `${npmBin} test`);
  }

  // Ensure production build exists
  if (!fs.existsSync(path.join(process.cwd(), '.next', 'BUILD_ID'))) {
    throw new Error('.next build directory missing. Run `npm run build` before verify-auth.');
  }

  const nextBin = path.join(process.cwd(), 'node_modules', 'next', 'dist', 'bin', 'next');
  const srv = spawn(process.execPath, [nextBin, 'start', '-p', PORT], {
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  try {
    await waitForReady();
    console.log(`\n==> [verify-auth] Server ready at ${BASE_URL}`);

    // 1. /login?next=%2Fsuper-admin and /signup render accessible password input + eye toggle
    const loginHtmlRes = await fetch(`${BASE_URL}/login?next=%2Fsuper-admin`);
    assert.equal(loginHtmlRes.status, 200, 'GET /login?next=%2Fsuper-admin must return 200');
    const loginHtml = await loginHtmlRes.text();
    assert.match(loginHtml, /aria-label="Show password"/, '/login missing eye toggle aria-label');
    assert.match(loginHtml, /aria-pressed="false"/, '/login missing eye toggle aria-pressed');
    assert.match(loginHtml, /id="login-password"/, '/login missing password input');

    const unsafeLoginRedirect = await fetch(`${BASE_URL}/login?next=%2F%2Fevil.example`, {
      redirect: 'manual',
    });
    assert.equal(unsafeLoginRedirect.status, 307, 'Unsafe ?next=//evil.example must redirect cleanly');
    assert.ok(
      (unsafeLoginRedirect.headers.get('location') || '').includes('/login?next=%2Fdashboard'),
      `Expected sanitized redirect to /login?next=%2Fdashboard, got ${unsafeLoginRedirect.headers.get('location')}`
    );

    const unsafeLoginFinal = await fetch(`${BASE_URL}/login?next=%2F%2Fevil.example`);
    assert.equal(unsafeLoginFinal.status, 200);
    assert.ok(!(await unsafeLoginFinal.text()).includes('evil.example'), '/login must never reflect unsafe next URL');

    const signupRes = await fetch(`${BASE_URL}/signup`);
    assert.equal(signupRes.status, 200, 'GET /signup must return 200');
    assert.match(await signupRes.text(), /aria-label="Show password"/, '/signup missing eye toggle');

    // 2. Unauthenticated redirects on /dashboard and /super-admin + 401 on API
    const unauthDash = await fetch(`${BASE_URL}/dashboard`, { redirect: 'manual' });
    assert.equal(unauthDash.status, 307, 'Unauthenticated /dashboard must redirect (307)');
    assert.ok(
      (unauthDash.headers.get('location') || '').includes('/login?next=%2Fdashboard'),
      `Unexpected /dashboard redirect: ${unauthDash.headers.get('location')}`
    );

    const unauthSuper = await fetch(`${BASE_URL}/super-admin`, { redirect: 'manual' });
    assert.equal(unauthSuper.status, 307, 'Unauthenticated /super-admin must redirect (307)');
    assert.ok(
      (unauthSuper.headers.get('location') || '').includes('/login?next=%2Fsuper-admin'),
      `Unexpected /super-admin redirect: ${unauthSuper.headers.get('location')}`
    );

    const unauthApi = await fetch(`${BASE_URL}/api/costings`);
    assert.equal(unauthApi.status, 401, 'Unauthenticated /api/costings must return 401');

    // 3. Invalid credentials do not leak account existence (both existing & missing return identical 401)
    const badExisting = await fetch(`${BASE_URL}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'orgadmin@apparelflow.local', password: 'WrongPassword123' }),
    });
    const badMissing = await fetch(`${BASE_URL}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'nonexistent.user@apparelflow.local', password: 'WrongPassword123' }),
    });
    assert.equal(badExisting.status, 401);
    assert.equal(badMissing.status, 401);
    assert.equal(await badExisting.text(), await badMissing.text(), 'Login errors must not leak whether email exists');

    // 4. ORG_ADMIN RBAC checks
    const orgCookie = await loginAs('orgadmin@apparelflow.local', 'OrgAdmin123!');
    const orgDash = await fetch(`${BASE_URL}/dashboard`, {
      headers: { cookie: orgCookie },
      redirect: 'manual',
    });
    assert.equal(orgDash.status, 200, 'ORG_ADMIN /dashboard must return 200');

    const orgSuperPage = await fetch(`${BASE_URL}/super-admin`, {
      headers: { cookie: orgCookie },
      redirect: 'manual',
    });
    assert.equal(orgSuperPage.status, 307, 'ORG_ADMIN /super-admin must redirect (307)');
    assert.ok(
      (orgSuperPage.headers.get('location') || '').includes('/dashboard?error=forbidden'),
      `Expected /dashboard?error=forbidden, got ${orgSuperPage.headers.get('location')}`
    );

    const orgSuperApi = await fetch(`${BASE_URL}/api/super-admin/organizations`, {
      headers: { cookie: orgCookie },
    });
    assert.equal(orgSuperApi.status, 403, 'ORG_ADMIN /api/super-admin/organizations must return 403');

    // 5. SUPER_ADMIN RBAC checks (/dashboard and /super-admin both 200, no 500s)
    const superCookie = await loginAs('istiakmahmud3030@gmail.com', 'istiakmahmud3030');
    const superDash = await fetch(`${BASE_URL}/dashboard`, {
      headers: { cookie: superCookie },
      redirect: 'manual',
    });
    assert.equal(superDash.status, 200, 'SUPER_ADMIN /dashboard must return 200');

    const superAdminPage = await fetch(`${BASE_URL}/super-admin`, {
      headers: { cookie: superCookie },
      redirect: 'manual',
    });
    assert.equal(superAdminPage.status, 200, 'SUPER_ADMIN /super-admin must return 200');

    console.log('\n✔ [verify-auth] All login, redirect, RBAC, and eye-toggle assertions passed.');
  } finally {
    if (process.platform === 'win32') {
      try {
        execSync(`taskkill /PID ${srv.pid} /T /F`, { stdio: 'ignore' });
      } catch {
        // Ignore already-exited process
      }
    } else {
      srv.kill('SIGTERM');
    }
  }
}

main().catch((err) => {
  console.error('\n✖ [verify-auth] Verification failed:', err);
  process.exit(1);
});
