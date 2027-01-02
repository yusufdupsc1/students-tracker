# Contributing Guidelines & Definition of Done (CONTRIBUTING.md)

**Document Version:** 1.3.1  
**Repo:** `yusufdupsc1/students-tracker`  

---

## 1. Branching & Commit Conventions

- **Branching Model**:
  - `main`: Production release branch. Gated by GitHub Actions CI release gate.
  - `feat/*`: New features or domain capabilities.
  - `fix/*`: Bug fixes or security patches.
  - `chore/*`: Dependencies, tooling, or documentation updates.
- **Conventional Commits**:
  - `feat: ...`, `fix: ...`, `docs: ...`, `test: ...`, `refactor: ...`, `chore: ...`
  - Small, atomic commits addressing one concern.

---

## 2. Engineering Squad Roles & Ownership

| Role | Focus Area | Primary Files |
|---|---|---|
| **M1 Tech Lead / Architect** | Architecture, ADRs, Release Gates | `docs/ARCHITECTURE.md`, `src/db/schema.ts` |
| **M2 Frontend & PWA** | UI/UX, A11y, Service Worker, Manifest | `src/App.tsx`, `src/components/`, `src/index.css` |
| **M3 Data & Sync** | Calculations, Auth, Storage, Concurrency | `src/lib/calculations.ts`, `src/lib/persistence.ts` |
| **M4 QA / SDET** | Unit, Integration, E2E, Regression | `src/**/*.test.ts`, `tests/e2e/` |
| **M5 DevOps & Security** | CI/CD, Security, Runbooks, Headers | `.github/workflows/`, `vercel.json`, `nginx.conf` |

---

## 3. Definition of Done (DoD)

Before any PR can be merged to `main`:
1. **Verification Gate**: `npm run lint:eslint && npm run verify` passes with **exit code 0**.
2. **Zero Lint Warnings**: `eslint` with `--max-warnings=0` has 0 warnings.
3. **Strict Types**: `tsc --noEmit` has 0 errors.
4. **Coverage Thresholds**: `src/lib` and `src/contexts` maintain ≥80% statement/line/function coverage.
5. **No Speculative Dependencies**: Zero new npm packages added without prior review.
6. **Documentation**: Any schema, architectural, or behavioral change is reflected in `CHANGELOG.md` and related `docs/` files.
