import { getAppEnv } from "../_shared/env.ts";
import { ERROR_CODES } from "../_shared/error-codes.ts";
import { AppError } from "../_shared/errors.ts";
import { createEdgeHandler } from "../_shared/handler.ts";
import { jsonSuccess } from "../_shared/response.ts";
import { createServiceClient } from "../_shared/supabase.ts";

interface BackendHealthRpcResult {
  db_ok?: unknown;
  postgis_version?: unknown;
  server_time_utc?: unknown;
}

Deno.serve(
  createEdgeHandler({
    methods: ["GET"],
    handler: async ({ req, requestId, log }) => {
      const serviceClient = createServiceClient();
      const { data, error } = await serviceClient.rpc("backend_health_check");

      if (error || !data || typeof data !== "object") {
        log.error("health.db_check_failed", {
          error: error ? { message: error.message, code: error.code } : "Empty RPC response",
        });
        throw new AppError(
          ERROR_CODES.INTERNAL_ERROR,
          "Database health check failed.",
          503,
        );
      }

      const result = data as BackendHealthRpcResult;
      if (
        result.db_ok !== true ||
        typeof result.postgis_version !== "string" ||
        result.postgis_version.length === 0 ||
        typeof result.server_time_utc !== "string"
      ) {
        log.error("health.db_check_invalid_payload", {
          db_ok: result.db_ok,
        });
        throw new AppError(
          ERROR_CODES.INTERNAL_ERROR,
          "Database health check returned an invalid response.",
          503,
        );
      }

      const serverTime = new Date(result.server_time_utc);
      const serverTimeUtc = Number.isNaN(serverTime.getTime())
        ? result.server_time_utc
        : serverTime.toISOString();

      return jsonSuccess(
        req,
        {
          status: "healthy" as const,
          service: "dhairyafoundation-backend" as const,
          environment: getAppEnv(),
          database: {
            connected: true as const,
            postgis_version: result.postgis_version,
            server_time_utc: serverTimeUtc,
          },
        },
        { status: 200, requestId },
      );
    },
  }),
);
