# Architecture Documentation — Students Tracker

**Document Version:** 1.3.1 (Production Hardening)  
**System:** Offline-First Primary School Result & Progress Management PWA  
**Target:** Bejkhonda Government Primary School (বেজখণ্ড সঃ প্রাঃ বিদ্যালয়) & DPE Primary Schools  

---

## 1. High-Level Architectural Model

Students Tracker is an **Offline-First Progressive Web Application** built using **React 18**, **TypeScript 5.5**, **Vite 5.4**, and **Dexie.js (IndexedDB)**.

```
┌────────────────────────────────────────────────────────────────────────┐
│                   Browser Client (Teacher Device)                      │
│                                                                        │
│  ┌─────────────────┐       ┌────────────────┐    ┌─────────────────┐  │
│  │   UI & Views    │──────▶│ Business Logic │───▶│ Storage Manager │  │
│  │ • Roster        │       │ • Calculations │    │ • Web Locks     │  │
│  │ • Report Card   │       │ • Policy A     │    │ • BroadcastSync │  │
│  │ • FLN Cockpit   │       │ • FLN Rubrics  │    │ • Auto-Snapshot │  │
│  │ • Skill-Gap     │       │ • PBKDF2 Auth  │    │ • Storage Health│  │
│  └─────────────────┘       └────────────────┘    └────────┬────────┘  │
│                                                           │           │
│                                                  ┌────────▼────────┐  │
│                                                  │ IndexedDB       │  │
│                                                  │ (Dexie Schema)  │  │
│                                                  │ bejkhonda-school│  │
│                                                  └────────┬────────┘  │
│                                                           │           │
│  ┌─────────────────┐                             ┌────────▼────────┐  │
│  │ Service Worker  │                             │ File I/O Engine │  │
│  │ (PWA Precaching)│                             │ • .enc.json     │  │
│  │ • Workbox Cache │                             │ • .xlsx Import  │  │
│  │ • Skip Waiting  │                             │ • .csv Import   │  │
│  └─────────────────┘                             └─────────────────┘  │
└────────────────────────────────────────────────────────────────────────┘
```

---

## 2. Component Layers & Responsibility

### 2.1 UI Layer (`src/pages/`, `src/components/`)
- Responsive across mobile devices (320px–414px) and desktop (1024px–4K).
- Bengali-first localized typography featuring Hind Siliguri and Noto Sans Bengali.
- WCAG 2.1 AA accessibility (44px touch targets, focus rings, skip-to-content links, ARIA live regions).
- High-definition A4 print layout via `@media print` stylesheets (`src/print.css`).

### 2.2 Pedagogical Rules Engine (`src/lib/calculations.ts`, `src/lib/classes.ts`)
- **Primary Classes 1–5**:
  - Classes 1–2: 3 subjects (বাংলা, English, গণিত) @ 50 full marks.
  - Classes 3–5: 6 subjects (বাংলা, English, গণিত, প্রাথমিক বিজ্ঞান, বাংলাদেশ ও বিশ্বপরিচয়, ধর্ম) @ 70 full marks.
- **Grading Policy A**: Passing every active subject is mandatory. Failing any active subject yields GPA 0.00 and Grade 'F'.
- **Annual Multi-Term Aggregation**: Weighted 34% (Term 1) + 33% (Term 2) + 33% (Term 3).

### 2.3 Storage & Persistence Engine (`src/db/schema.ts`, `src/lib/persistence.ts`)
- Database: `bejkhonda-school` (IndexedDB via Dexie v7).
- Persistent Storage: Automatically requests `navigator.storage.persist()`.
- Multi-Tab Concurrency: `withDatabaseLock` utilizes the Web Locks API (`navigator.locks`) to prevent concurrent write collisions across tabs.
- Cross-Tab Synchronization: `notifyCrossTabMutation` and `subscribeCrossTabSync` broadcast write events over a shared `BroadcastChannel("bejkhonda-db-sync")`.

---

## 3. Data Flow & Transaction Sequence

```mermaid
sequenceDiagram
    autonumber
    actor Teacher as Teacher / User
    participant UI as React Component
    participant Lock as Web Locks Manager
    participant DB as Dexie (IndexedDB)
    participant BC as BroadcastChannel
    participant SW as Service Worker

    Teacher->>UI: Enter marks or update student
    UI->>Lock: withDatabaseLock('student-write', fn)
    Lock->>DB: db.transaction('rw', students, mtrRecords, ...)
    DB-->>Lock: Transaction committed
    Lock->>BC: notifyCrossTabMutation('student-updated', { id })
    BC-->>UI: Other tabs update state reactively
    UI-->>Teacher: Immediate visual feedback (toast / badge)
```
