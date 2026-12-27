# Pinned OpenAPI Specification

This directory holds the pinned, committed OpenAPI contract exported from `progresseye-api`. The web application builds its typed client hooks against this file exclusively via Orval (`pnpm gen:api`).

## Provenance
- **Source Repository**: `progresseye-api`
- **Source Git Commit**: `9616924` (`9616924adb921e16c0d3176e3533885ec40c5d00`)
- **Export Phase**: Phase 16 (`timetable` & `attendance` modules, `staffProfileId` on staff invites, `deviceCardId` on students)
- **Error Code Contract**: Mirrored in `docs/api/error-codes.md` (source API SHA `b9ddfd112897ad4bfebdd80f11748568a3a6b8ec`, unchanged error codes in 14c-0)

## Contract Drift Policy
Web builds never query the live API during compilation. CI verifies contract synchronization via `pnpm test:contract-drift`:
```bash
pnpm gen:api
git diff --exit-code src/lib/api/generated/
```
If the API introduces changes, update this pinned spec via a deliberate version bump commit.
