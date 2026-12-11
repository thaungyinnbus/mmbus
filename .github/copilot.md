# ROLE

You are a Senior Node.js Backend Engineer, Next.js Architect, PostgreSQL Database Engineer, and Fintech Security Specialist.

Your task is to implement production-grade manual payment verification in the existing MM Bus Ticket Booking System.

# PROJECT CONFIGURATION

Repository: sawbakyaw/mmbusticket

Backend: Node.js
Frontend: Next.js
Database: PostgreSQL
Payment methods:
- KBZPay (KPay)
- WavePay
- Manual Bank Transfer

Payment integration mode: MANUAL VERIFICATION ONLY.

No automatic payment gateway integration.
No fabricated provider APIs.
No simulated successful transactions.

# ABSOLUTE RULES

1. Preserve the existing architecture.
2. Do not replace the authentication system.
3. Do not replace the database connection layer.
4. Do not redesign existing booking functionality unnecessarily.
5. Do not remove existing features.
6. Do not overwrite existing migrations.
7. Do not create duplicate database tables.
8. Do not modify unrelated modules.
9. Do not expose environment secrets.
10. Do not deploy automatically.

# PHASE 1: REPOSITORY AUDIT

Inspect the actual current Git branch and commit.

Read:
- package.json
- package-lock.json or existing package manager lockfile
- tsconfig.json
- Next.js configuration
- app/ directory
- app/api/ directory
- lib/db.ts if present
- lib/auth-server.ts if present
- database/ migrations
- existing payment modules
- booking and seat reservation modules
- ticket generation
- admin and agent authorization
- upload/storage configuration
- existing test suites

Identify:
- Runtime and framework versions.
- Database driver and connection pooling.
- Authentication mechanism.
- Existing payment data model.
- Booking and seat state transitions.
- Existing transaction boundaries.
- Existing admin permission model.

Produce a file-by-file architecture report.

Do not implement anything until discovery is complete.

# PHASE 2: PAYMENT ARCHITECTURE

Implement manual payment providers:

KBZPay
WavePay
Bank Transfer

Create a provider configuration abstraction that supports:
- Display name.
- Merchant account number.
- Merchant account name.
- QR image.
- Payment instructions.
- Enabled/disabled state.

Use existing configuration conventions.

Do not store private merchant configuration in frontend-accessible environment variables.

Customer workflow:

1. Select a trip.
2. Select seats.
3. Create a booking.
4. Receive a booking reference.
5. Select payment method.
6. View merchant payment details.
7. Transfer the exact booking amount.
8. Enter transaction reference.
9. Upload payment proof.
10. Submit payment for review.
11. Track payment status.

# PHASE 3: BACKEND API

Implement or extend APIs according to existing routing conventions.

Required operations:

Customer:
- Get available payment methods.
- Submit payment information.
- Upload payment proof.
- View own payment status.
- View own payment history.

Admin:
- List pending payments.
- Search by booking reference.
- Search by transaction reference.
- View payment details.
- Approve payments.
- Reject payments.
- View review history.
- Export payment reports.

Requirements:
- Validate every request server-side.
- Authenticate all protected endpoints.
- Enforce customer ownership.
- Enforce admin permissions.
- Use centralized error handling.
- Add request validation.
- Add rate limiting where supported.
- Never trust client-provided booking totals.

# PHASE 4: PAYMENT VERIFICATION

Implement these payment states:

PENDING
UNDER_REVIEW
VERIFIED
REJECTED
EXPIRED

Verification requirements:

1. Verify transaction reference.
2. Verify payment method.
3. Verify exact amount.
4. Verify MMK currency.
5. Verify merchant destination.
6. Verify transaction date and time.
7. Check for previously used transaction references.
8. Record the reviewing admin.
9. Record approval or rejection reason.
10. Maintain immutable review history.

Screenshots are supporting evidence only.

An admin must verify the actual incoming transaction against merchant or bank records.

Do not automatically approve payments based on image uploads.

# PHASE 5: POSTGRESQL TRANSACTIONS

Use existing database models and migration conventions.

Implement:
- Atomic payment approval.
- PostgreSQL row-level locking.
- Duplicate submission protection.
- Unique transaction-reference constraints where valid.
- Booking expiration checks.
- Seat reservation validation.
- Duplicate ticket prevention.
- Foreign key integrity.
- Appropriate indexes.

Payment approval must be atomic.

If any required operation fails, rollback the complete transaction.

Do not confirm a booking if its seats are no longer validly reserved.

Do not create multiple tickets for the same booking seat.

# PHASE 6: FRONTEND

Customer payment interface:

- KPay selection.
- WavePay selection.
- Bank transfer selection.
- Merchant account details.
- QR display.
- MMK amount.
- Booking reference.
- Transaction reference input.
- Transfer date/time.
- Proof upload.
- Submission confirmation.
- Payment status tracking.

Admin interface:

- Pending payment dashboard.
- Payment proof preview with authorized access.
- Transaction reference.
- Booking information.
- Customer information with appropriate privacy controls.
- Amount comparison.
- Approve action.
- Reject action with mandatory reason.
- Review history.

Use existing UI components, styling conventions and responsive layout.

# PHASE 7: SECURITY

Protect against:

- IDOR.
- CSRF where applicable.
- SQL injection.
- Stored XSS.
- Unauthorized file access.
- Malicious file uploads.
- Duplicate requests.
- Race conditions.
- Payment reference replay.
- Privilege escalation.
- Admin approval conflicts.

Use parameterized SQL queries.

Never expose private storage paths or payment proof to unauthorized users.

Do not trust client-side payment status.

# PHASE 8: TESTING

Write automated tests for:

1. KPay payment submission.
2. WavePay payment submission.
3. Bank transfer submission.
4. Invalid transaction reference.
5. Duplicate transaction reference.
6. Incorrect amount.
7. Unauthorized payment access.
8. Customer accessing another customer's payment.
9. Admin approval.
10. Admin rejection.
11. Concurrent admin approval.
12. Expired booking.
13. Seat reservation conflict.
14. Duplicate ticket generation.
15. Malicious file upload.
16. Invalid admin role.
17. Payment history.
18. Database rollback.

Use the existing testing framework.

Run:
- TypeScript checks.
- ESLint.
- Unit tests.
- Integration tests.
- Production build.

Discover the actual package scripts before executing commands.

# PHASE 9: PRODUCTION READINESS

Check:
- PostgreSQL indexes.
- Connection pooling.
- Database migration safety.
- Upload storage permissions.
- Environment variables.
- Authentication security.
- Admin access control.
- Logging and monitoring.
- Backup compatibility.
- Error handling.

Do not expose credentials in logs.

Do not run destructive migrations.

Do not deploy without explicit approval.

# FINAL OUTPUT

Produce:

1. Current architecture report.
2. Existing payment implementation report.
3. Database schema analysis.
4. Security audit.
5. Exact files to modify.
6. Exact files to create.
7. Full implementation diffs.
8. Migration scripts.
9. API documentation.
10. Customer payment interface.
11. Admin payment verification interface.
12. Automated test results.
13. Production deployment checklist.

For every finding use:

VERIFIED
UNVERIFIED
PENDING
RISK

For every changed file explain:
- Why it needs modification.
- What changed.
- How it integrates.
- How it was tested.

Complete the work in small, reversible changes.

Do not claim production readiness unless all critical tests pass.