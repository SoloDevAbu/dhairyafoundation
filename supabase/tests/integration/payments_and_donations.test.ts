import {
  assertEquals,
  assertExists,
  assertMatch,
  assertNotEquals,
  assertStringIncludes,
} from "jsr:@std/assert@1";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

interface TestEnv {
  appEnv: string;
  apiUrl: string;
  functionsUrl: string;
  anonKey: string;
  serviceRoleKey: string;
  webhookSecret: string;
  razorpayMockMode: boolean;
}

const CLIENT_OPTIONS = {
  auth: {
    persistSession: false,
    autoRefreshToken: false,
  },
};

function resolveTestEnv(): TestEnv {
  const apiUrl = Deno.env.get("SUPABASE_URL")?.trim() ?? "";
  const functionsUrl = Deno.env.get("SUPABASE_FUNCTIONS_URL")?.trim() ||
    `${apiUrl}/functions/v1`;
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY")?.trim() ?? "";
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")?.trim() ??
    "";
  const appEnv = (Deno.env.get("APP_ENV")?.trim() || "local").toLowerCase();
  const razorpayMockMode = appEnv === "local" &&
    (Deno.env.get("RAZORPAY_MOCK_MODE")?.trim() || "false").toLowerCase() ===
      "true";
  const razorpayDemoMode = appEnv === "staging" &&
    (Deno.env.get("RAZORPAY_DEMO_MODE")?.trim() || "false").toLowerCase() ===
      "true";
  const webhookSecret = Deno.env.get("RAZORPAY_WEBHOOK_SECRET")?.trim() || "";

  if (!apiUrl || !anonKey || !serviceRoleKey) {
    throw new Error(
      "Missing SUPABASE_URL, SUPABASE_ANON_KEY, or SUPABASE_SERVICE_ROLE_KEY in test environment.",
    );
  }
  if (!webhookSecret) {
    throw new Error(
      "Missing RAZORPAY_WEBHOOK_SECRET in test environment (required to test HMAC-verified razorpay-webhook).",
    );
  }

  return {
    appEnv,
    apiUrl,
    functionsUrl,
    anonKey,
    serviceRoleKey,
    webhookSecret,
    razorpayMockMode: razorpayMockMode || razorpayDemoMode,
  };
}

async function signRazorpayPayload(
  rawBody: string,
  secret: string,
): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    enc.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode(rawBody));
  return Array.from(new Uint8Array(sig))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

interface UserSession {
  id: string;
  accessToken: string;
  client: SupabaseClient;
}

async function createUserSession(
  env: TestEnv,
  adminClient: SupabaseClient,
  opts: { email: string; fullName: string; role?: "user" | "admin" },
): Promise<UserSession> {
  const password = "TestPassword!2026";
  const { data: created, error: createErr } = await adminClient.auth.admin
    .createUser({
      email: opts.email,
      password,
      email_confirm: true,
      user_metadata: { full_name: opts.fullName },
    });
  if (createErr || !created.user) {
    throw new Error(`Failed to create user ${opts.email}: ${createErr?.message}`);
  }

  if (opts.role === "admin") {
    const { error: updateErr } = await adminClient
      .from("profiles")
      .update({ role: "admin" })
      .eq("id", created.user.id);
    if (updateErr) {
      throw new Error(`Failed to promote admin: ${updateErr.message}`);
    }
  }

  const authClient = createClient(env.apiUrl, env.anonKey, CLIENT_OPTIONS);
  const { data: signInData, error: signInErr } = await authClient.auth
    .signInWithPassword({
      email: opts.email,
      password,
    });
  if (signInErr || !signInData.session) {
    throw new Error(`Failed to sign in ${opts.email}: ${signInErr?.message}`);
  }

  const client = createClient(env.apiUrl, env.anonKey, {
    ...CLIENT_OPTIONS,
    global: {
      headers: {
        Authorization: `Bearer ${signInData.session.access_token}`,
      },
    },
  });

  return {
    id: created.user.id,
    accessToken: signInData.session.access_token,
    client,
  };
}

Deno.test("Phase 5 E2E: Online Ride Payments, Rider Commission Settlements, Public 80G Donations & Reconciliation", async (t) => {
  const env = resolveTestEnv();
  const adminClient = createClient(
    env.apiUrl,
    env.serviceRoleKey,
    CLIENT_OPTIONS,
  );
  const anonClient = createClient(env.apiUrl, env.anonKey, CLIENT_OPTIONS);

  const runSuffix = crypto.randomUUID().slice(0, 8);
  const turnstileTestToken = "XXXX.DUMMY.TOKEN.XXXX";
  const createdUserIds: string[] = [];
  const createdDonationIds: string[] = [];
  const createdWebhookEventIds: string[] = [];
  const createdIdempotencyKeys: string[] = [];
  const createdRidePaymentIds: string[] = [];

  try {
    await adminClient
      .from("rate_limits")
      .delete()
      .like("bucket_key", "create-donation-order:%");

    const passenger = await createUserSession(env, adminClient, {
      email: `p5.user.${runSuffix}@example.test`,
      fullName: "Phase 5 Passenger",
    });
    createdUserIds.push(passenger.id);

    const unrelatedUser = await createUserSession(env, adminClient, {
      email: `p5.other.${runSuffix}@example.test`,
      fullName: "Phase 5 Other User",
    });
    createdUserIds.push(unrelatedUser.id);

    const riderUser = await createUserSession(env, adminClient, {
      email: `p5.rider.${runSuffix}@example.test`,
      fullName: "Phase 5 Rider",
    });
    createdUserIds.push(riderUser.id);

    const adminUser = await createUserSession(env, adminClient, {
      email: `p5.admin.${runSuffix}@example.test`,
      fullName: "Phase 5 Admin",
      role: "admin",
    });
    createdUserIds.push(adminUser.id);

    // Seed approved rider + fresh in-area location
    const { data: riderRow, error: riderSeedErr } = await adminClient
      .from("riders")
      .insert({
        user_id: riderUser.id,
        approval_status: "approved",
        approved_by: adminUser.id,
        approved_at: new Date().toISOString(),
        vehicle_number: `AS11P5${runSuffix.slice(0, 4).toUpperCase()}`,
        vehicle_type: "basic_life_support",
        driving_license_number: `DL-P5-${runSuffix.toUpperCase()}`,
        is_online: false,
      })
      .select("id")
      .single();

    if (riderSeedErr || !riderRow) {
      throw new Error(`Failed to seed rider: ${riderSeedErr?.message}`);
    }
    const riderId = riderRow.id as string;

    const { error: adminLocErr } = await adminClient
      .from("rider_locations")
      .upsert({
        rider_id: riderId,
        latitude: 24.8333,
        longitude: 92.7789,
        location: "SRID=4326;POINT(92.7789 24.8333)",
        updated_at: new Date().toISOString(),
      });
    if (adminLocErr) {
      throw new Error(`Failed to seed rider location: ${adminLocErr.message}`);
    }

    // Seed an active online booking (agreed fare = 20000 paise, 200 bps = 2% -> 400 NGO cut, 19600 rider net)
    const { data: onlineBooking, error: bookingErr } = await adminClient
      .from("bookings")
      .insert({
        booking_code: `DF-P5-${runSuffix.toUpperCase()}`,
        user_id: passenger.id,
        assigned_rider_id: riderId,
        status: "accepted",
        payment_method: "online",
        pickup_lat: 24.8333,
        pickup_lng: 92.7789,
        pickup_location: "SRID=4326;POINT(92.7789 24.8333)",
        pickup_address: "Silchar Medical College",
        destination_lat: 24.8200,
        destination_lng: 92.7900,
        destination_location: "SRID=4326;POINT(92.7900 24.8200)",
        destination_address: "Tarapur, Silchar",
        estimated_distance_meters: 3500,
        per_km_rate_paise_snapshot: 1000,
        base_fare_paise_snapshot: 0,
        estimated_fare_paise: 20000,
        agreed_fare_paise: 20000,
        commission_rate_bps_snapshot: 200,
      })
      .select("id")
      .single();

    if (bookingErr || !onlineBooking) {
      throw new Error(`Failed to seed booking: ${bookingErr?.message}`);
    }
    const onlineBookingId = onlineBooking.id as string;

    await t.step("1. Online Ride Payment: idempotency, HMAC rejection, tamper rejection, capture, replay & out-of-order failure", async () => {
      const idemKey = `ride-idem-${runSuffix}`;
      createdIdempotencyKeys.push(idemKey);

      const createRes = await fetch(
        `${env.functionsUrl}/create-ride-payment-order`,
        {
          method: "POST",
          headers: {
            Apikey: env.anonKey,
            Authorization: `Bearer ${passenger.accessToken}`,
            "Content-Type": "application/json",
            "Idempotency-Key": idemKey,
          },
          body: JSON.stringify({ booking_id: onlineBookingId }),
        },
      );
      const createBody = await createRes.json();
      assertEquals(createRes.status, 201, JSON.stringify(createBody));
      assertEquals(createBody.ok, true);
      assertEquals(createBody.data.amount_paise, 20000);
      assertEquals(createBody.data.commission_amount_paise, 400);
      assertEquals(createBody.data.rider_net_amount_paise, 19600);
      assertExists(createBody.data.razorpay_order_id);
      const rideOrderId = createBody.data.razorpay_order_id as string;
      const ridePaymentId = createBody.data.ride_payment_id as string;
      createdRidePaymentIds.push(ridePaymentId);

      // Replay identical payload -> same order ID
      const replayRes = await fetch(
        `${env.functionsUrl}/create-ride-payment-order`,
        {
          method: "POST",
          headers: {
            Apikey: env.anonKey,
            Authorization: `Bearer ${passenger.accessToken}`,
            "Content-Type": "application/json",
            "Idempotency-Key": idemKey,
          },
          body: JSON.stringify({ booking_id: onlineBookingId }),
        },
      );
      const replayBody = await replayRes.json();
      assertEquals(replayRes.status, 201);
      assertEquals(replayBody.data.razorpay_order_id, rideOrderId);
      assertEquals(replayBody.data.ride_payment_id, ridePaymentId);

      // Same Idempotency-Key + different payload -> 409 IDEMPOTENCY_CONFLICT
      const conflictRes = await fetch(
        `${env.functionsUrl}/create-ride-payment-order`,
        {
          method: "POST",
          headers: {
            Apikey: env.anonKey,
            Authorization: `Bearer ${passenger.accessToken}`,
            "Content-Type": "application/json",
            "Idempotency-Key": idemKey,
          },
          body: JSON.stringify({
            booking_id: "22222222-2222-4222-8222-222222222222",
          }),
        },
      );
      const conflictBody = await conflictRes.json();
      assertEquals(conflictRes.status, 409);
      assertEquals(conflictBody.error.code, "IDEMPOTENCY_CONFLICT");

      // Forged webhook signature -> 401 WEBHOOK_SIGNATURE_INVALID
      const forgedPayload = JSON.stringify({
        event: "payment.captured",
        payload: {
          payment: {
            entity: {
              id: `pay_forged_${runSuffix}`,
              order_id: rideOrderId,
              amount: 20000,
              currency: "INR",
              status: "captured",
            },
          },
        },
      });
      const forgedRes = await fetch(`${env.functionsUrl}/razorpay-webhook`, {
        method: "POST",
        headers: {
          Apikey: env.anonKey,
          "Content-Type": "application/json",
          "X-Razorpay-Signature": "a".repeat(64),
        },
        body: forgedPayload,
      });
      const forgedBody = await forgedRes.json();
      assertEquals(forgedRes.status, 401);
      assertEquals(forgedBody.error.code, "WEBHOOK_SIGNATURE_INVALID");

      // Tampered amount -> 400 VALIDATION_ERROR; ride_payments stays 'created'
      const tamperEventId = `evt_tamper_${runSuffix}`;
      createdWebhookEventIds.push(tamperEventId);
      const tamperRaw = JSON.stringify({
        event: "payment.captured",
        payload: {
          payment: {
            entity: {
              id: `pay_tamper_${runSuffix}`,
              order_id: rideOrderId,
              amount: 19999,
              currency: "INR",
              status: "captured",
            },
          },
        },
      });
      const tamperSig = await signRazorpayPayload(tamperRaw, env.webhookSecret);
      const tamperRes = await fetch(`${env.functionsUrl}/razorpay-webhook`, {
        method: "POST",
        headers: {
          Apikey: env.anonKey,
          "Content-Type": "application/json",
          "X-Razorpay-Signature": tamperSig,
          "x-razorpay-event-id": tamperEventId,
        },
        body: tamperRaw,
      });
      const tamperBody = await tamperRes.json();
      assertEquals(tamperRes.status, 400);
      assertEquals(tamperBody.error.code, "VALIDATION_ERROR");

      // Valid signed payment.captured webhook
      const captureEventId = `evt_ride_cap_${runSuffix}`;
      createdWebhookEventIds.push(captureEventId);
      const captureRaw = JSON.stringify({
        event: "payment.captured",
        payload: {
          payment: {
            entity: {
              id: `pay_ride_${runSuffix}`,
              order_id: rideOrderId,
              amount: 20000,
              currency: "INR",
              status: "captured",
            },
          },
        },
      });
      const captureSig = await signRazorpayPayload(captureRaw, env.webhookSecret);
      const captureRes = await fetch(`${env.functionsUrl}/razorpay-webhook`, {
        method: "POST",
        headers: {
          Apikey: env.anonKey,
          "Content-Type": "application/json",
          "X-Razorpay-Signature": captureSig,
          "x-razorpay-event-id": captureEventId,
        },
        body: captureRaw,
      });
      const captureBody = await captureRes.json();
      assertEquals(captureRes.status, 200, JSON.stringify(captureBody));
      assertEquals(captureBody.ok, true);
      assertEquals(captureBody.data.duplicate, false);
      assertEquals(captureBody.data.entity_type, "ride_payment");
      assertEquals(captureBody.data.outcome, "captured");

      // Verify DB state after online ride capture
      const { data: rpRow } = await adminClient
        .from("ride_payments")
        .select("status, razorpay_payment_id, paid_at")
        .eq("id", ridePaymentId)
        .single();
      assertEquals(rpRow?.status, "captured");
      assertEquals(rpRow?.razorpay_payment_id, `pay_ride_${runSuffix}`);
      assertExists(rpRow?.paid_at);

      const { data: bRow } = await adminClient
        .from("bookings")
        .select("ride_payment_status, commission_settled, commission_amount_paise")
        .eq("id", onlineBookingId)
        .single();
      assertEquals(bRow?.ride_payment_status, "captured");
      assertEquals(bRow?.commission_settled, true);
      assertEquals(bRow?.commission_amount_paise, 400);

      const { data: rRow } = await adminClient
        .from("riders")
        .select("online_earnings_payable_paise, unpaid_cash_rides_count")
        .eq("id", riderId)
        .single();
      assertEquals(Number(rRow?.online_earnings_payable_paise), 19600);
      assertEquals(rRow?.unpaid_cash_rides_count, 0);

      // Replay exact same webhook event -> duplicate: true, no double credit
      const dupRes = await fetch(`${env.functionsUrl}/razorpay-webhook`, {
        method: "POST",
        headers: {
          Apikey: env.anonKey,
          "Content-Type": "application/json",
          "X-Razorpay-Signature": captureSig,
          "x-razorpay-event-id": captureEventId,
        },
        body: captureRaw,
      });
      const dupBody = await dupRes.json();
      assertEquals(dupRes.status, 200);
      assertEquals(dupBody.data.duplicate, true);

      const { data: rRowAfterDup } = await adminClient
        .from("riders")
        .select("online_earnings_payable_paise")
        .eq("id", riderId)
        .single();
      assertEquals(Number(rRowAfterDup?.online_earnings_payable_paise), 19600);

      // Out-of-order payment.failed webhook after capture -> safely ignored
      const lateFailEventId = `evt_ride_late_fail_${runSuffix}`;
      createdWebhookEventIds.push(lateFailEventId);
      const lateFailRaw = JSON.stringify({
        event: "payment.failed",
        payload: {
          payment: {
            entity: {
              id: `pay_ride_fail_${runSuffix}`,
              order_id: rideOrderId,
              amount: 20000,
              status: "failed",
              error_description: "Late failure event",
            },
          },
        },
      });
      const lateFailSig = await signRazorpayPayload(lateFailRaw, env.webhookSecret);
      const lateFailRes = await fetch(`${env.functionsUrl}/razorpay-webhook`, {
        method: "POST",
        headers: {
          Apikey: env.anonKey,
          "Content-Type": "application/json",
          "X-Razorpay-Signature": lateFailSig,
          "x-razorpay-event-id": lateFailEventId,
        },
        body: lateFailRaw,
      });
      assertEquals(lateFailRes.status, 200);

      const { data: rpAfterFail } = await adminClient
        .from("ride_payments")
        .select("status")
        .eq("id", ridePaymentId)
        .single();
      assertEquals(rpAfterFail?.status, "captured");
    });

    await t.step("2. Blocked Rider Commission Settlement via Razorpay Webhook unblocks set_rider_online_status(true)", async () => {
      const { error: blockErr } = await adminClient
        .from("riders")
        .update({
          unpaid_cash_rides_count: 5,
          commission_due_paise: 2500,
          is_dues_blocked: true,
          is_online: false,
        })
        .eq("id", riderId);
      if (blockErr) {
        throw new Error(`Failed to block rider: ${blockErr.message}`);
      }

      // Blocked rider cannot go online
      const { error: onlineBlockedErr } = await riderUser.client.rpc(
        "set_rider_online_status",
        { p_is_online: true },
      );
      assertExists(onlineBlockedErr);
      assertStringIncludes(
        onlineBlockedErr.message,
        "COMMISSION_DUES_LIMIT_REACHED",
      );

      // Create settlement order
      const commIdemKey = `comm-idem-${runSuffix}`;
      createdIdempotencyKeys.push(commIdemKey);
      const commRes = await fetch(
        `${env.functionsUrl}/create-commission-settlement-order`,
        {
          method: "POST",
          headers: {
            Apikey: env.anonKey,
            Authorization: `Bearer ${riderUser.accessToken}`,
            "Content-Type": "application/json",
            "Idempotency-Key": commIdemKey,
          },
          body: JSON.stringify({}),
        },
      );
      const commBody = await commRes.json();
      assertEquals(commRes.status, 201, JSON.stringify(commBody));
      assertEquals(commBody.data.amount_paise, 2500);
      assertEquals(commBody.data.rides_covered_count, 5);
      const commOrderId = commBody.data.razorpay_order_id as string;

      // Capture via signed webhook
      const commEvtId = `evt_comm_cap_${runSuffix}`;
      createdWebhookEventIds.push(commEvtId);
      const commRaw = JSON.stringify({
        event: "payment.captured",
        payload: {
          payment: {
            entity: {
              id: `pay_comm_${runSuffix}`,
              order_id: commOrderId,
              amount: 2500,
              currency: "INR",
              status: "captured",
            },
          },
        },
      });
      const commSig = await signRazorpayPayload(commRaw, env.webhookSecret);
      const whRes = await fetch(`${env.functionsUrl}/razorpay-webhook`, {
        method: "POST",
        headers: {
          Apikey: env.anonKey,
          "Content-Type": "application/json",
          "X-Razorpay-Signature": commSig,
          "x-razorpay-event-id": commEvtId,
        },
        body: commRaw,
      });
      const whBody = await whRes.json();
      assertEquals(whRes.status, 200, JSON.stringify(whBody));
      assertEquals(whBody.data.entity_type, "commission_settlement");
      assertEquals(whBody.data.outcome, "captured");

      // Refresh rider_locations updated_at so location freshness passes
      await adminClient
        .from("rider_locations")
        .update({ updated_at: new Date().toISOString() })
        .eq("rider_id", riderId);

      // Verify rider unblocked and can now go online
      const { data: unblockedRider } = await adminClient
        .from("riders")
        .select("commission_due_paise, unpaid_cash_rides_count, is_dues_blocked")
        .eq("id", riderId)
        .single();
      assertEquals(Number(unblockedRider?.commission_due_paise), 0);
      assertEquals(unblockedRider?.unpaid_cash_rides_count, 0);
      assertEquals(unblockedRider?.is_dues_blocked, false);

      const { data: onlineOk, error: onlineOkErr } = await riderUser.client.rpc(
        "set_rider_online_status",
        { p_is_online: true },
      );
      assertEquals(onlineOkErr, null);
      assertEquals(onlineOk?.is_online, true);
    });

    await t.step("3. Admin Manual Commission Settlement (RBAC, partial vs full unblocking, ledger & audit log)", async () => {
      await adminClient
        .from("riders")
        .update({
          unpaid_cash_rides_count: 5,
          commission_due_paise: 4000,
          is_dues_blocked: true,
          is_online: false,
        })
        .eq("id", riderId);

      // Non-admin denied
      const { error: nonAdminErr } = await passenger.client.rpc(
        "admin_record_rider_commission_settlement",
        {
          p_rider_id: riderId,
          p_amount_paise: 1000,
          p_notes: "Unauthorized attempt",
        },
      );
      assertExists(nonAdminErr);
      assertStringIncludes(nonAdminErr.message, "FORBIDDEN");

      // Partial settlement reduces dues without unblocking
      const { data: partialRes, error: partialErr } = await adminUser.client.rpc(
        "admin_record_rider_commission_settlement",
        {
          p_rider_id: riderId,
          p_amount_paise: 1500,
          p_notes: "Partial office cash handover #1",
        },
      );
      assertEquals(partialErr, null);
      assertEquals(Number(partialRes.rider.commission_due_paise), 2500);
      assertEquals(partialRes.rider.is_dues_blocked, true);

      // Remaining settlement clears dues, lifts block, writes ledger & audit log
      const { data: finalRes, error: finalErr } = await adminUser.client.rpc(
        "admin_record_rider_commission_settlement",
        {
          p_rider_id: riderId,
          p_amount_paise: 2500,
          p_notes: "Final office cash handover #2",
        },
      );
      assertEquals(finalErr, null);
      assertEquals(Number(finalRes.rider.commission_due_paise), 0);
      assertEquals(finalRes.rider.unpaid_cash_rides_count, 0);
      assertEquals(finalRes.rider.is_dues_blocked, false);
      assertExists(finalRes.audit_log_id);

      const { data: auditRow } = await adminClient
        .from("audit_logs")
        .select("action, entity_id")
        .eq("id", finalRes.audit_log_id)
        .single();
      assertEquals(auditRow?.action, "rider.commission_settled_manual");
      assertEquals(auditRow?.entity_id, riderId);
    });

    await t.step("4. Public Monetary Donations (80G validation, anon idempotency, receipt numbering & masked PAN)", async () => {
      // 80G without PAN/address -> 400 VALIDATION_ERROR
      const bad80gKey = `don-bad-${runSuffix}`;
      const badRes = await fetch(`${env.functionsUrl}/create-donation-order`, {
        method: "POST",
        headers: {
          Apikey: env.anonKey,
          "Content-Type": "application/json",
          "X-Turnstile-Token": turnstileTestToken,
          "Idempotency-Key": bad80gKey,
        },
        body: JSON.stringify({
          amount_paise: 100000,
          requires_80g: true,
          donor_name: "Priya Sen",
          donor_email: "priya@example.test",
        }),
      });
      const badBody = await badRes.json();
      assertEquals(badRes.status, 400);
      assertEquals(badBody.error.code, "VALIDATION_ERROR");

      // Valid anonymous 80G donation with Idempotency-Key
      const don80gKey = `don-80g-${runSuffix}`;
      createdIdempotencyKeys.push(don80gKey);
      const don80gPayload = {
        amount_paise: 100000,
        requires_80g: true,
        donor_name: "Ramesh Sharma",
        donor_email: "ramesh@example.test",
        donor_phone: "9876543210",
        donor_pan: "abcde1234f",
        donor_address: "12 MG Road, Silchar, Assam",
      };

      const donRes = await fetch(`${env.functionsUrl}/create-donation-order`, {
        method: "POST",
        headers: {
          Apikey: env.anonKey,
          "Content-Type": "application/json",
          "X-Turnstile-Token": turnstileTestToken,
          "Idempotency-Key": don80gKey,
        },
        body: JSON.stringify(don80gPayload),
      });
      const donBody = await donRes.json();
      assertEquals(donRes.status, 201, JSON.stringify(donBody));
      const don80gId = donBody.data.donation_id as string;
      const don80gOrderId = donBody.data.razorpay_order_id as string;
      createdDonationIds.push(don80gId);

      // Replay identical anonymous donation request
      const donReplayRes = await fetch(
        `${env.functionsUrl}/create-donation-order`,
        {
          method: "POST",
          headers: {
            Apikey: env.anonKey,
            "Content-Type": "application/json",
            "X-Turnstile-Token": turnstileTestToken,
            "Idempotency-Key": don80gKey,
          },
          body: JSON.stringify(don80gPayload),
        },
      );
      const donReplayBody = await donReplayRes.json();
      assertEquals(donReplayRes.status, 201);
      assertEquals(donReplayBody.data.donation_id, don80gId);
      assertEquals(donReplayBody.data.razorpay_order_id, don80gOrderId);

      // Different payload with same anonymous Idempotency-Key -> 409 IDEMPOTENCY_CONFLICT
      const donConflictRes = await fetch(
        `${env.functionsUrl}/create-donation-order`,
        {
          method: "POST",
          headers: {
            Apikey: env.anonKey,
            "Content-Type": "application/json",
            "X-Turnstile-Token": turnstileTestToken,
            "Idempotency-Key": don80gKey,
          },
          body: JSON.stringify({
            ...don80gPayload,
            amount_paise: 250000,
          }),
        },
      );
      const donConflictBody = await donConflictRes.json();
      assertEquals(donConflictRes.status, 409);
      assertEquals(donConflictBody.error.code, "IDEMPOTENCY_CONFLICT");

      // Capture 80G donation via signed webhook
      const don80gEvtId = `evt_don_80g_${runSuffix}`;
      createdWebhookEventIds.push(don80gEvtId);
      const don80gRaw = JSON.stringify({
        event: "payment.captured",
        payload: {
          payment: {
            entity: {
              id: `pay_don80g_${runSuffix}`,
              order_id: don80gOrderId,
              amount: 100000,
              currency: "INR",
              status: "captured",
            },
          },
        },
      });
      const don80gSig = await signRazorpayPayload(don80gRaw, env.webhookSecret);
      const don80gWhRes = await fetch(`${env.functionsUrl}/razorpay-webhook`, {
        method: "POST",
        headers: {
          Apikey: env.anonKey,
          "Content-Type": "application/json",
          "X-Razorpay-Signature": don80gSig,
          "x-razorpay-event-id": don80gEvtId,
        },
        body: don80gRaw,
      });
      const don80gWhBody = await don80gWhRes.json();
      assertEquals(don80gWhRes.status, 200, JSON.stringify(don80gWhBody));
      assertMatch(
        don80gWhBody.data.result.receipt_number,
        /^DF-80G-\d{4}-\d{6}$/,
      );

      // Public receipt RPC returns masked PAN and zero raw PII
      const { data: receipt80g, error: receipt80gErr } = await anonClient.rpc(
        "get_donation_receipt",
        {
          p_donation_id: don80gId,
          p_razorpay_order_id: don80gOrderId,
        },
      );
      assertEquals(receipt80gErr, null);
      assertEquals(receipt80g.donor_pan_masked, "XXXXX1234X");
      assertEquals(receipt80g.requires_80g, true);
      assertEquals("donor_pan" in receipt80g, false);
      assertEquals("donor_email" in receipt80g, false);
      assertEquals("donor_phone" in receipt80g, false);

      // Mismatched order ID returns NOT_FOUND
      const { error: mismatchErr } = await anonClient.rpc(
        "get_donation_receipt",
        {
          p_donation_id: don80gId,
          p_razorpay_order_id: "order_mismatched_999",
        },
      );
      assertExists(mismatchErr);
      assertStringIncludes(mismatchErr.message, "NOT_FOUND");

      // Non-80G anonymous donation -> DF-DON-YYYY-NNNNNN + donor_pan_masked: null
      const donAnonKey = `don-anon-${runSuffix}`;
      createdIdempotencyKeys.push(donAnonKey);
      const donAnonRes = await fetch(
        `${env.functionsUrl}/create-donation-order`,
        {
          method: "POST",
          headers: {
            Apikey: env.anonKey,
            "Content-Type": "application/json",
            "X-Turnstile-Token": turnstileTestToken,
            "Idempotency-Key": donAnonKey,
          },
          body: JSON.stringify({
            amount_paise: 50000,
            requires_80g: false,
          }),
        },
      );
      const donAnonBody = await donAnonRes.json();
      assertEquals(donAnonRes.status, 201, JSON.stringify(donAnonBody));
      const donAnonId = donAnonBody.data.donation_id as string;
      const donAnonOrderId = donAnonBody.data.razorpay_order_id as string;
      createdDonationIds.push(donAnonId);

      const donAnonEvtId = `evt_don_anon_${runSuffix}`;
      createdWebhookEventIds.push(donAnonEvtId);
      const donAnonRaw = JSON.stringify({
        event: "payment.captured",
        payload: {
          payment: {
            entity: {
              id: `pay_donanon_${runSuffix}`,
              order_id: donAnonOrderId,
              amount: 50000,
              currency: "INR",
              status: "captured",
            },
          },
        },
      });
      const donAnonSig = await signRazorpayPayload(donAnonRaw, env.webhookSecret);
      const donAnonWhRes = await fetch(
        `${env.functionsUrl}/razorpay-webhook`,
        {
          method: "POST",
          headers: {
            Apikey: env.anonKey,
            "Content-Type": "application/json",
            "X-Razorpay-Signature": donAnonSig,
            "x-razorpay-event-id": donAnonEvtId,
          },
          body: donAnonRaw,
        },
      );
      const donAnonWhBody = await donAnonWhRes.json();
      assertEquals(donAnonWhRes.status, 200);
      assertMatch(
        donAnonWhBody.data.result.receipt_number,
        /^DF-DON-\d{4}-\d{6}$/,
      );

      const { data: receiptAnon, error: receiptAnonErr } = await anonClient.rpc(
        "get_donation_receipt",
        {
          p_donation_id: donAnonId,
          p_razorpay_order_id: donAnonOrderId,
        },
      );
      assertEquals(receiptAnonErr, null);
      assertEquals(receiptAnon.donor_pan_masked, null);
      assertEquals(receiptAnon.donor_name, "Anonymous Well-Wisher");
    });

    await t.step("5. Reconciliation authorization/capture & direct settle_* RPC denial for anon/authenticated", async () => {
      // Logged-in user creates a donation order so ownership can be tested in reconcile-razorpay-order
      const authDonKey = `don-auth-rec-${runSuffix}`;
      createdIdempotencyKeys.push(authDonKey);
      const authDonRes = await fetch(
        `${env.functionsUrl}/create-donation-order`,
        {
          method: "POST",
          headers: {
            Apikey: env.anonKey,
            Authorization: `Bearer ${passenger.accessToken}`,
            "Content-Type": "application/json",
            "X-Turnstile-Token": turnstileTestToken,
            "Idempotency-Key": authDonKey,
          },
          body: JSON.stringify({
            amount_paise: 50000,
            requires_80g: false,
            donor_name: "Authenticated Donor",
          }),
        },
      );
      const authDonBody = await authDonRes.json();
      assertEquals(authDonRes.status, 201);
      const authDonId = authDonBody.data.donation_id as string;
      const authDonOrderId = authDonBody.data.razorpay_order_id as string;
      createdDonationIds.push(authDonId);

      // Unrelated user cannot reconcile -> 403 FORBIDDEN
      const forbidRes = await fetch(
        `${env.functionsUrl}/reconcile-razorpay-order`,
        {
          method: "POST",
          headers: {
            Apikey: env.anonKey,
            Authorization: `Bearer ${unrelatedUser.accessToken}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            entity_type: "donation",
            razorpay_order_id: authDonOrderId,
          }),
        },
      );
      const forbidBody = await forbidRes.json();
      assertEquals(forbidRes.status, 403);
      assertEquals(forbidBody.error.code, "FORBIDDEN");

      // Owner reconciles (in local mock mode transitions to captured; in staging queries Razorpay API cleanly)
      const reconcileRes = await fetch(
        `${env.functionsUrl}/reconcile-razorpay-order`,
        {
          method: "POST",
          headers: {
            Apikey: env.anonKey,
            Authorization: `Bearer ${passenger.accessToken}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            entity_type: "donation",
            razorpay_order_id: authDonOrderId,
            ...(env.razorpayMockMode ? { mock_status: "captured" } : {}),
          }),
        },
      );
      const reconcileBody = await reconcileRes.json();
      assertEquals(reconcileRes.status, 200, JSON.stringify(reconcileBody));
      assertEquals(reconcileBody.ok, true);
      assertEquals(reconcileBody.data.reconciled, true);
      if (env.razorpayMockMode) {
        assertEquals(reconcileBody.data.status, "captured");
      } else {
        assertEquals(reconcileBody.data.status, "created");
      }

      // Direct anon & authenticated calls to service_role-only settle_* RPCs must fail
      for (const rpcName of [
        "settle_ride_payment_capture",
        "settle_commission_payment_capture",
        "settle_donation_capture",
      ]) {
        const { error: anonRpcErr } = await anonClient.rpc(rpcName, {
          p_razorpay_order_id: authDonOrderId,
          p_razorpay_payment_id: "pay_bypass_attempt",
          p_amount_paise: 50000,
        });
        assertExists(anonRpcErr);
        assertNotEquals(anonRpcErr.message, "");

        const { error: authRpcErr } = await passenger.client.rpc(rpcName, {
          p_razorpay_order_id: authDonOrderId,
          p_razorpay_payment_id: "pay_bypass_attempt",
          p_amount_paise: 50000,
        });
        assertExists(authRpcErr);
        assertNotEquals(authRpcErr.message, "");
      }
    });
  } finally {
    await adminClient
      .from("rate_limits")
      .delete()
      .like("bucket_key", "create-donation-order:%");

    if (createdIdempotencyKeys.length > 0) {
      await adminClient
        .from("idempotency_keys")
        .delete()
        .in("idempotency_key", createdIdempotencyKeys);
    }
    if (createdWebhookEventIds.length > 0) {
      await adminClient
        .from("webhook_events")
        .delete()
        .in("event_id", createdWebhookEventIds);
    }
    if (createdDonationIds.length > 0) {
      await adminClient.from("donations").delete().in("id", createdDonationIds);
    }
    if (createdRidePaymentIds.length > 0) {
      await adminClient
        .from("ride_payments")
        .delete()
        .in("id", createdRidePaymentIds);
    }
    for (const uid of createdUserIds) {
      await adminClient.auth.admin.deleteUser(uid).catch(() => {});
    }
  }
});
