# Contributing to SilentDiff

Thank you for contributing to SilentDiff.

## Development Setup

1. Install Node.js 20+ and `pnpm`.
2. Copy `.env.example` to `.env` (keep `SILENTDIFF_DEMO_MODE=true` for offline development).
3. Run `pnpm install`.
4. Verify all checks pass before opening a pull request:

```bash
pnpm lint
pnpm typecheck
pnpm test
pnpm build
```

## Engineering Standards

Read [AGENTS.md](./AGENTS.md) before making changes:
- Strict TypeScript (`strict: true`, `noUncheckedIndexedAccess: true`), zero `any` or `as never`.
- Never read `process.env` outside `src/config/`.
- Write behavioral tests rather than source-text assertions.
- Keep English and French translations synchronized in `src/i18n/messages.ts` with proper French accents and no em-dashes in authored copy.
- Use Conventional Commits (`feat:`, `fix:`, `docs:`, `test:`, `security:`, `refactor:`, `chore:`).
