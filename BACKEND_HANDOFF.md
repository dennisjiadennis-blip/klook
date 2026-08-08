# Backend handoff

> 2026-08-08 前端升级后的权威接口清单与实施说明见
> [`docs/BACKEND_INTEGRATION_GUIDE.md`](./docs/BACKEND_INTEGRATION_GUIDE.md)。
> 当前产品已移除 Take Control / Return to Supplier，统一使用 Claim、Assign、Cancel Assign 和 Supervise。

The full Chinese backend implementation checklist is maintained in the project
handoff package. The concise production-critical scope is recorded below so the
GitHub repository remains self-contained.

Key warning: the current supplier invitation endpoints are prototype scaffolding only. Production must require a verified email OTP before account binding and must replace simulated identity headers and JSON persistence.

Customer-to-supplier assignment is also backend scope. The current Assign button and `assignedSupplierId` behavior are UI/prototype scaffolding only; production must persist, authorize, audit, and push assignments to the supplier platform.

## Production-critical scope

- Replace local JSON persistence with PostgreSQL and transactional repositories.
- Implement authenticated Klook, supplier-company, and supplier-staff identities.
- Enforce supplier isolation on every list, detail, message, attachment, search,
  and WebSocket operation.
- Implement email invitation links plus expiring, rate-limited, hashed OTP codes.
- Persist and audit assign, cancel, reassign, claim, release, take-control, and
  return-to-supplier operations.
- Push assignment changes to the supplier workspace using shared case, customer,
  supplier, conversation, and message identifiers.
- Remove supplier HTTP and WebSocket access immediately while Klook has taken
  control of a case.
- Keep Public and Private messages isolated server-side; tourists must never
  receive Private content.
- Implement the 24-hour unassigned-customer transfer job and Localez Public Pool.
- Replace prototype summary extraction with a grounded AI service that uses only
  eligible Public customer messages and records revisions and model provenance.
