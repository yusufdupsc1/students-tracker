## 📋 PR Description

### 1. What
<!-- Brief summary of changes made in this pull request -->

### 2. Why
<!-- Problem solved, issue addressed, or audit finding resolved (e.g., F-01, WP-M1-01) -->

### 3. Squad Owner
- [ ] M1 Tech Lead / Architect
- [ ] M2 Frontend & PWA
- [ ] M3 Data & Sync
- [ ] M4 QA / SDET
- [ ] M5 DevOps & Security

### 4. How Tested
<!-- Exact commands run, test files executed, and verification results -->
- [ ] `npm run lint:eslint` (0 warnings, 0 errors)
- [ ] `npm run typecheck` (`tsc --noEmit` clean)
- [ ] `npm run test` (all unit & integration suites passing)
- [ ] `npm run build` (production Vite PWA bundle clean)

### 5. Risk Assessment & Mitigation
<!-- What could go wrong? Impact on offline data, multi-tab sync, or PWA cache? -->

### 6. Rollback Plan
<!-- How to safely revert this change if an incident occurs -->

### 7. Definition of Done Checklist
- [ ] No `as any`, `: any`, or `@ts-ignore` added
- [ ] No disabled or skipped tests
- [ ] No sensitive PII exposed or cloud dependencies introduced
- [ ] Conventional Commit message used
- [ ] Reviewed by squad member other than author
