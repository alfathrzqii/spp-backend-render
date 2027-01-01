import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const distEntry = path.resolve(import.meta.dirname, "../dist/main/server.js");
if (!fs.existsSync(distEntry)) {
  console.error(`FATAL: Compiled server entrypoint not found at ${distEntry}. Run "npm run build" first.`);
  process.exit(1);
}

const databaseUrl = process.env["DATABASE_URL"]?.trim();
if (!databaseUrl) {
  console.error("FATAL: DATABASE_URL must be set to a local PostgreSQL instance before running dist smoke test.");
  process.exit(1);
}

const parsedDb = new URL(databaseUrl);
const allowedHosts = new Set(["localhost", "127.0.0.1", "postgres"]);
if (!allowedHosts.has(parsedDb.hostname)) {
  console.error(
    `FATAL: Refusing to run dist smoke test against non-local host "${parsedDb.hostname}". Only localhost/127.0.0.1/postgres is allowed.`
  );
  process.exit(1);
}

const port = process.env["SMOKE_PORT"] || "3999";
const baseUrl = `http://127.0.0.1:${port}`;
let stdoutBuffer = "";
let stderrBuffer = "";

const child = spawn(process.execPath, [distEntry], {
  env: {
    ...process.env,
    NODE_ENV: "production",
    PORT: port,
    DATABASE_URL: databaseUrl,
    JWT_SECRET:
      process.env["JWT_SECRET"] ||
      "smoke-test-only-jwt-secret-key-at-least-32-chars-long",
    CLIENT_ORIGIN: "http://localhost:3001",
    ONLINE_PAYMENT_ENABLED: "false",
  },
  stdio: ["ignore", "pipe", "pipe"],
});

child.stdout.on("data", (chunk) => {
  stdoutBuffer += chunk.toString();
});
child.stderr.on("data", (chunk) => {
  stderrBuffer += chunk.toString();
});

let childExited = false;
let childExitCode = null;
child.on("exit", (code) => {
  childExited = true;
  childExitCode = code;
});

async function waitForHealth(timeoutMs = 15000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (childExited) {
      throw new Error(
        `Compiled server exited prematurely (code=${childExitCode}).\nSTDOUT:\n${stdoutBuffer}\nSTDERR:\n${stderrBuffer}`
      );
    }

    try {
      const res = await fetch(`${baseUrl}/health`);
      if (res.ok) {
        const body = await res.json();
        if (body?.status === "ok" && body?.checks?.database === "up") {
          return body;
        }
        throw new Error(`Unexpected /health payload: ${JSON.stringify(body)}`);
      }
    } catch {
      // Server still booting; retry shortly
    }

    await new Promise((resolve) => setTimeout(resolve, 250));
  }

  throw new Error(
    `Timed out waiting for ${baseUrl}/health after ${timeoutMs}ms.\nSTDOUT:\n${stdoutBuffer}\nSTDERR:\n${stderrBuffer}`
  );
}

try {
  const health = await waitForHealth();
  console.log("PASS /health:", JSON.stringify(health));

  const apiHealthRes = await fetch(`${baseUrl}/api/health`);
  if (apiHealthRes.status !== 200) {
    throw new Error(`Expected /api/health 200, received ${apiHealthRes.status}`);
  }
  console.log("PASS /api/health: 200");

  const unauthMeRes = await fetch(`${baseUrl}/api/auth/me`);
  if (unauthMeRes.status !== 401) {
    throw new Error(`Expected /api/auth/me without cookie to return 401, received ${unauthMeRes.status}`);
  }
  console.log("PASS /api/auth/me (unauthenticated): 401");

  const shutdownPromise = new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      reject(new Error("Timed out waiting for graceful SIGTERM shutdown"));
    }, 5000);

    child.once("exit", (code) => {
      clearTimeout(timer);
      if (code === 0) {
        resolve();
      } else {
        reject(new Error(`Expected clean exit code 0 on SIGTERM, received ${code}`));
      }
    });
  });

  child.kill("SIGTERM");
  await shutdownPromise;
  console.log("PASS graceful SIGTERM shutdown: exit 0");
} catch (err) {
  if (!childExited) {
    child.kill("SIGKILL");
  }
  console.error("DIST SMOKE TEST FAILED:", err instanceof Error ? err.message : err);
  process.exit(1);
}
