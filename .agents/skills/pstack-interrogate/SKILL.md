---
name: pstack-interrogate
description: Adversarial review where every finding must be proven by an executed test, repro script, or command output. Adapted from cursor/plugins/pstack (MIT License, Copyright 2026 Lauren Tan).
---

# Pstack Interrogate (Antigravity Adaptation)

Try to break the change or design. Only findings proven by an executed command or test survive.

## Procedure

1. Restate the change's intent in your own words.
2. When possible, invoke an independent subagent context to attack the diff or design. If running solo, label the review explicitly as self-interrogation (not independent review).
3. Attempt to trigger real failures: concurrency races, invalid inputs, boundary conditions, tampered fixtures, SSRF vectors, forged webhooks, or quota bypasses.
4. For each finding, record:
   - Title and severity
   - Exact command executed
   - Actual output vs expected intent
   - Root cause
5. Drop any speculative finding that could not be demonstrated. "No verified findings" is a valid result.
