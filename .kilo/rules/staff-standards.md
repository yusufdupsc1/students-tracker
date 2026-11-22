# Engineering Bar — students-tracker (Flagship Standard)
- Offline-first is non-negotiable: zero required backend, all core workflows must function with network disabled.
- Primary school scope: Classes 1–5 (প্রথম–পঞ্চম), Bengali-first UI, low-end Android & A4 print parity.
- Grading Policy A invariant: any subject failure ⇒ term/annual Result = "Fail", GPA = 0, Grade = "F", fail remark.
- Data safety invariant: every destructive/schema-changing operation must run inside a Dexie `rw` transaction and keep `school`, `gradingScale`, `classes`, `students`, `mtrRecords`, `flnPhases`, `snapshots`, and `users` consistent.
- No `any` in new or touched code; zero ESLint errors; zero TypeScript errors; zero console errors at runtime.
- Never claim completion until `npm run lint && npm run test && npm run build` passes cleanly.