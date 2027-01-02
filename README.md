# BD-GPS — Offline-First Multi-Tenant School Management PWA

[![Live Demo](https://img.shields.io/badge/Live-bdgps.vercel.app-006a4e?style=flat-square)](https://bdgps.vercel.app)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.5_Strict-3178c6?style=flat-square)](https://www.typescriptlang.org/)
[![React](https://img.shields.io/badge/React-18-61dafb?style=flat-square)](https://react.dev/)
[![Tests](https://img.shields.io/badge/Vitest-797_Passing-6e9f18?style=flat-square)](#verification--quality-gates)
[![WCAG](https://img.shields.io/badge/WCAG_2.2-AA%2FAAA_72%2F72-006a4e?style=flat-square)](#verification--quality-gates)
[![License: MIT](https://img.shields.io/badge/License-MIT-slate?style=flat-square)](LICENSE)

Production offline-first Progressive Web App built for **Bangladesh Government Primary Schools** (Directorate of Primary Education). Teachers record daily attendance, term marks, and FLN/MTR diagnostics with zero network dependency on low-end Android devices, while a multi-tenant Supabase backend syncs records across schools under strict PostgreSQL Row-Level Security.

---

## Architecture

```mermaid
flowchart LR
  UI["React 18 + Atomic Design<br/>OKLCH Tokens · A4 Print"] --> SVC["Service Layer<br/>RBAC · Result&lt;T, E&gt;"]
  SVC --> DOM["Domain Invariants<br/>Branded IDs · Poison-Pill Gate"]
  DOM --> DB[("Dexie IndexedDB v17<br/>Transactional + Snapshots")]
  DB --> Q["Smart Outbox Queue<br/>Priority Tiers · Per-Entity FIFO<br/>SRE 25% Retry Budget"]
  Q <--> SUPA[("Supabase PostgreSQL<br/>school_id RLS · RPCs<br/>Hardened Edge Functions")]
```

### Core Engineering Highlights

- **Offline-First Smart Sync Engine (`src/domain/sync.ts`, `src/services/syncService.ts`)**
  - Dependency-ordered priority queue (`school` → `classes`/`grading_scale` → `user` → `student` → `marks` → `attendance` → `fln`/`mtr` → `batch_import`) preserving strict per-`(entity, entityId)` FIFO ordering.
  - Pre-flight poison-pill & security invariant gate quarantines cross-tenant `schoolId` mismatches, recursive prototype-pollution keys (`__proto__`, `constructor`, `prototype`), and oversized payloads (`> 512 KB`) locally without tripping the circuit breaker.
  - Google SRE sliding-window retry budget (`25%` cap over 60s) with exponential backoff to prevent retry storms during intermittent rural connectivity.
- **Zero-Trust Multi-Tenant Security (`src/auth/`, `supabase/`)**
  - Strict tenant isolation via PostgreSQL RLS bound to `auth.uid()` and `school_id`, paired with deny-by-default RBAC (`central_admin`, `admin`, `teacher` with scoped class permissions).
  - Tamper-evident Web Crypto **SHA-256 audit hash chaining** (`src/lib/auditIntegrity.ts`) to detect silent log deletion, reordering, or payload mutation.
  - Hardened Deno Edge Function (`admin-user-sync`) with strict CORS origin allowlist, sliding-window IP rate limiting (`25 req/60s`), `64 KB` body cap, and OWASP API headers; full CSP/COOP/CORP header parity across Vercel and Docker NGINX.
- **Atomic Design & Print Precision (`src/components/`, `src/print.css`)**
  - Modular Atomic Design hierarchy (`atoms` → `molecules` → `organisms`) backed by OKLCH semantic tokens and automated `72/72` WCAG 2.2 AA/AAA contrast verification across light and dark themes.
  - Pixel-accurate A4 print layouts for 2-page Report Cards, Official DPE/PES Stipend Returns, Transfer Certificates (`C{class}_R{roll}` display IDs), and QR-verifiable Smart ID cards.
- **Gated CI/CD & Performance Discipline (`.github/workflows/ci.yml`)**
  - `797` unit/integration tests across `124` suites, 4-way sharded Playwright E2E, Lighthouse CI, static mobile overflow/Bengali typography overlap guards, and zero-PII / zero-dev-route build scanners.
  - Initial route JS kept at **146.72 KB gzip** (budget `<= 170 KB`) via strict route-level code splitting and manual vendor chunk isolation.

---

## Tech Stack

| Layer | Technologies |
| :--- | :--- |
| **Frontend & UI** | React 18, TypeScript 5.5 (strict), React Router 7, Tailwind CSS 3.4, OKLCH Design Tokens, Workbox PWA |
| **Local-First & Sync** | Dexie.js 4 (IndexedDB v17), Web Locks API, BroadcastChannel, AES-256-GCM encrypted backups |
| **Backend & Security** | Supabase (PostgreSQL RLS, RPCs, Deno Edge Functions), Zod 4, WebCrypto PBKDF2 / SHA-256 |
| **Quality & Delivery** | Vitest, Playwright (4-shard E2E + Axe a11y), ESLint (`--max-warnings=0`), Storybook, Docker NGINX, Vercel |

---

## Project Structure

```text
├── src/
│   ├── auth/            # Deny-by-default RBAC policy & session actor guards
│   ├── components/      # Atomic Design UI (atoms, molecules, organisms)
│   ├── db/              # Dexie v17 schema, migrations, backup/restore snapshots
│   ├── domain/          # Branded IDs, Result<T,E> invariants, Smart Queue & RetryBudget
│   ├── lib/             # GPA/merit engine, FLN/MTR analytics, SHA-256 audit chain
│   ├── pages/           # Lazy-loaded routes (Marks, Attendance, Stipend, Cockpit, Verify)
│   ├── repositories/    # Per-entity Dexie repositories & priority outbox claiming
│   └── services/        # Application services, cloud sync coordinator, multi-school admin
├── supabase/
│   ├── migrations/      # PostgreSQL schema, RLS policies, and RPCs
│   └── functions/       # Hardened Edge Functions (admin-user-sync)
├── scripts/             # Token lint, WCAG contrast matrix, bundle budget, PII/route scanners
├── tests/e2e/           # Playwright golden journeys, print parity, multi-school smoke suite
└── docs/                # Architecture ADRs, invariants, RBAC matrix, runbooks
```

---

## Quick Start

```bash
git clone https://github.com/yusufdupsc1/students-tracker.git
cd students-tracker
npm ci
npm run dev
```

Runs 100% locally with synthetic seed data—no backend required. To enable multi-school cloud sync, copy `.env.example` to `.env.local` and configure `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` (see [SUPABASE_SETUP.md](SUPABASE_SETUP.md)).

### Verification & Quality Gates

```bash
npm run lint              # Design tokens, 72/72 WCAG contrast, ESLint (0 warnings), tsc
npm run test              # 797 Vitest unit & integration tests with v8 coverage
npm run build             # Typecheck + production Vite & Workbox PWA build
npm run verify:budget     # Enforces <= 170 KB gzipped initial route JS
```

---

## Documentation

- [Architecture Overview](docs/ARCHITECTURE.md) · [Domain Invariants](docs/architecture/INVARIANTS.md) · [RBAC Matrix](docs/architecture/RBAC.md) · [Sync Protocol](docs/SYNC.md)
- [Security & Threat Model](SECURITY.md) · [Supabase Setup](SUPABASE_SETUP.md) · [Deployment Guide](docs/deployment.md) · [Changelog](CHANGELOG.md)

## License

[MIT](LICENSE) © [Yusuf Ali](https://github.com/yusufdupsc1)
