import { execFileSync } from "node:child_process";
import { readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import {
  collectEdgeFunctionNames,
  getFunctionsVerifyJwtMap,
  isHostedSupabaseMode,
  loadSupabaseEnvFiles,
  resolveDenoBin,
  runStep,
} from "./_utils.mjs";

function collectEdgeFunctionTsFiles() {
  const functionsDir = join(process.cwd(), "supabase", "functions");
  const files = [];

  for (const entry of readdirSync(functionsDir)) {
    const fullPath = join(functionsDir, entry);
    if (!statSync(fullPath).isDirectory()) {
      continue;
    }
    if (entry === "_shared") {
      for (const file of readdirSync(fullPath)) {
        if (file.endsWith(".ts")) {
          files.push(join("supabase", "functions", "_shared", file));
        }
      }
    } else {
      const indexFile = join(fullPath, "index.ts");
      try {
        if (statSync(indexFile).isFile()) {
          files.push(join("supabase", "functions", entry, "index.ts"));
        }
      } catch {
        // Ignore directories without index.ts
      }
    }
  }

  return files.sort();
}

function verifyLocalPostgisAndHealthRpc() {
  console.log("\n==> Verifying PostGIS extension and backend_health_check() RBAC");
  const dbContainer = execFileSync(
    "docker",
    ["ps", "--filter", "name=supabase_db_", "--format", "{{.Names}}"],
    { encoding: "utf8" },
  )
    .trim()
    .split(/\r?\n/)[0]
    ?.trim();

  if (!dbContainer) {
    throw new Error("Could not find running local Supabase Postgres container.");
  }

  const sql = `
    DO $$
    DECLARE
      v_postgis text;
      v_anon boolean;
      v_auth boolean;
      v_service boolean;
    BEGIN
      v_postgis := extensions.postgis_lib_version();
      IF v_postgis IS NULL OR length(v_postgis) = 0 THEN
        RAISE EXCEPTION 'PostGIS version missing';
      END IF;

      v_anon := has_function_privilege('anon', 'public.backend_health_check()', 'EXECUTE');
      v_auth := has_function_privilege('authenticated', 'public.backend_health_check()', 'EXECUTE');
      v_service := has_function_privilege('service_role', 'public.backend_health_check()', 'EXECUTE');

      IF v_anon OR v_auth OR NOT v_service THEN
        RAISE EXCEPTION 'Invalid privileges on backend_health_check(): anon=%, auth=%, service=%', v_anon, v_auth, v_service;
      END IF;

      RAISE NOTICE 'PostGIS % verified; backend_health_check() RBAC verified', v_postgis;
    END $$;
  `;

  runStep("PostgreSQL PostGIS & RBAC assertions", "docker", [
    "exec",
    dbContainer,
    "psql",
    "-v",
    "ON_ERROR_STOP=1",
    "-U",
    "postgres",
    "-d",
    "postgres",
    "-c",
    sql,
  ]);
}

async function verifyHostedHealthAndRbac() {
  console.log("\n==> Verifying hosted PostGIS health & backend_health_check() RBAC");
  const apiUrl = process.env.SUPABASE_URL?.trim();
  const anonKey = process.env.SUPABASE_ANON_KEY?.trim();

  if (!apiUrl || !anonKey) {
    throw new Error("Missing SUPABASE_URL or SUPABASE_ANON_KEY in supabase/.env.");
  }

  const healthRes = await fetch(`${apiUrl}/functions/v1/health`, {
    method: "GET",
    headers: { Apikey: anonKey },
  });
  const healthJson = await healthRes.json();
  if (
    healthRes.status !== 200 ||
    healthJson?.ok !== true ||
    !healthJson?.data?.database?.postgis_version
  ) {
    throw new Error(
      `Hosted health check failed (${healthRes.status}): ${JSON.stringify(healthJson)}`,
    );
  }

  const rpcRes = await fetch(`${apiUrl}/rest/v1/rpc/backend_health_check`, {
    method: "POST",
    headers: {
      Apikey: anonKey,
      Authorization: `Bearer ${anonKey}`,
      "Content-Type": "application/json",
    },
    body: "{}",
  });
  await rpcRes.body?.cancel();
  if (![401, 403].includes(rpcRes.status)) {
    throw new Error("SECURITY FAILURE: backend_health_check() must be denied for anon.");
  }

  console.log(
    `Hosted PostGIS ${healthJson.data.database.postgis_version} verified; backend_health_check() RBAC verified.`,
  );
}

function deployHostedEdgeFunctions() {
  const verifyJwtMap = getFunctionsVerifyJwtMap();
  const fnNames = collectEdgeFunctionNames();

  for (const fnName of fnNames) {
    const deployArgs = [
      "exec",
      "supabase",
      "functions",
      "deploy",
      fnName,
      "--use-api",
      "--import-map",
      "supabase/functions/deno.json",
      "--yes",
    ];
    if (verifyJwtMap.get(fnName) === false) {
      deployArgs.push("--no-verify-jwt");
    }
    runStep(`Deploy Edge Function: ${fnName}`, "pnpm", deployArgs);
  }
}

async function main() {
  const argv = process.argv.slice(2);
  const args = new Set(argv);
  const denoBin = resolveDenoBin();

  if (args.has("--typecheck-only")) {
    runStep("Typecheck @workspace/shared", "pnpm", [
      "--filter",
      "@workspace/shared",
      "typecheck",
    ]);
    const edgeFiles = collectEdgeFunctionTsFiles();
    runStep("Deno typecheck Edge Functions", denoBin, [
      "check",
      "--config",
      "supabase/functions/deno.json",
      ...edgeFiles,
    ]);
    return;
  }

  if (args.has("--unit-only")) {
    runStep("Run @workspace/shared unit & parity tests", "pnpm", [
      "--filter",
      "@workspace/shared",
      "test",
    ]);
    runStep("Run Deno unit tests", denoBin, [
      "test",
      "--allow-env",
      "--allow-net",
      "--config",
      "supabase/functions/deno.json",
      "supabase/tests/unit/",
    ]);
    return;
  }

  const hosted = isHostedSupabaseMode(argv);
  if ((args.has("--https") || args.has("--already-deployed")) && !hosted) throw Error("Hosted verification requires a linked project");
  if (hosted) {
    loadSupabaseEnvFiles();
    if (args.has("--already-deployed")) {
      runStep("Confirm deployed migration history", "node", [
        "--use-env-proxy", "supabase/scripts/https-migrations.mjs", "--check",
      ]);
    } else if (args.has("--https")) {
      runStep("Apply migrations over HTTPS without reseeding", "node", ["--use-env-proxy", "supabase/scripts/https-migrations.mjs", "--apply"]);
    } else {
      runStep("Push pending migrations & seed to hosted Supabase", "pnpm", [
        "exec",
        "supabase",
        "db",
        "push",
        "--remote",
        "--include-seed",
        "--yes",
      ]);
    }
    if (!args.has("--already-deployed")) deployHostedEdgeFunctions();
    await verifyHostedHealthAndRbac();
  } else {
    runStep("Reset local Supabase database", "pnpm", ["exec", "supabase", "db", "reset"]);
    verifyLocalPostgisAndHealthRpc();
  }

  runStep("Regenerate TypeScript database types", "node", [
    "supabase/scripts/gen-db-types.mjs",
    ...(hosted ? [] : ["--local"]),
  ]);
  runStep("Lint @workspace/shared", "pnpm", ["--filter", "@workspace/shared", "lint"]);
  runStep("Typecheck @workspace/shared", "pnpm", [
    "--filter",
    "@workspace/shared",
    "typecheck",
  ]);

  const edgeFiles = collectEdgeFunctionTsFiles();
  runStep("Deno typecheck Edge Functions", denoBin, [
    "check",
    "--config",
    "supabase/functions/deno.json",
    ...edgeFiles,
  ]);

  runStep("Run @workspace/shared unit & parity tests", "pnpm", [
    "--filter",
    "@workspace/shared",
    "test",
  ]);
  runStep("Run Deno unit tests", denoBin, [
    "test",
    "--allow-env",
    "--allow-net",
    "--config",
    "supabase/functions/deno.json",
    "supabase/tests/unit/",
  ]);
  runStep("Run Edge Function & DB integration tests", "node", [
    "supabase/scripts/run-integration-tests.mjs",
    ...(hosted ? [] : ["--local"]),
  ]);

  console.log(
    `\nAll backend verification checks passed (${hosted ? "hosted" : "local"} mode).`,
  );
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
});
