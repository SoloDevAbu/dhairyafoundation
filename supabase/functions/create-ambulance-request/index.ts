import { ERROR_CODES } from "../_shared/error-codes.ts";
import { AppError, parsePgError } from "../_shared/errors.ts";
import { createEdgeHandler } from "../_shared/handler.ts";
import { requireIdempotencyKey } from "../_shared/idempotency.ts";
import { assertEdgeV2IntakeEnabled } from "../_shared/intake.ts";
import { jsonSuccess } from "../_shared/response.ts";
import {
  createServiceClient,
  requireAuthenticatedUser,
} from "../_shared/supabase.ts";
import {
  createAmbulanceRequestSchema,
  parseJsonBody,
  uuidSchema,
} from "../_shared/validation.ts";
import { safeDeliverBookingNotificationBatch } from "../_shared/v2-notifications.ts";

interface CreateAmbulanceRequestRpcResult {
  request: {
    id: string;
    city_id: string;
    distance_metres: number;
    status: string;
    expires_at: string;
  };
  recipient_count: number;
  notification_intent_ids: string[];
  emergency_phone: string;
}

Deno.serve(
  createEdgeHandler({
    methods: ["POST"],
    handler: async ({ req, requestId, log }) => {
      const { user, client: userClient } = await requireAuthenticatedUser(req);
      const serviceClient = createServiceClient();

      await assertEdgeV2IntakeEnabled(serviceClient);

      const rawIdemKey = requireIdempotencyKey(req);
      const parsedIdem = uuidSchema.safeParse(rawIdemKey);
      if (!parsedIdem.success) {
        throw new AppError(
          ERROR_CODES.VALIDATION_ERROR,
          "Idempotency-Key header must be a valid UUID.",
          400,
        );
      }

      const input = await parseJsonBody(req, createAmbulanceRequestSchema);
      if (
        input.idempotency_key &&
        input.idempotency_key.toLowerCase() !== parsedIdem.data.toLowerCase()
      ) {
        throw new AppError(
          ERROR_CODES.VALIDATION_ERROR,
          "Body idempotency_key must match Idempotency-Key header.",
          400,
        );
      }

      const { data, error } = await userClient.rpc("create_ambulance_request", {
        p_pickup_lat: input.pickup.lat,
        p_pickup_lng: input.pickup.lng,
        p_pickup_address: input.pickup.address,
        p_destination_lat: input.destination.lat,
        p_destination_lng: input.destination.lng,
        p_destination_address: input.destination.address,
        p_idempotency_key: parsedIdem.data,
      });

      if (error) {
        throw parsePgError(error);
      }

      const payload = data as CreateAmbulanceRequestRpcResult;

      log.info("ambulance_request.created", {
        user_id: user.id,
        ambulance_request_id: payload.request?.id,
        city_id: payload.request?.city_id,
        status: payload.request?.status,
        recipient_count: payload.recipient_count,
      });

      // Deliver committed notification intents asynchronously/best-effort after commit.
      if (
        Array.isArray(payload.notification_intent_ids) &&
        payload.notification_intent_ids.length > 0 &&
        payload.request?.id
      ) {
        await safeDeliverBookingNotificationBatch(
          serviceClient,
          {
            requestId: payload.request.id,
            batchSize: Math.min(100, Math.max(50, payload.notification_intent_ids.length)),
          },
          log,
        );
      }

      return jsonSuccess(req, payload, {
        status: 201,
        requestId,
      });
    },
  }),
);
