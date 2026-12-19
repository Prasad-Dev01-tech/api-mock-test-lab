# API Mock & Test Lab

A lightweight mock API workspace for building a frontend before the real backend is ready. Create mock endpoints with JSON responses, then send requests to inspect the status and body. The local version uses Node.js built-ins; the hosted demo uses a Cloudflare Worker and KV.

## Run it locally

1. Open this folder in VS Code.
2. In **Terminal → New Terminal**, run `npm.cmd run dev`.
3. Open <http://localhost:3001>.

The starter includes `GET /mock/products` and `POST /mock/orders`. Local endpoints are saved in `data/mocks.json` and remain available after restarting the app.

## Hosted demo

Open the live demo: <https://prasad-api-mock-test-lab.contact-management-system.workers.dev>.

The hosted Worker gives each browser a random workspace ID stored in local storage. It starts with two sample endpoints. Each workspace can define up to 20 endpoints; the ID is part of each URL. Anyone with an endpoint URL can call that endpoint, so use sample data only. Mock responses include CORS headers.

![API Mock & Test Lab demo](screenshots/api-mock-test-lab-demo.png)

The Worker uses a Cloudflare KV namespace configured in `wrangler.jsonc`. To deploy an update after signing into Cloudflare with Wrangler:

```powershell
npm.cmd run deploy
```

For GitHub automatic deployments, add the repository secrets `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`. The workflow only deploys on pushes to `main` that change the Worker, public app, or deployment config.

Cloudflare's free plan has request and KV quotas. This hosted demo is for learning and public samples, not private or production data.

## API

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/api/mocks` | List configured mocks |
| POST | `/api/mocks` | Create a mock endpoint |
| DELETE | `/api/mocks/:id` | Remove a mock endpoint |
| Any configured method | `/mock/...` | Return the saved status and JSON response |

Hosted URLs include a workspace prefix, for example `/w/<workspace-id>/mock/products`.

Create request example:

```json
{
  "method": "GET",
  "path": "/mock/greeting",
  "status": 200,
  "body": { "message": "Hello" }
}
```

Run API checks with `npm.cmd test`. The Worker test uses an in-memory KV substitute, so it runs without a Cloudflare login.

## How to explain it

“I built a small mock API tool with a local Node.js server and a hosted Cloudflare Worker. It validates mock definitions, persists them locally or in KV, and returns configurable HTTP status codes and JSON responses. Each hosted demo workspace is isolated by a random ID.”
