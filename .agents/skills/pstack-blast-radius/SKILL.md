---
name: pstack-blast-radius
description: Analyze what a change could break beyond the immediate diff and prove safety by running real code. Adapted from cursor/plugins/pstack (MIT License, Copyright 2026 Lauren Tan).
---

# Pstack Blast Radius (Antigravity Adaptation)

Listing callers via grep is not sufficient. Find what breaks beyond grep: wire formats, database constraints, concurrent workers, migrations, feature flags, i18n, and downstream consumers.

## Evidence Ladder

Push every safety claim as far down this ladder as practical and report where it stopped:

1. Assertion only (insufficient).
2. Cited `file:line` or dependency source.
3. Step-by-step trace showing failure cannot occur.
4. Executed test or script calling the real code that fails loudly if wrong.
5. Reproduced in the running application.

## Procedure

1. Read the full diff and identify non-obvious behavioral changes.
2. Identify the single core invariant the change's safety depends on.
3. Inspect beyond grep: DB constraints, JSON contracts, webhook payloads, clock/timezone boundaries, and concurrency races.
4. Run a real test or script to prove the core invariant.
5. Report: **What it does**, **Core safety invariant + proof level**, **Confirmed risks**, and **Checked & cleared**.
