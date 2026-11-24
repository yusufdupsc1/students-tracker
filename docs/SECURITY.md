# Security & Privacy Policy (SECURITY.md)

**Document Version:** 1.3.1  
**Classification:** Public Education Data / Student PII Protection  

---

## 1. Threat Model & Privacy Guarantees

Student Tracker manages minor children's academic performance, attendance, and guardian contact details. Protecting student PII is a non-negotiable architectural requirement:

1. **Zero Cloud Egress**: By default, no student data is ever transmitted over the network to third-party cloud servers, telemetry endpoints, or advertising SDKs.
2. **Local Storage Scoping**: All database state is isolated within the browser's origin-scoped IndexedDB sandbox (`bejkhonda-school`).
3. **Physical Device Hygiene**: Because data sits in the browser profile, schools must follow the device hygiene rules outlined in [RELEASE_READINESS.md](file:///home/neo/Music/students-tracker/docs/RELEASE_READINESS.md) (OS password lock, auto-screen timeout, and dedicated guest profiles).

---

## 2. Cryptographic Standards

### 2.1 Client-Side Encrypted Backups
- **Algorithm**: AES-256-GCM authenticated encryption.
- **Key Derivation**: WebCrypto PBKDF2 with 100,000 iterations and SHA-256 hash.
- **Salt & IV**: Cryptographically secure 16-byte random salt and 12-byte random IV (`crypto.getRandomValues`).
- **Integrity**: Any ciphertext tampering triggers authenticated decryption failure with a localized Bengali notification.

### 2.2 Local Credential Security
- **Algorithm**: Salted SHA-256 (email-salted to eliminate rainbow tables).
- **Brute-Force Lockout**: 5 consecutive failed attempts trigger an automatic 30-second lockout.
- **Session Expiry**: Maximum absolute session age of 7 days (`SESSION_MAX_AGE_MS`), automatically purging stale authentication tokens.
- **Session Invalidation**: Changing the account password immediately stamps `passwordChangedAt` and invalidates active sessions across all browser tabs.

---

## 3. Injection Defense & Sanitization

1. **CSV Formula Injection**: All exported or processed CSV fields beginning with dangerous spreadsheet execution triggers (`=`, `+`, `-`, `@`, `\t`, `\r`) are automatically prefixed with a tab character to neutralize Excel formula execution.
2. **Prototype Pollution Scrubbing**: All parsed JSON and Excel workbook objects undergo strict prototype sanitization, stripping `__proto__`, `constructor`, and `prototype` keys prior to database ingestion.
3. **Cross-Site Scripting (XSS)**: Pure React JSX binding with zero `dangerouslySetInnerHTML` on untrusted user input.

---

## 4. Production Security Headers

Configured identically across `vercel.json` and `nginx.conf`:
- `Content-Security-Policy`: `default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; font-src 'self' data:; img-src 'self' data: blob:; connect-src 'self'; frame-ancestors 'none'; form-action 'self' https://wa.me https://api.whatsapp.com; base-uri 'self'; object-src 'none';`
- `X-Frame-Options`: `DENY` (anti-clickjacking)
- `X-Content-Type-Options`: `nosniff`
- `X-XSS-Protection`: `1; mode=block`
- `Referrer-Policy`: `strict-origin-when-cross-origin`
- `Strict-Transport-Security`: `max-age=63072000; includeSubDomains; preload`
- `Permissions-Policy`: `camera=(), microphone=(), geolocation=(), payment=(), usb=()`
- `X-Robots-Tag`: `noindex, nofollow, noarchive` for `/app/`, `/login`, `/signup`
