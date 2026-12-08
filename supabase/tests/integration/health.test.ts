import {
  assertEquals,
  assertExists,
  assertNotEquals,
} from "jsr:@std/assert@1";
import { z } from "zod";

const healthResponseDataSchema = z.object({
  status: z.literal("healthy"),
  service: z.literal("dhairyafoundation-backend"),
  environment: z.enum(["local", "staging", "production"]),
  database: z.object({
    connected: z.literal(true),
    postgis_version: z.string().min(1),
    server_time_utc: z.string().min(1),
  }),
});

interface SupabaseConnectionInfo {
  apiUrl: string;
  functionsUrl: string;
  anonKey: string;
}

async function resolveLocalSupabase(): Promise<SupabaseConnectionInfo> {
  const envApiUrl = Deno.env.get("SUPABASE_URL")?.trim();
  const envFunctionsUrl = Deno.env.get("SUPABASE_FUNCTIONS_URL")?.trim();
  const envAnonKey = Deno.env.get("SUPABASE_ANON_KEY")?.trim();

  if (envApiUrl && envAnonKey) {
    return {
      apiUrl: envApiUrl,
      functionsUrl: envFunctionsUrl || `${envApiUrl}/functions/v1`,
      anonKey: envAnonKey,
    };
  }

  const command = new Deno.Command("pnpm", {
    args: ["exec", "supabase", "status", "-o", "json"],
    stdout: "piped",
    stderr: "piped",
  });
  const output = await command.output();
  if (!output.success) {
    const stderr = new TextDecoder().decode(output.stderr);
    throw new Error(`Failed to resolve local Supabase status: ${stderr}`);
  }

  const stdout = new TextDecoder().decode(output.stdout).trim();
  const startIdx = stdout.indexOf("{");
  const endIdx = stdout.lastIndexOf("}");
  if (startIdx === -1 || endIdx === -1 || endIdx <= startIdx) {
    throw new Error(`Could not parse supabase status JSON output: ${stdout}`);
  }

  const parsed = JSON.parse(stdout.slice(startIdx, endIdx + 1)) as {
    API_URL?: string;
    FUNCTIONS_URL?: string;
    ANON_KEY?: string;
  };

  if (!parsed.API_URL || !parsed.ANON_KEY) {
    throw new Error("supabase status JSON missing API_URL or ANON_KEY");
  }

  return {
    apiUrl: parsed.API_URL,
    functionsUrl: parsed.FUNCTIONS_URL ?? `${parsed.API_URL}/functions/v1`,
    anonKey: parsed.ANON_KEY,
  };
}

Deno.test("GET /functions/v1/health returns canonical healthy payload with PostGIS version", async () => {
  const { functionsUrl, anonKey } = await resolveLocalSupabase();
  const traceId = "phase01-health-integration-test";

  const res = await fetch(`${functionsUrl}/health`, {
    method: "GET",
    headers: {
      Apikey: anonKey,
      Origin: "http://localhost:3000",
      "X-Request-Id": traceId,
    },
  });

  assertEquals(res.status, 200);
  assertEquals(res.headers.get("X-Request-Id"), traceId);
  // Local Kong gateway may rewrite Access-Control-Allow-Origin to '*'; exact origin allowlisting is tested in unit tests.
  assertExists(res.headers.get("Access-Control-Allow-Origin"));

  const body = (await res.json()) as {
    ok: boolean;
    data: unknown;
    meta: { request_id: string; timestamp: string };
  };
  assertEquals(body.ok, true);
  assertEquals(body.meta.request_id, traceId);
  assertExists(body.meta.timestamp);

  const parsedData = healthResponseDataSchema.parse(body.data);
  assertEquals(parsedData.status, "healthy");
  assertEquals(parsedData.database.connected, true);
});

Deno.test("OPTIONS /functions/v1/health succeeds with CORS headers", async () => {
  const { functionsUrl } = await resolveLocalSupabase();

  const res = await fetch(`${functionsUrl}/health`, {
    method: "OPTIONS",
    headers: {
      Origin: "http://localhost:3000",
      "Access-Control-Request-Method": "GET",
    },
  });
  await res.body?.cancel();

  // Direct Edge Runtime returns 204 (covered in unit tests); local Kong gateway intercepts OPTIONS with 200.
  assertEquals(res.status === 200 || res.status === 204, true);
  assertExists(res.headers.get("Access-Control-Allow-Origin"));
  assertExists(res.headers.get("Access-Control-Allow-Methods"));
});

Deno.test("POST /functions/v1/health returns 405 canonical error envelope", async () => {
  const { functionsUrl, anonKey } = await resolveLocalSupabase();

  const res = await fetch(`${functionsUrl}/health`, {
    method: "POST",
    headers: {
      Apikey: anonKey,
      "Content-Type": "application/json",
    },
    body: "{}",
  });

  assertEquals(res.status, 405);
  const body = (await res.json()) as {
    ok: boolean;
    error: { code: string; message: string; request_id: string };
  };
  assertEquals(body.ok, false);
  assertExists(body.error.code);
  assertExists(body.error.message);
  assertExists(body.error.request_id);
});

Deno.test("POST /rest/v1/rpc/backend_health_check is denied for anon key", async () => {
  const { apiUrl, anonKey } = await resolveLocalSupabase();

  const res = await fetch(`${apiUrl}/rest/v1/rpc/backend_health_check`, {
    method: "POST",
    headers: {
      Apikey: anonKey,
      Authorization: `Bearer ${anonKey}`,
      "Content-Type": "application/json",
    },
    body: "{}",
  });
  await res.body?.cancel();

  assertNotEquals(res.status, 200);
});
