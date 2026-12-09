import assert from "node:assert/strict";
import crypto from "node:crypto";
import { chromium } from "@playwright/test";

const WEB_URL = "http://localhost:3000";
const API_URL = "http://localhost:4000/api/v1";
const MAILPIT_URL = "http://localhost:8025/api/v1";

function base32ToBuffer(base32) {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  const cleaned = base32.replace(/=+$/g, "").toUpperCase().replace(/\s+/g, "");
  let bits = 0;
  let value = 0;
  const out = [];
  for (const ch of cleaned) {
    const idx = alphabet.indexOf(ch);
    if (idx === -1) continue;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}

function generateTotp(secretBase32, timeStepSeconds = 30) {
  const counter = Math.floor(Date.now() / 1000 / timeStepSeconds);
  const msg = Buffer.alloc(8);
  msg.writeBigUInt64BE(BigInt(counter));
  const hmac = crypto.createHmac("sha1", base32ToBuffer(secretBase32)).update(msg).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const code =
    ((hmac[offset] & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) << 8) |
    (hmac[offset + 3] & 0xff);
  return String(code % 1_000_000).padStart(6, "0");
}

async function apiJson(path, options = {}) {
  const res = await fetch(`${API_URL}${path}`, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...(options.headers || {}),
    },
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(
      `API ${options.method || "GET"} ${path} failed (${res.status}): ${JSON.stringify(body)}`,
    );
  }
  return body;
}

async function readLatestInviteTokenFromMailpit(recipientEmail) {
  for (let i = 0; i < 20; i++) {
    const list = await fetch(`${MAILPIT_URL}/messages`).then((r) => r.json());
    const match = (list.messages || []).find((m) =>
      (m.To || []).some((to) => to.Address?.toLowerCase() === recipientEmail.toLowerCase()),
    );
    if (match) {
      const detail = await fetch(`${MAILPIT_URL}/message/${match.ID}`).then((r) => r.json());
      const text = `${detail.Text || ""}\n${detail.HTML || ""}`;
      const tokenMatch =
        text.match(/token=([0-9a-f-]+\.[A-Za-z0-9_-]+)/i) ||
        text.match(
          /([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.[A-Za-z0-9_-]+)/i,
        );
      if (tokenMatch) {
        return tokenMatch[1];
      }
    }
    await new Promise((r) => setTimeout(r, 1000));
  }
  throw new Error(`Timed out waiting for invite email to ${recipientEmail} in Mailpit`);
}

async function main() {
  const adminEmail = process.env.PLATFORM_ADMIN_EMAIL;
  const adminPassword = process.env.PLATFORM_ADMIN_PASSWORD;
  assert(
    adminEmail && adminPassword,
    "PLATFORM_ADMIN_EMAIL and PLATFORM_ADMIN_PASSWORD are required",
  );

  // 1. Platform Admin login + mandatory 2FA setup
  const platLogin = await apiJson("/platform/auth/login", {
    method: "POST",
    body: JSON.stringify({ email: adminEmail, password: adminPassword }),
  });
  assert.equal(platLogin.scope, "platform_2fa_setup_pending");

  const platSetup = await apiJson("/platform/auth/2fa/setup", {
    method: "POST",
    headers: { Authorization: `Bearer ${platLogin.temporaryToken}` },
    body: JSON.stringify({}),
  });
  const platEnable = await apiJson("/platform/auth/2fa/enable", {
    method: "POST",
    headers: { Authorization: `Bearer ${platLogin.temporaryToken}` },
    body: JSON.stringify({ code: generateTotp(platSetup.secret) }),
  });
  const platformToken = platEnable.accessToken;
  assert(platformToken, "Expected platform accessToken");

  // 2. Provision school + invite principal + join via Mailpit token
  const schoolSlug = `compose-school-${Date.now().toString().slice(-6)}`;
  const schoolRes = await apiJson("/platform/schools", {
    method: "POST",
    headers: { Authorization: `Bearer ${platformToken}` },
    body: JSON.stringify({
      name: "Compose Integration School",
      slug: schoolSlug,
      planSlug: "starter",
    }),
  });
  const schoolId = schoolRes.id;

  const principalEmail = `principal.${Date.now()}@compose.edu`;
  const principalPassword = "PrincipalSecurePass123!";
  await apiJson(`/platform/schools/${schoolId}/invites`, {
    method: "POST",
    headers: { Authorization: `Bearer ${platformToken}` },
    body: JSON.stringify({ email: principalEmail, firstName: "Pat", lastName: "Principal" }),
  });

  const principalInviteToken = await readLatestInviteTokenFromMailpit(principalEmail);
  const principalJoin = await apiJson("/auth/invites/join", {
    method: "POST",
    body: JSON.stringify({
      token: principalInviteToken,
      password: principalPassword,
    }),
  });
  assert(principalJoin.temporaryToken, "Principal join must require 2FA setup");

  const pSetup = await apiJson("/auth/2fa/setup", {
    method: "POST",
    headers: { Authorization: `Bearer ${principalJoin.temporaryToken}` },
    body: JSON.stringify({}),
  });
  const pEnable = await apiJson("/auth/2fa/enable", {
    method: "POST",
    headers: { Authorization: `Bearer ${principalJoin.temporaryToken}` },
    body: JSON.stringify({ code: generateTotp(pSetup.secret) }),
  });
  const principalToken = pEnable.accessToken;

  // 3. Principal invites a non-privileged teacher user (gets full session at /login)
  const roles = await apiJson("/identity/roles", {
    headers: { Authorization: `Bearer ${principalToken}` },
  });
  const teacherRole = roles.find((r) => r.slug === "teacher");
  assert(teacherRole, "teacher role must exist");

  const teacherEmail = `teacher.${Date.now()}@compose.edu`;
  const teacherPassword = "TeacherSecurePass123!";
  await apiJson("/identity/invites", {
    method: "POST",
    headers: { Authorization: `Bearer ${principalToken}` },
    body: JSON.stringify({
      email: teacherEmail,
      firstName: "Tara",
      lastName: "Teacher",
      roleId: teacherRole.id,
    }),
  });

  const teacherInviteToken = await readLatestInviteTokenFromMailpit(teacherEmail);
  await apiJson("/auth/invites/join", {
    method: "POST",
    body: JSON.stringify({
      token: teacherInviteToken,
      password: teacherPassword,
    }),
  });

  // 4. Playwright browser test against http://localhost:3000/login
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext();
  const page = await context.newPage();

  try {
    await page.goto(`${WEB_URL}/login`, { waitUntil: "networkidle" });
    await page.getByLabel("School Identifier").fill(schoolSlug);
    await page.getByLabel("Email Address").fill(teacherEmail);
    await page.getByLabel("Password").fill(teacherPassword);

    const loginResPromise = page.waitForResponse(
      (res) => res.url().includes("/api/v1/auth/login") && res.request().method() === "POST",
    );
    await page.getByRole("button", { name: "Sign In" }).click();
    const loginRes = await loginResPromise;
    const loginSetCookieHeader = (await loginRes.headerValue("set-cookie")) || "";

    await page.getByRole("heading", { name: "Signed in" }).waitFor({ timeout: 15000 });

    // Assert Set-Cookie flags through Next.js /api/* rewrite (APP_ENV=test -> Secure omitted)
    assert(
      loginSetCookieHeader.includes("pe_refresh_token="),
      `Missing pe_refresh_token cookie in Set-Cookie header: ${loginSetCookieHeader}`,
    );
    assert(/HttpOnly/i.test(loginSetCookieHeader), "Missing HttpOnly flag");
    assert(/SameSite=Lax/i.test(loginSetCookieHeader), "Missing SameSite=Lax flag");
    assert(/Path=\/api\/v1\/auth/i.test(loginSetCookieHeader), "Missing Path=/api/v1/auth");
    assert(
      !/;\s*Secure\b/i.test(loginSetCookieHeader),
      "Secure must be omitted under CI APP_ENV=test",
    );

    const cookies = await context.cookies(`${WEB_URL}/api/v1/auth`);
    const refreshCookie = cookies.find((c) => c.name === "pe_refresh_token");
    assert(refreshCookie, "pe_refresh_token must be stored in browser cookie jar");
    assert.equal(refreshCookie.httpOnly, true);
    assert.equal(refreshCookie.sameSite, "Lax");
    assert.equal(refreshCookie.path, "/api/v1/auth");
    assert.equal(refreshCookie.secure, false);

    // Reload -> single refresh restores session
    await page.reload({ waitUntil: "networkidle" });
    await page.getByRole("heading", { name: "Signed in" }).waitFor({ timeout: 15000 });

    // Two-tab concurrent reload -> Web Locks + BroadcastChannel => 1 refresh request, 0 401/TOKEN_REUSE_DETECTED
    const page2 = await context.newPage();
    await page2.goto(`${WEB_URL}/login`, { waitUntil: "networkidle" });
    await page2.getByRole("heading", { name: "Signed in" }).waitFor({ timeout: 15000 });

    const refreshStatuses = [];
    const trackRefresh = (res) => {
      if (res.url().includes("/api/v1/auth/refresh") && res.request().method() === "POST") {
        refreshStatuses.push(res.status());
      }
    };
    page.on("response", trackRefresh);
    page2.on("response", trackRefresh);

    await Promise.all([
      page.reload({ waitUntil: "networkidle" }),
      page2.reload({ waitUntil: "networkidle" }),
    ]);

    await page.getByRole("heading", { name: "Signed in" }).waitFor({ timeout: 15000 });
    await page2.getByRole("heading", { name: "Signed in" }).waitFor({ timeout: 15000 });

    assert.equal(
      refreshStatuses.filter((s) => s === 200).length,
      1,
      `Expected exactly 1 200 refresh request across two tabs, got ${JSON.stringify(refreshStatuses)}`,
    );
    assert.equal(
      refreshStatuses.filter((s) => s === 401).length,
      0,
      `Expected zero 401/TOKEN_REUSE_DETECTED refresh responses across two tabs, got ${JSON.stringify(refreshStatuses)}`,
    );

    // Logout -> clears cookie, /auth/refresh returns 401, second tab signs out via broadcast
    await page.getByRole("button", { name: "Sign Out" }).click();
    await page.getByRole("heading", { name: "Sign in to ProgressEye" }).waitFor({ timeout: 15000 });
    await page2
      .getByRole("heading", { name: "Sign in to ProgressEye" })
      .waitFor({ timeout: 15000 });

    const postLogoutCookies = await context.cookies(`${WEB_URL}/api/v1/auth`);
    const postLogoutRefreshCookie = postLogoutCookies.find((c) => c.name === "pe_refresh_token");
    assert(
      !postLogoutRefreshCookie || postLogoutRefreshCookie.expires <= Date.now() / 1000,
      `Expected pe_refresh_token cookie to be cleared or expired after logout, got ${JSON.stringify(postLogoutRefreshCookie)}`,
    );

    const postLogoutRefreshRes = await context.request.post(`${WEB_URL}/api/v1/auth/refresh`, {
      data: {},
    });
    assert.equal(
      postLogoutRefreshRes.status(),
      401,
      `Expected POST /api/v1/auth/refresh after logout to return 401, got ${postLogoutRefreshRes.status()}`,
    );

    // Negative control: disable Web Locks and BroadcastChannel before app loads
    const negContext = await browser.newContext();
    await negContext.addInitScript(() => {
      Object.defineProperty(navigator, "locks", { value: undefined, configurable: true });
      window.BroadcastChannel = undefined;
    });
    const negPage1 = await negContext.newPage();
    try {
      await negPage1.goto(`${WEB_URL}/login`, { waitUntil: "networkidle" });
      await negPage1.getByLabel("School Identifier").fill(schoolSlug);
      await negPage1.getByLabel("Email Address").fill(teacherEmail);
      await negPage1.getByLabel("Password").fill(teacherPassword);
      await negPage1.getByRole("button", { name: "Sign In" }).click();
      await negPage1.getByRole("heading", { name: "Signed in" }).waitFor({ timeout: 15000 });

      const negPage2 = await negContext.newPage();
      await negPage2.goto(`${WEB_URL}/login`, { waitUntil: "networkidle" });
      await negPage2.getByRole("heading", { name: "Signed in" }).waitFor({ timeout: 15000 });

      const negRefreshStatuses = [];
      const trackNegRefresh = (res) => {
        if (res.url().includes("/api/v1/auth/refresh") && res.request().method() === "POST") {
          negRefreshStatuses.push(res.status());
        }
      };
      negPage1.on("response", trackNegRefresh);
      negPage2.on("response", trackNegRefresh);

      await Promise.all([
        negPage1.reload({ waitUntil: "networkidle" }),
        negPage2.reload({ waitUntil: "networkidle" }),
      ]);
      await negPage1.waitForTimeout(500);

      const neg200Count = negRefreshStatuses.filter((s) => s === 200).length;
      const neg401Count = negRefreshStatuses.filter((s) => s === 401).length;
      assert(
        neg200Count > 1 || neg401Count > 0,
        `Negative control expected uncoordinated race (>1 200 or >=1 401), got ${JSON.stringify(negRefreshStatuses)}`,
      );
      console.log(
        `NEGATIVE CONTROL: Without Web Locks/BroadcastChannel, two-tab reload produced refresh statuses=${JSON.stringify(negRefreshStatuses)}.`,
      );
    } finally {
      await negContext.close();
    }

    console.log(
      `SUCCESS: Compose Auth E2E passed (Set-Cookie, reload, two-tab lock refreshStatuses=${JSON.stringify(refreshStatuses)}, logout + broadcast + 401 check, negative control).`,
    );
  } finally {
    await browser.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
