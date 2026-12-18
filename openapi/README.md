# Pinned OpenAPI Specification

This directory holds the pinned, committed OpenAPI contract exported from `progresseye-api`. The web application builds its typed client hooks against this file exclusively via Orval (`pnpm gen:api`).

## Provenance
- **Source Repository**: `progresseye-api`
- **Source Git Commit**: `52c6412` (`52c6412033d25da73f50f0f7d790226687a1d2de`)
- **Export Phase**: Phase 14c-0 (`51` operations, `45` component schemas, `GET /api/v1/identity/users`, typed role/permission/invite DTOs, `ErrorCode` + `ProblemDetailsDto` + `ProblemInvalidParamDto`)
- **Error Code Contract**: Mirrored in `docs/api/error-codes.md` (source API SHA `b9ddfd112897ad4bfebdd80f11748568a3a6b8ec`, unchanged error codes in 14c-0)

## Contract Drift Policy
Web builds never query the live API during compilation. CI verifies contract synchronization via `pnpm test:contract-drift`:
```bash
pnpm gen:api
git diff --exit-code src/lib/api/generated/
```
If the API introduces changes, update this pinned spec via a deliberate version bump commit.
