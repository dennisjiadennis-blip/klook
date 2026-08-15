# Klook Custom Tour Collaboration Workspace — Runnable MVP Source

This is a runnable full-stack MVP intended to reduce engineering setup work.

## Included

- React + TypeScript frontend
- Express + TypeScript backend
- Socket.IO real-time updates
- Shared TypeScript domain models
- Three-column workspace
- Customer List
- AI Real-time Summary
- Customer Chat / Internal Chat
- Supplier Hub
- Assign / Supervise
- Take Control / Return to Supplier
- English / Traditional Chinese switch
- Local prototype persistence and API

## Not production-ready yet

The MVP still requires:

- real authentication
- PostgreSQL persistence
- production IM integrations
- real AI summary service
- attachment storage
- audit database
- automated tests
- deployment configuration

## Run locally

Requirements:

- Node.js 20+
- npm 10+

```bash
npm install
npm run dev
```

Open:

- Frontend: http://localhost:5173
- API: http://localhost:4000/api/health

## Build

```bash
npm run build
```

## Engineering starting point

The app intentionally uses local prototype data so the engineer can immediately
see the workflow. Replace the JSON persistence in `apps/api/src/index.ts` with
repositories backed by PostgreSQL. See `BACKEND_HANDOFF.md` and
`docs/NEXT_ENGINEERING_TASKS.md` before production integration.

API handoff:

- `docs/KLOOK_CUSTOM_TOUR_WORKSPACE_PRODUCT_SPEC.md` — current end-to-end product rules, interaction specification, security boundaries and acceptance checklist
- `docs/API_CONTRACT.md` — Chinese interface, permission and event checklist
- `docs/openapi.yaml` — machine-readable OpenAPI/Swagger contract

## Product rules

- Klook is the first owner of the customer relationship.
- AI assists; AI is not the first front desk.
- Internal Chat is never customer-visible.
- AI Summary is Klook-only and must use Customer Chat only.
- Supplier access is limited to assigned cases.
