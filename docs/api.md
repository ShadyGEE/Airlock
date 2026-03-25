# API

Airlock uses REST for MVP. Contracts originate in `packages/contracts`.

## Plans

- `POST /api/v1/plans`
- `GET /api/v1/plans`
- `GET /api/v1/plans/:id`
- `POST /api/v1/plans/:id/validate`
- `POST /api/v1/plans/:id/simulate`
- `POST /api/v1/plans/:id/submit`
- `POST /api/v1/plans/:id/execute`

## Approvals

- `GET /api/v1/approvals`
- `GET /api/v1/approvals/:id`
- `POST /api/v1/approvals/:id/approve`
- `POST /api/v1/approvals/:id/reject`

## Error Envelope

```json
{
  "error": {
    "code": "APPROVAL_EXPIRED",
    "message": "Approval expired before execution",
    "details": {
      "planId": "plan_123"
    }
  }
}
```
