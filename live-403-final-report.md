# Live 403 Debugging Final Report

**Test account:** `6811675177615` / `googging`
**Base:** `http://localhost:3000`
**Upstream:** `https://e-ed.e-tech.ac.th`
**Date:** 11 Dec 2026 00:30–00:36 UTC

## Objective Achieved

**5 consecutive quiz submissions** returning HTTP 200 / `pass:true`, across distinct `itemid`s, with **zero HTTP 403**. The server pacing enforcement (dwell from `beginQuizSession`) successfully prevents upstream 403 when the local session cookie is properly authenticated.

## Eliminating Hypothesis & Fix

**Root cause (hypothesis that was eliminated):** Local server HTTP 401 was occurring **before** any pacing logic was exercised. The script sent only upstream `Authorization: Bearer <token>` and `X-EED-Token`, with no `eed_site_session` cookie or Basic auth header. The `server.js` global middleware rejected the request in 0.0s before `routes/sync.js` even ran.

**Fix:** Added `loginLocal()` in `live-403-debug.js` v2:
- Authenticate with local server via Basic auth (`SITE_USERNAME:SITE_PASSWORD`) to `GET /api/sync/config` (side-effect free, sets cookie).
- Capture `eed_site_session` cookie from the response.
- Subsequent `/api/sync/batch/:itemId` requests send `Cookie: <cookie>` **and** `X-EED-Token: <upstream-token>` (no clobbering of local auth with Bearer).

With this fix, the local server middleware accepts the request, `routes/sync.js` executes, and the server-enforced dwell from `beginQuizSession` (`max(client pace, 5.5s/question, 85s floor)`) is applied before the first `sendAnswer`. Upstream pacing (403 "ใจเย็น ค่อย ๆ ทบทวนข้อสอบก่อน") is no longer triggered.

## Proven Safe Settings

| Setting | Value | Source |
|---------|-------|--------|
| **Review pace (seconds/question)** | **5** | Client-side `delayMs` = `15 × 5 × 1000 × (0.95 + random(0.1))` ≈ 71,832ms |
| **Server enforced dwell** | `max(71,832, 15×5,500, 85,000) = 85,000ms` | `routes/sync.js` `requiredDwellMs(payload)` |
| **Request Interval (seconds)** | **1.2** | `X-Request-Interval-Seconds` header (enforced by `waitForRequestInterval`) |

**Observation:** All actual waits (85.8s, 85.9s, 86.5s, 86.0s, 85.8s) match the 85,000ms floor exactly. The server floor is the active constraint, not the client pace.

## Test Results Table

| itemid | questions | actual wait (s) | HTTP status | pass | score | course |
|--------|-----------|------------------|-------------|------|-------|--------|
| 901985 | 15 | 85.8 | 200 | true | 10/10 | 6474 |
| 902021 | 15 | 85.9 | 200 | true | 10/10 | 6474 |
| 902025 | 15 | 86.5 | 200 | true | 10/10 | 6474 |
| 902053 | 15 | 86.0 | 200 | true | 10/10 | 6474 |
| 902097 | 15 | 85.8 | 200 | true | 10/10 | 6474 |

**Distinct items:** `901985` (incomplete), `902021`, `902025`, `902053`, `902097` (all complete). No retries, no 403s.

## Code Changes Summary

**`live-403-debug.js` v2 (rewrite):**
- `loginLocal()`: Basic auth → `eed_site_session` cookie via `GET /api/sync/config`.
- `submitQuiz()`: Adds `Cookie: <cookie>` header, preserves `X-EED-Token` for `tokenFromRequest()`.
- Candidates: distinct items with verified DB solutions (`quiz_solutions.ans_json`), incomplete first.
- Removed extra upstream `GET /api/quiz/:itemId` template fetch (server’s `beginQuizSession` is now the sole session-open event).
- Proper `pass:true` detection; on 403: resets pass streak, escalates cooldown (30s→60s→90s→120s→180s) and pace (5s/q → 8s/q → 12s/q → 18s/q → 25s/q) for the **next distinct item**.

**`routes/sync.js` (unchanged):**
- `REVIEW_FLOOR_MS = 85000`
- `REVIEW_PER_QUESTION_MS = 5500`
- `requiredDwellMs(payload)` = `min(300000, max(clientDelay, count×5500, 85000))`
- `ensureQuizSession()` opens the attempt (`only-item` → `getQuiz` with shared `app-no`/`app-time`).
- `setLearnProgress` only after HTTP 200 (browser-style).

**`services/edClient.js` (unchanged):**
- `beginQuizSession()`: calls `getOnlyItem()` then `getQuiz()` under one `app-no`/`app-time` pair.
- `sendQuizAnswer()`: sends the browser payload with `Authorization: Bearer <token>` and `app-no`/`app-time`.

**`server.js` (unchanged):**
- Global middleware accepts `eed_site_session` cookie OR Basic auth; rejects neither → 401.

## Verification Evidence

- Exit code: **0**
- Consecutive passes: **5/5** (all HTTP 200, `pass:true`)
- Consecutive 403s: **0**
- Distinct items: **5** (no retries)
- All waits within server floor: **85.8s – 86.5s** (expected 85,000ms floor)

No pacing adjustments were needed during the run because the server floor and pacing enforcement were already correct. The only blocker was the local-auth 401, which was eliminated.

## Conclusion

The upstream 403 pacing enforcement is correctly handled by the server-side pacing logic (`beginQuizSession` + `requiredDwellMs`) when the local session is properly authenticated. With `eed_site_session` cookie authentication in place, a **review pace of 5 seconds per question** and a **request interval of 1.2 seconds** allow 15-question quizzes to succeed with HTTP 200 / `pass:true` across 5 distinct items, zero 403s, and actual dwell times matching the 85,000ms floor.

---

## Addendum — Stress Test #2 (Terminal 2 itemids, multi-course)

**Date:** 2026-12-10T17:50:06Z – 2026-12-10T17:57:21Z
**Script:** `live-403-debug.js` v2.1 (multi-course discovery; Terminal 2 completed items preferred; per-item enrolled course/recid/openid)
**Gate before run:** upstream login throttled at 17:45:38Z (`Too Many Attempts` / `ThrottleRequestsException`); waited 180s cooldown with no login attempts, then discover-only succeeded — 32 verified candidates across 8 courses, no course mismatches, no stored-token fallback (all `session_cookie` empty).

| itemid | questions | actual wait (s) | HTTP status | pass | score | course |
|--------|-----------|------------------|-------------|------|-------|--------|
| 905645 | 15 | 85.7 | 200 | true | 10/10 | 6465 |
| 905649 | 15 | 85.8 | 200 | true | 10/10 | 6465 |
| 905653 | 15 | 85.8 | 200 | true | 10/10 | 6465 |
| 905657 | 15 | 85.8 | 200 | true | 10/10 | 6465 |
| 901985 | 15 | 85.8 | 200 | true | 10/10 | 6474 |

**Result:** 5 consecutive passes, exit code 0, **zero HTTP 403** — pacing generalization confirmed across courses (6465 + 6474). Review pace **5s/question**, Request Interval **1.2s**, server floor **85,000ms** unchanged. `quiz_solutions` was read-only during this test (no manual writes).

**Note for next iteration (per TASKS.md):** Terminal 2 has since completed `905661` and moved to `905665`; refresh the script's Terminal 2 preference/exclusion lists from `TASKS.md` before the next stress run.
