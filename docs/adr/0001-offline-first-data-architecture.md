# ADR 0001: Offline-First In-Browser Database Architecture

**Date:** 2026-11-23  
**Status:** ACCEPTED  
**Owner:** M1 Tech Lead / Architect  

## Context
Bejkhonda Government Primary School and similar rural primary schools in Bangladesh operate in areas with intermittent or zero cellular data connectivity. Student assessment and result compilation occur daily and cannot depend on continuous network access or remote cloud databases.

## Decision
The core operational system is 100% offline-first, persisting all state in client-side IndexedDB via Dexie.js (`bejkhonda-school`).
1. Zero remote cloud dependency for primary academic operations (attendance, marks, report cards, MTR, FLN).
2. Data exchange across devices is performed via:
   - Client-side encrypted backup files (`.enc.json` using PBKDF2 + AES-GCM 256-bit).
   - Canonical Excel spreadsheet import/export (`.xlsx`).
   - Plain JSON backup/restore with snapshot rollback safety.
3. If external sync (e.g. Supabase or Vercel Blob) is enabled in the future, it must operate as an asynchronous background sync on top of the local IndexedDB source of truth, never blocking local UI operations.

## Consequences
- **Positive**: Zero hosting database cost, instantaneous UI interactions (0ms latency), total student data privacy (zero cloud PII exposure).
- **Negative**: Device loss without backup results in data loss. Mitigated by strict 7-day backup SLA warning banners and automated snapshot points before all destructive actions.
