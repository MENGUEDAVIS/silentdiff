## What changes for the user?

Describe the affected flow, the control it relies on and the reason for the change. Keep confidential findings in the private reporting channel.

## Evidence

List commands, results, skipped checks and the environment used. Include mobile, latency and provider cost effects where relevant.

- [ ] Server-side authorization and owner isolation exercised with synthetic accounts
- [ ] Inputs bounded, responses minimized and private data excluded from shared caches and logs
- [ ] External calls, model outputs, source versions, quotas and retry behavior checked where applicable
- [ ] Dependencies, build context, workflow permissions and deployment triggers reviewed
- [ ] Migration, rollback, remaining limits and reviewer documented

Mark irrelevant checks as N/A with a short reason. Never attach tokens, private prompts, exported profiles or raw production traces.
