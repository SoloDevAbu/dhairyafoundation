import { ERROR_CODES } from "../_shared/error-codes.ts";
import { AppError, parsePgError } from "../_shared/errors.ts";
import { createEdgeHandler } from "../_shared/handler.ts";
import {
  DISPLAY_MEDIA_BUCKET,
  parseDisplayImageFormData,
} from "../_shared/media.ts";
import { jsonSuccess } from "../_shared/response.ts";
import {
  createServiceClient,
  requireAuthenticatedUser,
} from "../_shared/supabase.ts";
import { uuidSchema } from "../_shared/validation.ts";

Deno.serve(
  createEdgeHandler({
    methods: ["POST"],
    handler: async ({ req, requestId, log }) => {
      const { user, client: userClient } = await requireAuthenticatedUser(req);
      const parsed = await parseDisplayImageFormData(req);

      const rawAmbulanceId = parsed.formData.get("ambulance_id");
      const ambulanceIdParse = uuidSchema.safeParse(
        typeof rawAmbulanceId === "string" ? rawAmbulanceId.trim() : "",
      );
      if (!ambulanceIdParse.success) {
        throw new AppError(
          ERROR_CODES.VALIDATION_ERROR,
          "A valid ambulance_id UUID form field is required.",
          400,
        );
      }
      const ambulanceId = ambulanceIdParse.data;

      const serviceClient = createServiceClient();

      // Verify caller account status and ownership of the target ambulance before storing the file.
      const { data: profile, error: profErr } = await serviceClient
        .from("profiles")
        .select("account_status")
        .eq("id", user.id)
        .maybeSingle();

      if (profErr || !profile) {
        throw new AppError(
          ERROR_CODES.NOT_FOUND,
          "User profile not found.",
          404,
        );
      }

      if (profile.account_status !== "active") {
        throw new AppError(
          ERROR_CODES.ACCOUNT_SUSPENDED,
          "Your account is suspended or deactivated.",
          403,
        );
      }

      const { data: ambulanceRow, error: ambErr } = await serviceClient
        .from("ambulances")
        .select("id, rider_id")
        .eq("id", ambulanceId)
        .maybeSingle();

      if (ambErr) {
        throw parsePgError(ambErr);
      }

      if (!ambulanceRow) {
        throw new AppError(
          ERROR_CODES.NOT_FOUND,
          "Ambulance not found.",
          404,
        );
      }

      const { data: riderRow, error: riderErr } = await serviceClient
        .from("riders")
        .select("id, user_id, approval_status")
        .eq("id", ambulanceRow.rider_id)
        .maybeSingle();

      if (riderErr || !riderRow) {
        throw new AppError(
          ERROR_CODES.NOT_FOUND,
          "Owner rider profile not found.",
          404,
        );
      }

      if (riderRow.user_id !== user.id) {
        throw new AppError(
          ERROR_CODES.FORBIDDEN,
          "You cannot upload photos for another driver's ambulance.",
          403,
        );
      }

      if (riderRow.approval_status === "suspended") {
        throw new AppError(
          ERROR_CODES.FORBIDDEN,
          "Suspended drivers cannot upload ambulance photos.",
          403,
        );
      }

      const storagePath = `${user.id}/ambulance-photo/${ambulanceId}/${Date.now()}-${crypto.randomUUID()}.${parsed.extension}`;

      const { error: uploadErr } = await serviceClient.storage
        .from(DISPLAY_MEDIA_BUCKET)
        .upload(storagePath, parsed.bytes, {
          contentType: parsed.mimeType,
          upsert: false,
        });

      if (uploadErr) {
        throw new AppError(
          ERROR_CODES.INTERNAL_ERROR,
          "Failed to store ambulance photo.",
          500,
          undefined,
          uploadErr,
        );
      }

      const { data: assetData, error: rpcErr } = await userClient.rpc(
        "register_ambulance_photo_upload",
        {
          p_ambulance_id: ambulanceId,
          p_storage_path: storagePath,
          p_mime_type: parsed.mimeType,
          p_file_size_bytes: parsed.fileSizeBytes,
        },
      );

      if (rpcErr) {
        await serviceClient.storage
          .from(DISPLAY_MEDIA_BUCKET)
          .remove([storagePath]);
        throw parsePgError(rpcErr);
      }

      log.info("ambulance.photo_uploaded", {
        user_id: user.id,
        ambulance_id: ambulanceId,
        photo_id: (assetData as { id?: string } | null)?.id ?? null,
      });

      return jsonSuccess(
        req,
        {
          asset: assetData,
          storage_bucket: DISPLAY_MEDIA_BUCKET,
        },
        { status: 201, requestId },
      );
    },
  }),
);
