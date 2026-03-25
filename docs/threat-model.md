# Threat Model

## Primary Threats

- Free-form LLM output reaching provider SDKs directly.
- Approval bypass by plan mutation after review.
- Cross-org data access through missing org scoping.
- OAuth token exposure in logs, database, or artifacts.
- Unsafe browser automation against arbitrary domains.
- Tampering with audit history after execution.

## Controls

- Zod validation at every trust boundary.
- Deterministic canonical hashing for plan binding.
- OPA-backed policy decisions with explicit allow, approval, or block outcomes.
- Envelope encryption for provider credentials.
- Append-only audit events with chained hashes.
- Browser allowlists, isolation, and no arbitrary JS execution.
