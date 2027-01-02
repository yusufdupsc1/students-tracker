# Security Policy

## Scope & Threat Model

**Bejkhonda School Tracker** is a 100% client-side, offline-first Progressive Web App running in the user's browser with **no backend server and no external database**.

- **Trust boundary:** All student academic records, guardian phone numbers, attendance logs, snapshots, and user credentials reside solely inside origin-scoped browser storage (`IndexedDB` database `bejkhonda-school` and `localStorage`).
- **Network egress:** No analytics SDKs, cookies, or background API calls transmit student data off-device. The only optional external handoff is an explicit, teacher-triggered WhatsApp deep link (`https://wa.me/...`) behind an affirmative consent checkbox in Report Cards.
- **Physical device assumption:** Anyone with unlocked access to the browser profile on the school device has access to local storage; use OS account passwords, screen lock timers, and encrypted backups (`.enc.json`) when transferring files across machines.

---

## Authentication & Credential Handling (`src/lib/localAuth.ts`)

- **First-run setup:** No hardcoded default admin password exists. The first registered account becomes `admin`; subsequent signups default to `teacher` and require admin approval in `AdminDashboard`.
- **Password hashing:** WebCrypto **PBKDF2-HMAC-SHA256** (`210,000` iterations) with a cryptographically random per-user 16-byte salt, encoded in versioned format: `pbkdf2$v2$<iterations>$<saltHex>$<hashHex>`.
- **Fail-closed crypto:** If `window.crypto.subtle` is unavailable, password hashing/login fails closed with an explicit error (no insecure FNV/plaintext fallback). Legacy hashes encountered during login are transparently re-hashed to `pbkdf2$v2`.
- **Brute-force protection & session lifecycle:** 5 consecutive failed logins trigger a 30-second persistent lockout; sessions expire after 7 days (`SESSION_MAX_AGE_MS`); password changes (`changePassword`) update `passwordChangedAt` to invalidate prior sessions.

---

## Client-Side Encrypted Backups (`src/lib/encryptedBackup.ts`)

- Exported `.enc.json` backups use **AES-256-GCM** authenticated encryption with keys derived via **PBKDF2 (100,000 iterations, SHA-256)** and fresh random 16-byte salt + 12-byte IV (`crypto.getRandomValues`).
- Tampering or wrong passphrases fail authenticated decryption before touching IndexedDB.

---

## Input Validation, XSS, PII, & Import Protections

- **File size limits:** `.xlsx`, `.csv`, and `.json` imports enforce a 10 MB size ceiling before parsing.
- **Schema & prototype-pollution defense:** Every importer (`importXlsx`, `importCsv`, `importJson`) outputs schema-validated `ValidatedImport` structures (`src/lib/importSchema.ts`), rejects negative marks, avoids recursive object traversal in `importJson`, ignores forbidden column indices in `importCsv`, and strips `__proto__`, `constructor`, and `prototype` keys via `cleanObject` (`src/lib/sanitization.ts`).
- **CSV formula neutralization:** `escapeCsvField` prefixes leading `=`, `+`, `-`, `@`, `\t`, and `\r` characters before CSV download.
- **XSS / CSP:** React JSX output encoding is used throughout (no unencoded `dangerouslySetInnerHTML`); school logos (`logoUrl`) are uploaded as size-capped `data:image/*` blobs compatible with strict `img-src 'self' data: blob:` CSP.
- **Open-redirect & PII guards:** `sanitizeReturnUrl` allows only `/app`, `/app/*`, `/`, `/login`, and `/signup` paths (rejecting protocol-relative `//`, backslashes, control characters, and external schemes). QR ID payloads (`QrIds.tsx`) encode only a single-line app report-card URL with `classId` and `studentId` (no plaintext guardian phone in QR payload; visible numbers use `maskPhone`).
- **Build-time checks:** `npm run verify:no-dev-routes` verifies `/tokens`, `/typography-lab`, and `/dev/*` are excluded in production builds; `npm run verify:no-pii` scans `dist/` and Workbox precache output for forbidden seed markers / denylisted tokens.

---

## HTTP Security Headers (`nginx.conf`, `vercel.json`)

Both `nginx.conf` (via `nginx-security-headers.conf`, copied to `/etc/nginx/snippets/security-headers.conf` and included in every `location` block using `add_header`) and `vercel.json` emit:

- `Content-Security-Policy: default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; font-src 'self' data:; img-src 'self' data: blob:; connect-src 'self'; frame-ancestors 'none'; form-action 'self' https://wa.me https://api.whatsapp.com; base-uri 'self'; object-src 'none';`
- `X-Frame-Options: DENY`
- `X-Content-Type-Options: nosniff`
- `Referrer-Policy: strict-origin-when-cross-origin`
- `Strict-Transport-Security: max-age=63072000; includeSubDomains; preload`
- `Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=(), usb=()`
- `X-Robots-Tag: noindex, nofollow, noarchive` on `/app`, `/app/*`, `/login`, `/signup`
- `Cache-Control: no-cache` on `/index.html`, `/sw.js`, `/registerSW.js`, `/manifest.webmanifest`; `max-age=31536000, immutable` on hashed `/assets/*`

---

## Known Dependency Advisories

- `xlsx`: pinned to the patched SheetJS **0.20.3** CDN tarball in `package.json` (the npm-registry 0.18.5 line is vulnerable to GHSA-4r6h prototype pollution and GHSA-5pgg ReDoS, and registry fixes do not exist). Parsing remains client-side only for teacher-selected spreadsheets, with a 10 MB cap and post-parse key scrubbing (`__proto__`, `constructor`, `prototype`) as defense-in-depth.
- `react-router` (6.30.x): current v6 line carries open-redirect/ReDoS advisories whose fixes require the v7+ major (tracked migration). Applicability here is limited: client-side `BrowserRouter` SPA only (no SSR/RSC server runtime, so the `deserializeErrors` hydration advisories do not apply), all navigation targets are internal static routes, and post-login return URLs are allowlist-sanitized (`sanitizeReturnUrl`).

---

## Reporting a Vulnerability

If you discover a security or student privacy issue, please open a private security advisory on the GitHub repository (`yusufdupsc1/students-tracker`) rather than posting student data or exploit details in public issues.
