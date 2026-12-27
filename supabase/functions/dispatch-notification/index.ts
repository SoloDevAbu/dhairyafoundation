import { createEdgeHandler } from "../_shared/handler.ts";
import { sendUserNotification } from "../_shared/notifications.ts";
import { jsonSuccess } from "../_shared/response.ts";
import {
  createServiceClient,
  requireServiceRoleAuth,
} from "../_shared/supabase.ts";
import {
  dispatchNotificationSchema,
  parseJsonBody,
} from "../_shared/validation.ts";

Deno.serve(
  createEdgeHandler({
    methods: ["POST"],
    handler: async ({ req, requestId, log }) => {
      await requireServiceRoleAuth(req);

      const input = await parseJsonBody(req, dispatchNotificationSchema);
      const serviceClient = createServiceClient();

      const result = await sendUserNotification(serviceClient, {
        userId: input.user_id,
        type: input.type,
        title: input.title,
        body: input.body,
        data: input.data,
        sendSms: input.send_sms,
      });

      log.info("notification.dispatched", {
        notification_id: result.notificationId,
        user_id: input.user_id,
        type: input.type,
        fcm_status: result.fcmStatus,
        sms_status: result.smsStatus,
        deactivated_tokens_count: result.deactivatedTokensCount,
      });

      return jsonSuccess(
        req,
        {
          notification_id: result.notificationId,
          fcm_status: result.fcmStatus,
          fcm_error: result.fcmError,
          sms_status: result.smsStatus,
          sms_error: result.smsError,
          deactivated_tokens_count: result.deactivatedTokensCount,
        },
        { status: 200, requestId },
      );
    },
  }),
);
