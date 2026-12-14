import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  getSupabaseStatus,
  isHostedSupabaseMode,
  killProcessTree,
  loadSupabaseEnvFiles,
  resolveDenoBin,
  runStep,
  spawnBackground,
} from "./_utils.mjs";

const TEMP_DIR = join(process.cwd(), "supabase", ".temp");
const TEMP_ENV_FILE = join(TEMP_DIR, "integration.functions.env");

function stopEdgeRuntimeContainers() {
  try {
    const names = execFileSync(
      "docker",
      ["ps", "-q", "--filter", "name=supabase_edge_runtime_"],
      { encoding: "utf8" },
    )
      .trim()
      .split(/\r?\n/)
      .filter(Boolean);

    if (names.length > 0) {
      execFileSync("docker", ["rm", "-f", ...names], { stdio: "ignore" });
    }
  } catch {
    // Ignore cleanup errors when container is already stopped or Docker is unused
  }
}

async function waitForHealthEndpoint(
  functionsUrl,
  anonKey,
  hasServedBanner,
  timeoutMs = 30000,
) {
  const deadline = Date.now() + timeoutMs;
  const target = `${functionsUrl}/health`;

  while (Date.now() < deadline) {
    if (hasServedBanner()) {
      try {
        const res = await fetch(target, {
          method: "GET",
          headers: { Apikey: anonKey },
        });
        if (res.status === 200) {
          await res.body?.cancel();
          return;
        }
        await res.body?.cancel();
      } catch {
        // Edge runtime still warming up
      }
    }
    await new Promise((r) => setTimeout(r, 400));
  }

  throw new Error(`Timed out waiting for ${target} to become ready.`);
}

async function runHostedIntegrationTests() {
  loadSupabaseEnvFiles();
  const apiUrl = process.env.SUPABASE_URL?.trim();
  const functionsUrl =
    process.env.SUPABASE_FUNCTIONS_URL?.trim() || `${apiUrl}/functions/v1`;
  const anonKey = process.env.SUPABASE_ANON_KEY?.trim();
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();

  if (!apiUrl || !anonKey || !serviceRoleKey) {
    throw new Error(
      "Hosted integration tests require SUPABASE_URL, SUPABASE_ANON_KEY, and SUPABASE_SERVICE_ROLE_KEY in supabase/.env.",
    );
  }

  const denoBin = resolveDenoBin();
  runStep(
    "Deno integration tests against hosted Supabase (supabase/tests/integration/)",
    denoBin,
    [
      "test",
      "--allow-env",
      "--allow-net",
      "--allow-run",
      "--config",
      "supabase/functions/deno.json",
      "supabase/tests/integration/",
    ],
    {
      env: {
        ...process.env,
        SUPABASE_URL: apiUrl,
        SUPABASE_FUNCTIONS_URL: functionsUrl,
        SUPABASE_ANON_KEY: anonKey,
        SUPABASE_SERVICE_ROLE_KEY: serviceRoleKey,
      },
    },
  );
}

async function runLocalIntegrationTests() {
  stopEdgeRuntimeContainers();

  const status = getSupabaseStatus();
  const apiUrl = status.API_URL;
  const functionsUrl = status.FUNCTIONS_URL || `${apiUrl}/functions/v1`;
  const anonKey = status.ANON_KEY;
  const serviceRoleKey = status.SERVICE_ROLE_KEY;

  if (!apiUrl || !anonKey || !serviceRoleKey) {
    throw new Error(
      "Local Supabase is not running or missing API_URL / ANON_KEY / SERVICE_ROLE_KEY.",
    );
  }

  mkdirSync(TEMP_DIR, { recursive: true });
  writeFileSync(
    TEMP_ENV_FILE,
    [
      "APP_ENV=local",
      "ALLOWED_ORIGINS=http://localhost:3000,http://127.0.0.1:3000",
      "TURNSTILE_BYPASS=true",
      "RAZORPAY_MOCK_MODE=true",
      "RAZORPAY_KEY_ID=rzp_test_local",
      "RAZORPAY_KEY_SECRET=local_test_secret",
      "RAZORPAY_WEBHOOK_SECRET=local_test_webhook_secret",
      "FCM_MOCK_MODE=true",
      "SMS_MOCK_MODE=true",
    ].join("\n") + "\n",
    "utf8",
  );

  const serveChild = spawnBackground("pnpm", [
    "exec",
    "supabase",
    "functions",
    "serve",
    "--no-verify-jwt",
    "--env-file",
    TEMP_ENV_FILE,
  ]);

  let serveLogs = "";
  let servedReady = false;
  const onOutput = (chunk) => {
    const text = chunk.toString();
    serveLogs += text;
    if (serveLogs.includes("Serving functions on")) {
      servedReady = true;
    }
  };
  serveChild.stdout?.on("data", onOutput);
  serveChild.stderr?.on("data", onOutput);

  try {
    console.log("Waiting for local Edge Functions runtime...");
    await waitForHealthEndpoint(functionsUrl, anonKey, () => servedReady);
    console.log("Edge Functions runtime ready.");

    const denoBin = resolveDenoBin();
    runStep(
      "Deno integration tests (supabase/tests/integration/)",
      denoBin,
      [
        "test",
        "--allow-env",
        "--allow-net",
        "--allow-run",
        "--config",
        "supabase/functions/deno.json",
        "supabase/tests/integration/",
      ],
      {
        env: {
          ...process.env,
          APP_ENV: "local",
          RAZORPAY_MOCK_MODE: "true",
          RAZORPAY_WEBHOOK_SECRET: "local_test_webhook_secret",
          FCM_MOCK_MODE: "true",
          SMS_MOCK_MODE: "true",
          SUPABASE_URL: apiUrl,
          SUPABASE_FUNCTIONS_URL: functionsUrl,
          SUPABASE_ANON_KEY: anonKey,
          SUPABASE_SERVICE_ROLE_KEY: serviceRoleKey,
        },
      },
    );
  } catch (err) {
    if (serveLogs) {
      console.error("\n--- supabase functions serve logs ---\n" + serveLogs);
    }
    throw err;
  } finally {
    killProcessTree(serveChild);
    stopEdgeRuntimeContainers();
    if (existsSync(TEMP_ENV_FILE)) {
      rmSync(TEMP_ENV_FILE, { force: true });
    }
  }
}

async function main() {
  if (isHostedSupabaseMode()) {
    await runHostedIntegrationTests();
  } else {
    await runLocalIntegrationTests();
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
});
