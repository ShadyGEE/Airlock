# Rollout

## Launch Posture

- Private alpha
- Internal and design-partner usage
- Limited connectors
- Conservative default policies

## Suggested Sequence

1. Mocked connectors and local-only auth.
2. Gmail and Calendar pilot integrations.
3. Slack rollout for approved channels.
4. Allowlisted browser runner for demo domains.
5. Passkeys and production hardening.

## Operational Gates

- Enable OTLP export before external pilot so execution, approval, and connector spans are queryable.
- Run [ci.yml](D:\Airlock\.github\workflows\ci.yml) on every pull request and block merges on typecheck, test, or build failures.
- Use [bootstrap.ps1](D:\Airlock\scripts\bootstrap.ps1) or the equivalent manual steps for repeatable local bring-up.
- Keep provider credentials encrypted and rotate the `ENCRYPTION_MASTER_KEY` through your secret-management process rather than editing `.env` ad hoc.
