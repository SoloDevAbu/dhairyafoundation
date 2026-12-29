import { ERROR_CODES } from "./error-codes.ts";
import { AppError, parsePgError } from "./errors.ts";
import { createEdgeHandler } from "./handler.ts";
import { enforceRateLimit, extractClientIp } from "./rate-limit.ts";
import { jsonSuccess } from "./response.ts";
import { createServiceClient, requireAuthenticatedUser } from "./supabase.ts";
import { verifyTurnstileToken } from "./turnstile.ts";
import { parseJsonBody } from "./validation.ts";
import { getRequiredEnv } from "./env.ts";
import {
  csrRequestSchema,
  volunteerApplicationSchema,
} from "./community-schema.ts";

export function communityHandler(form: "volunteer" | "csr") {
  return createEdgeHandler({
    methods: ["POST"],
    handler: async ({ req, requestId }) => {
      await verifyTurnstileToken(req);
      const client = createServiceClient();
      await enforceRateLimit(client, {
        scope: form + ":ip",
        identifier: extractClientIp(req),
        maxRequests: 5,
        windowSeconds: 900,
      });
      const input = form === "volunteer"
        ? await parseJsonBody(req, volunteerApplicationSchema)
        : await parseJsonBody(req, csrRequestSchema);
      await enforceRateLimit(client, {
        scope: form + ":phone",
        identifier: input.phone,
        maxRequests: 3,
        windowSeconds: 3600,
      });
      let userId: string | null = null;
      const auth = req.headers.get("Authorization")?.trim();
      if (
        form === "volunteer" && auth &&
        auth !== "Bearer " + getRequiredEnv("SUPABASE_ANON_KEY")
      ) {
        userId = (await requireAuthenticatedUser(req)).user.id;
      }
      const { data, error } = form === "volunteer"
        ? await client.rpc("create_volunteer_application", {
          p_data: input,
          p_user_id: userId,
        })
        : await client.rpc("create_csr_request", { p_data: input });
      if (error?.code === "23505") {
        throw new AppError(
          ERROR_CODES.CONFLICT,
          "An active application already exists.",
          409,
        );
      }
      if (error) throw parsePgError(error);
      return jsonSuccess(req, data, { status: 201, requestId });
    },
  });
}
