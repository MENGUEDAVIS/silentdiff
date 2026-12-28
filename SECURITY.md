# Security Policy

## Reporting a Vulnerability

Please do **not** open a public GitHub issue for security vulnerabilities.

Report security issues privately to the maintainer (Jerry Davis NDJANA MENGUE) with:
- A clear description of the vulnerability and affected route/module.
- The expected behavior, observed behavior and affected version, using synthetic examples only.
- Potential impact assessment.

Do not include credentials, real account details, private documents or raw request logs. Please allow the maintainer to assess the report privately before discussing it publicly.

## Evidence and scope

The [security register](docs/security/README.md) distinguishes safeguards exercised locally from deployment settings that require an authorized operator. It covers ownership, sessions, outbound requests, webhook processing, evidence verification, shared caches and recovery. Each test establishes a specific behavior for the revision and environment recorded in the [baseline](docs/security/security-baseline.md).
