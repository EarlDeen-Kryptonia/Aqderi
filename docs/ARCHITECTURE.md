# Aqderi: Architecture Blueprint
Powered by Kryptonia Tech Ltd

## 1. Requirements analysis
The hard problems are tenant isolation, differing academic structures, trustworthy attendance evidence and unreliable connectivity. Integrity (Module A) and Intelligence (Module B) are core from the first schema.

## 2. System architecture
A modular monolith: Next.js + TypeScript (web and PWA), a server-only service layer, PostgreSQL (plain SQL migrations), Cloudflare Queues for imports, reports, rollups and notifications, and R2 storage.
Request path: session → tenant context → permission check → validation (Zod) → transaction → audit.

## 3. Database design
- **Platform:** PlatformAdmin, Institution, Plan, Subscription, Payment, SupportTicket
- **Identity:** User, Role, RoleAssignment, Session, Device
- **Academic:** OrgUnit tree (campus, faculty, school, department), Programme, Level, Session, Term, Course, Offering, Lecturer assignment, Registration
- **Attendance:** Venue, Timetable, Policy (versioned), ClassMeeting, AttendanceSession, Record, Revision, Correction, Eligibility
- **Integrity:** VerificationEvent, RiskFlag, Investigation
- **Platform services:** Notification, Announcement, AuditLog, ApiKey, Webhook

The tables built so far are defined in `db/migrations/`. The rest arrives with its phase.

A record has two separate fields. **status** is present, absent, late or excused. **state** is confirmed, pending or disputed. A disputed "present" then stays distinguishable in every report.

## 4. Tenancy model
Shared database and schema, `institutionId` on every institution-owned row, and PostgreSQL row-level security. The app connects as a non-owner role and sets the tenant per transaction. Composite foreign keys block cross-institution references. Platform staff see aggregates by default; access to student data needs a time-limited, audited grant.

## 5. Roles and permissions
Roles are editable data. Each assignment has a scope: institution, an OrgUnit subtree, or one course offering.

| Role | Scope | Key permissions |
|---|---|---|
| Super Admin | Platform | institutions, billing, platform security |
| Institution Admin | Institution | structure, users, policy, audit |
| Registrar / Exams Officer | Institution or unit | records, eligibility decisions |
| Dean / Faculty Admin | Faculty | reports, escalations |
| HOD | Department | courses, correction approval |
| Lecturer | Offering | sessions, marking, correction requests |
| Class Rep | Offering | view session status only |
| Internal Auditor | Institution | read-only audit and reports |
| Student | Self | mark, view, dispute |

Nobody approves their own correction request.

## 6. Modules and navigation
- **Platform:** Overview, Institutions, Onboarding, Plans, Support, Health, Audit
- **Institution:** Overview, Structure, People, Courses, Timetable, Attendance, Integrity Centre, Intelligence, Eligibility, Reports, Settings
- **Lecturer:** Today, Courses, Live Session, Reports
- **Student:** Today, Scan, My Attendance, Disputes, Alerts

## 7. Security and integrity
- scrypt-hashed passwords, server-side sessions, TOTP MFA for privileged users, rate limits, CSRF protection, encrypted storage and backups.
- Audit, revision and verification logs are append-only for the app role.
- QR tokens are HMAC-signed and rotate every 15–30 seconds. One record per student per session.
- Risk score: weighted, explainable signals (new device, shared device, location mismatch, expired token, repeat attempts). It only opens a review; a person decides.
- Location check (built): the lecturer's position is compared once with the student's. Failing it holds the record for the lecturer. Student coordinates are not stored; the class position is cleared when the class ends.
- Offline submissions stay **pending** until verified.
- Limits: GPS can be spoofed, browser device IDs can be reset, and a live QR can be relayed. These measures deter proxies; they cannot prove presence. Lecturer head-count checks are a useful backstop.
- NDPA 2023: notices, a DPIA for location and biometrics, retention schedules and breach procedures. Confirm NDPC registration duties with a data protection lawyer.

## 8. Intelligence Centre
Drill-down from institution to campus, faculty, department, programme, level, course, lecturer and student. Rollups are built by workers from records, keep confirmed, pending, excused and disputed counts apart, and are limited to the viewer's scope.

## 9. Dependencies and integrations
Email provider, SMS gateway (sender ID approval takes lead time), Web Push, Paystack/Flutterwave, R2, Cloudflare Queues. Web NFC does not work on iOS, so NFC needs reader hardware or a native app. None of these is connected yet.

## 10. Roadmap
1. Foundation: schema, RLS, RBAC, auth, MFA, onboarding, admin shells, integrity event and audit plumbing
2. Academic management and bulk imports
3. Attendance engine and Integrity Engine
4. Intelligence Centre, reports, eligibility
5. PWA, notifications, offline queue
6. Subscriptions, APIs, hardware, hardening, deployment

Testing runs at every phase, not only in phase 6.

## 11. Hosting on Cloudflare (planned, not deployed)
- Next.js screens are exported as static files and served by the same Worker as the API; Workers Paid plan (the free plan's 10 ms CPU limit is too low for password hashing).
- Database stays PostgreSQL (for example Supabase) through Hyperdrive. D1 is SQLite and has no row-level security.
- **Hyperdrive query caching must be disabled.** Tenant filtering happens in RLS, not in the query text, so a cached result could be served to another institution.
- Keep each tenant context and its queries in one transaction.
- Memory is limited to 128 MB per isolate, so scrypt uses N=2^15, r=8, p=3. Load-test concurrent logins.
- The API uses node-postgres directly.

On the free plan, scrypt runs in a Durable Object (`Hasher`). Free plan limits suit a trial only; large CSV imports may exceed the 10 ms CPU limit.
