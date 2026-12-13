import { parsePgError } from "../_shared/errors.ts";
import { createEdgeHandler } from "../_shared/handler.ts";
import { jsonSuccess } from "../_shared/response.ts";
import { requireAuthenticatedUser } from "../_shared/supabase.ts";
import {
  inAppRiderApplicationSchema,
  parseJsonBody,
} from "../_shared/validation.ts";

Deno.serve(
  createEdgeHandler({
    methods: ["POST"],
    handler: async ({ req, requestId, log }) => {
      const { user, client: userClient } = await requireAuthenticatedUser(req);
      const input = await parseJsonBody(req, inAppRiderApplicationSchema);

      const { data, error } = await userClient.rpc("submit_rider_application", {
        p_full_name: input.full_name,
        p_phone: input.phone,
        p_email: input.email ?? null,
        p_city_area: input.city_area,
        p_vehicle_number: input.vehicle_number,
        p_vehicle_type: input.vehicle_type,
        p_vehicle_model: input.vehicle_model ?? null,
        p_driving_license_number: input.driving_license_number,
        p_emergency_contact_phone: input.emergency_contact_phone ?? null,
        p_experience_years: input.experience_years ?? null,
        p_notes: input.notes ?? null,
      });

      if (error) {
        throw parsePgError(error);
      }

      log.info("rider.in_app_application_submitted", {
        user_id: user.id,
      });

      return jsonSuccess(req, data, { status: 201, requestId });
    },
  }),
);
