set -e
cd /workspaces/Aqderi
mkdir -p '.'
cat > '.gitignore' <<'AQDERI_EOF'
node_modules/
.env
AQDERI_EOF
mkdir -p '.'
cat > 'README.md' <<'AQDERI_EOF'
# Aqderi
Attendance management for Nigerian tertiary institutions. Powered by Kryptonia Tech Ltd.

Status: Phase 1 in progress. See `docs/ARCHITECTURE.md`.

- Unit tests (Node 22): `node --experimental-strip-types --test tests/unit.test.ts`
- Database isolation tests (disposable PostgreSQL 16, superuser): `sh tests/run-db.sh`

The migration is hand-written; compare it with `prisma migrate diff` before relying on it.
AQDERI_EOF
mkdir -p 'docs'
cat > 'docs/ARCHITECTURE.md' <<'AQDERI_EOF'
# Aqderi: Architecture Blueprint
Powered by Kryptonia Tech Ltd

## 1. Requirements analysis
The hard problems are tenant isolation, differing academic structures, trustworthy attendance evidence and unreliable connectivity. Integrity (Module A) and Intelligence (Module B) are core from the first schema.

## 2. System architecture
A modular monolith: Next.js + TypeScript (web and PWA), a server-only service layer, PostgreSQL via Prisma, Cloudflare Queues for imports, reports, rollups and notifications, and R2 storage.
Request path: session → tenant context → permission check → validation (Zod) → transaction → audit.

## 3. Database design
- **Platform:** PlatformAdmin, Institution, Plan, Subscription, Payment, SupportTicket
- **Identity:** User, Role, RoleAssignment, Session, Device
- **Academic:** OrgUnit tree (campus, faculty, school, department), Programme, Level, Session, Term, Course, Offering, Lecturer assignment, Registration
- **Attendance:** Venue, Timetable, Policy (versioned), ClassMeeting, AttendanceSession, Record, Revision, Correction, Eligibility
- **Integrity:** VerificationEvent, RiskFlag, Investigation
- **Platform services:** Notification, Announcement, AuditLog, ApiKey, Webhook

`prisma/schema.prisma` currently holds identity, organisation and audit. The rest arrives with its phase.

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
- Next.js on Workers through the OpenNext adapter; Workers Paid plan (the free plan's 10 ms CPU limit is too low for password hashing).
- Database stays PostgreSQL (for example Supabase) through Hyperdrive. D1 is SQLite and has no row-level security.
- **Hyperdrive query caching must be disabled.** Tenant filtering happens in RLS, not in the query text, so a cached result could be served to another institution.
- Keep each tenant context and its queries in one transaction.
- Memory is limited to 128 MB per isolate, so scrypt uses N=2^15, r=8, p=3. Load-test concurrent logins.
- Prisma needs its PostgreSQL driver adapter on Workers; not yet configured.
AQDERI_EOF
mkdir -p '.'
cat > 'package-lock.json' <<'AQDERI_EOF'
{
  "name": "aqderi",
  "lockfileVersion": 3,
  "requires": true,
  "packages": {
    "": {
      "name": "aqderi",
      "dependencies": {
        "@prisma/client": "6.6.0"
      },
      "devDependencies": {
        "prisma": "6.6.0",
        "typescript": "5.8.3"
      }
    },
    "node_modules/@esbuild/aix-ppc64": {
      "version": "0.28.2",
      "resolved": "https://registry.npmjs.org/@esbuild/aix-ppc64/-/aix-ppc64-0.28.2.tgz",
      "integrity": "sha512-XExcO+dvLKvVtNTibSTBej1NCAbaGhWn9Ww1ZPx80qsahhPFe/8jgWP0IchNe0F3HwkU7n8ejhH8bjonqht8mQ==",
      "cpu": [
        "ppc64"
      ],
      "dev": true,
      "license": "MIT",
      "optional": true,
      "os": [
        "aix"
      ],
      "engines": {
        "node": ">=18"
      }
    },
    "node_modules/@esbuild/android-arm": {
      "version": "0.28.2",
      "resolved": "https://registry.npmjs.org/@esbuild/android-arm/-/android-arm-0.28.2.tgz",
      "integrity": "sha512-kXXoiPVVGQcnIYGOeaovwOURpniDBpSq4A03qkQ+BMQqtGG6HYap3xne9C1O1yo4TR3qxlCX5IqqmX6fFo2Lqg==",
      "cpu": [
        "arm"
      ],
      "dev": true,
      "license": "MIT",
      "optional": true,
      "os": [
        "android"
      ],
      "engines": {
        "node": ">=18"
      }
    },
    "node_modules/@esbuild/android-arm64": {
      "version": "0.28.2",
      "resolved": "https://registry.npmjs.org/@esbuild/android-arm64/-/android-arm64-0.28.2.tgz",
      "integrity": "sha512-5YfKeeI8qWfBZIX+u2xZC3Zlb3Os/gLS2sbEKM+I4ZOcsWmHS2WLysCcQZDAFRslDUU5Oiq44gf6PYN1vGwG5A==",
      "cpu": [
        "arm64"
      ],
      "dev": true,
      "license": "MIT",
      "optional": true,
      "os": [
        "android"
      ],
      "engines": {
        "node": ">=18"
      }
    },
    "node_modules/@esbuild/android-x64": {
      "version": "0.28.2",
      "resolved": "https://registry.npmjs.org/@esbuild/android-x64/-/android-x64-0.28.2.tgz",
      "integrity": "sha512-O387ite7SzUyCcy3JQX4P4bLtEA7bLLkx+esve5JHnyYfNTxcVpXZo9jhdB0lTKN44gztELTdU7nS8Nr16Fs1Q==",
      "cpu": [
        "x64"
      ],
      "dev": true,
      "license": "MIT",
      "optional": true,
      "os": [
        "android"
      ],
      "engines": {
        "node": ">=18"
      }
    },
    "node_modules/@esbuild/darwin-arm64": {
      "version": "0.28.2",
      "resolved": "https://registry.npmjs.org/@esbuild/darwin-arm64/-/darwin-arm64-0.28.2.tgz",
      "integrity": "sha512-n4KqkOQrraxHJcgjM1RvwbigfQKIKJVpM7xp+KsxiyUSrRdIXnt73VhrPAx0fV44hgfmIVKjxMN9J1t5jySVkw==",
      "cpu": [
        "arm64"
      ],
      "dev": true,
      "license": "MIT",
      "optional": true,
      "os": [
        "darwin"
      ],
      "engines": {
        "node": ">=18"
      }
    },
    "node_modules/@esbuild/darwin-x64": {
      "version": "0.28.2",
      "resolved": "https://registry.npmjs.org/@esbuild/darwin-x64/-/darwin-x64-0.28.2.tgz",
      "integrity": "sha512-uq6suIWYP37qzGddBKPw5QEQPi6HiLGsO7UmkpfyaYNQ3D+rN6w6WfwH+nuqcGXWvawGwxOEroO4YGnFh95azw==",
      "cpu": [
        "x64"
      ],
      "dev": true,
      "license": "MIT",
      "optional": true,
      "os": [
        "darwin"
      ],
      "engines": {
        "node": ">=18"
      }
    },
    "node_modules/@esbuild/freebsd-arm64": {
      "version": "0.28.2",
      "resolved": "https://registry.npmjs.org/@esbuild/freebsd-arm64/-/freebsd-arm64-0.28.2.tgz",
      "integrity": "sha512-n+I0BTSRIoy+d6RPKnEVwql5UwBJolytvY4mAOIEJorKlqgPII8ix6slVVrfZ5Tnj7glIZvloylbB/EJPMWEXw==",
      "cpu": [
        "arm64"
      ],
      "dev": true,
      "license": "MIT",
      "optional": true,
      "os": [
        "freebsd"
      ],
      "engines": {
        "node": ">=18"
      }
    },
    "node_modules/@esbuild/freebsd-x64": {
      "version": "0.28.2",
      "resolved": "https://registry.npmjs.org/@esbuild/freebsd-x64/-/freebsd-x64-0.28.2.tgz",
      "integrity": "sha512-78XJTJkvPs0kz2w61301PJjXl4g7q3JqiYMZ/M/yVI73EHBrCRTgkhu9oqG7vPqq+a/yadEW8aD+agKlk5xrmg==",
      "cpu": [
        "x64"
      ],
      "dev": true,
      "license": "MIT",
      "optional": true,
      "os": [
        "freebsd"
      ],
      "engines": {
        "node": ">=18"
      }
    },
    "node_modules/@esbuild/linux-arm": {
      "version": "0.28.2",
      "resolved": "https://registry.npmjs.org/@esbuild/linux-arm/-/linux-arm-0.28.2.tgz",
      "integrity": "sha512-XlDnu2q5yoqems+xay6wSAcg9DDD7K9RLKZEBOMZm3ckNpJBvOX20tSfby8KfrrhINDyv9V2YVZKY/SpoGJI8w==",
      "cpu": [
        "arm"
      ],
      "dev": true,
      "license": "MIT",
      "optional": true,
      "os": [
        "linux"
      ],
      "engines": {
        "node": ">=18"
      }
    },
    "node_modules/@esbuild/linux-arm64": {
      "version": "0.28.2",
      "resolved": "https://registry.npmjs.org/@esbuild/linux-arm64/-/linux-arm64-0.28.2.tgz",
      "integrity": "sha512-pW4AC0P3it8c7do9MVM4p51FzHzdM/TZrerurgRcHJ2WTa1VQ1CIq18xncfpBJw4ojkiZZrKW2yIBWBP92j6Ug==",
      "cpu": [
        "arm64"
      ],
      "dev": true,
      "license": "MIT",
      "optional": true,
      "os": [
        "linux"
      ],
      "engines": {
        "node": ">=18"
      }
    },
    "node_modules/@esbuild/linux-ia32": {
      "version": "0.28.2",
      "resolved": "https://registry.npmjs.org/@esbuild/linux-ia32/-/linux-ia32-0.28.2.tgz",
      "integrity": "sha512-CYbnj78HsIeA+DhgUKgFCfvNsTHFhMMrinUrMZpDXJXKN8T3XViTZ/+wtHeVxEWY8ewSzTFN+nRmSwO2tZaLUQ==",
      "cpu": [
        "ia32"
      ],
      "dev": true,
      "license": "MIT",
      "optional": true,
      "os": [
        "linux"
      ],
      "engines": {
        "node": ">=18"
      }
    },
    "node_modules/@esbuild/linux-loong64": {
      "version": "0.28.2",
      "resolved": "https://registry.npmjs.org/@esbuild/linux-loong64/-/linux-loong64-0.28.2.tgz",
      "integrity": "sha512-buwkd8nsph4R+ajRvw0qM5Hja/TXQow3ptzWO2EbG/cqcIkHloRrdlBtQlshyYGTNFvfkfJ5tpPLVkY4DtsPfQ==",
      "cpu": [
        "loong64"
      ],
      "dev": true,
      "license": "MIT",
      "optional": true,
      "os": [
        "linux"
      ],
      "engines": {
        "node": ">=18"
      }
    },
    "node_modules/@esbuild/linux-mips64el": {
      "version": "0.28.2",
      "resolved": "https://registry.npmjs.org/@esbuild/linux-mips64el/-/linux-mips64el-0.28.2.tgz",
      "integrity": "sha512-ZVykbDyk7519VwiNb9Lcj9m8XM6v5V9uKPvrEMkkEedVewf+0itkhahp4HDpgERXhwLRpWFypsGbG/J8s0QjJA==",
      "cpu": [
        "mips64el"
      ],
      "dev": true,
      "license": "MIT",
      "optional": true,
      "os": [
        "linux"
      ],
      "engines": {
        "node": ">=18"
      }
    },
    "node_modules/@esbuild/linux-ppc64": {
      "version": "0.28.2",
      "resolved": "https://registry.npmjs.org/@esbuild/linux-ppc64/-/linux-ppc64-0.28.2.tgz",
      "integrity": "sha512-CAXl+Dtd9UUuJd8pKKdwh6MLm3MUMiqMPmhZ3tTSXPqfyQ3vDl6R5hZdZ/kYojK4ofXtdfSv1tFq8XzWx3heNQ==",
      "cpu": [
        "ppc64"
      ],
      "dev": true,
      "license": "MIT",
      "optional": true,
      "os": [
        "linux"
      ],
      "engines": {
        "node": ">=18"
      }
    },
    "node_modules/@esbuild/linux-riscv64": {
      "version": "0.28.2",
      "resolved": "https://registry.npmjs.org/@esbuild/linux-riscv64/-/linux-riscv64-0.28.2.tgz",
      "integrity": "sha512-GeXCej4IQtU1B+QlDV8W/RRvbzI3O/Stss+/bCXv4lZls5WGRtu2a+3JkA3i4qIUlMXpcHebWpF8AkJhATowuA==",
      "cpu": [
        "riscv64"
      ],
      "dev": true,
      "license": "MIT",
      "optional": true,
      "os": [
        "linux"
      ],
      "engines": {
        "node": ">=18"
      }
    },
    "node_modules/@esbuild/linux-s390x": {
      "version": "0.28.2",
      "resolved": "https://registry.npmjs.org/@esbuild/linux-s390x/-/linux-s390x-0.28.2.tgz",
      "integrity": "sha512-3H1weTYZPxt/WOhByszQZybS9w5lKzUn1FDMsgEChbHWQwHYQQRfBxgCcZvPhjHfKyJjIievvMmEUawJrdY9Dg==",
      "cpu": [
        "s390x"
      ],
      "dev": true,
      "license": "MIT",
      "optional": true,
      "os": [
        "linux"
      ],
      "engines": {
        "node": ">=18"
      }
    },
    "node_modules/@esbuild/linux-x64": {
      "version": "0.28.2",
      "resolved": "https://registry.npmjs.org/@esbuild/linux-x64/-/linux-x64-0.28.2.tgz",
      "integrity": "sha512-4xTZr1FUmSoQW4XIWmit3tzQrUTZM+N3P0XV8xROKYF50XfI7xeO90+1bZvNwxIufQ9hDQVRJH5YhgPVF8A/HQ==",
      "cpu": [
        "x64"
      ],
      "dev": true,
      "license": "MIT",
      "optional": true,
      "os": [
        "linux"
      ],
      "engines": {
        "node": ">=18"
      }
    },
    "node_modules/@esbuild/netbsd-arm64": {
      "version": "0.28.2",
      "resolved": "https://registry.npmjs.org/@esbuild/netbsd-arm64/-/netbsd-arm64-0.28.2.tgz",
      "integrity": "sha512-sSATRjPeDBg3pdgHoQfoYBob11Kk1FGa9lui5RIHZCoCkJa9QKlvl3/vKz2usCmYYjs7ymJR/2Nnsqe+Hjt5nw==",
      "cpu": [
        "arm64"
      ],
      "dev": true,
      "license": "MIT",
      "optional": true,
      "os": [
        "netbsd"
      ],
      "engines": {
        "node": ">=18"
      }
    },
    "node_modules/@esbuild/netbsd-x64": {
      "version": "0.28.2",
      "resolved": "https://registry.npmjs.org/@esbuild/netbsd-x64/-/netbsd-x64-0.28.2.tgz",
      "integrity": "sha512-lqnzCV+mM0gIADaKihiCg6ifgfU2L3h5E33rNQBN1Y4MaVGnzryzmvvf7UHxprpQdE8hpqLolJ9Rl+SkIRDpyw==",
      "cpu": [
        "x64"
      ],
      "dev": true,
      "license": "MIT",
      "optional": true,
      "os": [
        "netbsd"
      ],
      "engines": {
        "node": ">=18"
      }
    },
    "node_modules/@esbuild/openbsd-arm64": {
      "version": "0.28.2",
      "resolved": "https://registry.npmjs.org/@esbuild/openbsd-arm64/-/openbsd-arm64-0.28.2.tgz",
      "integrity": "sha512-AL2qJILH7lNjrDmCQDvdxMfAUIv8KMNZOvrwAQ8i8//ntL9FflhOyMJ8OZSMBb8/AWXe3/5v5S20y3zCoZWKoQ==",
      "cpu": [
        "arm64"
      ],
      "dev": true,
      "license": "MIT",
      "optional": true,
      "os": [
        "openbsd"
      ],
      "engines": {
        "node": ">=18"
      }
    },
    "node_modules/@esbuild/openbsd-x64": {
      "version": "0.28.2",
      "resolved": "https://registry.npmjs.org/@esbuild/openbsd-x64/-/openbsd-x64-0.28.2.tgz",
      "integrity": "sha512-QtiuPytchRyC4rwUKhexJdQKvDuZ6hWloi3igqPQNUJCS1/v9EiO3UTOXR6A3FoMo4fnAKbWJdqaIwhOzh8qEw==",
      "cpu": [
        "x64"
      ],
      "dev": true,
      "license": "MIT",
      "optional": true,
      "os": [
        "openbsd"
      ],
      "engines": {
        "node": ">=18"
      }
    },
    "node_modules/@esbuild/openharmony-arm64": {
      "version": "0.28.2",
      "resolved": "https://registry.npmjs.org/@esbuild/openharmony-arm64/-/openharmony-arm64-0.28.2.tgz",
      "integrity": "sha512-WkhYDmpTjLvGlScA1rwjRUmhl4k8oXR3cIbtqWmELgU/dFeHHlEllxDvdWcNJV9rbzCexB5vz8gtNewWLgCT7Q==",
      "cpu": [
        "arm64"
      ],
      "dev": true,
      "license": "MIT",
      "optional": true,
      "os": [
        "openharmony"
      ],
      "engines": {
        "node": ">=18"
      }
    },
    "node_modules/@esbuild/sunos-x64": {
      "version": "0.28.2",
      "resolved": "https://registry.npmjs.org/@esbuild/sunos-x64/-/sunos-x64-0.28.2.tgz",
      "integrity": "sha512-GPMSkTOtMnv2U2F8gxe4Io6qmVs+YKyp832Etqqxr0hFngmXQ3rzwytelm3GIn7T4VviRUlf3sOgBOiTdvaf7g==",
      "cpu": [
        "x64"
      ],
      "dev": true,
      "license": "MIT",
      "optional": true,
      "os": [
        "sunos"
      ],
      "engines": {
        "node": ">=18"
      }
    },
    "node_modules/@esbuild/win32-arm64": {
      "version": "0.28.2",
      "resolved": "https://registry.npmjs.org/@esbuild/win32-arm64/-/win32-arm64-0.28.2.tgz",
      "integrity": "sha512-PIhhEkE9uPBleRBrQEJpUn7MBnibZzbGzYWPmY3x+YoVg/95zbjB4CxPPOQ8l5tYYM4mMaCthF8/1DIfBQQyWQ==",
      "cpu": [
        "arm64"
      ],
      "dev": true,
      "license": "MIT",
      "optional": true,
      "os": [
        "win32"
      ],
      "engines": {
        "node": ">=18"
      }
    },
    "node_modules/@esbuild/win32-ia32": {
      "version": "0.28.2",
      "resolved": "https://registry.npmjs.org/@esbuild/win32-ia32/-/win32-ia32-0.28.2.tgz",
      "integrity": "sha512-YmJbfTlvU7Sdn9BB+4PRES4oB6pxgS37MAONj+hBr/cpXS1aBPKXxNnDbu+QCWPj0o9dgyxeq79g6c5P8KeuYA==",
      "cpu": [
        "ia32"
      ],
      "dev": true,
      "license": "MIT",
      "optional": true,
      "os": [
        "win32"
      ],
      "engines": {
        "node": ">=18"
      }
    },
    "node_modules/@esbuild/win32-x64": {
      "version": "0.28.2",
      "resolved": "https://registry.npmjs.org/@esbuild/win32-x64/-/win32-x64-0.28.2.tgz",
      "integrity": "sha512-5ebpxr3nWMzrL/rnUI755Jkuee0bHL/Gq0WTF9lvcpv73wAp5eu8MfBUgWK9bhWvZjj7yX8etf/8tI8Ney695g==",
      "cpu": [
        "x64"
      ],
      "dev": true,
      "license": "MIT",
      "optional": true,
      "os": [
        "win32"
      ],
      "engines": {
        "node": ">=18"
      }
    },
    "node_modules/@prisma/client": {
      "version": "6.6.0",
      "resolved": "https://registry.npmjs.org/@prisma/client/-/client-6.6.0.tgz",
      "integrity": "sha512-vfp73YT/BHsWWOAuthKQ/1lBgESSqYqAWZEYyTdGXyFAHpmewwWL2Iz6ErIzkj4aHbuc6/cGSsE6ZY+pBO04Cg==",
      "hasInstallScript": true,
      "license": "Apache-2.0",
      "engines": {
        "node": ">=18.18"
      },
      "peerDependencies": {
        "prisma": "*",
        "typescript": ">=5.1.0"
      },
      "peerDependenciesMeta": {
        "prisma": {
          "optional": true
        },
        "typescript": {
          "optional": true
        }
      }
    },
    "node_modules/@prisma/config": {
      "version": "6.6.0",
      "resolved": "https://registry.npmjs.org/@prisma/config/-/config-6.6.0.tgz",
      "integrity": "sha512-d8FlXRHsx72RbN8nA2QCRORNv5AcUnPXgtPvwhXmYkQSMF/j9cKaJg+9VcUzBRXGy9QBckNzEQDEJZdEOZ+ubA==",
      "devOptional": true,
      "license": "Apache-2.0",
      "dependencies": {
        "esbuild": ">=0.12 <1",
        "esbuild-register": "3.6.0"
      }
    },
    "node_modules/@prisma/debug": {
      "version": "6.6.0",
      "resolved": "https://registry.npmjs.org/@prisma/debug/-/debug-6.6.0.tgz",
      "integrity": "sha512-DL6n4IKlW5k2LEXzpN60SQ1kP/F6fqaCgU/McgaYsxSf43GZ8lwtmXLke9efS+L1uGmrhtBUP4npV/QKF8s2ZQ==",
      "devOptional": true,
      "license": "Apache-2.0"
    },
    "node_modules/@prisma/engines": {
      "version": "6.6.0",
      "resolved": "https://registry.npmjs.org/@prisma/engines/-/engines-6.6.0.tgz",
      "integrity": "sha512-nC0IV4NHh7500cozD1fBoTwTD1ydJERndreIjpZr/S3mno3P6tm8qnXmIND5SwUkibNeSJMpgl4gAnlqJ/gVlg==",
      "devOptional": true,
      "hasInstallScript": true,
      "license": "Apache-2.0",
      "dependencies": {
        "@prisma/debug": "6.6.0",
        "@prisma/engines-version": "6.6.0-53.f676762280b54cd07c770017ed3711ddde35f37a",
        "@prisma/fetch-engine": "6.6.0",
        "@prisma/get-platform": "6.6.0"
      }
    },
    "node_modules/@prisma/engines-version": {
      "version": "6.6.0-53.f676762280b54cd07c770017ed3711ddde35f37a",
      "resolved": "https://registry.npmjs.org/@prisma/engines-version/-/engines-version-6.6.0-53.f676762280b54cd07c770017ed3711ddde35f37a.tgz",
      "integrity": "sha512-JzRaQ5Em1fuEcbR3nUsMNYaIYrOT1iMheenjCvzZblJcjv/3JIuxXN7RCNT5i6lRkLodW5ojCGhR7n5yvnNKrw==",
      "devOptional": true,
      "license": "Apache-2.0"
    },
    "node_modules/@prisma/fetch-engine": {
      "version": "6.6.0",
      "resolved": "https://registry.npmjs.org/@prisma/fetch-engine/-/fetch-engine-6.6.0.tgz",
      "integrity": "sha512-Ohfo8gKp05LFLZaBlPUApM0M7k43a0jmo86YY35u1/4t+vuQH9mRGU7jGwVzGFY3v+9edeb/cowb1oG4buM1yw==",
      "devOptional": true,
      "license": "Apache-2.0",
      "dependencies": {
        "@prisma/debug": "6.6.0",
        "@prisma/engines-version": "6.6.0-53.f676762280b54cd07c770017ed3711ddde35f37a",
        "@prisma/get-platform": "6.6.0"
      }
    },
    "node_modules/@prisma/get-platform": {
      "version": "6.6.0",
      "resolved": "https://registry.npmjs.org/@prisma/get-platform/-/get-platform-6.6.0.tgz",
      "integrity": "sha512-3qCwmnT4Jh5WCGUrkWcc6VZaw0JY7eWN175/pcb5Z6FiLZZ3ygY93UX0WuV41bG51a6JN/oBH0uywJ90Y+V5eA==",
      "devOptional": true,
      "license": "Apache-2.0",
      "dependencies": {
        "@prisma/debug": "6.6.0"
      }
    },
    "node_modules/debug": {
      "version": "4.4.3",
      "resolved": "https://registry.npmjs.org/debug/-/debug-4.4.3.tgz",
      "integrity": "sha512-RGwwWnwQvkVfavKVt22FGLw+xYSdzARwm0ru6DhTVA3umU5hZc28V3kO4stgYryrTlLpuvgI9GiijltAjNbcqA==",
      "devOptional": true,
      "license": "MIT",
      "dependencies": {
        "ms": "^2.1.3"
      },
      "engines": {
        "node": ">=6.0"
      },
      "peerDependenciesMeta": {
        "supports-color": {
          "optional": true
        }
      }
    },
    "node_modules/esbuild": {
      "version": "0.28.2",
      "resolved": "https://registry.npmjs.org/esbuild/-/esbuild-0.28.2.tgz",
      "integrity": "sha512-HKVLS8dvII+xoKW9kmqxbRKrnWEXfJJr/FZhhJmiqIB0e053QNYFqOBouTMO/k5sID4MvCiUCvv8b9M4h32wIA==",
      "devOptional": true,
      "hasInstallScript": true,
      "license": "MIT",
      "bin": {
        "esbuild": "bin/esbuild"
      },
      "engines": {
        "node": ">=18"
      },
      "optionalDependencies": {
        "@esbuild/aix-ppc64": "0.28.2",
        "@esbuild/android-arm": "0.28.2",
        "@esbuild/android-arm64": "0.28.2",
        "@esbuild/android-x64": "0.28.2",
        "@esbuild/darwin-arm64": "0.28.2",
        "@esbuild/darwin-x64": "0.28.2",
        "@esbuild/freebsd-arm64": "0.28.2",
        "@esbuild/freebsd-x64": "0.28.2",
        "@esbuild/linux-arm": "0.28.2",
        "@esbuild/linux-arm64": "0.28.2",
        "@esbuild/linux-ia32": "0.28.2",
        "@esbuild/linux-loong64": "0.28.2",
        "@esbuild/linux-mips64el": "0.28.2",
        "@esbuild/linux-ppc64": "0.28.2",
        "@esbuild/linux-riscv64": "0.28.2",
        "@esbuild/linux-s390x": "0.28.2",
        "@esbuild/linux-x64": "0.28.2",
        "@esbuild/netbsd-arm64": "0.28.2",
        "@esbuild/netbsd-x64": "0.28.2",
        "@esbuild/openbsd-arm64": "0.28.2",
        "@esbuild/openbsd-x64": "0.28.2",
        "@esbuild/openharmony-arm64": "0.28.2",
        "@esbuild/sunos-x64": "0.28.2",
        "@esbuild/win32-arm64": "0.28.2",
        "@esbuild/win32-ia32": "0.28.2",
        "@esbuild/win32-x64": "0.28.2"
      }
    },
    "node_modules/esbuild-register": {
      "version": "3.6.0",
      "resolved": "https://registry.npmjs.org/esbuild-register/-/esbuild-register-3.6.0.tgz",
      "integrity": "sha512-H2/S7Pm8a9CL1uhp9OvjwrBh5Pvx0H8qVOxNu8Wed9Y7qv56MPtq+GGM8RJpq6glYJn9Wspr8uw7l55uyinNeg==",
      "devOptional": true,
      "license": "MIT",
      "dependencies": {
        "debug": "^4.3.4"
      },
      "peerDependencies": {
        "esbuild": ">=0.12 <1"
      }
    },
    "node_modules/fsevents": {
      "version": "2.3.3",
      "resolved": "https://registry.npmjs.org/fsevents/-/fsevents-2.3.3.tgz",
      "integrity": "sha512-5xoDfX+fL7faATnagmWPpbFtwh/R77WmMMqqHGS65C3vvB0YHrgF+B1YmZ3441tMj5n63k0212XNoJwzlhffQw==",
      "dev": true,
      "hasInstallScript": true,
      "license": "MIT",
      "optional": true,
      "os": [
        "darwin"
      ],
      "engines": {
        "node": "^8.16.0 || ^10.6.0 || >=11.0.0"
      }
    },
    "node_modules/ms": {
      "version": "2.1.3",
      "resolved": "https://registry.npmjs.org/ms/-/ms-2.1.3.tgz",
      "integrity": "sha512-6FlzubTLZG3J2a/NVCAleEhjzq5oxgHyaCU9yYXvcLsvoVaHJq/s5xXI6/XXP6tz7R9xAOtHnSO/tXtF3WRTlA==",
      "devOptional": true,
      "license": "MIT"
    },
    "node_modules/prisma": {
      "version": "6.6.0",
      "resolved": "https://registry.npmjs.org/prisma/-/prisma-6.6.0.tgz",
      "integrity": "sha512-SYCUykz+1cnl6Ugd8VUvtTQq5+j1Q7C0CtzKPjQ8JyA2ALh0EEJkMCS+KgdnvKW1lrxjtjCyJSHOOT236mENYg==",
      "devOptional": true,
      "hasInstallScript": true,
      "license": "Apache-2.0",
      "dependencies": {
        "@prisma/config": "6.6.0",
        "@prisma/engines": "6.6.0"
      },
      "bin": {
        "prisma": "build/index.js"
      },
      "engines": {
        "node": ">=18.18"
      },
      "optionalDependencies": {
        "fsevents": "2.3.3"
      },
      "peerDependencies": {
        "typescript": ">=5.1.0"
      },
      "peerDependenciesMeta": {
        "typescript": {
          "optional": true
        }
      }
    },
    "node_modules/typescript": {
      "version": "5.8.3",
      "resolved": "https://registry.npmjs.org/typescript/-/typescript-5.8.3.tgz",
      "integrity": "sha512-p1diW6TqL9L07nNxvRMM7hMMw4c5XOo/1ibL4aAIGmSAt9slTE1Xgw5KWuof2uTOvCg9BY7ZRi+GaF+7sfgPeQ==",
      "devOptional": true,
      "license": "Apache-2.0",
      "bin": {
        "tsc": "bin/tsc",
        "tsserver": "bin/tsserver"
      },
      "engines": {
        "node": ">=14.17"
      }
    }
  }
}
AQDERI_EOF
mkdir -p '.'
cat > 'package.json' <<'AQDERI_EOF'
{
  "name": "aqderi",
  "private": true,
  "scripts": { "typecheck": "tsc --noEmit", "db:migrate": "prisma migrate dev" },
  "dependencies": { "@prisma/client": "6.6.0" },
  "devDependencies": { "prisma": "6.6.0", "typescript": "5.8.3" }
}
AQDERI_EOF
mkdir -p 'prisma/migrations/0001_init'
cat > 'prisma/migrations/0001_init/migration.sql' <<'AQDERI_EOF'
CREATE TYPE "InstitutionType" AS ENUM ('UNIVERSITY','POLYTECHNIC','COLLEGE_OF_EDUCATION','MONOTECHNIC','OTHER');
CREATE TYPE "InstitutionStatus" AS ENUM ('PENDING','ACTIVE','SUSPENDED','REJECTED');
CREATE TYPE "UnitType" AS ENUM ('CAMPUS','FACULTY','SCHOOL','DEPARTMENT');
CREATE TABLE "Institution" (
  "id" text PRIMARY KEY,
  "slug" text NOT NULL UNIQUE,
  "name" text NOT NULL,
  "type" "InstitutionType" NOT NULL,
  "status" "InstitutionStatus" NOT NULL DEFAULT 'PENDING',
  "settings" jsonb NOT NULL DEFAULT '{}',
  "createdAt" timestamp(3) NOT NULL DEFAULT now()
);
CREATE TABLE "PlatformAdmin" (
  "id" text PRIMARY KEY,
  "email" text NOT NULL UNIQUE,
  "passwordHash" text NOT NULL,
  "mfaSecretEnc" text NOT NULL
);
CREATE TABLE "User" (
  "id" text PRIMARY KEY,
  "institutionId" text NOT NULL,
  "email" text NOT NULL,
  "name" text NOT NULL,
  "passwordHash" text NOT NULL,
  "mfaSecretEnc" text,
  "active" boolean NOT NULL DEFAULT true,
  FOREIGN KEY ("institutionId") REFERENCES "Institution"(id),
  UNIQUE("institutionId",email),
  UNIQUE("institutionId",id)
);
CREATE TABLE "OrgUnit" (
  "id" text PRIMARY KEY,
  "institutionId" text NOT NULL,
  "parentId" text,
  "type" "UnitType" NOT NULL,
  "name" text NOT NULL,
  "code" text NOT NULL,
  "path" text NOT NULL,
  FOREIGN KEY ("institutionId") REFERENCES "Institution"(id),
  UNIQUE("institutionId",code),
  UNIQUE("institutionId",id)
);
CREATE TABLE "Role" (
  "id" text PRIMARY KEY,
  "institutionId" text NOT NULL,
  "name" text NOT NULL,
  "permissions" text[],
  FOREIGN KEY ("institutionId") REFERENCES "Institution"(id),
  UNIQUE("institutionId",name),
  UNIQUE("institutionId",id)
);
CREATE TABLE "RoleAssignment" (
  "id" text PRIMARY KEY,
  "institutionId" text NOT NULL,
  "userId" text NOT NULL,
  "roleId" text NOT NULL,
  "orgUnitId" text,
  "offeringId" text,
  FOREIGN KEY ("institutionId") REFERENCES "Institution"(id),
  FOREIGN KEY ("institutionId","userId") REFERENCES "User"("institutionId",id),
  FOREIGN KEY ("institutionId","roleId") REFERENCES "Role"("institutionId",id)
);
CREATE TABLE "AuditLog" (
  "id" text PRIMARY KEY,
  "institutionId" text NOT NULL,
  "actorId" text NOT NULL,
  "action" text NOT NULL,
  "entity" text NOT NULL,
  "entityId" text NOT NULL,
  "before" jsonb,
  "after" jsonb,
  "reason" text,
  "ip" text,
  "createdAt" timestamp(3) NOT NULL DEFAULT now(),
  FOREIGN KEY ("institutionId") REFERENCES "Institution"(id)
);
CREATE TABLE "Session" (
  "tokenHash" text PRIMARY KEY,
  "institutionId" text NOT NULL,
  "userId" text NOT NULL,
  "expiresAt" timestamp(3) NOT NULL,
  FOREIGN KEY ("institutionId") REFERENCES "Institution"(id),
  FOREIGN KEY ("institutionId","userId") REFERENCES "User"("institutionId",id)
);
CREATE INDEX ON "OrgUnit" ("institutionId",path);
CREATE INDEX ON "RoleAssignment" ("institutionId","userId");
CREATE INDEX ON "AuditLog" ("institutionId","createdAt");
CREATE INDEX ON "Session" ("institutionId","userId");
AQDERI_EOF
mkdir -p 'prisma'
cat > 'prisma/onboarding.sql' <<'AQDERI_EOF'
CREATE FUNCTION register_institution(p_slug text, p_name text, p_type "InstitutionType",
  p_email text, p_admin text, p_hash text) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE i text := gen_random_uuid()::text; u text := gen_random_uuid()::text; r text := gen_random_uuid()::text;
BEGIN
  INSERT INTO "Institution"(id, slug, name, type) VALUES (i, p_slug, p_name, p_type);
  PERFORM set_config('app.institution_id', i, true);
  INSERT INTO "User"(id,"institutionId",email,name,"passwordHash") VALUES (u,i,lower(p_email),p_admin,p_hash);
  INSERT INTO "Role"(id,"institutionId",name,permissions) VALUES (r,i,'Institution Admin',
    ARRAY['structure.manage','users.manage','policy.manage','audit.read']);
  INSERT INTO "RoleAssignment"(id,"institutionId","userId","roleId") VALUES (gen_random_uuid()::text,i,u,r);
  INSERT INTO "AuditLog"(id,"institutionId","actorId",action,entity,"entityId")
    VALUES (gen_random_uuid()::text,i,u,'institution.register','Institution',i);
  PERFORM set_config('app.institution_id', '', true);
  RETURN i;
END $$;

CREATE FUNCTION resolve_institution(p_slug text) RETURNS text
LANGUAGE sql SECURITY DEFINER SET search_path = public, pg_temp AS
$$ SELECT id FROM "Institution" WHERE slug = p_slug AND status = 'ACTIVE' $$;

REVOKE ALL ON FUNCTION register_institution, resolve_institution FROM PUBLIC;
GRANT EXECUTE ON FUNCTION register_institution, resolve_institution TO aqderi_app;

-- Platform staff see and approve institutions, never tenant rows.
GRANT USAGE ON SCHEMA public TO aqderi_platform;
GRANT SELECT, UPDATE (status) ON "Institution" TO aqderi_platform;
CREATE POLICY platform ON "Institution" TO aqderi_platform USING (true);
AQDERI_EOF
mkdir -p 'prisma'
cat > 'prisma/rls.sql' <<'AQDERI_EOF'
-- Run after the first Prisma migration, as the table owner.
-- Create role aqderi_app separately with LOGIN, NOSUPERUSER, NOBYPASSRLS.
GRANT USAGE ON SCHEMA public TO aqderi_app;

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['User','OrgUnit','Role','RoleAssignment','AuditLog','Session'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('CREATE POLICY tenant ON %I
      USING ("institutionId" = current_setting(''app.institution_id'', true))
      WITH CHECK ("institutionId" = current_setting(''app.institution_id'', true))', t);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON %I TO aqderi_app', t);
  END LOOP;
END $$;

REVOKE UPDATE, DELETE ON "AuditLog" FROM aqderi_app;

ALTER TABLE "Institution" ENABLE ROW LEVEL SECURITY;
CREATE POLICY own ON "Institution"
  USING (id = current_setting('app.institution_id', true));
GRANT SELECT ON "Institution" TO aqderi_app;

ALTER TABLE "OrgUnit" ADD FOREIGN KEY ("institutionId", "parentId")
  REFERENCES "OrgUnit" ("institutionId", id);
ALTER TABLE "RoleAssignment" ADD FOREIGN KEY ("institutionId", "orgUnitId")
  REFERENCES "OrgUnit" ("institutionId", id);
AQDERI_EOF
mkdir -p 'prisma'
cat > 'prisma/schema.prisma' <<'AQDERI_EOF'
generator client {
  provider = "prisma-client-js"
}
datasource db {
  provider = "postgresql"
  url      = env("DATABASE_URL")
}

enum InstitutionType { UNIVERSITY POLYTECHNIC COLLEGE_OF_EDUCATION MONOTECHNIC OTHER }
enum InstitutionStatus { PENDING ACTIVE SUSPENDED REJECTED }
enum UnitType { CAMPUS FACULTY SCHOOL DEPARTMENT }

model Institution {
  id          String            @id @default(cuid())
  slug        String            @unique
  name        String
  type        InstitutionType
  status      InstitutionStatus @default(PENDING)
  settings    Json              @default("{}")
  createdAt   DateTime          @default(now())
  users       User[]
  units       OrgUnit[]
  roles       Role[]
  assignments RoleAssignment[]
  audits      AuditLog[]
  sessions    Session[]
}

model PlatformAdmin {
  id           String @id @default(cuid())
  email        String @unique
  passwordHash String
  mfaSecretEnc String
}

model User {
  id            String           @id @default(cuid())
  institutionId String
  email         String
  name          String
  passwordHash  String
  mfaSecretEnc  String?
  active        Boolean          @default(true)
  institution   Institution      @relation(fields: [institutionId], references: [id])
  assignments   RoleAssignment[]
  sessions      Session[]
  @@unique([institutionId, email])
  @@unique([institutionId, id])
}

model OrgUnit {
  id            String      @id @default(cuid())
  institutionId String
  parentId      String?
  type          UnitType
  name          String
  code          String
  path          String // "/rootId/childId/"
  institution   Institution @relation(fields: [institutionId], references: [id])
  @@unique([institutionId, code])
  @@unique([institutionId, id])
  @@index([institutionId, path])
}

model Role {
  id            String           @id @default(cuid())
  institutionId String
  name          String
  permissions   String[]
  institution   Institution      @relation(fields: [institutionId], references: [id])
  assignments   RoleAssignment[]
  @@unique([institutionId, name])
  @@unique([institutionId, id])
}

model RoleAssignment {
  id            String      @id @default(cuid())
  institutionId String
  userId        String
  roleId        String
  orgUnitId     String?
  offeringId    String?
  institution   Institution @relation(fields: [institutionId], references: [id])
  user          User        @relation(fields: [institutionId, userId], references: [institutionId, id])
  role          Role        @relation(fields: [institutionId, roleId], references: [institutionId, id])
  @@index([institutionId, userId])
}

model AuditLog {
  id            String      @id @default(cuid())
  institutionId String
  actorId       String
  action        String
  entity        String
  entityId      String
  before        Json?
  after         Json?
  reason        String?
  ip            String?
  createdAt     DateTime    @default(now())
  institution   Institution @relation(fields: [institutionId], references: [id])
  @@index([institutionId, createdAt])
}

model Session {
  tokenHash     String   @id
  institutionId String
  userId        String
  expiresAt     DateTime
  institution   Institution @relation(fields: [institutionId], references: [id])
  user          User        @relation(fields: [institutionId, userId], references: [institutionId, id])
  @@index([institutionId, userId])
}
AQDERI_EOF
mkdir -p 'src/server'
cat > 'src/server/auth.ts' <<'AQDERI_EOF'
import { createHash, createHmac, randomBytes, scrypt, timingSafeEqual } from "node:crypto";

const N = 2 ** 15; // 32 MiB per hash: fits the 128 MB Workers isolate
const derive = (pw: string, salt: Buffer) =>
  new Promise<Buffer>((ok, no) =>
    scrypt(pw, salt, 32, { N, r: 8, p: 3, maxmem: 256 * N * 8 }, (e, k) => (e ? no(e) : ok(k))));

export async function hashPassword(pw: string): Promise<string> {
  if (pw.length < 12) throw new Error("Password must be at least 12 characters");
  const salt = randomBytes(16);
  return `${salt.toString("hex")}:${(await derive(pw, salt)).toString("hex")}`;
}

export async function verifyPassword(pw: string, stored: string): Promise<boolean> {
  const [salt, key] = stored.split(":");
  return timingSafeEqual(await derive(pw, Buffer.from(salt, "hex")), Buffer.from(key, "hex"));
}

export const hashToken = (t: string) => createHash("sha256").update(t).digest("hex");
export function newSessionToken() {
  const token = randomBytes(32).toString("base64url");
  return { token, tokenHash: hashToken(token) };
}

/** RFC 6238 TOTP (SHA-1, 6 digits, 30 s). */
export function totp(secret: Buffer, time = Date.now()): string {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(time / 30000)));
  const h = createHmac("sha1", secret).update(counter).digest();
  const n = (h.readUInt32BE(h[19] & 15) & 0x7fffffff) % 1_000_000;
  return n.toString().padStart(6, "0");
}

/** Returns the matched time step so the caller can reject reuse, else null. */
export function verifyTotp(secret: Buffer, code: string, time = Date.now()): number | null {
  for (const d of [0, -1, 1]) {
    const t = time + d * 30000;
    if (totp(secret, t) === code) return Math.floor(t / 30000);
  }
  return null;
}
AQDERI_EOF
mkdir -p 'src/server'
cat > 'src/server/rbac.ts' <<'AQDERI_EOF'
export type Grant = {
  permissions: string[];
  unitPath?: string;
  offeringId?: string;
};
export type Target = { unitPath?: string; offeringId?: string };

/** Deny by default. A scoped grant never covers an unscoped target. */
export function can(grants: Grant[], permission: string, target: Target = {}): boolean {
  return grants.some((g) => {
    if (!g.permissions.includes(permission)) return false;
    if (g.offeringId) return g.offeringId === target.offeringId;
    if (g.unitPath) return target.unitPath?.startsWith(g.unitPath) ?? false;
    return true;
  });
}
AQDERI_EOF
mkdir -p 'src/server'
cat > 'src/server/tenant.ts' <<'AQDERI_EOF'
import { Prisma, PrismaClient } from "@prisma/client";

const db = new PrismaClient();

/** institutionId must come from the verified session, never from request input. */
export function withTenant<T>(
  institutionId: string,
  work: (tx: Prisma.TransactionClient) => Promise<T>,
): Promise<T> {
  return db.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT set_config('app.institution_id', ${institutionId}, true)`;
    return work(tx);
  });
}
AQDERI_EOF
mkdir -p 'tests'
cat > 'tests/isolation.sql' <<'AQDERI_EOF'
\set ON_ERROR_STOP on
SET ROLE aqderi_app;
SELECT register_institution('alpha','Alpha University','UNIVERSITY','a@alpha.test','A','x') AS a \gset
SELECT register_institution('beta','Beta Polytechnic','POLYTECHNIC','b@beta.test','B','x') AS b \gset
SELECT set_config('test.b', :'b', false);
DO $$ BEGIN
  ASSERT (SELECT count(*) FROM "User") = 0, 'no context must see nothing';
  ASSERT resolve_institution('alpha') IS NULL, 'pending institution must not resolve';
END $$;
SELECT set_config('app.institution_id', :'a', false);
DO $$ DECLARE n int; BEGIN
  ASSERT (SELECT count(*) FROM "User") = 1, 'sees only own users';
  ASSERT (SELECT count(*) FROM "Institution") = 1, 'sees only own institution';
  UPDATE "User" SET name='hacked' WHERE "institutionId"=current_setting('test.b');
  GET DIAGNOSTICS n = ROW_COUNT; ASSERT n = 0, 'cross-tenant update';
  BEGIN
    INSERT INTO "Role"(id,"institutionId",name) VALUES ('z',current_setting('test.b'),'evil');
    RAISE 'cross-tenant insert allowed';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN
    DELETE FROM "AuditLog"; RAISE 'audit delete allowed';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
RESET ROLE; SET ROLE aqderi_platform;
UPDATE "Institution" SET status='ACTIVE' WHERE slug='alpha';
DO $$ BEGIN
  BEGIN PERFORM 1 FROM "User"; RAISE 'platform read tenant rows';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
RESET ROLE; SET ROLE aqderi_app;
DO $$ BEGIN ASSERT resolve_institution('alpha') IS NOT NULL, 'approved must resolve'; END $$;
\echo ISOLATION TESTS PASSED
AQDERI_EOF
mkdir -p 'tests'
cat > 'tests/run-db.sh' <<'AQDERI_EOF'
#!/bin/sh
# Usage: run as a PostgreSQL superuser, against a disposable cluster.
set -e
psql -q -v ON_ERROR_STOP=1 -d postgres -c 'CREATE ROLE aqderi_owner LOGIN' -c 'CREATE ROLE aqderi_app LOGIN' \
  -c 'CREATE ROLE aqderi_platform LOGIN' -c 'CREATE DATABASE aqderi_test OWNER aqderi_owner'
for f in prisma/migrations/0001_init/migration.sql prisma/rls.sql prisma/onboarding.sql; do
  PGOPTIONS='-c role=aqderi_owner' psql -q -v ON_ERROR_STOP=1 -d aqderi_test -f "$f"
done
psql -q -d aqderi_test -f tests/isolation.sql
AQDERI_EOF
mkdir -p 'tests'
cat > 'tests/unit.test.ts' <<'AQDERI_EOF'
import { test } from "node:test";
import assert from "node:assert/strict";
import { hashPassword, verifyPassword, totp } from "../src/server/auth.ts";
import { can } from "../src/server/rbac.ts";

test("password hashing", async () => {
  const h = await hashPassword("correct horse battery");
  assert.equal(await verifyPassword("correct horse battery", h), true);
  assert.equal(await verifyPassword("wrong horse battery!", h), false);
});
test("TOTP matches RFC 6238 vector", () => {
  assert.equal(totp(Buffer.from("12345678901234567890"), 59000), "287082");
});
test("scoped grants deny outside scope", () => {
  const g = [{ permissions: ["report.read"], unitPath: "/sci/cs/" }];
  assert.equal(can(g, "report.read", { unitPath: "/sci/cs/" }), true);
  assert.equal(can(g, "report.read", { unitPath: "/sci/physics/" }), false);
  assert.equal(can(g, "report.read"), false);
});
AQDERI_EOF
git add -A -- . ":!setup.sh" ":!*.zip"
git commit -m "Add Aqderi Phase 1 foundation"
git push origin main
echo DONE
