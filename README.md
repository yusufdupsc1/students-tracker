# Bejkhonda School Tracker — শ্রেণি ১-৫

**Offline-first PWA for a primary school: result cards, MTR tracking, and QR IDs for
classes 1–5. Zero backend. Zero cloud dependency. Full privacy.**

> Built for **বেজখণ্ড সঃ প্রাঃ বিদ্যালয়** (Bejkhonda Government Primary School,
> Kalaichar, Joydebpur) as a modern replacement for Excel-based result tracking.

[![TypeScript](https://img.shields.io/badge/TypeScript-5.5-blue?logo=typescript)](https://www.typescriptlang.org/)
[![React](https://img.shields.io/badge/React-18-61dafb?logo=react)](https://react.dev/)
[![Vite](https://img.shields.io/badge/Vite-5.4-646cff?logo=vite)](https://vitejs.dev/)
[![Dexie](https://img.shields.io/badge/Dexie-4.0-ff6b6b?logo=sqlite)](https://dexie.org/)
[![PWA](https://img.shields.io/badge/PWA-Ready-5a0fc8)](https://web.dev/progressive-web-apps/)
[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](LICENSE)

---

## ✨ Features

- **FLN Command Center** — school dashboard: live KPIs, MTR assessment progress,
  per-class action feed, skill-gap analysis, weekly CSV action brief
- **শ্রেণি তালিকা (Roster)** — full student CRUD for classes 1–5 with roll,
  guardian, village, attendance and per-subject marks; auto GPA/grade/merit rank
- **ফলাফল কার্ড (Report cards)** — print-ready individual or whole-class batch
  cards with subject-wise %, GPA, grade, remark and signature lines
- **Progress ট্র্যাকিং (MTR)** — competency entry (বাংলা পঠন, গণিত চার নিয়ম,
  English পঠন), class summary, and the printable government MTR form
- **অনুসন্ধান (Search)** — cross-class search by name, roll, guardian, village, phone
- **QR আইডি** — stable per-student QR identity, printable
- **ইমপোর্ট ও ব্যাকআপ** — `.xlsx` / `.csv` / `.json` import with preview and
  warnings; JSON backup/restore; **AES-256-GCM encrypted backup**; automatic
  snapshot (undo) before destructive operations
- **সেটিংস** — school profile, editable grading scale (single source of truth),
  per-class subjects and full marks, factory reset
- **Offline PWA** — installable, works without internet after first load; data
  persists in the browser's IndexedDB

## 🏫 Scope

This app serves a **primary school: classes 1–5** (প্রথম–পঞ্চম).

| Class | Subjects | Full marks |
|-------|----------|-----------|
| ১ম – ২য় | বাংলা, English, গণিত | 50 each |
| ৩য় – ৫ম | + প্রাথমিক বিজ্ঞান, বাংলাদেশ ও বিশ্বপরিচয়, ধর্ম | 70 each |

The grading scale (default: F < 33 < D < 40 < C < 50 < B < 60 < A- < 70 < A < 80 ≤ A+)
is editable in Settings — it is the single source of truth for grades, GPA and
pass/fail (a student is *Incomplete* while any mark is blank; a blank is never
treated as 0).

## 🛠 Tech stack

| Technology | Purpose |
|------------|---------|
| React 18 + TypeScript (strict) | UI, full type safety |
| Vite 5 | Dev server + build |
| Tailwind CSS 3 | Styling design system |
| Dexie 4 (IndexedDB) | Local persistent database — no server |
| SheetJS (xlsx) | Excel import (optional, lazy-loaded) |
| qrcode | Student QR IDs |
| Vitest + Playwright | Unit + E2E tests |
| vite-plugin-pwa (Workbox) | Offline precaching |

**Data layer:** one IndexedDB database (`bejkhonda-school-v2`) with tables
`school`, `gradingScale`, `classes`, `students`, `mtrRecords`, `snapshots`, `users`.
Auth is local too — users in Dexie, session in `localStorage`, passwords
SHA-256(`email::password`) hashed with WebCrypto. No network calls, no cookies,
no tracking.

**Seeding:** first launch loads `src/data/seed.json` (the school's real data:
106 students, classes 1–5). To regenerate it from the Excel workbook, place
`Result_Card_Bejkhonda_v3_3_FINAL.xlsx` in the repo root and run `npm run seed`
(the workbook itself is intentionally not committed — it contains student PII).

## 🚀 Quick start

```bash
npm ci          # install (Node 20+)
npm run dev     # http://localhost:5173
```

Sign up (email + password, ≥6 chars — instant, no verification) and you're in.

```bash
npm run verify  # typecheck + unit tests + production build
npm run e2e     # Playwright smoke tests (needs `npx playwright install chromium`)
```

## 📁 Project structure

```
src/
├── components/      # Layout, modals, toast, error boundary, command palette…
├── contexts/        # AuthContext (local auth state)
├── data/seed.json   # Baked real data (classes 1–5, 106 students)
├── db/              # Dexie schema, seeding, snapshots
├── hooks/           # useDebouncedCallback
├── lib/             # Business logic: calculations, imports, backup, auth, reset
├── pages/           # One file per route (lazy-loaded)
├── types/           # Domain types (single source of truth)
└── main.tsx         # Init: factory reset → storage health → persist → seed
```

**Business rules live in `src/lib/calculations.ts`** (blank ≠ 0, subject-wise
fail, competition-ranking merit) and are covered by unit tests.

## 🚢 Deployment

- **Vercel** (recommended, zero-config) — `vercel.json` handles SPA rewrites,
  security headers and caching. Push to `main` → auto-deploy.
- **Docker / nginx** — multi-stage `Dockerfile` + `docker-compose.yml` +
  `nginx.conf` for self-hosting.

See [docs/deployment.md](docs/deployment.md) and [INSTALL.md](INSTALL.md).

**Versioned factory reset:** bumping the `package.json` version makes the app wipe
local storage once on next load (fresh sign-up + fresh seed) — the safe path for
breaking schema/data migrations.

## 🧪 Testing

- **Unit (Vitest, 53 tests):** calculations (blank-vs-zero, pass/fail, merit rank),
  CSV/JSON import, backup/restore, snapshots (max 5, 4MB guard), local auth
  (hashing + signup→signin regression), seed migration, class scope.
- **E2E (Playwright):** landing/login/signup render, protected-route redirect,
  zero console errors on public pages.
- **CI:** GitHub Actions — typecheck → tests → build → E2E → Lighthouse (warn).

## 🔒 Security & privacy

- 100% client-side: student data never leaves the device.
- Passwords hashed with SHA-256 + per-account salt (WebCrypto).
- Encrypted backup option (AES-256-GCM, PBKDF2 100k iterations).
- xlsx import: 10 MB cap + prototype-pollution scrub; trusted teacher uploads only.
- Security headers on Vercel + nginx. Details in [SECURITY.md](SECURITY.md).
- The Excel workbook with real student PII is **not** committed.

## 📚 Docs

- [docs/AUDIT.md](docs/AUDIT.md) — full audit & refactor report (bugs fixed, scope changes)
- [docs/architecture.md](docs/architecture.md) — system architecture
- [docs/api.md](docs/api.md) — data formats (import/export/backup)
- [docs/LOCAL_LITE_DB.md](docs/LOCAL_LITE_DB.md) — how the local DB works
- [docs/deployment.md](docs/deployment.md) — Vercel / Docker

## 📄 License

MIT — see [LICENSE](LICENSE).
