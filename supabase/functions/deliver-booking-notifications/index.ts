import { ERROR_CODES } from "../_shared/error-codes.ts";
import { AppError } from "../_shared/errors.ts";
import { createEdgeHandler } from "../_shared/handler.ts";
import { jsonSuccess, zodErrorToAppError } from "../_shared/response.ts";
import {
  createServiceClient,
  requireServiceRoleAuth,
} from "../_shared/supabase.ts";
import { deliverBookingNotificationsSchema } from "../_shared/validation.ts";
import { deliverBookingNotificationBatch } from "../_shared/v2-notifications.ts";

Deno.serve(
  createEdgeHandler({
    methods: ["POST"],
    handler: async ({ req, requestId, log }) => {
      await requireServiceRoleAuth(req);

      const rawText = await req.text();
      let parsedBody: unknown = {};
      if (rawText.trim().length > 0) {
        try {
          parsedBody = JSON.parse(rawText);
        } catch (err) {
          throw new AppError(
            ERROR_CODES.INVALID_JSON,
            "Request body contains malformed JSON.",
            400,
            undefined,
            err,
          );
        }
      }

      const validation = deliverBookingNotificationsSchema.safeParse(parsedBody);
      if (!validation.success) {
        throw zodErrorToAppError(validation.error);
      }

      const input = validation.data;
      const serviceClient = createServiceClient();

      const summary = await deliverBookingNotificationBatch(
        serviceClient,
        {
          batchSize: input.batch_size,
          requestId: input.request_id ?? null,
          notificationIds: input.notification_ids ?? null,
        },
        log,
      );

      log.info("v2_notifications.batch_processed", {
        ...summary,
        target_request_id: input.request_id ?? null,
      });

      return jsonSuccess(req, summary, { status: 200, requestId });
    },
  }),
);
