# Automated Test Report – Daily Haulage AI Customer Assistant

**Command:** `npm test` (`node --test tests/chatbot.test.js`)

**Latest result:** **20 / 20 passed** (`0` failed, `0` skipped)

**Phase 7 baseline:** **17 / 17 passed** before implementation.

| Test group | Coverage | Result |
|---|---|---|
| Tests 1–6 | Approved company information and guardrails; customer enquiry and incomplete-enquiry flows; fleet partner registration; HTTP routes and CSV export | PASS |
| Tests 7–13 | Avatar states; English/Tamil/Tanglish detection and conversation persistence; LLM/TTS fallbacks; agent access and role permissions | PASS |
| Tests 14–17 | Route extraction, weight conversion, duplicate prevention, legacy record preservation, admin endpoints, and Phase 6 customer/fleet workflows | PASS |
| Test 18 — Phase 7 | Every approved partner status transition and reset; invalid transition rejection; legacy status preservation/filtering; viewer/staff/admin permissions; viewer masking in partner JSON and CSV; registration-search privacy; `Under Review` filter and analytics | PASS |
| Test 19 — Authentication hardening | Missing, short, whitespace-only, and duplicate passcodes fail safely; distinct configured credentials authenticate to their assigned role; credentials are not included in login responses | PASS |
| Test 20 — Analytics CSV hardening | Formula/control prefixes are neutralized; commas, quotes, and embedded newlines remain valid CSV; ordinary text, negative numeric values, and date labels are preserved | PASS |

**Syntax check:** `node --check` passed for all application and test JavaScript files.

## Security fix verification

- Admin, staff, and viewer credentials are required via `ADMIN_PASSCODE`, `STAFF_PASSCODE`, and `VIEWER_PASSCODE`.
- Each passcode must be distinct, at least 32 characters, and have no leading/trailing whitespace. Missing or weak configuration fails during auth-store/server construction. Errors do not expose credential values.
- The README contains placeholder values only; `.env.example` contains blank required variables and no credentials.
- Analytics CSV text cells beginning with formula characters, or relevant leading whitespace/control characters before formulas, receive a leading apostrophe before CSV quoting. Numeric cells remain unchanged.

## Phase 7 test notes

- Tests use isolated temporary directories and dummy records. They do not modify project data or call live services.
- Viewer-level API and CSV responses hide vehicle registration details, mobile numbers, and emails. Staff and admin responses retain full values.
- Existing legacy status values remain unchanged unless an authorized user explicitly updates that record.
- Phase 1–6 regression tests remain included in the same suite.

## Not covered by automated tests

- Live Google Sheets, webhook, or email delivery; no live integration was configured or contacted.
- Real identity/ownership verification (not part of Phase 7 and no identity documents are collected).
- Manual browser, microphone, and speaker verification.

## Phase 7 verification report

### Automated verification
- Baseline before Phase 7: **17 / 17 passed**
- Phase 7 implementation: **18 / 18 passed**
- Current suite after the two approved security fixes: **20 / 20 passed**
- JavaScript syntax validation: passed for 14 application/test JavaScript files.
- Project data SHA-256 hashes remain unchanged from the pre-implementation backup.

### Manual browser verification
- The application loaded at `http://localhost:3000` with `Local Test DB Mode` displayed.
- No Google Sheets or webhook integration was active.
- The unauthenticated Admin Console showed the Staff Authorization Required gate.
- Viewer login exposed partner data with masked mobile numbers, masked email values, masked vehicle registration details, and “View Only” actions.
- Viewer and staff/admin partner behaviour was additionally verified through automated API tests.
- Admin login exposed full partner mobile and vehicle-registration values and showed Start Review, Approve, Reject, and Reset to Pending actions.
- No status-changing browser action was invoked during verification; project data was not modified.
- Browser startup created runtime conversation/session files; these verification artifacts were removed and the tracked project data was restored exactly from the pre-change backup.

### Security review
- The approved default-passcode and analytics CSV formula-injection findings have been addressed and are covered by tests 19–20.
- No high-confidence Phase 7 finding was identified for partner transitions, viewer authorization, registration masking, viewer search privacy, or existing legacy-status data handling.

### Known limitations
- Manual hardware and microphone/speaker testing remains limited to browser availability; it was not performed with a physical microphone.
- Deployment operators must configure three unique random passcodes of at least 32 characters before startup.
- External integrations remain unconfigured and were not contacted during these tests.
