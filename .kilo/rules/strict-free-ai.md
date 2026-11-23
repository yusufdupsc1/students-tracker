# STRICT RULES FOR ALL TASKS (NON-NEGOTIABLE)
1. READ BEFORE EDITING: Never edit a file until you have read its full relevant lines. Never invent exports, props, or types.
2. SMALL SCOPE ONLY: Touch ONLY the files explicitly listed in the prompt. Do not refactor unrelated files.
3. FORBIDDEN SHORTCUTS:
   - NEVER add `as any`, `: any`, `@ts-ignore`, `@ts-expect-error`, or `eslint-disable`.
   - NEVER write `// ... existing code` or truncate files.
   - NEVER delete, comment out, or `.skip` any existing test.
   - NEVER weaken `tsconfig.json`, `eslint.config.js`, or `vite.config.ts` coverage thresholds.
   - NEVER add new npm packages unless the prompt explicitly instructs it.
4. PRODUCT INVARIANTS (MUST NEVER BREAK):
   - 100% offline-first PWA (IndexedDB via Dexie; no backend/Supabase).
   - Primary school Classes 1–5 (প্রথম–পঞ্চম), Bengali-first UI.
   - Grading Policy A: failing any active subject => Result "Fail", GPA 0, Grade "F".
   - All multi-table writes must use `db.transaction("rw", ...)`.
5. MANDATORY VERIFICATION BEFORE FINISHING:
   - Run the exact VERIFY command in the prompt.
   - If ANY error or test failure occurs, fix it and re-run until exit code is 0.
   - In your final message, report: (a) files changed, (b) exact command run and exit code, (c) test/lint counts.