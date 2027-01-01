import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import crypto from "node:crypto";
import http from "node:http";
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

function createTotpSequencer() {
  const lastUsedStepBySecret = new Map();
  return async function nextTotp(secretBase32, timeStepSeconds = 30) {
    const lastStep = lastUsedStepBySecret.get(secretBase32);
    let currentStep = Math.floor(Date.now() / 1000 / timeStepSeconds);
    const msRemainingInWindow = 30000 - (Date.now() % 30000);
    if (msRemainingInWindow < 3000 || (lastStep !== undefined && currentStep <= lastStep)) {
      const waitMs =
        lastStep !== undefined && currentStep <= lastStep
          ? (lastStep + 1 - currentStep) * 30000 - (Date.now() % 30000) + 500
          : msRemainingInWindow + 500;
      await new Promise((r) => setTimeout(r, Math.max(500, waitMs)));
      currentStep = Math.floor(Date.now() / 1000 / timeStepSeconds);
    }
    lastUsedStepBySecret.set(secretBase32, currentStep);
    return { code: generateTotp(secretBase32, timeStepSeconds), step: currentStep };
  };
}

function runComposeSql(sql) {
  execFileSync(
    "docker",
    [
      "compose",
      "-f",
      "docker-compose.ci.yml",
      "exec",
      "-T",
      "postgres",
      "psql",
      "-U",
      "postgres",
      "-d",
      "progresseye_test",
      "-c",
      sql,
    ],
    { stdio: "pipe" },
  );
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

async function readLatestTokenFromMailpit(recipientEmail, seenIds = new Set()) {
  for (let i = 0; i < 25; i++) {
    const list = await fetch(`${MAILPIT_URL}/messages`).then((r) => r.json());
    const match = (list.messages || []).find(
      (m) =>
        !seenIds.has(m.ID) &&
        (m.To || []).some((to) => to.Address?.toLowerCase() === recipientEmail.toLowerCase()),
    );
    if (match) {
      seenIds.add(match.ID);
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
  throw new Error(`Timed out waiting for email token to ${recipientEmail} in Mailpit`);
}

async function runFlow(name, fn) {
  try {
    const result = await fn();
    console.log(`FLOW (${name}): PASS`);
    return result;
  } catch (err) {
    throw new Error(`FLOW (${name}) FAILED: ${err instanceof Error ? err.message : String(err)}`);
  }
}

async function flowA_PrincipalJoinAnd2faSetup(browser, { platformToken, schoolId }) {
  const principalEmail = `principal.${Date.now()}@compose.edu`;
  const principalPassword = "PrincipalSecurePass123!";
  await apiJson(`/platform/schools/${schoolId}/invites`, {
    method: "POST",
    headers: { Authorization: `Bearer ${platformToken}` },
    body: JSON.stringify({ email: principalEmail, firstName: "Pat", lastName: "Principal" }),
  });

  const inviteToken = await readLatestTokenFromMailpit(principalEmail);
  const context = await browser.newContext();
  const page = await context.newPage();

  try {
    await page.goto(`${WEB_URL}/join-school#token=${encodeURIComponent(inviteToken)}`, {
      waitUntil: "networkidle",
    });
    await page.waitForFunction(() => window.location.hash === "", { timeout: 15000 });
    assert.equal(await page.evaluate(() => window.location.hash), "");

    await page.getByLabel("New Password").fill(principalPassword);
    await page.getByLabel("Confirm Password").fill(principalPassword);
    await page.getByRole("button", { name: "Create account" }).click();

    await page.waitForURL("**/2fa/setup", { timeout: 15000 });
    const secretInput = page.locator("#twofa-manual-secret");
    await secretInput.waitFor({ timeout: 15000 });
    const totpSecret = await secretInput.inputValue();
    assert(totpSecret.length > 8, "Expected non-empty manual TOTP secret");

    const totp = createTotpSequencer();
    const { code: enableTotpCode } = await totp(totpSecret);
    await page.getByLabel("6-digit verification code").fill(enableTotpCode);
    await page.getByRole("button", { name: "Enable two-factor authentication" }).click();

    await page
      .getByRole("heading", { name: "Save your recovery codes" })
      .waitFor({ timeout: 15000 });
    const recoveryCodes = await page
      .locator('ul[aria-label="Save your recovery codes"] li')
      .allTextContents();
    assert(recoveryCodes.length >= 4, `Expected recovery codes, got ${recoveryCodes.length}`);

    await page.getByLabel("I have saved my recovery codes").check();
    await page.getByRole("button", { name: "Continue" }).click();
    await page.waitForURL("**/login", { timeout: 15000 });

    return { principalEmail, principalPassword, totpSecret, recoveryCodes, nextTotp: totp };
  } finally {
    await context.close();
  }
}

async function flowB_LoginWithTotpAndRecovery(browser, principalCtx) {
  const { schoolSlug, principalEmail, principalPassword, totpSecret, recoveryCodes, nextTotp } =
    principalCtx;
  const context = await browser.newContext();
  const page = await context.newPage();

  try {
    // 1. Login with TOTP challenge
    await page.goto(`${WEB_URL}/login`, { waitUntil: "networkidle" });
    await page.getByLabel("School Identifier").fill(schoolSlug);
    await page.getByLabel("Email Address").fill(principalEmail);
    await page.getByLabel("Password").fill(principalPassword);
    await page.getByRole("button", { name: "Sign In" }).click();

    await page.waitForURL("**/2fa/verify", { timeout: 15000 });
    const { code: totpCode } = await nextTotp(totpSecret);
    await page.getByLabel("Authentication code").fill(totpCode);
    await page.getByRole("button", { name: "Verify code" }).click();
    await page.waitForURL("**/login", { timeout: 15000 });
    await page.getByRole("heading", { name: "Signed in" }).waitFor({ timeout: 15000 });

    // Sign out before testing recovery code
    await page.getByRole("button", { name: "Sign Out" }).click();
    await page.getByRole("heading", { name: "Sign in to ProgressEye" }).waitFor({ timeout: 15000 });

    // 2. Login with recovery code
    await page.getByLabel("School Identifier").fill(schoolSlug);
    await page.getByLabel("Email Address").fill(principalEmail);
    await page.getByLabel("Password").fill(principalPassword);
    await page.getByRole("button", { name: "Sign In" }).click();

    await page.waitForURL("**/2fa/verify", { timeout: 15000 });
    await page.getByRole("link", { name: "Use a recovery code instead" }).click();
    await page.waitForURL("**/2fa/recovery", { timeout: 15000 });

    const recoveryResPromise = page.waitForResponse(
      (res) => res.url().includes("/api/v1/auth/2fa/recovery") && res.request().method() === "POST",
    );
    await page.getByLabel("Recovery code").fill(recoveryCodes[0]);
    await page.getByRole("button", { name: "Verify recovery code" }).click();
    const recoveryRes = await recoveryResPromise;
    const recoveryBody = await recoveryRes.json();
    assert(recoveryBody.accessToken, "Expected principal accessToken from recovery login");
    await page.waitForURL("**/login", { timeout: 15000 });
    await page.getByRole("heading", { name: "Signed in" }).waitFor({ timeout: 15000 });
    return { accessToken: recoveryBody.accessToken };
  } finally {
    await context.close();
  }
}

async function flowC_FirstLoginPasswordChange(
  browser,
  { schoolSlug, principalToken, teacherRoleId },
) {
  const email = `firstlogin.${Date.now()}@compose.edu`;
  const tempPassword = "TempPassword12345!";
  const permanentPassword = "PermanentPassword12345!";

  await apiJson("/identity/invites", {
    method: "POST",
    headers: { Authorization: `Bearer ${principalToken}` },
    body: JSON.stringify({
      email,
      firstName: "First",
      lastName: "Login",
      roleId: teacherRoleId,
    }),
  });
  const inviteToken = await readLatestTokenFromMailpit(email);
  await apiJson("/auth/invites/join", {
    method: "POST",
    body: JSON.stringify({ token: inviteToken, password: tempPassword }),
  });

  runComposeSql(`UPDATE users SET must_change_password = true WHERE email = '${email}';`);

  const context = await browser.newContext();
  const page = await context.newPage();
  try {
    await page.goto(`${WEB_URL}/login`, { waitUntil: "networkidle" });
    await page.getByLabel("School Identifier").fill(schoolSlug);
    await page.getByLabel("Email Address").fill(email);
    await page.getByLabel("Password").fill(tempPassword);
    await page.getByRole("button", { name: "Sign In" }).click();

    await page.waitForURL("**/first-login", { timeout: 15000 });
    await page.getByLabel("New Password").fill(permanentPassword);
    await page.getByLabel("Confirm Password").fill(permanentPassword);
    await page.getByRole("button", { name: "Save password and continue" }).click();

    await page.waitForURL("**/login", { timeout: 15000 });
    await page.getByRole("heading", { name: "Signed in" }).waitFor({ timeout: 15000 });
  } finally {
    await context.close();
  }
}

async function flowD_ForgotAndResetPassword(browser, { schoolSlug, teacherEmail }) {
  const newTeacherPassword = "ResetTeacherPass12345!";
  const seenIds = new Set();
  const listBefore = await fetch(`${MAILPIT_URL}/messages`).then((r) => r.json());
  for (const m of listBefore.messages || []) {
    seenIds.add(m.ID);
  }

  const context = await browser.newContext();
  const page = await context.newPage();
  try {
    await page.goto(`${WEB_URL}/forgot-password`, { waitUntil: "networkidle" });
    await page.getByLabel("School Identifier").fill(schoolSlug);
    await page.getByLabel("Email Address").fill(teacherEmail);
    await page.getByRole("button", { name: "Send reset link" }).click();
    await page.getByRole("heading", { name: "Check your inbox" }).waitFor({ timeout: 15000 });

    const resetToken = await readLatestTokenFromMailpit(teacherEmail, seenIds);
    await page.goto(`${WEB_URL}/reset-password#token=${encodeURIComponent(resetToken)}`, {
      waitUntil: "networkidle",
    });
    await page.waitForFunction(() => window.location.hash === "", { timeout: 15000 });
    assert.equal(await page.evaluate(() => window.location.hash), "");

    await page.getByLabel("New Password").fill(newTeacherPassword);
    await page.getByLabel("Confirm Password").fill(newTeacherPassword);
    await page.getByRole("button", { name: "Update password" }).click();
    await page.getByRole("heading", { name: "Password updated" }).waitFor({ timeout: 15000 });

    await page.goto(`${WEB_URL}/login`, { waitUntil: "networkidle" });
    await page.getByLabel("School Identifier").fill(schoolSlug);
    await page.getByLabel("Email Address").fill(teacherEmail);
    await page.getByLabel("Password").fill(newTeacherPassword);
    await page.getByRole("button", { name: "Sign In" }).click();
    await page.getByRole("heading", { name: "Signed in" }).waitFor({ timeout: 15000 });
  } finally {
    await context.close();
  }
}

async function flowE_VerifyEmailAndResend(browser, { schoolSlug, principalToken, teacherRoleId }) {
  const email = `verify.${Date.now()}@compose.edu`;
  const password = "VerifyTeacherPass12345!";

  await apiJson("/identity/invites", {
    method: "POST",
    headers: { Authorization: `Bearer ${principalToken}` },
    body: JSON.stringify({
      email,
      firstName: "Vera",
      lastName: "Verify",
      roleId: teacherRoleId,
    }),
  });
  const inviteToken = await readLatestTokenFromMailpit(email);
  await apiJson("/auth/invites/join", {
    method: "POST",
    body: JSON.stringify({ token: inviteToken, password }),
  });

  runComposeSql(`UPDATE users SET email_verified_at = NULL WHERE email = '${email}';`);

  const seenIds = new Set();
  const listBefore = await fetch(`${MAILPIT_URL}/messages`).then((r) => r.json());
  for (const m of listBefore.messages || []) {
    seenIds.add(m.ID);
  }

  const context = await browser.newContext();
  const page = await context.newPage();
  try {
    await page.goto(`${WEB_URL}/verify-email`, { waitUntil: "networkidle" });
    await page.getByLabel("School Identifier").fill(schoolSlug);
    await page.getByLabel("Email Address").fill(email);
    await page.getByRole("button", { name: "Send verification email" }).click();
    await page.getByRole("heading", { name: "Check your inbox" }).waitFor({ timeout: 15000 });

    const verifyToken = await readLatestTokenFromMailpit(email, seenIds);
    const verifyPage = await context.newPage();
    await verifyPage.goto(`${WEB_URL}/verify-email#token=${encodeURIComponent(verifyToken)}`, {
      waitUntil: "networkidle",
    });
    await verifyPage.waitForFunction(() => window.location.hash === "", { timeout: 15000 });
    assert.equal(await verifyPage.evaluate(() => window.location.hash), "");
    await verifyPage.getByRole("button", { name: "Confirm your email" }).click();
    await verifyPage.getByRole("heading", { name: "Email verified" }).waitFor({ timeout: 15000 });
  } finally {
    await context.close();
  }
}

async function flowF_TwoTabRefreshLogoutAndNegativeControl(
  browser,
  { schoolSlug, teacherEmail, teacherPassword },
) {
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

    assert(loginSetCookieHeader.includes("pe_refresh_token="), "Missing pe_refresh_token cookie");
    assert(/HttpOnly/i.test(loginSetCookieHeader), "Missing HttpOnly flag");
    assert(/SameSite=Lax/i.test(loginSetCookieHeader), "Missing SameSite=Lax flag");
    assert(/Path=\/api\/v1\/auth/i.test(loginSetCookieHeader), "Missing Path=/api/v1/auth");
    assert(!/;\s*Secure\b/i.test(loginSetCookieHeader), "Secure omitted under APP_ENV=test");

    // Two-tab concurrent reload -> Web Locks + BroadcastChannel => 1 refresh request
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

    assert.equal(refreshStatuses.filter((s) => s === 200).length, 1);
    assert.equal(refreshStatuses.filter((s) => s === 401).length, 0);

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
      "Expected pe_refresh_token cookie to be cleared or expired after logout",
    );

    const postLogoutRefreshRes = await context.request.post(`${WEB_URL}/api/v1/auth/refresh`, {
      data: {},
    });
    assert.equal(postLogoutRefreshRes.status(), 401);

    // Negative control: disable Web Locks & BroadcastChannel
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
      assert(neg200Count > 1 || neg401Count > 0);
      console.log(
        `NEGATIVE CONTROL: Without Web Locks/BroadcastChannel, two-tab reload produced refresh statuses=${JSON.stringify(negRefreshStatuses)}.`,
      );
    } finally {
      await negContext.close();
    }
  } finally {
    await context.close();
  }
}

async function flowG_RolePermissionsAndTwoFactorEnrollmentGate(browser, { platformToken }) {
  // Provision an isolated tenant school for flow (g) so its 2FA principal, secrets, and admin count
  // are 100% independent of flows (a), (b), and (h) (BACKLOG 22).
  const gateSchoolSlug = `gate-school-${Date.now().toString().slice(-6)}`;
  const gateSchoolRes = await apiJson("/platform/schools", {
    method: "POST",
    headers: { Authorization: `Bearer ${platformToken}` },
    body: JSON.stringify({
      name: "Compose Gate School",
      slug: gateSchoolSlug,
      planSlug: "starter",
    }),
  });
  const gateSchoolId = gateSchoolRes.id;

  const gatePrincipalEmail = `gate.principal.${Date.now()}@compose.edu`;
  const gatePrincipalPassword = "GatePrincipalPass123!";
  await apiJson(`/platform/schools/${gateSchoolId}/invites`, {
    method: "POST",
    headers: { Authorization: `Bearer ${platformToken}` },
    body: JSON.stringify({
      email: gatePrincipalEmail,
      firstName: "Gaurav",
      lastName: "Principal",
    }),
  });
  const gateInviteToken = await readLatestTokenFromMailpit(gatePrincipalEmail);
  const gateJoin = await apiJson("/auth/invites/join", {
    method: "POST",
    body: JSON.stringify({ token: gateInviteToken, password: gatePrincipalPassword }),
  });
  const gateSetup = await apiJson("/auth/2fa/setup", {
    method: "POST",
    headers: { Authorization: `Bearer ${gateJoin.temporaryToken}` },
    body: JSON.stringify({}),
  });
  const gatePrincipalTotp = createTotpSequencer();
  const { code: gateEnableCode } = await gatePrincipalTotp(gateSetup.secret);
  const gateEnable = await apiJson("/auth/2fa/enable", {
    method: "POST",
    headers: { Authorization: `Bearer ${gateSetup.temporaryToken ?? gateJoin.temporaryToken}` },
    body: JSON.stringify({ code: gateEnableCode }),
  });
  const gatePrincipalToken = gateEnable.accessToken;
  const gateRoles = await apiJson("/identity/roles", {
    headers: { Authorization: `Bearer ${gatePrincipalToken}` },
  });
  const gateTeacherRole = gateRoles.find((r) => r.slug === "teacher");
  const gateAccountantRole = gateRoles.find((r) => r.slug === "accountant");
  assert(gateTeacherRole && gateAccountantRole, "gate teacher and accountant roles must exist");

  const teacherEmail = `gate.teacher.${Date.now()}@compose.edu`;
  const teacherPassword = "GateTeacherPass123!";
  await apiJson("/identity/invites", {
    method: "POST",
    headers: { Authorization: `Bearer ${gatePrincipalToken}` },
    body: JSON.stringify({
      email: teacherEmail,
      firstName: "Gita",
      lastName: "Teacher",
      roleId: gateTeacherRole.id,
    }),
  });
  const inviteToken = await readLatestTokenFromMailpit(teacherEmail);
  const joinRes = await apiJson("/auth/invites/join", {
    method: "POST",
    body: JSON.stringify({ token: inviteToken, password: teacherPassword }),
  });
  const teacherUserId = joinRes.user?.id;
  assert(teacherUserId, "Joined teacher user.id is required");

  // 1. Isolated flow-g Principal signs in and sees Roles & user access capability + Security Settings
  const principalContext = await browser.newContext();
  const principalPage = await principalContext.newPage();
  try {
    await principalPage.goto(`${WEB_URL}/login`, { waitUntil: "networkidle" });
    await principalPage.getByLabel("School Identifier").fill(gateSchoolSlug);
    await principalPage.getByLabel("Email").fill(gatePrincipalEmail);
    await principalPage.getByLabel("Password").fill(gatePrincipalPassword);
    await principalPage.getByRole("button", { name: "Sign In" }).click();

    await principalPage.waitForURL("**/2fa/verify", { timeout: 15000 });
    const { code: principalTotpCode } = await gatePrincipalTotp(gateSetup.secret);
    await principalPage.getByLabel("Authentication code").fill(principalTotpCode);
    await principalPage.getByRole("button", { name: "Verify code" }).click();
    await principalPage.waitForURL("**/login", { timeout: 15000 });
    await principalPage.getByRole("heading", { name: "Signed in" }).waitFor({ timeout: 15000 });
    await principalPage.goto(`${WEB_URL}/dashboard`, { waitUntil: "networkidle" });

    await principalPage.getByText("Roles & user access").waitFor({ timeout: 15000 });
    await principalPage.getByRole("link", { name: "Security Settings", exact: true }).click();
    await principalPage.waitForURL("**/settings/security", { timeout: 15000 });
    await principalPage.getByText("Current session", { exact: true }).waitFor({ timeout: 15000 });
  } finally {
    await principalContext.close();
  }

  // 2. Teacher signs in -> sees standard dashboard without Roles & user access
  const teacherContext = await browser.newContext();
  const teacherPage = await teacherContext.newPage();
  try {
    await teacherPage.goto(`${WEB_URL}/login`, { waitUntil: "networkidle" });
    await teacherPage.getByLabel("School Identifier").fill(gateSchoolSlug);
    await teacherPage.getByLabel("Email").fill(teacherEmail);
    await teacherPage.getByLabel("Password").fill(teacherPassword);
    await teacherPage.getByRole("button", { name: "Sign In" }).click();
    await teacherPage.getByRole("heading", { name: "Signed in" }).waitFor({ timeout: 15000 });
    await teacherPage.goto(`${WEB_URL}/dashboard`, { waitUntil: "networkidle" });
    await teacherPage.getByText("Account and security ready").waitFor({ timeout: 15000 });
    assert.equal(await teacherPage.getByText("Roles & user access").count(), 0);

    // 3. Principal assigns accountant role (requires 2FA) while teacher has an active session
    await apiJson("/identity/roles/assign", {
      method: "POST",
      headers: { Authorization: `Bearer ${gatePrincipalToken}` },
      body: JSON.stringify({ userId: teacherUserId, roleId: gateAccountantRole.id }),
    });

    // Reload teacher shell -> PoliciesGuard returns 403 TWO_FACTOR_REQUIRED -> enrollment gate appears
    await teacherPage.reload({ waitUntil: "networkidle" });
    await teacherPage
      .getByRole("heading", { name: "Set up two-factor authentication" })
      .waitFor({ timeout: 15000 });
    const secretInput = teacherPage.getByLabel("Manual setup key");
    await secretInput.waitFor({ timeout: 15000 });
    const newSecret = await secretInput.inputValue();

    const teacherTotp = createTotpSequencer();
    const { code: newSecretCode } = await teacherTotp(newSecret);
    await teacherPage.getByLabel("6-digit verification code").fill(newSecretCode);
    await teacherPage.getByRole("button", { name: "Enable two-factor authentication" }).click();
    await teacherPage
      .getByRole("heading", { name: "Save your recovery codes" })
      .waitFor({ timeout: 15000 });
    await teacherPage.getByLabel("I have saved my recovery codes").check();
    await teacherPage.getByRole("button", { name: "Continue" }).click();

    // After acknowledgement, teacher sees unlocked workspace with Fees & billing capability
    await teacherPage.getByText("Fees & billing").waitFor({ timeout: 15000 });
    await teacherPage
      .getByRole("link", { name: "Security Settings", exact: true })
      .waitFor({ timeout: 15000 });

    // 4. Two-tab Logout Everywhere signs out second tab
    const secondTab = await teacherContext.newPage();
    await secondTab.goto(`${WEB_URL}/dashboard`, { waitUntil: "networkidle" });
    await secondTab.getByText("Account and security ready").waitFor({ timeout: 15000 });

    await teacherPage.getByRole("button", { name: /User menu/i }).click();
    await teacherPage.getByRole("menuitem", { name: "Sign out everywhere" }).click();
    await teacherPage.getByRole("button", { name: "Confirm" }).click();
    await teacherPage.waitForURL("**/login", { timeout: 15000 });
    await secondTab.waitForURL("**/login", { timeout: 15000 });
  } finally {
    await teacherContext.close();
  }
}

async function flowH_RoleDesignerLifecycle(
  browser,
  {
    schoolSlug,
    principalEmail,
    principalPassword,
    principalTotpSecret,
    principalNextTotp,
    principalToken,
    teacherRoleId,
  },
) {
  const tag = Date.now();
  // Seed a sub-admin role & enrolled user for deterministic real-API 403 escalation testing
  const subAdminRole = await apiJson("/identity/roles", {
    method: "POST",
    headers: { Authorization: `Bearer ${principalToken}` },
    body: JSON.stringify({
      name: "Sub Manager",
      slug: `sub-mgr-${tag}`,
      permissionCodes: ["identity.role.read", "identity.role.update", "finance.invoice.read"],
    }),
  });
  const subEmail = `submgr.${tag}@compose.edu`;
  const subPass = "SubMgrSecurePass123!";
  await apiJson("/identity/invites", {
    method: "POST",
    headers: { Authorization: `Bearer ${principalToken}` },
    body: JSON.stringify({
      email: subEmail,
      firstName: "Sam",
      lastName: "SubMgr",
      roleId: subAdminRole.id,
    }),
  });
  const subInviteToken = await readLatestTokenFromMailpit(subEmail);
  const subJoin = await apiJson("/auth/invites/join", {
    method: "POST",
    body: JSON.stringify({ token: subInviteToken, password: subPass }),
  });
  const subSetup = await apiJson("/auth/2fa/setup", {
    method: "POST",
    headers: { Authorization: `Bearer ${subJoin.temporaryToken}` },
    body: JSON.stringify({}),
  });
  const subTotp = createTotpSequencer();
  const { code: subEnableCode } = await subTotp(subSetup.secret);
  await apiJson("/auth/2fa/enable", {
    method: "POST",
    headers: { Authorization: `Bearer ${subSetup.temporaryToken ?? subJoin.temporaryToken}` },
    body: JSON.stringify({ code: subEnableCode }),
  });

  // Also seed an extra staff member to assign, unassign, and deactivate cleanly
  const staffEmail = `staff.${tag}@compose.edu`;
  const staffPass = "StaffSecurePass123!";
  await apiJson("/identity/invites", {
    method: "POST",
    headers: { Authorization: `Bearer ${principalToken}` },
    body: JSON.stringify({
      email: staffEmail,
      firstName: "Rohan",
      lastName: "Staff",
      roleId: teacherRoleId,
    }),
  });
  const staffInviteToken = await readLatestTokenFromMailpit(staffEmail);
  await apiJson("/auth/invites/join", {
    method: "POST",
    body: JSON.stringify({ token: staffInviteToken, password: staffPass }),
  });

  const principalContext = await browser.newContext();
  const principalPage = await principalContext.newPage();

  try {
    // 1. Principal signs in and opens /roles via sidebar link
    await principalPage.goto(`${WEB_URL}/login`, { waitUntil: "networkidle" });
    await principalPage.getByLabel("School Identifier").fill(schoolSlug);
    await principalPage.getByLabel("Email Address").fill(principalEmail);
    await principalPage.getByLabel("Password").fill(principalPassword);
    await principalPage.getByRole("button", { name: "Sign In" }).click();
    await principalPage.waitForURL("**/2fa/verify", { timeout: 15000 });
    const { code: pCode } = await principalNextTotp(principalTotpSecret);
    await principalPage.getByLabel("Authentication code").fill(pCode);
    await principalPage.getByRole("button", { name: "Verify code" }).click();
    await principalPage.waitForURL("**/login", { timeout: 15000 });
    await principalPage.goto(`${WEB_URL}/dashboard`, { waitUntil: "networkidle" });
    await principalPage.getByRole("link", { name: "Roles & Access" }).click();
    await principalPage.waitForURL("**/roles**", { timeout: 15000 });

    // Unheld permission helper (principal does not hold finance.payment.pay)
    await principalPage
      .getByText("You can't grant a permission you don't hold")
      .first()
      .waitFor({ timeout: 15000 });

    // 2. Create custom role ("Bursar Helper")
    await principalPage.getByRole("button", { name: "New custom role" }).click();
    await principalPage.locator("#role-name-input").fill("Bursar Helper");
    await principalPage.locator("#role-slug-input").fill(`bursar-helper-${tag}`);
    await principalPage.getByRole("checkbox", { name: /finance\.invoice\.read/i }).click();
    await principalPage.getByRole("button", { name: "Create role" }).click();
    await principalPage.getByText("Custom role created.").waitFor({ timeout: 15000 });

    const createdRoleId = new URL(principalPage.url()).searchParams.get("role");
    assert(createdRoleId && createdRoleId !== "new", "Expected created role ID in URL");

    // 3. Clone role ("Bursar Clone")
    await principalPage.getByRole("button", { name: "Clone" }).click();
    await principalPage.locator("#clone-name-input").fill("Bursar Clone");
    await principalPage.locator("#clone-slug-input").fill(`bursar-clone-${tag}`);
    await principalPage.getByRole("button", { name: "Clone role" }).click();
    await principalPage.getByText("Role cloned.").waitFor({ timeout: 15000 });
    const clonedRoleId = new URL(principalPage.url()).searchParams.get("role");
    assert(clonedRoleId && clonedRoleId !== createdRoleId, "Expected cloned role ID in URL");

    // 4. Stale update (409 CONFLICT) -> Reload -> Zero-permissions confirm -> Edit (200)
    await principalPage.getByRole("button", { name: /Bursar Helper/i }).click();
    await principalPage.waitForFunction(
      (id) => new URL(window.location.href).searchParams.get("role") === id,
      createdRoleId,
    );
    await apiJson(`/identity/roles/${createdRoleId}`, {
      method: "PUT",
      headers: { Authorization: `Bearer ${principalToken}` },
      body: JSON.stringify({ name: "Bursar Helper Remote" }),
    });
    await principalPage.locator("#role-name-input").fill("Bursar Helper Local");
    await principalPage.getByRole("button", { name: "Save changes" }).click();
    await principalPage
      .getByText("Role updated by another administrator")
      .waitFor({ timeout: 15000 });
    await principalPage.getByRole("button", { name: "Reload latest role" }).click();
    await principalPage.waitForFunction(
      () => document.querySelector("#role-name-input")?.value === "Bursar Helper Remote",
      { timeout: 15000 },
    );

    // Zero-permissions confirm prompt
    await principalPage.getByRole("checkbox", { name: /finance\.invoice\.read/i }).click();
    await principalPage.getByRole("button", { name: "Save changes" }).click();
    await principalPage.getByText("Save role with zero permissions?").waitFor({ timeout: 15000 });
    await principalPage.getByRole("button", { name: "Cancel" }).click();

    // Save real edit
    await principalPage.getByRole("checkbox", { name: /finance\.invoice\.read/i }).click();
    await principalPage.locator("#role-name-input").fill("Bursar Helper Updated");
    await principalPage.getByRole("button", { name: "Save changes" }).click();
    await principalPage.getByText("Role changes saved.").waitFor({ timeout: 15000 });

    // 5. Escalation guard (403 PRIVILEGE_ESCALATION_PREVENTED + blockedPermissions) via restricted sub-admin
    const subContext = await browser.newContext();
    const subPage = await subContext.newPage();
    try {
      await subPage.goto(`${WEB_URL}/login`, { waitUntil: "networkidle" });
      await subPage.getByLabel("School Identifier").fill(schoolSlug);
      await subPage.getByLabel("Email Address").fill(subEmail);
      await subPage.getByLabel("Password").fill(subPass);
      await subPage.getByRole("button", { name: "Sign In" }).click();
      await subPage.waitForURL("**/2fa/verify", { timeout: 15000 });
      const { code: subCode } = await subTotp(subSetup.secret);
      await subPage.getByLabel("Authentication code").fill(subCode);
      await subPage.getByRole("button", { name: "Verify code" }).click();
      await subPage.waitForURL("**/login", { timeout: 15000 });
      await subPage.goto(`${WEB_URL}/roles?role=${createdRoleId}`, { waitUntil: "networkidle" });
      await subPage
        .getByRole("heading", { name: "Permission matrix", exact: true })
        .waitFor({ timeout: 15000 });

      // Revoke finance.invoice.read from Sub Manager while subPage still holds it checked in the draft form
      await apiJson(`/identity/roles/${subAdminRole.id}`, {
        method: "PUT",
        headers: { Authorization: `Bearer ${principalToken}` },
        body: JSON.stringify({
          permissionCodes: ["identity.role.read", "identity.role.update"],
        }),
      });

      await subPage.locator("#role-name-input").fill("SubMgr Escalated Attempt");
      await subPage.getByRole("button", { name: "Save changes" }).click();
      await subPage.getByText("Privilege escalation prevented").waitFor({ timeout: 15000 });
      await subPage
        .locator('ul[aria-label="Permissions you do not possess:"]')
        .getByText("finance.invoice.read")
        .waitFor({ timeout: 15000 });
      assert.equal(
        await subPage.getByRole("button", { name: "Save changes" }).isDisabled(),
        true,
        "Save button must stay disabled while blocked permission remains checked",
      );

      await subPage.getByRole("button", { name: "Remove blocked permissions" }).click();
      await subPage.getByRole("button", { name: "Save changes" }).click();
      await subPage.getByText("Save role with zero permissions?").waitFor({ timeout: 15000 });
      await subPage.getByRole("dialog").getByRole("button", { name: "Confirm" }).click();
      await subPage.getByText("Role changes saved.").waitFor({ timeout: 15000 });
    } finally {
      await subContext.close();
    }

    // 6. Directory tab: last-admin guard, assign, unassign, search stays out of URL, deactivate
    await principalPage.getByRole("tab", { name: "Directory & Assignments" }).click();
    await principalPage
      .getByText("Cannot assign roles to your own account (CANNOT_SELF_ASSIGN_ROLE).")
      .waitFor({ timeout: 15000 });

    // Trigger CANNOT_REMOVE_LAST_ADMIN by trying to unassign principal's own role
    await principalPage.getByRole("button", { name: "Unassign principal" }).click();
    await principalPage.getByText("Unassign role from user?").waitFor({ timeout: 15000 });
    await principalPage.getByRole("dialog").getByRole("button", { name: "Unassign" }).click();
    await principalPage.getByText("Administrator protection triggered").waitFor({ timeout: 15000 });

    // Assign and unassign Bursar Clone to active Rohan Staff user
    await principalPage.locator("#assign-user-select").click();
    await principalPage.getByRole("option", { name: /Rohan Staff/i }).click();
    await principalPage.locator("#assign-role-select").click();
    await principalPage.getByRole("option", { name: /Bursar Clone/i }).click();
    await principalPage.getByRole("button", { name: "Assign role" }).click();
    await principalPage.getByText("Role assigned.").waitFor({ timeout: 15000 });

    // Search staff user locally without putting email/name in URL
    await principalPage.getByLabel("Search users in current session").fill(staffEmail);
    await principalPage.getByText("Rohan Staff", { exact: true }).waitFor({ timeout: 15000 });
    assert(!principalPage.url().includes(staffEmail), "User search must never leak into URL");

    await principalPage.getByRole("button", { name: `Unassign bursar-clone-${tag}` }).click();
    await principalPage.getByText("Unassign role from user?").waitFor({ timeout: 15000 });
    await principalPage.getByRole("dialog").getByRole("button", { name: "Unassign" }).click();
    await principalPage.getByText("Role unassigned.").waitFor({ timeout: 15000 });

    // Deactivate Rohan Staff via confirm dialog -> Inactive badge appears
    await principalPage
      .locator("section", { hasText: "School user directory" })
      .locator("div")
      .filter({ hasText: staffEmail })
      .getByRole("button", { name: "Deactivate" })
      .last()
      .click();
    await principalPage.getByText("Deactivate user account?").waitFor({ timeout: 15000 });
    await principalPage.getByRole("dialog").getByRole("button", { name: "Deactivate" }).click();
    await principalPage.getByText("User deactivated.").waitFor({ timeout: 15000 });
    await principalPage.getByText("Inactive", { exact: true }).waitFor({ timeout: 15000 });

    // 7. Staff Invites tab: generic confirmation without email echo
    await principalPage.getByRole("tab", { name: "Staff Invites" }).click();
    const newInviteEmail = `invitee.${tag}@compose.edu`;
    await principalPage.locator("#invite-email-input").fill(newInviteEmail);
    await principalPage.getByRole("button", { name: "Send invitation" }).click();
    await principalPage
      .getByText("If eligible, an invitation has been dispatched.")
      .waitFor({ timeout: 15000 });
    const inviteSectionText = await principalPage.locator("main").innerText();
    assert(!inviteSectionText.includes(newInviteEmail), "Confirmation must not echo invited email");

    // 8. Delete custom role ("Bursar Clone")
    await principalPage.getByRole("tab", { name: "Roles & Matrix" }).click();
    await principalPage.getByRole("button", { name: /Bursar Clone/i }).click();
    await principalPage.getByRole("button", { name: "Delete role" }).click();
    await principalPage.getByText("Delete custom role?").waitFor({ timeout: 15000 });
    await principalPage.getByRole("dialog").getByRole("button", { name: "Delete role" }).click();
    await principalPage.getByText("Role deleted.").waitFor({ timeout: 15000 });
  } finally {
    await principalContext.close();
  }
}

async function flowI_PlatformUiAndFeaturePropagation(browser, { adminEmail, adminPassword }) {
  const tag = Date.now().toString().slice(-6);
  const rotatedAdminPassword =
    process.env.PLATFORM_ADMIN_NEW_PASSWORD || "PlatformComposePass!2026";
  const uiSchoolName = `Platform UI School ${tag}`;
  const uiSchoolSlug = `platform-ui-${tag}`;
  const uiPrincipalEmail = `ui.principal.${tag}@compose.edu`;
  const uiPrincipalPassword = "UiPrincipalPass123!";
  const platTotp = createTotpSequencer();

  const context = await browser.newContext();
  const page = await context.newPage();
  let platSecret = "";

  try {
    // Verify preview query params have zero effect on live production (platform) routes
    await page.goto(`${WEB_URL}/platform/2fa?disableAutoRedirect=true&initialExpired=true`, {
      waitUntil: "networkidle",
    });
    await page.waitForURL("**/platform/login", { timeout: 15000 });

    await page.goto(`${WEB_URL}/platform/login?initialRateLimitSeconds=45`, {
      waitUntil: "networkidle",
    });
    assert.equal(
      await page.getByText(/Too many attempts/i).count(),
      0,
      "Preview cooldown query param must be inert in production",
    );

    // 1. Platform login -> forced first-login password change -> 2FA setup + recovery ack -> /platform/schools
    await page.getByLabel("Administrator email").fill(adminEmail);
    await page.getByLabel("Password").fill(adminPassword);
    await page.getByRole("button", { name: "Continue" }).click();

    await page.waitForURL("**/platform/first-login", { timeout: 15000 });
    await page.getByLabel("New password", { exact: true }).fill(rotatedAdminPassword);
    await page.getByLabel("Confirm new password").fill(rotatedAdminPassword);
    await page.getByRole("button", { name: "Save password & continue" }).click();

    await page.waitForURL("**/platform/2fa", { timeout: 15000 });
    const secretInput = page.locator("#platform-manual-secret");
    await secretInput.waitFor({ timeout: 15000 });
    platSecret = await secretInput.inputValue();
    assert(platSecret.length > 8, "Expected non-empty platform TOTP secret");

    const { code: platEnableCode } = await platTotp(platSecret);
    await page.getByLabel("6-digit authenticator code").fill(platEnableCode);
    await page.getByRole("button", { name: "Enable two-factor authentication" }).click();

    await page
      .getByRole("heading", { name: "Save your platform recovery codes" })
      .waitFor({ timeout: 15000 });
    await page.getByLabel("I have saved my platform recovery codes securely").check();
    await page.getByRole("button", { name: "Continue to Platform Console" }).click();
    await page.waitForURL("**/platform/schools", { timeout: 15000 });
    await page
      .getByRole("heading", { name: "Schools & Tenant Control" })
      .waitFor({ timeout: 15000 });

    // 2. Provision school
    await page.getByRole("button", { name: "Provision school" }).click();
    await page.locator("#provision-school-name").fill(uiSchoolName);
    await page.locator("#provision-school-slug").fill(uiSchoolSlug);
    await page.locator("#provision-school-plan").fill("starter");
    await page.getByRole("dialog").getByRole("button", { name: "Provision school" }).click();
    await page.getByText(`Provisioned ${uiSchoolName} (${uiSchoolSlug}).`).waitFor({
      timeout: 15000,
    });

    const schoolCard = page.locator("article", { hasText: uiSchoolSlug });
    await schoolCard.waitFor({ timeout: 15000 });

    // 3. Invite principal (generic message only, no email echo)
    await schoolCard.getByRole("button", { name: "Invite principal" }).click();
    await page.locator("#invite-principal-email").fill(uiPrincipalEmail);
    await page.getByRole("button", { name: "Send principal invitation" }).click();
    await page
      .getByRole("dialog")
      .getByText("If eligible, an invitation has been dispatched.")
      .waitFor({ timeout: 15000 });
    const inviteModalText = await page.getByRole("dialog").innerText();
    assert(
      !inviteModalText.includes(uiPrincipalEmail),
      "Platform invite confirmation must not echo invited email",
    );
    await page.getByRole("dialog").getByRole("button", { name: "Confirm" }).click();

    // 4. Toggle biometric_attendance ON via confirm dialog
    await schoolCard
      .getByRole("switch", { name: `Biometric Attendance for ${uiSchoolName}` })
      .click();
    await page.getByText(`Enable Biometric Attendance for ${uiSchoolName}?`).waitFor({
      timeout: 15000,
    });
    await page.getByRole("dialog").getByRole("button", { name: "Confirm" }).click();
    await page
      .getByText(`Biometric Attendance enabled for ${uiSchoolName}.`)
      .waitFor({ timeout: 15000 });

    // 5. Reseed roles confirm
    await schoolCard.getByRole("button", { name: "Reseed roles" }).click();
    await page.getByText(`Reseed built-in roles for ${uiSchoolName}?`).waitFor({ timeout: 15000 });
    await page.getByRole("dialog").getByRole("button", { name: "Reseed built-in roles" }).click();
    await page
      .getByText(new RegExp(`Reseeded \\d+ built-in roles for ${uiSchoolName}\\.`))
      .waitFor({ timeout: 15000 });

    await page.getByRole("button", { name: "Sign out" }).click();
    await page.waitForURL("**/platform/login", { timeout: 15000 });
  } finally {
    await context.close();
  }

  // 6. Invited principal joins via Mailpit + /join-school and sees toggled feature via /identity/features/enabled
  const uiPrincipalInviteToken = await readLatestTokenFromMailpit(uiPrincipalEmail);
  const pContext = await browser.newContext();
  const pPage = await pContext.newPage();
  const uiPrincipalTotp = createTotpSequencer();

  try {
    await pPage.goto(`${WEB_URL}/join-school#token=${encodeURIComponent(uiPrincipalInviteToken)}`, {
      waitUntil: "networkidle",
    });
    await pPage.getByLabel("New Password").fill(uiPrincipalPassword);
    await pPage.getByLabel("Confirm Password").fill(uiPrincipalPassword);
    await pPage.getByRole("button", { name: "Create account" }).click();

    await pPage.waitForURL("**/2fa/setup", { timeout: 15000 });
    const pSecretInput = pPage.locator("#twofa-manual-secret");
    await pSecretInput.waitFor({ timeout: 15000 });
    const pSecret = await pSecretInput.inputValue();

    const enableResPromise = pPage.waitForResponse(
      (res) => res.url().includes("/api/v1/auth/2fa/enable") && res.request().method() === "POST",
    );
    const { code: pEnableCode } = await uiPrincipalTotp(pSecret);
    await pPage.getByLabel("6-digit verification code").fill(pEnableCode);
    await pPage.getByRole("button", { name: "Enable two-factor authentication" }).click();
    const enableRes = await enableResPromise;
    const enableBody = await enableRes.json();
    assert(enableBody.accessToken, "Expected principal accessToken from join 2FA enable");

    await pPage
      .getByRole("heading", { name: "Save your recovery codes" })
      .waitFor({ timeout: 15000 });
    await pPage.getByLabel("I have saved my recovery codes").check();
    await pPage.getByRole("button", { name: "Continue" }).click();
    await pPage.waitForURL("**/login", { timeout: 15000 });

    const enabledFeaturesRes = await apiJson("/identity/features/enabled", {
      headers: { Authorization: `Bearer ${enableBody.accessToken}` },
    });
    assert(
      Array.isArray(enabledFeaturesRes.enabledFeatures) &&
        enabledFeaturesRes.enabledFeatures.includes("biometric_attendance"),
      `Expected biometric_attendance in principal enabledFeatures, got ${JSON.stringify(enabledFeaturesRes)}`,
    );
  } finally {
    await pContext.close();
  }

  return { rotatedAdminPassword, platSecret, platTotp };
}

async function flowJ_TimetableAndAttendance(
  browser,
  {
    schoolSlug,
    principalEmail,
    principalPassword,
    principalTotpSecret,
    principalNextTotp,
    principalToken,
  },
) {
  const authHeaders = { Authorization: `Bearer ${principalToken}` };
  const year = await apiJson("/academic/years", {
    method: "POST",
    headers: authHeaders,
    body: JSON.stringify({
      name: "AY 2026-27",
      startDate: "2026-04-01",
      endDate: "2027-03-31",
      isCurrent: true,
    }),
  });
  const cls = await apiJson("/academic/classes", {
    method: "POST",
    headers: authHeaders,
    body: JSON.stringify({ name: "VIII", code: "8", sortOrder: 8 }),
  });
  const section = await apiJson("/academic/sections", {
    method: "POST",
    headers: authHeaders,
    body: JSON.stringify({ academicYearId: year.id, classId: cls.id, name: "A", capacity: 40 }),
  });
  await apiJson("/academic/subjects", {
    method: "POST",
    headers: authHeaders,
    body: JSON.stringify({ name: "Mathematics", code: "MATH", isElective: false }),
  });
  await apiJson("/people/staff", {
    method: "POST",
    headers: authHeaders,
    body: JSON.stringify({
      firstName: "Riya",
      lastName: "Sen",
      designation: "Teacher",
      department: "Math",
    }),
  });
  const student = await apiJson("/people/students", {
    method: "POST",
    headers: authHeaders,
    body: JSON.stringify({
      firstName: "Karan",
      lastName: "Mehta",
      dateOfBirth: "2012-05-14",
      gender: "male",
      academicYearId: year.id,
      sectionId: section.id,
      guardian: {
        firstName: "Raj",
        lastName: "Mehta",
        phone: "+919876543210",
        relationship: "father",
      },
    }),
  });

  const context = await browser.newContext();
  const page = await context.newPage();
  try {
    await page.goto(`${WEB_URL}/login`, { waitUntil: "networkidle" });
    await page.getByLabel("School Identifier").fill(schoolSlug);
    await page.getByLabel("Email Address").fill(principalEmail);
    await page.getByLabel("Password").fill(principalPassword);
    await page.getByRole("button", { name: "Sign In" }).click();
    await page.waitForURL("**/2fa/verify", { timeout: 15000 });
    const { code: pCode } = await principalNextTotp(principalTotpSecret);
    await page.getByLabel("Authentication code").fill(pCode);
    await page.getByRole("button", { name: "Verify code" }).click();
    await page.waitForURL("**/login", { timeout: 15000 });
    await page.goto(`${WEB_URL}/dashboard`, { waitUntil: "networkidle" });
    await page.getByRole("link", { name: "Timetable" }).waitFor({ timeout: 15000 });

    // 1. Set student device card ID via Students sidebar -> student profile
    await page.getByRole("link", { name: "Students" }).click();
    await page.waitForURL("**/people/students**", { timeout: 15000 });
    await page.locator(`a[href="/people/students/${student.id}"]`).click();
    await page.waitForURL(`**/people/students/${student.id}**`, { timeout: 15000 });
    await page.getByRole("heading", { name: "Karan Mehta" }).waitFor({ timeout: 15000 });
    await page.getByRole("button", { name: "Set card ID" }).click();
    await page.getByLabel("Device Card ID").fill("CARD-9001");
    await page.getByRole("button", { name: "Save" }).click();
    await page.getByText("CARD-9001").waitFor({ timeout: 10000 });

    // 2. Timetable: create Period, Room, and Slot via sidebar link
    await page.getByRole("link", { name: "Timetable" }).click();
    await page.waitForURL("**/timetable**", { timeout: 15000 });
    await page.getByRole("tab", { name: "Periods & Rooms" }).click();
    await page.getByRole("button", { name: "Add period" }).click();
    await page.getByLabel("Period name").fill("Period 1");
    await page.getByRole("button", { name: "Save" }).click();
    await page.getByText("Period saved.").waitFor({ timeout: 10000 });

    await page.getByRole("button", { name: "Add room" }).click();
    await page.getByLabel("Room name").fill("Room 101");
    await page.getByLabel("Room code").fill("R101");
    await page.getByRole("button", { name: "Save" }).click();
    await page.getByText("Room saved.").waitFor({ timeout: 10000 });

    await page.getByRole("tab", { name: "Schedule" }).click();
    await page.getByRole("button", { name: "Add slot" }).click();
    await page.getByRole("button", { name: "Save" }).click();
    await page.getByText("Timetable slot saved.").waitFor({ timeout: 10000 });
    await page.getByText("Mathematics").waitFor({ timeout: 10000 });

    // 3. Attendance: mark present and verify in Monthly Reports via sidebar link
    await page.getByRole("link", { name: "Attendance" }).click();
    await page.waitForURL("**/attendance**", { timeout: 15000 });
    await page.getByRole("button", { name: "Mark all present" }).click();
    await page.getByRole("button", { name: "Save attendance" }).click();
    await page.getByText("Attendance saved.").waitFor({ timeout: 10000 });

    await page.getByRole("tab", { name: "Monthly Reports" }).click();
    await page.getByText("Karan Mehta").waitFor({ timeout: 10000 });
  } finally {
    await context.close();
  }
}

async function main() {
  const adminEmail = process.env.PLATFORM_ADMIN_EMAIL;
  const adminPassword = process.env.PLATFORM_ADMIN_PASSWORD;
  assert(
    adminEmail && adminPassword,
    "PLATFORM_ADMIN_EMAIL and PLATFORM_ADMIN_PASSWORD are required",
  );

  const browser = await chromium.launch({ headless: true });
  const cspViolations = [];
  const origNewContext = browser.newContext.bind(browser);
  browser.newContext = async (...args) => {
    const context = await origNewContext(...args);
    await context.addInitScript(() => {
      document.addEventListener("securitypolicyviolation", (event) => {
        console.error(
          "PE_CSP_VIOLATION:" +
            JSON.stringify({
              blockedURI: event.blockedURI,
              violatedDirective: event.violatedDirective,
              effectiveDirective: event.effectiveDirective,
              documentURI: event.documentURI,
            }),
        );
      });
    });
    context.on("page", (p) => {
      p.on("console", (msg) => {
        const text = msg.text();
        if (text.startsWith("PE_CSP_VIOLATION:")) {
          cspViolations.push(text.slice("PE_CSP_VIOLATION:".length));
        }
      });
    });
    return context;
  };

  try {
    const { rotatedAdminPassword, platSecret, platTotp } = await runFlow(
      "i: /platform UI onboarding, school provision, invite, feature toggle, reseed & principal feature check",
      () => flowI_PlatformUiAndFeaturePropagation(browser, { adminEmail, adminPassword }),
    );

    // Sign in as bootstrapped Platform Admin (post-rotation) to seed flows (a)-(h)
    const platLogin = await apiJson("/platform/auth/login", {
      method: "POST",
      body: JSON.stringify({ email: adminEmail, password: rotatedAdminPassword }),
    });
    assert.equal(platLogin.scope, "platform_2fa_pending");
    const { code: platVerifyCode } = await platTotp(platSecret);
    const platVerify = await apiJson("/platform/auth/2fa/verify", {
      method: "POST",
      headers: { Authorization: `Bearer ${platLogin.temporaryToken}` },
      body: JSON.stringify({ code: platVerifyCode }),
    });
    const platformToken = platVerify.accessToken;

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
    const principalCtx = await runFlow("a: principal invite, join, 2FA setup & recovery ack", () =>
      flowA_PrincipalJoinAnd2faSetup(browser, { platformToken, schoolId }),
    );

    const { accessToken: principalToken } = await runFlow(
      "b: login with TOTP challenge and recovery code",
      () => flowB_LoginWithTotpAndRecovery(browser, { schoolSlug, ...principalCtx }),
    );

    const roles = await apiJson("/identity/roles", {
      headers: { Authorization: `Bearer ${principalToken}` },
    });
    const teacherRole = roles.find((r) => r.slug === "teacher");
    assert(teacherRole, "teacher role must exist");

    await runFlow("c: first-login forced password change", () =>
      flowC_FirstLoginPasswordChange(browser, {
        schoolSlug,
        principalToken,
        teacherRoleId: teacherRole.id,
      }),
    );

    // Provision a teacher for two-tab refresh + forgot/reset password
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
    const teacherInviteToken = await readLatestTokenFromMailpit(teacherEmail);
    await apiJson("/auth/invites/join", {
      method: "POST",
      body: JSON.stringify({ token: teacherInviteToken, password: teacherPassword }),
    });

    await runFlow("f: two-tab refresh, logout + broadcast, negative control", () =>
      flowF_TwoTabRefreshLogoutAndNegativeControl(browser, {
        schoolSlug,
        teacherEmail,
        teacherPassword,
      }),
    );

    await runFlow("d: forgot and reset password through Mailpit", () =>
      flowD_ForgotAndResetPassword(browser, { schoolSlug, teacherEmail }),
    );

    await runFlow("e: verify-email and resend", () =>
      flowE_VerifyEmailAndResend(browser, {
        schoolSlug,
        principalToken,
        teacherRoleId: teacherRole.id,
      }),
    );

    await runFlow("g: role permissions, 2FA enrollment gate, and logout-everywhere broadcast", () =>
      flowG_RolePermissionsAndTwoFactorEnrollmentGate(browser, {
        platformToken,
      }),
    );

    await runFlow(
      "h: /roles CRUD, clone, 409 reload, escalation blockedPermissions, last-admin, invite, deactivate",
      () =>
        flowH_RoleDesignerLifecycle(browser, {
          schoolSlug,
          principalEmail: principalCtx.principalEmail,
          principalPassword: principalCtx.principalPassword,
          principalTotpSecret: principalCtx.totpSecret,
          principalNextTotp: principalCtx.nextTotp,
          principalToken,
          teacherRoleId: teacherRole.id,
        }),
    );

    await runFlow(
      "j: student device card ID, /timetable period/room/slot, and /attendance tap-grid + monthly report",
      () =>
        flowJ_TimetableAndAttendance(browser, {
          schoolSlug,
          principalEmail: principalCtx.principalEmail,
          principalPassword: principalCtx.principalPassword,
          principalTotpSecret: principalCtx.totpSecret,
          principalNextTotp: principalCtx.nextTotp,
          principalToken,
        }),
    );

    await runFlow(
      "k: full assessment term through real API, BullMQ worker, MinIO & Gotenberg PDF download",
      () =>
        flowK_AssessmentFullTermAndGotenbergPdf(browser, {
          schoolSlug,
          principalEmail: principalCtx.principalEmail,
          principalPassword: principalCtx.principalPassword,
          principalTotpSecret: principalCtx.totpSecret,
          principalNextTotp: principalCtx.nextTotp,
          principalToken,
        }),
    );

    assert.strictEqual(
      cspViolations.length,
      0,
      `Expected 0 Report-Only CSP violations across flows (a)-(k), got ${cspViolations.length}: ${cspViolations.join(" | ")}`,
    );
    console.log(`CSP REPORT-ONLY VIOLATIONS: ${cspViolations.length}`);
    console.log("SUCCESS: All Phase 14-17 Compose E2E flows (a)-(k) passed.");
  } finally {
    await browser.close();
  }
}

async function flowK_AssessmentFullTermAndGotenbergPdf(
  browser,
  {
    schoolSlug,
    principalEmail,
    principalPassword,
    principalTotpSecret,
    principalNextTotp,
    principalToken,
  },
) {
  async function apiReq(method, path, body) {
    const reqHeaders = {
      Authorization: `Bearer ${principalToken}`,
      "x-tenant-slug": schoolSlug,
      ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
    };
    const res = await fetch(`${API_URL}${path}`, {
      method,
      headers: reqHeaders,
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });
    const text = await res.text();
    let json = null;
    try {
      json = JSON.parse(text);
    } catch {
      // non-JSON
    }
    if (!res.ok) {
      throw new Error(`Flow (k) ${method} ${path} failed (${res.status}): ${text}`);
    }
    return json;
  }

  // 1. Seed CBSE & ICSE templates + academic structure
  const schemes = await apiReq("POST", "/assessment/grading-schemes/seed-templates");
  const schemeId = schemes[0].id;

  const year = await apiReq("POST", "/academic/years", {
    name: `AY-17-${Date.now().toString().slice(-4)}`,
    startDate: "2028-04-01",
    endDate: "2029-03-31",
    isCurrent: false,
  });
  const term = await apiReq("POST", `/academic/years/${year.id}/terms`, {
    name: "Term 1",
    startDate: "2028-04-01",
    endDate: "2028-09-30",
    sortOrder: 1,
  });
  await apiReq("PUT", `/assessment/terms/${term.id}/grading-scheme`, {
    gradingSchemeId: schemeId,
  });

  const cls = await apiReq("POST", "/academic/classes", {
    name: `Class-K-${Date.now().toString().slice(-4)}`,
    sortOrder: 10,
  });
  const sec = await apiReq("POST", "/academic/sections", {
    academicYearId: year.id,
    classId: cls.id,
    name: "A",
    capacity: 40,
  });
  const subj = await apiReq("POST", "/academic/subjects", {
    name: `Physics-${Date.now().toString().slice(-4)}`,
    code: `PHY${Date.now().toString().slice(-3)}`,
  });
  await apiReq("POST", `/academic/sections/${sec.id}/subjects`, {
    subjectId: subj.id,
  });

  const stu = await apiReq("POST", "/people/students", {
    firstName: "Kavya",
    lastName: "Assessment",
    dateOfBirth: "2013-07-10",
    gender: "female",
    classId: cls.id,
    sectionId: sec.id,
    academicYearId: year.id,
    guardian: {
      firstName: "Ramesh",
      lastName: "Assessment",
      phone: "+919876500123",
      relationship: "father",
    },
  });

  // 2. Create 2 exams (weightage 40 + 60), schedule subject, release schedule, enter & lock marks, publish both
  const exam1 = await apiReq("POST", "/assessment/exams", {
    academicYearId: year.id,
    termId: term.id,
    gradingSchemeId: schemeId,
    name: "Unit Test 1",
    examType: "unit_test",
    weightage: 40,
  });
  const exam2 = await apiReq("POST", "/assessment/exams", {
    academicYearId: year.id,
    termId: term.id,
    gradingSchemeId: schemeId,
    name: "Term Final",
    examType: "final",
    weightage: 60,
  });

  const es1 = await apiReq("POST", `/assessment/exams/${exam1.id}/subjects`, {
    sectionId: sec.id,
    subjectId: subj.id,
    examDate: "2028-06-15",
    startMinute: 540,
    endMinute: 660,
    maxMarks: 100,
    passMarks: 33,
  });
  const es2 = await apiReq("POST", `/assessment/exams/${exam2.id}/subjects`, {
    sectionId: sec.id,
    subjectId: subj.id,
    examDate: "2028-09-15",
    startMinute: 540,
    endMinute: 660,
    maxMarks: 100,
    passMarks: 33,
  });

  await apiReq("POST", `/assessment/exams/${exam1.id}/release-schedule`);
  await apiReq("POST", `/assessment/exams/${exam2.id}/release-schedule`);

  await apiReq("PUT", `/assessment/exams/${exam1.id}/subjects/${es1.id}/marks`, {
    entries: [{ studentId: stu.id, status: "present", marksObtained: 80, expectedVersion: null }],
  });
  await apiReq("POST", `/assessment/exams/${exam1.id}/subjects/${es1.id}/lock`, {});
  await apiReq("POST", `/assessment/exams/${exam1.id}/classes/${cls.id}/publish`);

  await apiReq("PUT", `/assessment/exams/${exam2.id}/subjects/${es2.id}/marks`, {
    entries: [{ studentId: stu.id, status: "present", marksObtained: 90, expectedVersion: null }],
  });
  await apiReq("POST", `/assessment/exams/${exam2.id}/subjects/${es2.id}/lock`, {});
  await apiReq("POST", `/assessment/exams/${exam2.id}/classes/${cls.id}/publish`);

  // 3. Verify term weighted results (80*0.4 + 90*0.6 = 86)
  const termRes = await apiReq("GET", `/assessment/terms/${term.id}/results?classId=${cls.id}`);
  assert.strictEqual(termRes.termStatus, "complete");
  assert.strictEqual(termRes.results[0].weightedPercentage, 86);

  // 4. Verify real Gotenberg hall ticket PDF
  const htRes = await fetch(
    `${API_URL}/assessment/exams/${exam1.id}/hall-tickets/pdf?sectionId=${sec.id}`,
    { headers: { Authorization: `Bearer ${principalToken}`, "x-tenant-slug": schoolSlug } },
  );
  assert.strictEqual(
    htRes.status,
    200,
    `Hall ticket PDF expected 200, got ${htRes.status}: ${await htRes.clone().text()}`,
  );
  const htBuf = Buffer.from(await htRes.arrayBuffer());
  assert.strictEqual(htBuf.subarray(0, 5).toString("ascii"), "%PDF-");

  // 5. Generate report cards via real BullMQ worker + Gotenberg + MinIO, then download PDF
  const job = await apiReq(
    "POST",
    `/assessment/exams/${exam1.id}/classes/${cls.id}/report-cards/generate`,
  );
  let completed = false;
  for (let i = 0; i < 60; i++) {
    const status = await apiReq("GET", `/assessment/report-card-jobs/${job.id}`);
    if (status.status === "completed") {
      completed = true;
      break;
    }
    if (status.status === "failed") {
      throw new Error(`Report card job failed in compose: ${status.errorMessage}`);
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  assert(completed, "Report card job did not complete in compose");

  const dl = await apiReq("GET", `/assessment/exams/${exam1.id}/report-cards/${stu.id}/pdf`);
  const signedUrl = dl.url.replace("http://minio:9000", "http://127.0.0.1:9000");
  const { status: pdfStatus, buf: pdfBuf } = await new Promise((resolve, reject) => {
    const req = http.get(signedUrl, { headers: { Host: "minio:9000" } }, (res) => {
      const chunks = [];
      res.on("data", (chunk) => chunks.push(chunk));
      res.on("end", () => resolve({ status: res.statusCode, buf: Buffer.concat(chunks) }));
    });
    req.on("error", reject);
  });
  assert.strictEqual(
    pdfStatus,
    200,
    `MinIO PDF download expected 200, got ${pdfStatus}: ${pdfBuf.toString("utf8")}`,
  );
  assert.strictEqual(pdfBuf.subarray(0, 5).toString("ascii"), "%PDF-");

  // 6. Open /assessment in the real Next.js browser UI as principal
  const context = await browser.newContext();
  const page = await context.newPage();
  try {
    await page.goto(`${WEB_URL}/login`, { waitUntil: "networkidle" });
    await page.getByLabel("School Identifier").fill(schoolSlug);
    await page.getByLabel("Email Address").fill(principalEmail);
    await page.getByLabel("Password").fill(principalPassword);
    await page.getByRole("button", { name: "Sign In" }).click();
    await page.waitForURL("**/2fa/verify", { timeout: 15000 });
    const { code } = await principalNextTotp(principalTotpSecret);
    await page.getByLabel("Authentication code").fill(code);
    await page.getByRole("button", { name: "Verify code" }).click();
    await page.waitForURL("**/login", { timeout: 15000 });

    await page.goto(`${WEB_URL}/dashboard`, { waitUntil: "networkidle" });
    await page.getByRole("link", { name: "Exams & Results" }).click();
    await page.waitForURL("**/assessment**", { timeout: 15000 });
    await page.getByRole("tab", { name: "Exams & Schedules" }).waitFor({ timeout: 15000 });
  } catch (err) {
    const bodyText = await page
      .locator("body")
      .innerText()
      .catch(() => "");
    throw new Error(`${err.message} (url=${page.url()}, body=${bodyText.slice(0, 300)})`);
  } finally {
    await context.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
