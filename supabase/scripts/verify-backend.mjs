import { execFileSync } from "node:child_process";
import { readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { resolveDenoBin, runStep } from "./_utils.mjs";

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

function verifyPostgisAndHealthRpc() {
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

function main() {
  const args = new Set(process.argv.slice(2));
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

  runStep("Reset local Supabase database", "pnpm", ["exec", "supabase", "db", "reset"]);
  verifyPostgisAndHealthRpc();
  runStep("Regenerate TypeScript database types", "pnpm", ["db:types"]);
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
  runStep("Run local Edge Function integration tests", "node", [
    "supabase/scripts/run-integration-tests.mjs",
  ]);

  console.log("\nAll Phase 1 backend verification checks passed.");
}

main();
