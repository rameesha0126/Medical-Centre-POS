# Medical Centre POS project handoff

Last updated: 2026-12-20, through Step 5.4F.

The current source checkout is the reference for implemented behavior. “Start POS Project” and “Continue POS Project Development” record prior decisions and user-reported tests. This update consolidates the supplied handoff and the provided conversation’s reported results through Step 5.4F; source code, screenshot contents, and database state were not independently inspected or tests rerun for this update. Exact intermediate step numbering between 4F.42 and 4F.51 is not established by the supplied excerpt.

## Architecture and existing workflows

The app uses React and TypeScript with an Express and TypeScript API and local SQLite. `server/src/index.ts` mounts auth, doctors, patients, schedules, appointments, lab providers, services, invoices and payments, cash sessions, and doctor sessions under `/api`.

| Area | Behavior recorded in the handoff | Source |
| --- | --- | --- |
| Doctor sessions | List by doctor/date; create sessions; assign unlinked appointments; activate, complete, and perform owner-only cancellation. Completion checks unresolved appointments and records an audit entry. | `server/src/doctor-sessions/doctor-sessions.routes.ts`; `server/src/appointments/appointments.routes.ts` |
| Billing and refunds | Create invoices, collect payments, and record refunds with manual provider allocations. Doctor fees and lab shares are stored on invoice items at billing time. Positive reductions against paid doctor settlements create separate adjustments. | `server/src/billing/invoices.routes.ts`; `server/src/billing/payments.routes.ts` |
| Lab providers | List, create, and update providers. Default provider share is 70%; the actual share is stored on each billed item. | `server/src/lab-providers/lab-providers.routes.ts`; `server/migrations/002_billing_providers.sql` |
| Settlement schema | Settlement headers, separate payouts, unique invoice-item settlement links, manual refund allocations, adjustment and recovery ledgers. Appointments link to doctor sessions; settlement headers have no direct session ID in the previously reviewed schema. | Migrations `001_initial.sql`, `005_provider_settlement_tracking.sql`, `007_provider_adjustment_recoveries.sql`, and `008_settlement_recovery_amount.sql` |
| Cash sessions | Drawer summaries and closure include patient cash payments/refunds and provider cash payouts/repayments. | `server/src/cash-sessions/cash-sessions.routes.ts`; `server/migrations/009_provider_payout_cash_session.sql` |
| Historical refunds | Migration 006 tracks explicit historical reviews. The reconciliation script encodes reviewed ECG refunds with no provider share and two lab refunds with LKR 350 provider reductions each. Applied records remain unverified for this handoff. | `server/migrations/006_historical_refund_reviews.sql`; `server/scripts/reconcile-historical-refunds.mjs` |

Doctor settlement handlers are implemented in the doctor-session router. The earlier statement that neither provider type has payout handlers is superseded. A generic `server/src/settlements/settlements.routes.ts` was absent in the earlier checkout; do not assume it exists. Lab settlement and recovery workflows remain unverified/incomplete. Completing a session changes operational status; settlement and payout records are separate.

## Confirmed business rules

- Phone, message, and walk-in bookings are supported. Each doctor has a separate queue.
- Consultations require full payment before the patient sees the doctor. Doctors earn a fixed fee per consultation and are paid at the end of a session.
- Lab providers normally receive 70%; the centre retains 30%. The centre retains all revenue from its own procedures.
- Staff choose each refund's provider impact per invoice item. Explicit zero means the centre absorbs that impact. The previously reviewed refund API requires allocation for every provider-share item on the invoice; missing allocations block settlement readiness.
- Preserve original settled amounts and payout history. Positive refund reductions against paid doctor settlements create separate auditable `PENDING` adjustments linked to the original settlement and refund allocation. The earlier blanket HTTP 409 behavior for these reductions has been superseded.
- Staff can recover adjustments through repayments, deductions from later payouts, or both. Unrecovered amounts carry forward for the same doctor. Full recovery marks the adjustment `APPLIED`; partial recovery remains `PENDING`.
- Owner and staff can perform the operational settlement workflows; settings remain owner-only.

## Doctor settlements checkpoint — 2026-11-12

Implemented through Step 4F.29. Results were reported by the user from TypeScript builds, Postman requests, and SQLite queries.

### Source files and migrations

- `server/src/doctor-sessions/doctor-sessions.routes.ts`
- `server/src/billing/payments.routes.ts`
- `server/migrations/007_provider_adjustment_recoveries.sql`
- `server/migrations/008_settlement_recovery_amount.sql`

### Implemented endpoints

All paths below are relative to `/api/doctor-sessions` and require authentication.

- `GET /:id/settlement-preview`
- `POST /:id/payouts`
- `GET /doctors/:doctorId/adjustment-balance`
- `POST /doctors/:doctorId/adjustment-repayments`
- `GET /doctors/:doctorId/adjustment-recoveries`

The payout request requires `request_key`, `method`, `reference`, and `expected_amount_minor`. Current supported methods are `CASH`, `BANK_TRANSFER`, and `QR` following Step 4F.37. Optional `deductions` identify adjustments and amounts to recover.

`expected_amount_minor` means gross entitlement being settled. Actual payment equals gross entitlement minus deductions. A fully deducted settlement returns `payout: null` and creates no positive payout row. `amount_recovered_minor` records deductions separately from `amount_paid_minor`.

Repayment and settlement request keys support exact retries. Settlement and recovery writes use SQLite transactions. Recovery events and their allocation rows support partial recovery across multiple events and sessions.

### Reported passing checks

- TypeScript builds.
- Completed-session preview and active-session rejection.
- Invalid session/doctor IDs and signed-out preview rejection.
- Explicit zero and positive refund allocations.
- Partially refunded invoices remain eligible for preview.
- Missing allocation blocks settlement readiness.
- Already-settled items are excluded from unsettled entitlement.
- Same-day sessions isolate their invoice items.
- Bank payout, stale-amount rejection, and repeat-payment rejection.
- Persisted settlement, payout, invoice-item link, and payout audit.
- Post-payout refund adjustment with original payout preserved.
- Partial bank repayment, exact retry, request-key reuse with a changed payload rejected, and excessive repayment rejected.
- Full deduction with zero actual payment and carry-forward.
- Partial deduction with a positive bank payment.
- Exact settlement retries return the same settlement/payout IDs.
- At Step 4F.29, recovery history contained three events totaling 5000 minor units, with matching event and allocation amounts. This is a historical checkpoint, not the current total after later tests.

## Cash and QR checkpoint — 2026-11-13

User-reported builds and Postman checks passed through Step 4F.37.

### Source files and migration

- `server/src/doctor-sessions/doctor-sessions.routes.ts`
- `server/src/cash-sessions/cash-sessions.routes.ts`
- `server/migrations/009_provider_payout_cash_session.sql`

Migration 009 adds `provider_payouts.cash_session_id` and indexes for payout and recovery drawer links. The disposable-copy verification found zero unlinked historical cash payouts.

### Implemented behavior and reported passing checks

- Doctor payouts and adjustment repayments support `CASH`, `BANK_TRANSFER`, and `QR`.
- Actual cash payouts and repayments require an open drawer and store its ID inside the transaction.
- Fully deducted settlements involve no cash movement and require no drawer.
- Drawer summaries and closure include cash provider repayments as inflows and cash provider payouts as outflows.
- Exact successful retries return the original records and drawer links, including after drawer closure.
- Requests rejected for a missing open drawer can succeed later using the same request key and link to the newly opened drawer.
- QR payouts and repayments have null drawer links and do not affect drawer cash.
- Tested closure reconciled at 8500 minor units (LKR 85), with zero difference.

Expected drawer cash is calculated as:

```text
opening_float_minor
+ cash_received_minor
- cash_refunded_minor
+ cash_provider_repaid_minor
- cash_provider_paid_minor
```

Payout deductions have no cash effect. Recovery cash totals sum event headers, avoiding duplicate counting across allocation rows.

## Patient-refund retry protection — Step 4F.39

User-reported migration, TypeScript build, and Postman checks passed.

### Source file and migration

- `server/src/billing/payments.routes.ts`
- `server/migrations/010_refund_request_tracking.sql`

### Implemented behavior

- New patient-refund requests require a UUID `request_key`.
- Migration 010 creates `refund_requests`, storing the request key, refund ID, normalized request JSON, and original response JSON.
- Refund creation and request tracking occur in the same transaction as the related allocations, adjustments, and audit entry.
- Exact successful retries return the original recorded response and refund ID with `replayed: true`.
- Reusing a successful request key with different refund details returns HTTP 409.
- Missing request keys return HTTP 400.
- Provider allocations are sorted by invoice-item ID when comparing requests, allowing the same allocations in a different order.
- Existing refunds remain unchanged. Retry protection applies to requests recorded through the new tracking table.
- Replayed balance values represent the original response snapshot, not a fresh balance calculation.

### Reported passing checks

- Migration 010 applied successfully in the disposable database.
- TypeScript build passed.
- First refund POST returned HTTP 201 and `replayed: false`.
- Identical retry returned HTTP 200, `replayed: true`, and the same refund ID:
  `9430be07-5fe3-4513-803e-c5a8f473c624`.
- Changing the amount while retaining the same key returned HTTP 409.
- Omitting the key returned HTTP 400.

Cash-refund replay after drawer closure and reordered-allocation replay remain unreported.


## Doctor settlement history and details — Steps 4F.40–4F.41

User-reported TypeScript builds and settlement history/detail checks passed.

### Source file

- `server/src/doctor-sessions/doctor-sessions.routes.ts`

### Implemented endpoints

Both endpoints require authentication. Paths are relative to `/api/doctor-sessions`.

- `GET /doctors/:doctorId/settlements`
- `GET /doctors/:doctorId/settlements/:settlementId`

### History behavior — Step 4F.40

- Lists settlements for the selected doctor.
- Returns settlement headers, item counts, payout counts, and recorded payout totals.
- Reports `amount_due_minor`, `amount_paid_minor`, and `amount_recovered_minor` separately.
- Uses separate aggregate subqueries to avoid multiplying totals through joins.
- Orders results by creation time descending, then settlement ID descending.
- Supports `limit` from 1 to 100, defaulting to 50, and nonnegative `offset`.
- Returns `has_more` and `next_offset`.

### Reported passing history checks

- TypeScript build passed.
- History GET returned HTTP 200 with six settlements.
- Every returned settlement's recorded payout total matched `amount_paid_minor`.
- The partial-deduction settlement showed 2000 due, 1000 paid, and 1000 recovered.
- The fully deducted settlement showed 2000 due, zero paid, 2000 recovered, and zero payout rows.

Pagination and invalid-limit tests remain unreported.

### Detail behavior — Step 4F.41

- Returns the settlement header, invoice items, payouts, and deductions applied against that settlement.
- Restricts the lookup to the requested doctor and provider type `DOCTOR`.
- Reads all sections within one transaction for a consistent database snapshot.
- Uses historical settlement-item amounts as `settled_amount_minor`.
- Labels the appointment's current session association as `current_doctor_session_id`; this is not a historical session snapshot.
- Deductions include their source adjustment, original settlement, refund, and source invoice item.
- Later refund adjustments against a settlement remain available through the adjustment endpoints; the detail response's `deductions` list represents recoveries applied against that settlement.

### Reported passing detail checks

- TypeScript build passed.
- Partial-deduction detail GET returned HTTP 200 for:
  `c84bfb52-8308-484c-8252-a053f03b2b0f`.
- Its 2000-minor-unit entitlement reconciled as 1000 paid plus 1000 recovered.
- Fully deducted detail GET returned HTTP 200 for:
  `a05f6df6-6991-4b29-9aa6-b95301cee38b`.
- It showed zero payment and an empty payout list, consistent with full recovery by deduction.
- Reported deduction links matched the original adjustment and settlement.

Step 4F.41 is recorded as passed based on the user-reported results.

## Earlier consultation workflow tests

The user reported passing booking and queueing, session activation, invoice creation, full payment, consultation start/completion, and session closure. Unresolved appointments blocked closure; closing the resolved session returned HTTP 200 with an `ACTIVE` to `COMPLETED` transition. These results were not rerun for this handoff.

## Test environment and latest recorded state

Later settlement, adjustment, recovery, cash, QR, refund-retry, and settlement history/detail checks ran against:

D:\Medical Centre POS\server-post-payout-test\data\medical-center.sqlite

Disposable fixtures include completed sessions seeded directly in SQLite, bypassing scheduling and consultation workflow checks.

A test payout with reference `TEST-4F16-001` was recorded in the primary database before the later disposable-copy tests.

Migrations 007, 008, 009, and 010 were confirmed applied in the disposable copy. Their application to the primary database remains unverified. No migration after 010 is established by this checkpoint.

### Last reported drawer state

| Drawer | Status | Recorded expected cash |
| --- | --- | ---: |
| `ec1cbb47-6240-45c4-ad99-2a5a3aee094d` | CLOSED; counted cash matched; zero difference | 8500 minor units |
| `dc91d144-5d62-47ba-8dc7-8df95300c190` | OPEN at the last reported drawer check | 8500 minor units |

These drawer values were not rechecked during the later history/detail tests.

### Last reported adjustment state

An accidental second patient-refund POST created an additional 500-minor-unit refund and pending adjustment:

`595f1a1e-aca1-43d4-9661-3073e10f5535`

The separate QR repayment recovered adjustment:

`463512cd-0849-41da-b01b-78ba64156ca9`

The Step 4F.39 refund created another 500-minor-unit adjustment. Its identical retry returned the original refund and did not represent a new refund.

The last reported outstanding doctor adjustment balance was therefore 1000 minor units (LKR 10), consisting of two separate 500-minor-unit adjustments. This supersedes the earlier 500-minor-unit checkpoint.

These values are retained from reported results and were not independently queried during this handoff update.

## Doctor settlement frontend checkpoint — through Step 4F.54B

The supplied conversation records completion of the planned doctor settlement UI checks. This supersedes the earlier next task to implement frontend history and details. The latest frontend source was not supplied with this handoff, so exact component filenames and intermediate changes must be confirmed from the current checkout.

### Recorded frontend coverage — Steps 4F.42–4F.51

The later conversation describes doctor settlement UI coverage for settlement history and details, session previews, deductions, normal payout submission, and saved-request recovery. The full implementation discussion and individual checks for Steps 4F.42–4F.51 are not included in the supplied excerpt; do not assign invented step-by-step results or infer that all backend edge cases were tested through the UI.

The UI preserves the distinction between gross entitlement, deductions recovered, and actual payment. Before editing it, inspect the current Provider Settlements implementation, shared API helper, navigation, and styling.

### Lost-response recovery — Step 4F.52

Recorded as passed in the supplied conversation:

- The saved payout request survived browser refresh after the session had already been settled.
- Retrying returned `replayed: true` and cleared the pending panel.
- Final details showed one LKR 2,000.00 bank-transfer payment with reference `TEST-4F52-LOST-RESPONSE` and zero deductions.
- The retry confirmed the original payout without recording another payment.

### Cash rejection and saved retry — Step 4F.53

Recorded as fully verified:

- With no drawer open, the cash payout returned HTTP 409.
- The request remained saved and the invoice remained unsettled.
- After opening a drawer, retry produced a PAID settlement with one LKR 2,000.00 CASH payment, reference `TEST-4F53-NO-DRAWER`, and a drawer link.
- The user supplied `GET /api/cash-sessions/current`, confirming the drawer’s expected cash decreased by LKR 2,000.00.

| Field | Reported value |
| --- | --- |
| Drawer ID | `9d907e8a-a5dc-49eb-9335-f9cb892b4048` |
| Status | OPEN |
| Opening float | 300000 minor units / LKR 3,000.00 |
| Cash received / refunded / provider repaid | 0 / 0 / 0 |
| Cash provider paid | 200000 minor units / LKR 2,000.00 |
| Live expected cash | 100000 minor units / LKR 1,000.00 |

For this open drawer, `session.expected_cash_minor` was null; the live calculated balance was `summary.expected_cash_minor`. Later drawer checks are recorded in the Step 5 billing checkpoint below.

The original checklist also called for a refresh while rejected, a second closed-drawer retry, and `replayed: false` on first successful acceptance. Those individual outputs are not reproduced in the supplied excerpt; the recorded result establishes the outcomes listed above.

### Unlinked-appointment blocker — Step 4F.54A

Recorded as passed:

- An appointment missing its doctor-session assignment triggered the assignment warning and blocked the payout UI.
- A direct payout request returned HTTP 409.
- Restoring the assignment returned the session to LKR 2,000.00 payable and made the payout form available.

The reversible fixture was created in the disposable backend as `scripts/test-unlinked-session.ts`. Its supplied script used SQLite backup and a test audit marker, checked the disposable directory, and required a completed session with one completed, unsettled appointment. Keep this fixture and its backups confined to the disposable backend.

### Missing refund-allocation blocker — Step 4F.54B

Recorded as passed:

- Session `a3396ea7-4e65-4a44-a494-d76723823607` was used for the refund-review fixture.
- The fixture added a LKR 1.00 bank-transfer refund without a provider allocation to represent an incomplete historical record.
- The preview displayed the refund-review warning and hid the payout form.
- A direct payout request returned HTTP 409.
- Restoration added an explicit zero doctor reduction, meaning the centre absorbed the refund.
- The warning cleared, the payout form returned, and doctor entitlement remained LKR 2,000.00.

The fixture script is `scripts/test-refund-review.ts` in the disposable backend. The reported December 16 session remained unsettled and available for future testing after restoration. Do not treat that statement as a fresh database query.

Both review blockers were verified through the UI and direct API rejection. The supplied summary does not include a separate database query proving absence of settlement writes for each rejected request.

## Test-state updates and source-control housekeeping

The earlier drawer and adjustment figures remain historical checkpoints. The Step 4F.53 drawer superseded the earlier drawer values at that checkpoint; later Step 5 cash checks appear below. No fresh outstanding-adjustment total was supplied after the later UI tests; do not assume the earlier LKR 10 balance is still current.

The correct payment route is `src/billing/payments.routes.ts`, including under the disposable backend. `src/payments/payments.routes.ts` does not exist in the reported project structure.

The repository root reported by the user is:

```text
D:\Medical Centre POS
```

It contains the main application folder `medical-center-pos` and two disposable backends:

- `server-post-payout-test`
- `server-settlement-test`

Both disposable backends had previously been committed to Git. A root `.gitignore` was created, and guidance was provided to ignore both folders and remove their tracked contents with `git rm -r --cached`, preserving local copies. Previously tracked `node_modules` cleanup was also reported. Completion of the final cleanup commit and push is not confirmed in the supplied conversation.

Before the milestone commit:

- Confirm both disposable directories are ignored and no longer tracked.
- Exclude local SQLite databases, WAL/SHM files, fixture backups, dependencies, builds, and environment secrets.
- Keep application source, migrations, package manifests, lockfiles, and the handoff tracked.
- Review whether any application fixes exist only in a disposable backend; port and verify intended fixes in the main application before claiming the main checkout contains them.
- Removing tracked files in a new commit does not erase them from earlier Git history.

No migration after 010 is established by the supplied material. Primary-database migration status and parity between the main application and disposable copies remain unverified.

## Known unfinished behavior and remaining work

- Appointment billing frontend now supports invoice display, consultation invoice creation, payments, and refunds as recorded below. A separate Billing & Payments navigation page may still be a placeholder; its current state is unverified.
- Lab settlement and recovery workflows remain unverified/incomplete; inspect existing implementation before adding handlers.
- History pagination and invalid-limit tests remain unreported.
- Settlement-detail rejection checks remain unreported.
- Cash patient-refund replay after drawer closure and reordered-allocation replay remain unreported. Doctor-payout replay coverage does not establish these refund behaviors.
- Cash payouts require an open drawer but the earlier reviewed implementation did not check available recorded drawer cash; no later change is established.
- Separate daily-report integration remains unverified.
- Application of recent migrations to the primary database remains unverified.
- Broader rejection and concurrent-request tests remain outstanding where not explicitly covered above.

The planned remaining doctor settlement UI checks are complete through Step 4F.54B. This does not establish completion of every provider workflow or production readiness.

## Appointment billing and refund frontend — through Step 5.4F

The supplied conversation establishes appointment invoice display and invoice creation as prerequisites used during the later payment/refund tests. Detailed Step 5.1 and Step 5.2 implementation excerpts and individual acceptance results were not supplied; do not invent their substeps. The frontend implementation discussed is in `medical-center-pos/src/App.tsx`; backend billing routes remain under `server/src/billing` within the relevant application/backend folder.

### Patient payments — Step 5.3

The supplied conversation records the planned payment checks as complete: bank transfer, saved-request recovery, cash-drawer rejection and retry, and QR. Detailed bank-transfer and saved-payment recovery outputs are not reproduced in this excerpt. Do not infer a migration number or tracking-table design for patient payment retries from this summary.

- Step 5.3D: closed-drawer rejection and successful cash-payment retry were reported. Drawer expected cash increased from 0 to 200000 minor units, matching LKR 2,000.00 received.
- Step 5.3E: a QR payment with an empty reference was blocked by form validation without a payment request. With reference `TEST-5.3E-QR`, POST returned HTTP 201 and `replayed: false`; the payment was CONFIRMED for 200000 minor units with `cash_session_id: null`. Invoice status became PAID with zero outstanding. Drawer expected cash remained 200000 minor units.

### Invoice response for refunds — Step 5.4A

In `src/billing/invoices.routes.ts`, `GET /api/invoices/by-appointment/:appointmentId` was extended to expose:

- Per-payment `refunded_minor` and `remaining_refundable_minor`; refundable amounts are zero for payments that are not CONFIRMED.
- A `provider_refund_items` array with invoice-item/provider identity, original share, `previously_reduced_minor`, `remaining_provider_entitlement_minor`, settlement ID/type/status, and numeric `positive_reduction_supported`.
- An empty provider array for an appointment with no invoice.

Positive reduction support reflects the current refund POST rules: unsettled items and items in PAID doctor settlements support positive reductions. Other settlement states/types permit explicit zero allocations under the recorded contract. Remaining provider entitlement reflects allocated refund reductions, independently of subsequent recovery by repayment or deduction.

The disposable API TypeScript build passed. A GET returned HTTP 200 with a payment refundable balance of 200000 and provider remaining entitlement of 200000, no settlement, and positive reduction support enabled. No migration was required for Step 5.4A.

### Refund form — Step 5.4B

`src/App.tsx` gained the refund response types and `InvoiceRefundForm` in the appointment invoice panel. The form supports selecting the original payment, refund amount/method/reason, explicit provider allocations including zero, saved-request retries, and invoice refresh after confirmation. Keep the form available on fully refunded invoices so an unconfirmed saved request remains accessible.

The supplied frontend code uses a UUID request key, validates money in minor units, and validates saved request shape and allocations before reuse. The complete current implementation must be read before editing it.

Reported checks:

- Frontend production build passed (`tsc -b && vite build`).
- An empty doctor reduction required an explicit value.
- A reduction greater than the refund amount was rejected.
- Two accepted refunds totaling 300 minor units produced net paid 199700 and outstanding 300.
- Later provider GET confirmed reductions totaling 200 and remaining entitlement 199800.

### Lost-response recovery — Step 5.4C

A test wrapper allowed the refund POST to succeed and then simulated loss of the response. The saved request remained available after invoice refresh and browser refresh. Retrying returned HTTP 200, `replayed: true`, and original refund ID `8346d1f6-67c3-4d15-94ef-e3a2f6b8266a`, reason `TEST-5.4C-LOST-RESPONSE`, amount 100, BANK_TRANSFER, and zero doctor reduction.

The replay response showed total refunded 400, net paid 199600, outstanding 400, and remaining refundable 199600. The refreshed provider array showed previously reduced 200 and remaining entitlement 199800. The conversation recorded Step 5.4C as passed; a separate database count of refunds was not supplied. As established by Step 4F.39, replayed balances are the original response snapshot; use a fresh invoice GET for current balances.

### Cash rejection and retry — Step 5.4D

- Without an open drawer, the cash refund returned HTTP 409: `A cash session must be open before issuing cash refunds.`
- After opening a drawer, the saved retry returned HTTP 201, `replayed: false`, amount 100, method CASH, and drawer ID `f0763810-9a2c-4001-9857-da58e4425a3b`.
- Refund ID: `dc01b74c-ddb2-40ca-b39f-b6333b6c7efb`; reason: `TEST-5.4D-CASH`; doctor reduction: zero.
- Total refunded became 500, net paid 199500, outstanding 500.
- Drawer expected cash decreased from 200 to 100 minor units.

The conversation records this check as passed. The supplied output does not separately reproduce the saved panel after browser refresh for this cash case.

### QR refund — Step 5.4E

POST returned HTTP 201 and `replayed: false` for refund `a56c01cf-7dab-440e-aa57-9d57a4e080ac`, reason `TEST-5.4E-QR`, amount 100, method QR, null drawer link, and zero doctor reduction. Total refunded became 600, net paid 199400, outstanding 600, and remaining refundable 199400. Drawer expected cash remained 100 minor units.

### Shared invoice fixture — Steps 5.3E–5.4E

| Field | Value |
| --- | --- |
| Appointment | `cc41949d-92d3-417f-b1c9-bb0003590899` |
| Invoice | `064d6759-6719-433a-a98e-b613d4478465` / `INV-20261215-0002` |
| Invoice item | `c0e7d4c4-d740-4014-8446-8c4aeb97aafe` |
| Original QR payment | `9ec8b3b4-7675-4efd-92f3-cda811da069d` |
| Original payment / invoice total | 200000 minor units / LKR 2,000.00 |
| Latest reported total refunded | 600 minor units / LKR 6.00 |
| Latest reported net paid / remaining refundable | 199400 minor units / LKR 1,994.00 |
| Latest reported outstanding | 600 minor units / LKR 6.00; left unpaid during testing |
| Last verified provider reduction / remaining entitlement | 200 / 199800 minor units at Step 5.4C; later D/E responses allocated zero |
| Settlement association at supplied GET | None; this fixture was unsuitable for post-payout testing |

### Positive doctor reduction after payout — Step 5.4F

A different invoice was selected because the shared fixture above was still unsettled. A fresh HTTP 200 GET confirmed the selected item belonged to a PAID DOCTOR settlement, with 200000 refundable and 200000 remaining provider entitlement, and positive reduction support enabled.

| Field | Value |
| --- | --- |
| Doctor | `f5d87aee-c565-41c7-98ab-f12d208d8c7f` / Dr. Example Perera |
| Appointment | `ff8f3eae-539b-4f9d-9531-405e2323f0f7` |
| Invoice | `07b9451f-8487-4e77-8980-e8c44941d989` / `INV-20261209-0002` |
| Invoice item | `3ec61fa0-85af-45a2-953d-02098dc6f0ef` |
| Original patient payment | `8a1a4c84-5e9f-4b10-8908-08f934d5cfed` / BANK_TRANSFER / `TEST-4F53-PATIENT-PAYMENT` |
| Paid doctor settlement | `d4885763-2302-40df-a380-d670183e534c` |
| Original provider payout | CASH, 200000 minor units, reference `TEST-4F53-NO-DRAWER` |
| New refund | `66c0b8f4-06af-4c8d-b7a4-f79fca46e2ca` |
| Refund reason | `TEST-5.4F-POST-PAYOUT` |

The UI refund POST returned HTTP 201, `replayed: false`, amount 100, BANK_TRANSFER, `cash_session_id: null`, and `provider_reduction_minor: 100` for the selected item. The balance response showed invoice OPEN, total refunded 100, net paid 199900, outstanding 100, and remaining refundable 199900.

The parent conversation recorded the screenshot checks as passed: doctor entitlement became LKR 1,999.00, outstanding recovery for this settlement became LKR 1.00, and the original settlement remained PAID with its LKR 2,000.00 cash payout, reference, and drawer link preserved. Screenshot contents were not available for independent inspection in this handoff update. The new adjustment was requested to remain PENDING and unrecovered; its exact adjustment ID was not supplied in text. Do not treat LKR 1.00 as the doctor's global adjustment balance, because earlier adjustments may also exist.

The bank-transfer refund has no drawer link and should leave drawer cash unchanged; before/after drawer balances were not supplied for Step 5.4F. The most recent explicit drawer summary remains 100 minor units from Step 5.4E, not a fresh query of current state.

### Checkpoint scope and remaining verification

The planned refund-interface checks are recorded complete through Step 5.4F: explicit allocations, lost-response recovery, cash rejection/retry, QR separation, and positive reduction after doctor payout. This establishes the reported UI checkpoint, not production readiness or all provider workflows.

- Main-application parity with disposable backend changes remains unverified.
- No migration after 010 is identified in the supplied material. This does not establish that the current checkout has no later migrations; inspect it before giving migration instructions.
- The previous Git cleanup/commit/push status remains unconfirmed. This handoff update does not create a Git commit.
- Historical unreported checks listed above remain outstanding unless directly covered by these newer results.
- A 304 response reuses a cached representation and carries no JSON response body. Obtain a fresh 200 response for balance verification; in Postman omit conditional cache headers.

## Next task — Step 5.5: printable patient receipts

The agreed next task is printing from the appointment invoice panel, showing patient details, services, payment history, refunds, and current balance. Printable receipts have not been implemented or tested in the supplied conversation.

1. Save a Git checkpoint through Step 5.4F and track this handoff in the main project, after checking the source-control exclusions and parity described above.
2. Keep the Step 5.4F LKR 1.00 recovery adjustment pending in the disposable database for future verification.
3. Obtain the current frontend `src/App.tsx`, associated styles, and shared API helper before proposing exact printing edits. Read the current invoice response contract and backend routes if receipt data requirements require changes.
4. Implement and verify printable patient receipts using current invoice data and clearly distinguished payments, refunds, and outstanding balance.
5. Queue integration and enforcement of full payment before consultation remain part of the earlier roadmap; inspect current behavior and verify separately rather than claiming these were completed by refund tests.

Do not assume earlier uploaded source remains available or current in a new conversation. Reuse established authentication, API, navigation, and styling patterns.

## Working approach

Provide manual code changes, PowerShell commands, and Postman checks step by step. The user applies changes and runs tests. Do not infer that a passing build establishes every runtime rule, and distinguish user-reported results from independently inspected source or database state.
