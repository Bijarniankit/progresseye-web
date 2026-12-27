# Phase 6 Technical & Maintenance Backlog

Deferred maintenance chores and dependency upgrades scheduled for execution at the start of Phase 6:

1. **pnpm packageManager**: Unify pnpm version in `package.json` (`packageManager: pnpm@12.11.2`), commit updated `pnpm-lock.yaml` with `packageManagerDependencies`, and remove hardcoded `version:` in CI `pnpm/action-setup` (PR #11 opened).
2. **dependabot.yml**: Add grouped weekly minor/patch updates and ignore semver-major bumps for core framework/tooling packages across both repositories (PR in progress).
3. **Actions v7 upgrades**: Bump and cryptographically pin `actions/checkout@v7.0.1`, `actions/setup-node@v7.1.0`, and `actions/upload-artifact@v7.0.2` in both workflow files (Completed: web PRs #1–#3 merged, api PRs #1–#3 merged).
4. **@types/node 24**: Upgrade `@types/node` in `progresseye-web` to `^24.x.x` matching the Node 24 runtime used in CI, `.nvmrc`, and Docker (closed Dependabot PR #7 for major v26; major ignored in `dependabot.yml`).
5. **Prisma 7**: Upgrade `prisma` CLI and `@prisma/client` from 6.19.3 to 7.x.x in `progresseye-api` in an isolated PR with migration verification (closed Dependabot PR #8; major ignored in `dependabot.yml`).
6. **TypeScript 6**: Upgrade `typescript` to 6.x in `progresseye-api` once compatible across NestJS and tooling (closed Dependabot PR #4; major ignored in `dependabot.yml`).
7. **Jest 30**: Upgrade `jest` and `@types/jest` to 30.x in `progresseye-api` once ts-jest / NestJS testing ecosystem stabilizes (closed Dependabot PR #7; major ignored in `dependabot.yml`).
8. **git identity**: Configure official `user.name` and `user.email` locally across both repositories per owner specification.
9. **branch protection**: Verify and enforce GitHub branch protection rules (`Linux Verification (ubuntu-latest)`, branch up to date, no force push/deletions) on `main` for both repos.

---

## Phase 6 Follow-ups & Technical Debt (Recorded Post-Approval)

### 1. Phase 10: Interleaved A/B Lighthouse & Real Staging Measurements
- **Investigation Scope**: Conduct interleaved A/B Lighthouse measurement runs (alternating old commit vs new PR head in identical browser sessions on a quiet machine) to pinpoint and explain the Total Blocking Time (TBT) difference observed during Phase 6 testing (median 328 ms on CP3 early commit vs 633 ms on final PR head).
- **LCP Floor & CSS/Font Optimization**: Benchmark analysis in Phase 7 revealed that even with zero route-specific client JS (100% Server Component), throttled mobile LCP has a lower bound of ~2.0 s due to render-blocking stylesheet weight and font preloading/swapping. In Phase 10 staging, investigate:
  - Font preload pruning: evaluate which display font weights can be subsetted or deferred without triggering FOUT or CLS.
  - Critical CSS extraction / inlining: measure if critical path CSS optimization reduces FCP/LCP under mobile throttling.
- **Staging Verification**: Re-measure all landing page performance gates on a real staging infrastructure environment:
  - Real mobile hardware devices.
  - HTTP/2 or HTTP/3 multiplexing with active SSL/TLS edge termination.
  - Production CDN caching and Brotli compression headers enabled.

### 2. Production Bundle Analysis & Hero Idle-Mounted Scenes Blocking Time
- **Real Bundle Analyzer**: Run formal webpack / turbopack bundle analysis via `@next/bundle-analyzer` or `next experimental-analyze` instead of heuristic chunk inspection.
- **Accurate Chunk Mapping**: Replace heuristic / inferred chunk labels in documentation with exact source-mapped module allocations.
- **Hero Idle Scenes Evaluation**: Quantify whether the hero carousel scenes 1 & 2 (`FeaturesScene`, `FeatureDetailScene`), which are deferred and mounted during browser idle (`requestIdleCallback` / fallback 1500 ms timeout), contribute any blocking time, style recalcs, or long tasks during background execution.

### 3. Hero Scene Component & Illustration Clarification
- **Scene 0 Identity**: The initial hero scene (`currentSlide === 0`, mounted synchronously on first paint) is the **Heritage Indian School Scene** (`SchoolScene`), previously referred to informally in benchmark notes as "DashboardScene".
- **Illustration Files**:
  - `src/components/illustrations/school-scene.tsx` (`SchoolScene`): Heritage school building ("ProgressEye Public School", banyan tree, playground, sun, clouds, birds, Indian flag, school bus).
  - `src/components/illustrations/features-scene.tsx` (`FeaturesScene`): Attendance, fees, exams quick cards.
  - `src/components/illustrations/feature-detail-scene.tsx` (`FeatureDetailScene`): Attendance 3x4 dot matrix, fees collection progress bar, exams grade distribution bars.
  - `src/components/illustrations/index.ts`: Barrel export.

### 4. Placeholders Still Blocking Public Launch (Central Summary from `PLACEHOLDERS.md`)
The following unverified claims and planned placeholders in `docs/design/PLACEHOLDERS.md` strictly block commercial public launch until real data, verified infrastructure commitments, or phase features are completed:
- **Corporate & Infrastructure Metadata**:
  - Legal Entity Name (`src/config/site.ts`: `siteConfig.name` — currently `"ProgressEye Technologies Pvt. Ltd."`).
  - Production Canonical Domain (`src/config/site.ts`: `siteConfig.url` — decided `progresseye.com`).
  - Official Support Email (`src/config/site.ts`: `siteConfig.supportEmail` — currently `"support@progresseye.com"`).
- **Public Quantitative Marketing Claims**:
  - Customer count: `"35+ schools"` (requires verified active tenant count).
  - User count: `"14K+ students"` (requires verified database aggregation).
  - SLA commitments: `"99% uptime"` / `"99.9% SLA"` (requires verified production infrastructure SLA & legal review).
  - Principal Office Address: Bangalore office location (requires official registered place of business).
- **Planned Product Tour Capabilities**:
  - Attendance Engine: Daily roll call & guardian notifications (Phase 16).
  - Fees & Finance: Online fee collection, UPI-first, receipts, due notices (Phase 17).
  - Exams & Gradebook: Configurable grading scales & report cards (Phase 18).
- **Planned Bento Grid Modules**:
  - Student & staff records (Phase 15).
  - Quick daily attendance (Phase 16).
  - Fees that collect themselves (Phase 17).
  - Exams & report cards (Phase 18).
  - Communication via SMS and email (Phase 19).
  - Actionable insights & reporting (Phase 20).
- **Why ProgressEye Section Claims**:
  - Speed: Sub-second render goals (Phase 14).
  - Privacy: Tenant isolation with Row-Level Security (Phase 13).
  - Everywhere: Universal browser and mobile accessibility (Phase 14).
  - India: Rupee/lakh formatting & Hindi localization (Phase 15).
- **Pricing Commercial Model Placeholders**:
  - Starter Tier Cap: 100 students (`studentLimit: 100`).
  - School Tier Commercial Rates: ₹25 / student / month annual, ₹30 / student / month monthly.
  - Commercial Plan Bullets: All 15 tier feature bullets currently marked `status: planned`.
- **Public FAQ & CTA Claims**:
  - Payment handling, boards alignment, and DPDP privacy notice (`DRAFT-NEEDS-LEGAL-REVIEW`).
  - Commercial terms: "Free Starter tier forever", "No credit card required", "Cancel anytime".

---

## Phase 10: Critical Launch Blockers & Performance Architecture

### 1. Lead Capture Inability (Launch Blocker)
- **Issue**: Every "Book a free demo" and "Contact our team" path across marketing pages currently routes to stubs (`/demo`) or disconnected client-side form notices (`/contact`). The website currently cannot capture, persist, or notify the sales/support team of inbound school leads.
- **Resolution Target**: Phase 9 (Inquiry & Lead Capture Integration), where API lead capture endpoints and notification webhooks are wired.

### 2. Shared Layout Bundle Weight & Client Component Splitting
- **Issue**: Every marketing route ships ~208 kB gzip of shared JavaScript across 13 chunks despite pages having 0 B of route-specific client JS (Server Components).
- **Action Plan**:
  - Perform a formal, source-mapped bundle analysis (replacing heuristic/guessed chunk labels with exact package sizes from `@next/bundle-analyzer`).
  - Evaluate code-splitting and dynamic `next/dynamic` lazy-loading for non-critical shared layout islands, particularly the mobile navigation drawer (`MobileDrawer`) and theme provider hydration, so above-the-fold first paint downloads only critical navigation primitives.

### 3. Shared Chunk Analysis: `05cxy9p-13hw1.js` (hypothesis, verify with the bundle analyzer in Phase 10)
- **Working Hypothesis**: Emitted by Turbopack as the dynamic import wrapper and runtime client router manifest for `ContactFormIsland` (`import("@/components/marketing/contact/contact-form")`).
- **Importer / Shared Scope**: Presumed imported and registered by the Next.js App Router client runtime manifest across the shared `(marketing)` layout group, causing the dynamic loader wrapper (~860 B gzip) to load on sibling routes `/about` and `/faq` while the actual form island (`1bgt61xj1asfv.js`, ~2.4 kB gzip) remains strictly isolated to `/contact`.
- **Phase 10 Verification Requirement**: Confirm or refute this attribution in Phase 10 using `@next/bundle-analyzer` and source-mapped production output rather than heuristic chunk inspection. The exact identity and module breakdown of that chunk (and its variant `2l7vuh3_s87_z.js`, ~859 B gzip) remains unresolved pending formal Phase 10 bundle analysis.

### 4. Client Dynamic Island Screenshot Verification (Hydration Timing Note)
- **Observation**: Contact screenshots previously exhibited identical byte sizes across re-captures despite placeholder copy changes because headless browser capture ran before dynamic island hydration completed, capturing the static loading skeleton rather than the mounted form inputs.
- **Verification Requirement**: Ensure all automated screenshot routines explicitly wait for client-hydrated form elements (e.g. `#contact-school`) to reach the visible state before taking screenshots, rather than relying solely on `networkidle`.

### 5. Post-Pilot i18n Migration (Hindi / Vernacular Languages)
- **Problem & Blocker**: Public marketing pages (`/features`, `/get-started`, `/demo`, `/careers`, `/about`, `/faq`, `/contact`, and legal routes) define their copy inside typed TypeScript configuration files (`src/config/*.ts`) and server component templates rather than `messages/en.json`. While `messages/en.json` contains shared shell, navigation, and footer strings, the core marketing copy is not in translation files. This architectural choice blocks adding Hindi (`hi`) or regional Indian languages until a structured migration is executed.
- **Action Plan**:
  - Following the school pilot launch, migrate marketing copy from `src/config/*.ts` into namespaced `next-intl` message bundles (`messages/en.json`, `messages/hi.json`).
  - Enforce compile-time type safety over translation keys via `next-intl` type generation.
  - Retain typed configs for structural metadata (routes, icon keys, numeric pricing constants) while delegating user-facing text to message catalogs.

### 6. Demo Form Data Minimisation Review (Completed in Phase 9)
- **Status**: Completed in Phase 9.
- **Action Completed**: In accordance with DPDP data minimisation principles, `/demo` was pruned of unverified fields (`phone`, `city/state`, `capacity`, `timing`), reducing intake scope to essential contact data (`name`, `email`, `schoolName`, and optional `notes`).

### 7. /careers LCP 2.35 s Investigation (Phase 10)
- **Problem**: `/careers` is a 100% Server Component with 0 B route-specific client JS, yet exhibits mobile LCP around ~2.35 s under mobile throttling.
- **Root Cause & Action Plan**: Telemetry identifies the LCP element as the zero-vacancy empty-state paragraph (`<p class="text-sm text-text-muted leading-relaxed max-w-md mx-auto">`) with an Element Render Delay of ~2,355 ms waiting for font swapping (`font-display: swap`) and render-blocking CSS layout. In Phase 10 staging, benchmark critical path CSS inlining and font subset preloading to reduce throttled render delay.

### 8. Phase 10 Automated Launch-Readiness CI Build Check & Domain Verification
- **Build Guard**: Implement an automated build/CI check that fails the build if rendered HTML contains `"TODO-REAL-DATA"` or the legal draft banner (`LegalDraftBanner` / `DRAFT-NEEDS-LEGAL-REVIEW`) while a launch flag is active (e.g. `NEXT_PUBLIC_LAUNCH_READY=true`).
- **Domain Constant**: Re-verify that the canonical domain constant in `src/config/site.ts` (`siteConfig.url`) is set to `progresseye.com` and that all metadata, OpenGraph, sitemap, and robots configurations resolve to the final production URL.

### 9. NEXT_PUBLIC_APP_ENV Build-Time Inlining
- **Problem**: `NEXT_PUBLIC_APP_ENV` is evaluated and inlined by the Next.js compiler at BUILD time. If omitted or not set to `"production"` during `next build`, `robots.txt` defaults to closed (`Disallow: /`).
- **Action Plan**: Ensure build pipelines and container definitions explicitly set `NEXT_PUBLIC_APP_ENV="production"` at `next build` time in production environments.

### 10. CI Duration Growth Investigation (5 min -> 13 min)
- **Problem**: CI duration grew from ~5 min to ~13 min on the Phase 8 PR head.
- **Action Plan**: Profile workflow steps (dependency caching, test sharding, headless browser runtimes, Lighthouse steps) to identify bottlenecks and restore target execution time (~5 min).

### 11. Legal Copy Cleanups (Double Parenthetical & Terms Jurisdiction)
- **Problem**:
  1. `/privacy` and `/terms` contain double parentheticals: `(legal entity to be provided) (Corporate name placeholder: TODO-REAL-DATA)`.
  2. `/terms` jurisdiction sentence: `subject to the exclusive jurisdiction to be provided (TODO-REAL-DATA)`.
- **Action Plan**: Tidy the double parenthetical into a single clean draft notice and refine jurisdiction sentence wording once corporate registration is finalized.

### 12. Lead Intake Production Pipeline Verification & Monitoring (Phase 10)
- **Phase 10 Production Activation Gate**:
  - `NEXT_PUBLIC_HAS_LEAD_BACKEND` must stay `false` until the staging full-stack e2e (form -> API -> DB -> Mailpit/SES) passes.
- **Phase 10 Verification Tasks**:
  - Verify end-to-end Mailpit/SMTP delivery against live institutional school domains once email server credentials are provisioned.
  - Monitor Redis queue processing latency and configure worker alert notifications for failed jobs in BullMQ.
  - Monitor Cloudflare Turnstile rejection rate and challenge solve times in production when live domain keys replace test keys.

### 13. Phase 10 Formal Staging Launch Gates
- **Newsletter Consent Contract Check**: Currently, the client unit test compares the newsletter consent text to a literal copy of the server string (cross-repo). In Phase 10, add a formal contract verification check or move the canonical consent string into the shared OpenAPI schema contract so any server-side change triggers a contract violation.
- **Flag-ON Turnstile Storage Audit**: Run a live browser audit of cookies, localStorage, and sessionStorage with `NEXT_PUBLIC_HAS_LEAD_BACKEND="true"` and the real Cloudflare Turnstile script mounted, updating `/cookies` disclosures with empirically verified storage keys before public launch.
- **Backend Activation Gate**: `NEXT_PUBLIC_HAS_LEAD_BACKEND` must stay `false` until the staging full-stack end-to-end integration test (web form submission -> Fastify API -> PostgreSQL DB insert -> BullMQ queue worker -> Mailpit/SES email delivery) passes in the staging environment.

### 14. Production Per-Route JS Size Measurement
- **Task**: Measure production per-route JS size on staging. The production bundler is Turbopack, which does not output per-route size metrics at build time; measure real transfer sizes and parsed JS on the staging environment.

### 15. Staging HTTPS Verification of `Secure` Flag on `pe_refresh_token`
- **Context**: `docker-compose.ci.yml` runs the API with `APP_ENV=test` / `NODE_ENV=test` over `http://localhost:3000`, so `AuthController.isProd` is `false` and `Secure` is omitted on `pe_refresh_token`.
- **Task**: Verify in staging (HTTPS with `APP_ENV=production` or `NODE_ENV=production`) that `Set-Cookie` for `pe_refresh_token` includes `Secure`, `HttpOnly`, `SameSite=Lax`, and `Path=/api/v1/auth`.

### 16. Commit `/login` Visual Baselines & Wire `test:visual` into CI
- **Context**: `tests/visual/login.visual.spec.ts` captures `/login` at `360`, `768`, and `1280` in light and dark mode, but PNG baselines are not committed and `pnpm test:visual` is not currently run in CI.
- **Task**: Commit visual baseline PNGs and wire `pnpm test:visual` into `.github/workflows/ci.yml` (to be exercised once `14b` shell/visual baselines are finalized).

### 17. Remove Unused `src/messages/` Directory
- **Context**: Live i18n messages are loaded from `messages/` (`src/i18n/request.ts` imports `../../messages/*.json` and `src/components/providers/root-provider.tsx` imports `@messages/en.json`). `src/messages/` is an unused legacy directory.
- **Task**: Remove `src/messages/` in a dedicated cleanup pass after Phase 14a-1.

### 18. Audit `.env.vercel` Contents from `986b1f9`
- **Context**: Commit `986b1f9` (replaced by force-push `f5458e0` before review) temporarily contained `.env.vercel` (variable names: `NODE_ENV`, `PORT`, `NEXT_PUBLIC_APP_URL`, `API_BASE_URL`, `API_INTERNAL_URL`, `NEXT_PUBLIC_API_URL`, `NEXT_PUBLIC_SITE_URL`, `NEXT_PUBLIC_HAS_LEAD_BACKEND`, `NEXT_PUBLIC_TURNSTILE_SITE_KEY`).
- **Task**: Confirm no private host or secret value was exposed in `.env.vercel` and rotate if so (owner decides).

### 19. Unblock `Compose Lead Flow Integration` Job After Eliminating Registry Flake
- **Context**: `Compose Lead Flow Integration` currently has `continue-on-error: true` and is non-blocking, and occasionally hits a transient npm registry timeout when Docker builds download `@pnpm/exe.linux-x64-musl`.
- **Task**: Cache or retry the Docker build in `.github/workflows/ci.yml` to eliminate the registry flake, then remove `continue-on-error: true` and make the job a required status check after 3 clean runs.

### 20. Review Per-IP Rate Limit on `POST /api/v1/auth/password-strength`
- **Context**: `POST /api/v1/auth/password-strength` in `progresseye-api` uses the global `ThrottlerModule` per-IP limit (`THROTTLE_LIMIT`), which can be exhausted by multiple users behind a single school NAT IP.
- **Task**: Review dedicated or higher-threshold throttling for `POST /api/v1/auth/password-strength` in `progresseye-api` so shared school networks do not hit false `429` responses.

### 21. Add `schoolName` to `GET /api/v1/auth/me` (API Follow-up)
- **Context**: `GET /api/v1/auth/me` and `POST /api/v1/auth/login` currently return `id`, `email`, `firstName`, `lastName`, `roles`, and `isTwoFactorEnabled` without `schoolName`, and `GET /api/v1/tenancy/schools/me` requires `tenancy.school.read`. The sidebar header therefore displays the signed-in school slug (`pe_last_school_slug` / host label) instead of inventing a school name.
- **Task**: Include `schoolName` in `GET /api/v1/auth/me` (and/or `LoginResponseDto.user`) in `progresseye-api` so the workspace sidebar can display the canonical school display name for all roles. (Remains open alongside Item 19.)

### 22. Done (Phase 14d): Decouple Compose Auth Flows `b` and `g` from Shared `lastTotpStep`
- **Status**: Resolved in Phase 14d (`scripts/test-auth-flow-integration.mjs` refactored to per-flow `createTotpSequencer()` helpers so each Compose flow tracks its own TOTP time steps cleanly).
- **Context**: In `scripts/test-auth-flow-integration.mjs`, flow `b` (login TOTP challenge) and flow `g` (in-shell 2FA enrollment + sidebar gate) previously shared TOTP step tracking, risking consecutive TOTP window collisions.

### 23. Done (Post-14c Dependency Gate): Upgraded `next` and `@next/bundle-analyzer` to Exact `16.4.5`
- **Status**: Resolved in Next.js `16.4.5` dependency PR (`chore/next-16.4.5-upgrade`).
- **Context**: Running `pnpm build` on `next@16.4.2` emitted `Error [SecurityFatalError]` referencing `https://registry.npmjs.org/-/npm/v1/security/advisories/bulk`, and `pnpm audit --prod --json` reported seven moderate advisories affecting `>=16.0.0 <=16.4.4` (`GHSA-mfr8-8qww-v76h`, `GHSA-vc7v-qv4w-wrv8`, `GHSA-7qx7-33qx-rqx2`, `GHSA-f3mh-rxg3-f5g2`, `GHSA-pc58-hwjq-p385`, `GHSA-rhh4-g77r-r9qj`, `GHSA-vvgp-ww4w-46vf`).
- **Outcome**: Pinned exact `next@16.4.5` and `@next/bundle-analyzer@16.4.5` (no carets), eliminating all 7 `next` advisories from `pnpm audit --prod`; added `proxy.ts` `x-tenant-slug` stripping E2E assertions and `/roles?role=<id>` unauthenticated redirect test; verified zero Report-Only CSP violations across Compose flows `(a)-(h)`.

### 24. Residual `pnpm audit --prod` Moderate Advisory: `semver` (`GHSA-rfgr-cjwv-66j6`) via `next > sharp > semver`
- **Context**: After upgrading `next` and `@next/bundle-analyzer` to `16.4.5`, `pnpm audit --prod` reports 1 remaining moderate advisory (`GHSA-rfgr-cjwv-66j6`, `semver >=7.0.0 <7.8.6`, ReDoS in range parsing) pulled transitively via `next@16.4.5 > sharp@0.35.5 > semver@7.8.5`.
- **Current Impact**: Build/tooling and optional `next/image` runtime sharp loader only; this app has zero `next/image` usages (`dangerouslyAllowSVG` unused) and does not pass untrusted user input to `semver`. Temporarily accepted on `16.4.5`.
- **Target**: Re-evaluate on the next Next.js / `sharp` bump when Next's optional `sharp` chain resolves `semver >=7.8.6`.

### 25. Compose Integration (`scripts/test-auth-flow-integration.mjs`): Pin Flow `(h)` Selectors by User Name
- **Context**: Flow `(h)` currently targets invited/deactivated rows in the Users table via `.last()` rather than pinning by specific user name/email locator.
- **Target**: Phase 14d or test-cleanup pass — locate user rows by the unique user name or email created in that flow so table ordering cannot silently match another row.

### 26. Done (Phase 14d): Unauthenticated Protected-Route Redirect (`window.location.replace`)
- **Status**: Resolved in Phase 14d (`src/lib/auth/auth-context.tsx` switches `clearAuth({ redirectToLogin: true })` to `window.location.replace("/login")` and removes `/platform` from tenant auth redirect checks).
- **Context**: When an unauthenticated visitor hits `/roles?role=<id>`, navigating via `window.location.assign("/login")` left `/roles?role=<id>` in browser Back history.

### 27. OpenTelemetry Peer Warning (`@opentelemetry/api@1.10.0` vs `<1.10.0`) Pre-Dates Next 16.4.5
- **Context**: `pnpm install` emits unmet peer warnings for `@opentelemetry/api@1.10.0` against `@opentelemetry/core` / `@opentelemetry/sdk-trace-base` (`<1.10.0`) pulled transitively via Next.js.
- **Verification**: Verified on `main` prior to the `next@16.4.5` upgrade (run on `next@16.4.2`) that the exact same peer warning already existed before upgrading Next. Recorded here for tracking on future OTel / Next bumps.

### 28. Force Deterministic Overlap in `progresseye-api` Delete-Parent / Create-Child Race Test
- **Context**: In `progresseye-api/test/e2e/academic-structure.e2e-spec.ts`, the concurrent year-activation race test uses a deterministic `FOR UPDATE` barrier so both requests reliably collide, whereas the `deleteClass` vs `createSection` concurrency check dispatches both requests via `Promise.all` without an explicit barrier.
- **Target**: Follow-up API test hardening pass — add a deterministic `FOR UPDATE` barrier on the parent `classes` row (matching the year-activation test) so CI exercises both serializations reliably.

### 29. Runbook Note on Rotating `IMPORT_FINGERPRINT_SECRET`
- **Context**: In Phase 15c, student bulk import computes `students.import_hmac` using `IMPORT_FINGERPRINT_SECRET` to detect idempotent reruns when `admission_number` is omitted.
- **Target**: Add a staging/production operations runbook note stating that rotating `IMPORT_FINGERPRINT_SECRET` invalidates prior `import_hmac` matches: reruns of files without `admission_number` will not match old rows unless `import_hmac` is backfilled or `admission_number` is supplied.

### 30. Link Existing User Account to an Unlinked Staff Profile
- **Context**: In Phase 16a, name-based staff linking on invite join was removed in favor of explicit `staffProfileId` on `POST /api/v1/identity/invites`. Imported/created staff profiles can now be linked during invitation, but there is no endpoint or UI yet to link a user who already has an account to an existing unlinked `staff_profiles` row.
- **Target**: Add a principal/admin endpoint and UI action in a follow-up PR to link/unlink an existing user account to a `staff_profiles` record with audit logging.



