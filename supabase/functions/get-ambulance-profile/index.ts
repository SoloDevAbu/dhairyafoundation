import { signDisplayMediaPath } from "../_shared/display-media.ts";
import { ERROR_CODES } from "../_shared/error-codes.ts";
import { parsePgError } from "../_shared/errors.ts";
import { createEdgeHandler } from "../_shared/handler.ts";
import { jsonSuccess, zodErrorToAppError } from "../_shared/response.ts";
import {
  createServiceClient,
  requireAuthenticatedUser,
} from "../_shared/supabase.ts";
import {
  getAmbulanceProfileQuerySchema,
  parseJsonBody,
} from "../_shared/validation.ts";

interface RawAmbulanceProfileResult {
  response_id: string;
  request_id: string;
  driver_name: string;
  driver_portrait_storage_path: string | null;
  ambulance_photo_storage_path: string | null;
  verified: boolean;
  category: "basic" | "medium" | "advanced";
  ambulance_model: string;
  facilities: string[];
  average_rating: number | null;
  review_count: number;
  rate_paise_per_km: number;
  estimated_fare_paise: number;
  distance_metres: number;
  accepted_at: string;
  expires_at: string;
}

Deno.serve(
  createEdgeHandler({
    methods: ["GET", "POST"],
    handler: async ({ req, requestId, log }) => {
      const { user, client: userClient } = await requireAuthenticatedUser(req);
      const serviceClient = createServiceClient();

      let input;
      if (req.method === "GET") {
        const url = new URL(req.url);
        const parsed = getAmbulanceProfileQuerySchema.safeParse({
          response_id: url.searchParams.get("response_id") ?? "",
        });
        if (!parsed.success) {
          throw zodErrorToAppError(parsed.error);
        }
        input = parsed.data;
      } else {
        input = await parseJsonBody(req, getAmbulanceProfileQuerySchema);
      }

      const { data, error } = await userClient.rpc("get_ambulance_profile", {
        p_response_id: input.response_id,
      });

      if (error) {
        const appErr = parsePgError(error);
        if (appErr.code === ERROR_CODES.REQUEST_EXPIRED) {
          const { data: respRow } = await serviceClient
            .from("driver_responses")
            .select("request_id")
            .eq("id", input.response_id)
            .maybeSingle();
          if (respRow?.request_id) {
            await serviceClient.rpc("expire_single_ambulance_request", {
              p_request_id: respRow.request_id,
            });
          }
        }
        throw appErr;
      }

      const raw = data as RawAmbulanceProfileResult;
      const [driverPhotoUrl, ambulancePhotoUrl] = await Promise.all([
        signDisplayMediaPath(
          serviceClient,
          raw.driver_portrait_storage_path,
          log,
        ),
        signDisplayMediaPath(
          serviceClient,
          raw.ambulance_photo_storage_path,
          log,
        ),
      ]);

      log.info("ambulance_request.profile_viewed", {
        user_id: user.id,
        request_id: raw.request_id,
        response_id: raw.response_id,
      });

      return jsonSuccess(
        req,
        {
          response_id: raw.response_id,
          request_id: raw.request_id,
          driver_name: raw.driver_name,
          driver_photo_url: driverPhotoUrl,
          ambulance_photo_url: ambulancePhotoUrl,
          verified: raw.verified,
          category: raw.category,
          ambulance_model: raw.ambulance_model,
          facilities: raw.facilities,
          average_rating: raw.average_rating,
          review_count: raw.review_count,
          rate_paise_per_km: raw.rate_paise_per_km,
          estimated_fare_paise: raw.estimated_fare_paise,
          distance_metres: raw.distance_metres,
          accepted_at: raw.accepted_at,
          expires_at: raw.expires_at,
        },
        { status: 200, requestId },
      );
    },
  }),
);
