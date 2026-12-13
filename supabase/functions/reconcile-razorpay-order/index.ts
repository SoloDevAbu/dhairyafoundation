import { ERROR_CODES } from "../_shared/error-codes.ts";
import { AppError, parsePgError } from "../_shared/errors.ts";
import { createEdgeHandler } from "../_shared/handler.ts";
import { fetchRazorpayOrderWithPayments } from "../_shared/razorpay.ts";
import { jsonSuccess } from "../_shared/response.ts";
import {
  createServiceClient,
  requireAuthenticatedUser,
} from "../_shared/supabase.ts";
import {
  parseJsonBody,
  reconcileRazorpayOrderSchema,
} from "../_shared/validation.ts";

Deno.serve(
  createEdgeHandler({
    methods: ["POST"],
    handler: async ({ req, requestId, log }) => {
      const { user } = await requireAuthenticatedUser(req);
      const input = await parseJsonBody(req, reconcileRazorpayOrderSchema);
      const serviceClient = createServiceClient();

      const { data: profile, error: profileErr } = await serviceClient
        .from("profiles")
        .select("id, role, account_status")
        .eq("id", user.id)
        .maybeSingle();

      if (profileErr) {
        throw parsePgError(profileErr);
      }

      if (!profile || profile.account_status !== "active") {
        throw new AppError(
          ERROR_CODES.ACCOUNT_SUSPENDED,
          "Your account is suspended or deactivated.",
          403,
        );
      }

      const isAdmin = profile.role === "admin";
      const { data: callerRider, error: riderLookupErr } = await serviceClient
        .from("riders")
        .select("id")
        .eq("user_id", user.id)
        .maybeSingle();

      if (riderLookupErr) {
        throw parsePgError(riderLookupErr);
      }

      const callerRiderId = callerRider?.id ?? null;

      let expectedAmountPaise = 0;
      let currentStatus = "created";

      if (input.entity_type === "ride_payment") {
        const { data: row, error: rowErr } = await serviceClient
          .from("ride_payments")
          .select("id, user_id, rider_id, gross_amount_paise, status")
          .eq("razorpay_order_id", input.razorpay_order_id)
          .maybeSingle();

        if (rowErr) throw parsePgError(rowErr);
        if (!row) {
          throw new AppError(
            ERROR_CODES.NOT_FOUND,
            "Ride payment order not found.",
            404,
          );
        }

        const isOwner = row.user_id === user.id ||
          (callerRiderId !== null && row.rider_id === callerRiderId);
        if (!isAdmin && !isOwner) {
          throw new AppError(
            ERROR_CODES.FORBIDDEN,
            "You do not have permission to reconcile this ride payment.",
            403,
          );
        }

        expectedAmountPaise = row.gross_amount_paise;
        currentStatus = row.status;
      } else if (input.entity_type === "commission_settlement") {
        const { data: row, error: rowErr } = await serviceClient
          .from("rider_commission_settlements")
          .select("id, rider_id, amount_paise, status")
          .eq("razorpay_order_id", input.razorpay_order_id)
          .maybeSingle();

        if (rowErr) throw parsePgError(rowErr);
        if (!row) {
          throw new AppError(
            ERROR_CODES.NOT_FOUND,
            "Commission settlement order not found.",
            404,
          );
        }

        const isOwner = callerRiderId !== null && row.rider_id === callerRiderId;
        if (!isAdmin && !isOwner) {
          throw new AppError(
            ERROR_CODES.FORBIDDEN,
            "You do not have permission to reconcile this commission settlement.",
            403,
          );
        }

        expectedAmountPaise = Number(row.amount_paise);
        currentStatus = row.status;
      } else {
        const { data: row, error: rowErr } = await serviceClient
          .from("donations")
          .select("id, user_id, amount_paise, status")
          .eq("razorpay_order_id", input.razorpay_order_id)
          .maybeSingle();

        if (rowErr) throw parsePgError(rowErr);
        if (!row) {
          throw new AppError(
            ERROR_CODES.NOT_FOUND,
            "Donation order not found.",
            404,
          );
        }

        const isOwner = row.user_id !== null && row.user_id === user.id;
        if (!isAdmin && !isOwner) {
          throw new AppError(
            ERROR_CODES.FORBIDDEN,
            "You do not have permission to reconcile this donation.",
            403,
          );
        }

        expectedAmountPaise = row.amount_paise;
        currentStatus = row.status;
      }

      const { order, payments } = await fetchRazorpayOrderWithPayments(
        input.razorpay_order_id,
        {
          mockStatus: input.mock_status,
          expectedAmountPaise,
        },
      );

      const capturedPayment = payments.find((p) => p.status === "captured");
      const failedPayment = payments.find((p) => p.status === "failed");

      if (capturedPayment || order.status === "paid") {
        const paymentId = capturedPayment?.id ??
          `order_paid_${input.razorpay_order_id}`;
        const amountPaise = capturedPayment?.amount ?? order.amount;

        const rpcName = input.entity_type === "ride_payment"
          ? "settle_ride_payment_capture"
          : input.entity_type === "commission_settlement"
          ? "settle_commission_payment_capture"
          : "settle_donation_capture";

        const { data, error: rpcErr } = await serviceClient.rpc(rpcName, {
          p_razorpay_order_id: input.razorpay_order_id,
          p_razorpay_payment_id: paymentId,
          p_amount_paise: amountPaise,
          p_raw_payload: {
            reconciled_by: user.id,
            order,
            payment: capturedPayment ?? null,
          },
        });

        if (rpcErr) {
          throw parsePgError(rpcErr);
        }

        log.info("payment.reconciled_captured", {
          entity_type: input.entity_type,
          razorpay_order_id: input.razorpay_order_id,
          actor_id: user.id,
        });

        return jsonSuccess(
          req,
          {
            entity_type: input.entity_type,
            razorpay_order_id: input.razorpay_order_id,
            reconciled: true,
            status: "captured",
            details: data,
          },
          { status: 200, requestId },
        );
      }

      if (failedPayment) {
        const rpcName = input.entity_type === "ride_payment"
          ? "settle_ride_payment_failure"
          : input.entity_type === "commission_settlement"
          ? "settle_commission_payment_failure"
          : "settle_donation_failure";

        const { data, error: rpcErr } = await serviceClient.rpc(rpcName, {
          p_razorpay_order_id: input.razorpay_order_id,
          p_razorpay_payment_id: failedPayment.id,
          p_failure_reason: failedPayment.error_description ??
            failedPayment.error_reason ??
            "Payment failed",
          p_raw_payload: {
            reconciled_by: user.id,
            order,
            payment: failedPayment,
          },
        });

        if (rpcErr) {
          throw parsePgError(rpcErr);
        }

        log.info("payment.reconciled_failed", {
          entity_type: input.entity_type,
          razorpay_order_id: input.razorpay_order_id,
          actor_id: user.id,
        });

        return jsonSuccess(
          req,
          {
            entity_type: input.entity_type,
            razorpay_order_id: input.razorpay_order_id,
            reconciled: true,
            status: "failed",
            details: data,
          },
          { status: 200, requestId },
        );
      }

      return jsonSuccess(
        req,
        {
          entity_type: input.entity_type,
          razorpay_order_id: input.razorpay_order_id,
          reconciled: true,
          status: currentStatus,
          details: {
            razorpay_order_status: order.status,
            payments_count: payments.length,
          },
        },
        { status: 200, requestId },
      );
    },
  }),
);
