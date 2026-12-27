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

Deno.serve(
  createEdgeHandler({
    methods: ["POST"],
    handler: async ({ req, requestId, log }) => {
      const { user, client: userClient } = await requireAuthenticatedUser(req);
      const parsed = await parseDisplayImageFormData(req);

      const serviceClient = createServiceClient();

      // Verify caller is active and not suspended before uploading to private Storage.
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

      const { data: riderRow } = await serviceClient
        .from("riders")
        .select("id, approval_status")
        .eq("user_id", user.id)
        .maybeSingle();

      if (riderRow?.approval_status === "suspended") {
        throw new AppError(
          ERROR_CODES.FORBIDDEN,
          "Suspended drivers cannot upload display portraits.",
          403,
        );
      }

      const storagePath = `${user.id}/driver-portrait/${Date.now()}-${crypto.randomUUID()}.${parsed.extension}`;

      const { error: uploadErr } = await serviceClient.storage
        .from(DISPLAY_MEDIA_BUCKET)
        .upload(storagePath, parsed.bytes, {
          contentType: parsed.mimeType,
          upsert: false,
        });

      if (uploadErr) {
        throw new AppError(
          ERROR_CODES.INTERNAL_ERROR,
          "Failed to store driver portrait image.",
          500,
          undefined,
          uploadErr,
        );
      }

      const { data: assetData, error: rpcErr } = await userClient.rpc(
        "register_driver_portrait_upload",
        {
          p_storage_path: storagePath,
          p_mime_type: parsed.mimeType,
          p_file_size_bytes: parsed.fileSizeBytes,
        },
      );

      if (rpcErr) {
        // Compensating cleanup so failed DB registration leaves no orphaned object.
        await serviceClient.storage
          .from(DISPLAY_MEDIA_BUCKET)
          .remove([storagePath]);
        throw parsePgError(rpcErr);
      }

      log.info("driver.portrait_uploaded", {
        user_id: user.id,
        portrait_id: (assetData as { id?: string } | null)?.id ?? null,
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
