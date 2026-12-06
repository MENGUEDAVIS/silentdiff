---
name: pstack-architect
description: Sketch types, state ownership, and module boundaries before writing non-trivial code. Adapted from cursor/plugins/pstack (MIT License, Copyright 2026 Lauren Tan).
---

# Pstack Architect (Antigravity Adaptation)

Before writing code for any non-trivial feature or refactor:

1. Trace every system, database table, queue, and contract the change touches.
2. Sketch **two distinct designs** (types, function signatures, module boundaries, state ownership).
3. Select the design where:
   - Each piece of state has exactly one owner.
   - Each shared task has exactly one canonical implementation.
   - Callers need to know the least about internal details.
4. Document the chosen shape and rejected alternative concisely before implementation.
5. If workarounds repeat during implementation, stop and redesign instead of patching symptoms.
