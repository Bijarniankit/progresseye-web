import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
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

    await page.getByLabel("6-digit verification code").fill(generateTotp(totpSecret));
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

    return { principalEmail, principalPassword, totpSecret, recoveryCodes };
  } finally {
    await context.close();
  }
}

async function flowB_LoginWithTotpAndRecovery(browser, principalCtx) {
  const { schoolSlug, principalEmail, principalPassword, totpSecret, recoveryCodes } = principalCtx;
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
    const lastTotpStep = Math.floor(Date.now() / 30000);
    await page.getByLabel("Authentication code").fill(generateTotp(totpSecret));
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
    return { accessToken: recoveryBody.accessToken, lastTotpStep };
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

async function flowG_RolePermissionsAndTwoFactorEnrollmentGate(
  browser,
  {
    schoolSlug,
    principalEmail,
    principalPassword,
    principalTotpSecret,
    lastPrincipalTotpStep,
    principalToken,
    teacherRoleId,
    accountantRoleId,
  },
) {
  const teacherEmail = `gate.teacher.${Date.now()}@compose.edu`;
  const teacherPassword = "GateTeacherPass123!";
  await apiJson("/identity/invites", {
    method: "POST",
    headers: { Authorization: `Bearer ${principalToken}` },
    body: JSON.stringify({
      email: teacherEmail,
      firstName: "Gita",
      lastName: "Teacher",
      roleId: teacherRoleId,
    }),
  });
  const inviteToken = await readLatestTokenFromMailpit(teacherEmail);
  const joinRes = await apiJson("/auth/invites/join", {
    method: "POST",
    body: JSON.stringify({ token: inviteToken, password: teacherPassword }),
  });
  const teacherUserId = joinRes.user?.id;
  assert(teacherUserId, "Joined teacher user.id is required");

  // 1. Principal signs in and sees Roles & user access capability + Security Settings
  const principalContext = await browser.newContext();
  const principalPage = await principalContext.newPage();
  try {
    await principalPage.goto(`${WEB_URL}/login`, { waitUntil: "networkidle" });
    await principalPage.getByLabel("School Identifier").fill(schoolSlug);
    await principalPage.getByLabel("Email").fill(principalEmail);
    await principalPage.getByLabel("Password").fill(principalPassword);
    await principalPage.getByRole("button", { name: "Sign In" }).click();

    await principalPage.waitForURL("**/2fa/verify", { timeout: 15000 });
    // Wait only when fewer than 3 seconds remain in the current 30s TOTP window,
    // or if flowB already consumed this exact 30s window's TOTP step.
    const msRemainingInWindow = 30000 - (Date.now() % 30000);
    const currentStep = Math.floor(Date.now() / 30000);
    if (msRemainingInWindow < 3000 || currentStep === lastPrincipalTotpStep) {
      await new Promise((r) => setTimeout(r, msRemainingInWindow + 500));
    }
    await principalPage.getByLabel("Authentication code").fill(generateTotp(principalTotpSecret));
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
    await teacherPage.getByLabel("School Identifier").fill(schoolSlug);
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
      headers: { Authorization: `Bearer ${principalToken}` },
      body: JSON.stringify({ userId: teacherUserId, roleId: accountantRoleId }),
    });

    // Reload teacher shell -> PoliciesGuard returns 403 TWO_FACTOR_REQUIRED -> enrollment gate appears
    await teacherPage.reload({ waitUntil: "networkidle" });
    await teacherPage
      .getByRole("heading", { name: "Set up two-factor authentication" })
      .waitFor({ timeout: 15000 });
    const secretInput = teacherPage.getByLabel("Manual setup key");
    await secretInput.waitFor({ timeout: 15000 });
    const newSecret = await secretInput.inputValue();

    await teacherPage.getByLabel("6-digit verification code").fill(generateTotp(newSecret));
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

async function main() {
  const adminEmail = process.env.PLATFORM_ADMIN_EMAIL;
  const adminPassword = process.env.PLATFORM_ADMIN_PASSWORD;
  assert(
    adminEmail && adminPassword,
    "PLATFORM_ADMIN_EMAIL and PLATFORM_ADMIN_PASSWORD are required",
  );

  // Platform Admin login + school provisioning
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

  const browser = await chromium.launch({ headless: true });
  try {
    const principalCtx = await runFlow("a: principal invite, join, 2FA setup & recovery ack", () =>
      flowA_PrincipalJoinAnd2faSetup(browser, { platformToken, schoolId }),
    );

    const { accessToken: principalToken, lastTotpStep: lastPrincipalTotpStep } = await runFlow(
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

    const accountantRole = roles.find((r) => r.slug === "accountant");
    assert(accountantRole, "accountant role must exist");

    await runFlow("g: role permissions, 2FA enrollment gate, and logout-everywhere broadcast", () =>
      flowG_RolePermissionsAndTwoFactorEnrollmentGate(browser, {
        schoolSlug,
        principalEmail: principalCtx.principalEmail,
        principalPassword: principalCtx.principalPassword,
        principalTotpSecret: principalCtx.totpSecret,
        lastPrincipalTotpStep,
        principalToken,
        teacherRoleId: teacherRole.id,
        accountantRoleId: accountantRole.id,
      }),
    );

    console.log("SUCCESS: All Phase 14a-2 & 14b Compose Auth/Shell E2E flows (a)-(g) passed.");
  } finally {
    await browser.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
