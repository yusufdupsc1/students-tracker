# Quality Assurance & Testing Strategy (TESTING.md)

**Document Version:** 1.3.1  
**Target Coverage:** ≥80% Statements, Lines, Functions; ≥70% Branches on `src/lib` and `src/contexts`  

---

## 1. Testing Pyramid

```
                ┌──────────────┐
                │ Playwright   │  44 E2E / A11y tests in CI
                │ E2E & A11y   │  (Golden journey, Print parity)
                └──────┬───────┘
                       │
              ┌────────▼────────┐
              │ Component Tests │  Testing Library + JSDOM
              │ (Roster, FLN)   │  Focus navigation, modals, input
              └────────┬────────┘
                       │
          ┌────────────▼────────────┐
          │ Unit & Integration Tests│  Vitest + fake-indexeddb
          │ (Calculations, Storage) │  28 suites, 227 passing tests
          └─────────────────────────┘
```

---

## 2. Test Execution Commands

| Scope | Command | Description |
|---|---|---|
| **Full Verify Gate** | `npm run verify` | Typecheck (`tsc --noEmit`), Vitest suite, and Vite build |
| **Lint & Format** | `npm run lint` | ESLint (`--max-warnings=0`) and strict typecheck |
| **ESLint Only** | `npm run lint:eslint` | ESLint on `src/` with zero warnings allowed |
| **Prettier Check** | `npm run lint:prettier` | Prettier code formatting check |
| **Unit Tests** | `npm test` | Vitest test run using in-memory `fake-indexeddb` |
| **Coverage Report** | `npm run test:coverage` | Vitest v8 coverage against enforced thresholds |
| **E2E Golden Journey**| `npx playwright test tests/e2e/golden-journey.spec.ts` | Complete teacher workflow simulation (CI) |
| **Print Parity** | `npm run test:print` | Validates A4 print CSS layout integrity (CI) |

---

## 3. Database & Concurrency Test Conventions

1. **Isolated In-Memory Databases**: All database integration tests import `fake-indexeddb/auto` via `src/test/setup.ts`.
2. **Clean State Protocol**: Test suites clean table contents in `beforeEach` to prevent cross-test state leakage.
3. **Flake Policy**: No artificial retries masking test failures. Async tests on complex DOM trees must specify an appropriate `waitFor` timeout (`{ timeout: 3000 }`).
