# Runbook: Purge Real Student Data from Git History (Phase 0.5)

**Status: PREPARED — NOT EXECUTED.** Prepared per maintainer decision
("prepare purge, don't push yet"). Execution requires an explicit go-ahead:
step 7 rewrites published history and force-pushes.

## Why

Real student data (minors' names, guardians, villages, attendance, marks)
exists in history reachable from `main` and 17 additional remote branches,
via these paths:

- `src/data/seed.json` (commits incl. `710a164`, `8b1eda4`, `f53f5dc`,
  `003607e`, `71f4f38`, `f0140f0`, `0aa3021`, `a7e0f80`)
- `BGPS_Result_System.xlsx` (source spreadsheet)
- `Result_Card_Bejkhonda_v3_3_FINAL.xlsx`, `Result_Card_Bejkhonda_v9_A4.xlsx`

A later commit (`9d0afbb`) replaced the seed with synthetic demo data, but
that does **not** remove the data from earlier commits, clones, or forked
branch refs. Current HEAD and `dist/` are clean; history is not.

Refs known to contain the seed commit `710a164` at time of writing:
`main`, `origin/main`, `feat/flagship-design-tokens`,
`feat/flagship-typography-and-color`,
`feat/fln-cockpit-entry-attendance` (+origin), `feat/production-hardening`,
`origin/feat/outbox-sync`, and `origin/fix/{architecture-audit,
backup-snapshot-cascade, domain-invariants, finding-2-1-seed-pii,
idempotency, import-numerals-xlsx, rbac-scope, schema-seed-subject-ids,
service-uow-occ, test-foundation}`. Re-derive the list at execution time:
`git branch -a --contains 710a164`.

## Prerequisites

- [ ] Machine with `git-filter-repo` (`pip install git-filter-repo` or
      `brew install git-filter-repo`). It is **not** currently installed.
- [ ] Collaborator freeze announced ("history rewrite on <date>; do not
      push or pull until further notice").
- [ ] Decide on branch pruning first: deleting stale `arena/*`,
      `session/*`, and merged `fix/*` remote branches *before* the rewrite
      shrinks the blast radius. Deleting a branch does not purge objects
      server-side by itself — the rewrite + GC/support steps below do.

## Execution steps

### 1. Keep an offline mirror (never push this anywhere)

```bash
git clone --mirror <repo-url> ~/students-tracker-mirror-backup.git
# Move it to encrypted/offline storage. This mirror CONTAINS the PII.
```

### 2. Save the current synthetic demo seed aside

HEAD's `src/data/seed.json` is the synthetic demo seed and must be restored
after the purge (step 5):

```bash
cp src/data/seed.json /tmp/demo-seed.json
```

### 3. Fresh clone for the rewrite (filter-repo refuses dirty clones)

```bash
git clone <repo-url> ~/students-tracker-rewrite && cd ~/students-tracker-rewrite
```

### 4. Purge the paths from all history

```bash
git filter-repo --invert-paths --force \
  --path src/data/seed.json \
  --path BGPS_Result_System.xlsx \
  --path-glob 'Result_Card_Bejkhonda*.xlsx'
```

This removes those paths from every commit on every ref in the clone.

### 5. Restore the synthetic demo seed at HEAD

```bash
mkdir -p src/data && cp /tmp/demo-seed.json src/data/seed.json
git add src/data/seed.json
git commit -m "chore(seed): restore synthetic demo seed after history purge"
```

### 6. Verify locally before pushing anything

```bash
# No history should reference the purged paths any more:
git log --all --oneline -- src/data/seed.json BGPS_Result_System.xlsx
git rev-list --objects --all | grep -E 'seed\.json|BGPS_Result|Result_Card_Bejkhonda' # expect only the new HEAD seed commit
# Synthetic seed sanity:
npm run verify   # typecheck + tests + build
```

Also grep a fresh clone's full history against the private PII denylist
(kept **outside** this repo) before pushing.

### 7. Push the rewrite — ONLY with explicit maintainer go-ahead

```bash
git push --force --all origin
git push --force --tags origin   # if tags exist at execution time
```

After pushing, contact GitHub_support to purge unreferenced objects/PR
refs server-side; force-push alone does not instantly erase cached views.

### 8. Invalidate old clones

- Announce: every existing clone must be deleted and re-cloned. Old clones
  still contain the data locally.
- Delete local worktrees seeded from the old history
  (e.g. the `olivine-contraption` worktree) after confirming their work is
  landed or safely copied out as patches (review patches for PII first).

### 9. Decide on guardian notification

Per school policy / applicable law, decide and **document the decision**
(who decided, when) — do not record any student details in that document.

### 10. Follow-ups (same week)

- [ ] Make the CI PII denylist mandatory for pushes to `main`
      (`.github/workflows/ci.yml` currently falls back to a no-denylist
      scan when the `PII_DENYLIST` secret is absent).
- [ ] Check the local `git remote -v` URL for an embedded credential —
      inspect privately, never paste into issues/logs; rotate it and
      switch to a credential helper if present.
- [ ] Root `*.xlsx` and `*.enc.json` are now gitignored (`.gitignore`,
      "Real school data" section). Never commit real spreadsheets or
      backups; keep fixtures synthetic and under `tests/`.
- [ ] Re-check `docs/qc/` screenshots and any other binary artifacts in
      history for rendered student data before considering this closed.
