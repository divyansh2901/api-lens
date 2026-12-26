# API Lens

API Lens is a self-hosted API observability platform for Express.js applications. It collects request metadata through a lightweight SDK, processes telemetry asynchronously, stores it in PostgreSQL, and presents performance analytics in a web dashboard.

It helps answer:

- Which endpoints receive the most traffic?
- Which endpoints are slowest?
- What is the error rate?
- Which status codes are being returned?
- What should be investigated first?

API Lens collects metadata only. It does not collect request bodies, response bodies, headers, cookies, or query parameters.

## Features

- Email/password authentication and optional Google sign-in
- Projects with separate telemetry streams
- Project API-key generation, listing, and revocation
- Express.js middleware SDK
- Asynchronous ingestion through RabbitMQ
- Background worker persistence with Prisma and PostgreSQL
- Request volume, latency, status-code, endpoint, and recent-request analytics
- Optional Gemini-powered project insights and analytics questions
- Docker Compose setup for local development
- Dark, minimal dashboard UI

## Architecture

```text
Express application
        │
        ▼
API Lens SDK ── POST /ingest ──► Backend API
                                    │
                                    ▼
                                 RabbitMQ
                                    │
                                    ▼
                              Background worker
                                    │
                                    ▼
                                PostgreSQL
                                    │
                                    ▼
                              Analytics API
                                    │
                                    ▼
                              React dashboard
```

The SDK measures the time from middleware execution until the host API response finishes. It sends the event asynchronously, so telemetry delivery does not block the response returned to the user's application.

## Prerequisites

- Docker Desktop with the Linux engine enabled
- Git
- Node.js 20.6 or newer for local SDK development or a sample API
- npm

The normal application setup runs with Docker Compose, so Node.js is not required to start the dashboard, backend, PostgreSQL, or RabbitMQ containers.

## Quick start

Clone the repository:

```bash
git clone https://github.com/divyansh2901/api-lens.git
cd api-lens
```

Create the Docker environment file:

```powershell
Copy-Item docker.env.example .env
```

Open .env and replace the placeholder values for POSTGRES_PASSWORD, RABBITMQ_PASSWORD, and JWT_SECRET. Keep values free of spaces and quote characters.

Start the complete local stack:

```bash
docker compose up -d --build
```

Open the dashboard at [http://localhost:8080](http://localhost:8080).

| Service | URL |
| --- | --- |
| Dashboard | [http://localhost:8080](http://localhost:8080) |
| Backend health check | [http://localhost:8080/health](http://localhost:8080/health) |
| RabbitMQ management | [http://localhost:15672](http://localhost:15672) |

RabbitMQ uses RABBITMQ_USER and RABBITMQ_PASSWORD from .env.

View status and logs:

```bash
docker compose ps
docker compose logs -f backend worker
```

Stop the application and preserve PostgreSQL data:

```bash
docker compose down
```

To also delete database volumes and reset local data:

```bash
docker compose down -v
```

## First-use workflow

1. Open the dashboard and create an account, or use Google sign-in if configured.
2. Create a project.
3. Open the project's settings and generate an API key.
4. Copy the key immediately; generated keys are shown only once.
5. Install the SDK in an Express application.
6. Add the middleware before the application's routes.
7. Send requests to the Express application.
8. Select the project in the dashboard and refresh the analytics view.

Telemetry is accepted by the backend, queued in RabbitMQ, and written to PostgreSQL by the worker. Because this pipeline is asynchronous, a request can take a short moment to appear in the dashboard.

## Add API Lens to an Express application

The SDK is included in this repository. For local development, install it from the checkout:

```bash
npm install D:/MyProjects/api-lens/sdk express
```

On Windows PowerShell:

```powershell
npm install D:\\MyProjects\\api-lens\\sdk express
```

Build the SDK first when its source has changed:

```powershell
cd D:\\MyProjects\\api-lens\\sdk
npm install
npm run build
```

Add the middleware:

```js
import express from "express";
import { apiLens } from "api-lens-sdk";

const app = express();

app.use(
  apiLens({
    apiKey: process.env.API_LENS_API_KEY,
    ingestionUrl: process.env.API_LENS_INGESTION_URL || "http://localhost:8080/ingest",
  })
);

app.get("/users/:userId", (req, res) => {
  res.json({ userId: req.params.userId });
});

app.listen(3100, () => {
  console.log("Demo API listening on http://localhost:3100");
});
```

Configure the demo application before starting it:

```powershell
$env:API_LENS_API_KEY = "your-generated-project-key"
$env:API_LENS_INGESTION_URL = "http://localhost:8080/ingest"
node .\\server.mjs
```

The SDK package name is api-lens-sdk. The import must be:

```js
import { apiLens } from "api-lens-sdk";
```

For each completed response, the SDK sends an event like this:

```json
{
  "method": "GET",
  "route": "/users/:userId",
  "statusCode": 200,
  "latency": 12,
  "timestamp": "2026-11-13T10:00:00.000Z"
}
```

The SDK uses Express route templates where available. Unmatched requests are recorded as /unmatched. Delivery is best-effort and isolated from the host application. If ingestion is unavailable, the host API response is not failed by the SDK.

See [sdk/README.md](sdk/README.md) for the complete SDK reference.

## Configuration

### Docker Compose

The root .env file is used by Docker Compose. Start from [docker.env.example](docker.env.example).

| Variable | Purpose |
| --- | --- |
| APP_PORT | Dashboard and API port; defaults to 8080 |
| POSTGRES_PASSWORD | PostgreSQL password |
| RABBITMQ_USER | RabbitMQ username |
| RABBITMQ_PASSWORD | RabbitMQ password |
| JWT_SECRET | Secret used to sign dashboard JWTs |
| GEMINI_API_KEY | Optional Gemini API key |
| GEMINI_MODEL | Optional Gemini model name |
| GOOGLE_CLIENT_ID | Optional Google OAuth client ID |
| GOOGLE_CLIENT_SECRET | Optional Google OAuth client secret |
| GOOGLE_REDIRECT_URI | Google OAuth callback URL |

Gemini and Google OAuth are optional. Never commit .env files or API keys to Git.

### Backend outside Docker

To run the backend directly, create backend/.env from [backend/.env.example](backend/.env.example). Set DATABASE_URL to a reachable PostgreSQL instance and RABBITMQ_URL to a reachable RabbitMQ instance.

Start the API:

```bash
cd backend
npm install
npm run db:deploy
npm run dev
```

Start the worker in a second terminal:

```bash
cd backend
npm run worker:dev
```

Docker Compose is recommended for local use because it supplies PostgreSQL and RabbitMQ automatically.

## Gemini insights

Gemini is an optional backend integration. Set GEMINI_API_KEY in the environment used by the backend, then restart the backend:

```env
GEMINI_API_KEY=your-gemini-key
GEMINI_MODEL=gemini-3.8-flash
GEMINI_TIMEOUT_MS=20000
```

The backend sends Gemini aggregated analytics only. It does not send raw request records, request or response bodies, headers, API keys, or database tools. If Gemini is not configured, unavailable, rate-limited, or times out, regular analytics and stored telemetry remain available.

## Backend API overview

Dashboard authentication uses a JWT in the Authorization: Bearer token header. Project analytics verify project ownership.

| Area | Endpoints |
| --- | --- |
| Health | GET /health |
| Authentication | POST /api/auth/signup, POST /api/auth/login, GET /api/auth/google |
| Projects | GET/POST /api/projects, GET/DELETE /api/projects/:id |
| API keys | GET/POST /api/projects/:projectId/keys, DELETE /api/projects/:projectId/keys/:keyId |
| Ingestion | POST /ingest using a project API key |
| Analytics | /api/analytics/:projectId/overview, /traffic, /status-codes, /top-endpoints, /slowest-endpoints, /endpoint-errors, /recent-requests |
| AI | /api/analytics/:projectId/insights and POST /api/analytics/:projectId/ask |

See [backend/ANALYTICS_API.md](backend/ANALYTICS_API.md) and [backend/AI_API.md](backend/AI_API.md) for parameters and response formats.

## Repository structure

```text
api-lens/
├── backend/       Express API, Prisma schema, migrations, worker, and tests
├── frontend/      React dashboard source and Nginx configuration
├── sdk/           TypeScript Express middleware package
├── compose.yaml   Local application stack
├── docker.env.example
└── package.json   Frontend development scripts
```

## Development commands

Dashboard with Vite:

```bash
npm install
npm run dev
```

Backend build and tests:

```bash
cd backend
npm install
npm run build
npm test
```

SDK build and tests:

```bash
cd sdk
npm install
npm run build
npm test
```

## Troubleshooting

### Dashboard does not open

Check Docker Desktop and container status:

```bash
docker compose ps
docker compose logs --tail=100 backend frontend worker
```

### Requests do not appear

Check that the demo API uses an active key from the selected project and that API_LENS_INGESTION_URL is http://localhost:8080/ingest. Then inspect the worker:

```bash
docker compose logs -f worker backend
```

The selected dashboard time range also affects which records are visible.

### SDK import error

Use api-lens-sdk, not @api-lens-sdk or @api-lens/sdk. When using the local checkout, build sdk and install it into the demo application with npm install D:\\MyProjects\\api-lens\\sdk.

### AI section reports an error

Confirm GEMINI_API_KEY is set in the environment used by the backend container, then recreate the backend:

```bash
docker compose up -d --build backend worker
docker compose logs -f backend
```

Provider quota, temporary provider errors, invalid model configuration, and timeouts can affect AI requests without affecting stored telemetry or regular analytics.

## License

This project is provided for learning, portfolio, and demonstration purposes. Add a project-specific open-source license before distributing it publicly.
