# Automated Test Report – Daily Haulage AI Customer Assistant

**Command:** `npm test` (`node --test tests/chatbot.test.js`)

**Latest result:** **18 / 18 passed** (`0` failed, `0` skipped)

**Phase 7 baseline:** **17 / 17 passed** before implementation.

| Test group | Coverage | Result |
|---|---|---|
| Tests 1–6 | Approved company information and guardrails; customer enquiry and incomplete-enquiry flows; fleet partner registration; HTTP routes and CSV export | PASS |
| Tests 7–13 | Avatar states; English/Tamil/Tanglish detection and conversation persistence; LLM/TTS fallbacks; agent access and role permissions | PASS |
| Tests 14–17 | Route extraction, weight conversion, duplicate prevention, legacy record preservation, admin endpoints, and Phase 6 customer/fleet workflows | PASS |
| Test 18 — Phase 7 | Every approved partner status transition and reset; invalid transition rejection; legacy status preservation/filtering; viewer/staff/admin permissions; viewer masking in partner JSON and CSV; registration-search privacy; `Under Review` filter and analytics | PASS |

**Syntax check:** `node --check` passed for all 14 JavaScript files.

## Phase 7 test notes

- Tests use isolated temporary directories and dummy records. They do not modify project data or call live services.
- Viewer-level API and CSV responses hide vehicle registration details, mobile numbers, and emails. Staff and admin responses retain full values.
- Existing legacy status values remain unchanged unless an authorized user explicitly updates that record.
- Phase 1–6 regression tests remain included in the same suite.

## Not covered by automated tests

- Live Google Sheets, webhook, or email delivery; no live integration was configured or contacted.
- Real identity/ownership verification (not part of Phase 7 and no identity documents are collected).
- Manual browser, microphone, and speaker verification.
