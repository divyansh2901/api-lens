import assert from "node:assert/strict";
import { after, before, test } from "node:test";

process.env.DATABASE_URL ??= "postgresql://test:test@127.0.0.1:5432/api_lens_test";
process.env.JWT_SECRET ??= "test-secret-that-is-long-enough-123456";
process.env.RABBITMQ_URL ??= "amqp://guest:guest@127.0.0.1:5672";
process.env.LOG_LEVEL = "silent";
process.env.CORS_ORIGINS = "https://dashboard.example";
process.env.AUTH_RATE_LIMIT_MAX = "2";
process.env.API_RATE_LIMIT_MAX = "50";
process.env.INGEST_RATE_LIMIT_MAX = "2";

const [{ default: app }, { signupSchema, loginSchema }] = await Promise.all([
  import("../src/app.js"), import("../src/validators/auth.validators.js"),
]);

let server: ReturnType<typeof app.listen>;
let baseUrl = "";
before(async () => {
  server = app.listen(0, "127.0.0.1");
  await new Promise<void>((resolve, reject) => { server.once("listening", resolve); server.once("error", reject); });
  const address = server.address(); assert.ok(address && typeof address !== "string"); baseUrl = `http://127.0.0.1:${address.port}`;
});
after(async () => { if (server) await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve())); });

test("API adds security headers, omits the Express fingerprint, and returns request IDs", async () => {
  const response = await fetch(`${baseUrl}/health`);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("x-content-type-options"), "nosniff");
  assert.equal(response.headers.get("x-frame-options"), "SAMEORIGIN");
  assert.equal(response.headers.get("x-powered-by"), null);
  assert.match(response.headers.get("x-request-id") ?? "", /^[0-9a-f-]{36}$/i);
});

test("CORS allows only configured dashboard origins", async () => {
  const allowed = await fetch(`${baseUrl}/health`, { headers: { Origin: "https://dashboard.example" } });
  assert.equal(allowed.headers.get("access-control-allow-origin"), "https://dashboard.example");
  assert.equal(allowed.headers.get("access-control-allow-credentials"), null);

  const denied = await fetch(`${baseUrl}/health`, { headers: { Origin: "https://untrusted.example" } });
  assert.equal(denied.status, 200);
  assert.equal(denied.headers.get("access-control-allow-origin"), null);
});

test("signup and login share a brute-force limit and return the standard error envelope", async () => {
  const sendInvalidAuth = (path: string) => fetch(`${baseUrl}/api/auth/${path}`, {
    method: "POST", headers: { "content-type": "application/json" }, body: "{}",
  });
  assert.equal((await sendInvalidAuth("signup")).status, 400);
  assert.equal((await sendInvalidAuth("login")).status, 400);
  const limited = await sendInvalidAuth("login");
  assert.equal(limited.status, 429);
  assert.equal((await limited.json()).error.code, "AUTH_RATE_LIMITED");
  assert.ok(limited.headers.has("ratelimit"));
});

test("telemetry ingestion has a separate per-source request limit", async () => {
  const sendUnauthorizedIngest = () => fetch(`${baseUrl}/ingest`, {
    method: "POST", headers: { "content-type": "application/json" }, body: "{}",
  });
  assert.equal((await sendUnauthorizedIngest()).status, 401);
  assert.equal((await sendUnauthorizedIngest()).status, 401);
  const limited = await sendUnauthorizedIngest();
  assert.equal(limited.status, 429);
  assert.equal((await limited.json()).error.code, "INGEST_RATE_LIMITED");
});

test("auth input trimming works and bcrypt password inputs stay within 72 UTF-8 bytes", () => {
  assert.equal(signupSchema.parse({ email: " user@example.com ", password: "a-secure-password" }).email, "user@example.com");
  assert.equal(loginSchema.parse({ email: " user@example.com ", password: "valid-password" }).email, "user@example.com");
  assert.equal(signupSchema.safeParse({ email: "user@example.com", password: "é".repeat(37) }).success, false);
  assert.equal(loginSchema.safeParse({ email: "user@example.com", password: "é".repeat(37) }).success, false);
});

test("malformed JSON receives a safe 400 response", async () => {
  const response = await fetch(`${baseUrl}/api/auth/signup`, {
    method: "POST", headers: { "content-type": "application/json" }, body: "{invalid",
  });
  assert.equal(response.status, 400);
  assert.equal((await response.json()).error.code, "INVALID_JSON");
});
