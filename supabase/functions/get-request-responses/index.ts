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
  getRequestResponsesQuerySchema,
  parseJsonBody,
} from "../_shared/validation.ts";

interface RawComparisonCardRow {
  response_id: string;
  driver_name: string;
  driver_portrait_storage_path: string | null;
  ambulance_photo_storage_path: string | null;
  verified: boolean;
  category: "basic" | "medium" | "advanced";
  facilities: string[];
  average_rating: number | null;
  review_count: number;
  rate_paise_per_km: number;
  estimated_fare_paise: number;
  accepted_at: string;
  expires_at: string;
}

interface RawGetRequestResponsesResult {
  request_id: string;
  request_status: string;
  distance_metres: number;
  expires_at: string;
  items: RawComparisonCardRow[];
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
        const rawCategory = url.searchParams.get("category")?.trim();
        const rawSort = url.searchParams.get("sort")?.trim();
        const candidate = {
          request_id: url.searchParams.get("request_id") ?? "",
          ...(rawCategory ? { category: rawCategory } : {}),
          ...(rawSort ? { sort: rawSort } : {}),
        };
        const parsed = getRequestResponsesQuerySchema.safeParse(candidate);
        if (!parsed.success) {
          throw zodErrorToAppError(parsed.error);
        }
        input = parsed.data;
      } else {
        input = await parseJsonBody(req, getRequestResponsesQuerySchema);
      }

      const { data, error } = await userClient.rpc("get_request_responses", {
        p_request_id: input.request_id,
        p_category: input.category ?? null,
        p_sort: input.sort,
      });

      if (error) {
        const appErr = parsePgError(error);
        if (appErr.code === ERROR_CODES.REQUEST_EXPIRED) {
          await serviceClient.rpc("expire_single_ambulance_request", {
            p_request_id: input.request_id,
          });
        }
        throw appErr;
      }

      const rawResult = data as RawGetRequestResponsesResult;
      const rawItems = Array.isArray(rawResult.items) ? rawResult.items : [];

      const items = await Promise.all(
        rawItems.map(async (item) => {
          const [driverPhotoUrl, ambulancePhotoUrl] = await Promise.all([
            signDisplayMediaPath(
              serviceClient,
              item.driver_portrait_storage_path,
              log,
            ),
            signDisplayMediaPath(
              serviceClient,
              item.ambulance_photo_storage_path,
              log,
            ),
          ]);

          return {
            response_id: item.response_id,
            driver_name: item.driver_name,
            driver_photo_url: driverPhotoUrl,
            ambulance_photo_url: ambulancePhotoUrl,
            verified: item.verified,
            category: item.category,
            facilities: item.facilities,
            average_rating: item.average_rating,
            review_count: item.review_count,
            rate_paise_per_km: item.rate_paise_per_km,
            estimated_fare_paise: item.estimated_fare_paise,
            accepted_at: item.accepted_at,
            expires_at: item.expires_at,
          };
        }),
      );

      log.info("ambulance_request.responses_compared", {
        user_id: user.id,
        request_id: rawResult.request_id,
        card_count: items.length,
        category: input.category ?? null,
        sort: input.sort,
      });

      return jsonSuccess(
        req,
        {
          request_id: rawResult.request_id,
          request_status: rawResult.request_status,
          distance_metres: rawResult.distance_metres,
          expires_at: rawResult.expires_at,
          items,
        },
        { status: 200, requestId },
      );
    },
  }),
);
