import {
  assertEquals,
  assertExists,
  assertStringIncludes,
} from "jsr:@std/assert@1";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

interface TestEnv {
  apiUrl: string;
  functionsUrl: string;
  anonKey: string;
  serviceRoleKey: string;
  webhookSecret: string;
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
  const webhookSecret = Deno.env.get("RAZORPAY_WEBHOOK_SECRET")?.trim() || "";

  if (!apiUrl || !anonKey || !serviceRoleKey || !webhookSecret) {
    throw new Error(
      "Missing SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY, or RAZORPAY_WEBHOOK_SECRET in test environment.",
    );
  }

  return {
    apiUrl,
    functionsUrl,
    anonKey,
    serviceRoleKey,
    webhookSecret,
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

function randomIndianPhone(): string {
  const suffix = Math.floor(10000000 + Math.random() * 89999999);
  return `+9198${suffix}`;
}

async function createApprovedRider(
  adminClient: SupabaseClient,
  opts: {
    userId: string;
    fullName: string;
    vehicleSuffix: string;
    lat: number;
    lng: number;
  },
): Promise<{ riderId: string; applicationId: string }> {
  const { data: app, error: appErr } = await adminClient
    .from("rider_applications")
    .insert({
      user_id: opts.userId,
      full_name: opts.fullName,
      phone: randomIndianPhone(),
      city_area: "Silchar",
      vehicle_number: `AS11P11${opts.vehicleSuffix}`,
      vehicle_type: "basic_life_support",
      driving_license_number: `DL-P11-${opts.vehicleSuffix}`,
      status: "approved",
      source: "mobile_app",
    })
    .select("id")
    .single();
  if (appErr || !app) {
    throw new Error(`Failed to create rider application: ${appErr?.message}`);
  }

  const { data: rider, error: riderErr } = await adminClient
    .from("riders")
    .insert({
      user_id: opts.userId,
      application_id: app.id,
      approval_status: "approved",
      vehicle_number: `AS11P11${opts.vehicleSuffix}`,
      vehicle_type: "basic_life_support",
      driving_license_number: `DL-P11-${opts.vehicleSuffix}`,
      is_online: true,
    })
    .select("id")
    .single();
  if (riderErr || !rider) {
    throw new Error(`Failed to create rider: ${riderErr?.message}`);
  }

  const { error: locErr } = await adminClient
    .from("rider_locations")
    .upsert({
      rider_id: rider.id,
      latitude: opts.lat,
      longitude: opts.lng,
      location: `POINT(${opts.lng} ${opts.lat})`,
      updated_at: new Date().toISOString(),
    });
  if (locErr) {
    throw new Error(`Failed to upsert rider location: ${locErr.message}`);
  }

  return { riderId: rider.id, applicationId: app.id };
}

Deno.test("Phase 11 E2E: Legacy Reconciliation Fixture & Intake Mode Compatibility Gates", async (t) => {
  const env = resolveTestEnv();
  const adminClient = createClient(
    env.apiUrl,
    env.serviceRoleKey,
    CLIENT_OPTIONS,
  );
  const anonClient = createClient(env.apiUrl, env.anonKey, CLIENT_OPTIONS);

  const runSuffix = crypto.randomUUID().slice(0, 8).toUpperCase();
  const createdUserIds: string[] = [];
  const createdRiderIds: string[] = [];
  const createdApplicationIds: string[] = [];
  const createdBookingIds: string[] = [];
  const createdRidePaymentIds: string[] = [];
  const createdWebhookEventIds: string[] = [];
  const createdIdempotencyKeys: string[] = [];

  const { data: initialSettings, error: settingsErr } = await adminClient
    .from("service_settings")
    .select("intake_mode, commission_rate_bps")
    .eq("id", 1)
    .single();
  if (settingsErr || !initialSettings) {
    throw new Error(`Failed to read service_settings: ${settingsErr?.message}`);
  }

  const PICKUP = { lat: 24.8333, lng: 92.7789 };
  const DEST = { lat: 24.8683, lng: 92.7889 };

  let adminUser!: UserSession;
  let passenger1!: UserSession;
  let passenger2!: UserSession;
  let passenger3!: UserSession;
  let passenger4!: UserSession;
  let rider1User!: UserSession;
  let rider2User!: UserSession;
  let rider3User!: UserSession;

  let rider1Id = "";
  let rider2Id = "";
  let rider3Id = "";

  try {
    // Ensure baseline starts in legacy mode
    if (initialSettings.intake_mode !== "legacy") {
      await adminClient
        .from("service_settings")
        .update({ intake_mode: "legacy" })
        .eq("id", 1);
    }

    adminUser = await createUserSession(env, adminClient, {
      email: `p11-admin-${runSuffix}@example.test`,
      fullName: "Phase11 Admin",
      role: "admin",
    });
    createdUserIds.push(adminUser.id);

    passenger1 = await createUserSession(env, adminClient, {
      email: `p11-u1-${runSuffix}@example.test`,
      fullName: "Phase11 User 1",
    });
    createdUserIds.push(passenger1.id);

    passenger2 = await createUserSession(env, adminClient, {
      email: `p11-u2-${runSuffix}@example.test`,
      fullName: "Phase11 User 2",
    });
    createdUserIds.push(passenger2.id);

    passenger3 = await createUserSession(env, adminClient, {
      email: `p11-u3-${runSuffix}@example.test`,
      fullName: "Phase11 User 3",
    });
    createdUserIds.push(passenger3.id);

    passenger4 = await createUserSession(env, adminClient, {
      email: `p11-u4-${runSuffix}@example.test`,
      fullName: "Phase11 User 4",
    });
    createdUserIds.push(passenger4.id);

    rider1User = await createUserSession(env, adminClient, {
      email: `p11-r1-${runSuffix}@example.test`,
      fullName: "Phase11 Rider 1",
    });
    createdUserIds.push(rider1User.id);

    rider2User = await createUserSession(env, adminClient, {
      email: `p11-r2-${runSuffix}@example.test`,
      fullName: "Phase11 Rider 2",
    });
    createdUserIds.push(rider2User.id);

    rider3User = await createUserSession(env, adminClient, {
      email: `p11-r3-${runSuffix}@example.test`,
      fullName: "Phase11 Rider 3",
    });
    createdUserIds.push(rider3User.id);

    const r1 = await createApprovedRider(adminClient, {
      userId: rider1User.id,
      fullName: "Phase11 Rider 1",
      vehicleSuffix: `A${runSuffix.slice(0, 4)}`,
      lat: 24.834,
      lng: 92.779,
    });
    rider1Id = r1.riderId;
    createdRiderIds.push(r1.riderId);
    createdApplicationIds.push(r1.applicationId);

    const r2 = await createApprovedRider(adminClient, {
      userId: rider2User.id,
      fullName: "Phase11 Rider 2",
      vehicleSuffix: `B${runSuffix.slice(0, 4)}`,
      lat: 24.8345,
      lng: 92.7795,
    });
    rider2Id = r2.riderId;
    createdRiderIds.push(r2.riderId);
    createdApplicationIds.push(r2.applicationId);

    const r3 = await createApprovedRider(adminClient, {
      userId: rider3User.id,
      fullName: "Phase11 Rider 3",
      vehicleSuffix: `C${runSuffix.slice(0, 4)}`,
      lat: 24.835,
      lng: 92.78,
    });
    rider3Id = r3.riderId;
    createdRiderIds.push(r3.riderId);
    createdApplicationIds.push(r3.applicationId);

    let openOfferBookingId = "";
    let openOfferId = "";
    let activeRideBookingId = "";
    let completedCashBookingId = "";
    let onlineBookingId = "";
    let onlinePaymentOrderId = "";

    await t.step("11.1 Reconcile fixture: open offer, active ride, completed cash trip & captured online payment", async () => {
      // 1. Open offer via legacy create-booking Edge Function
      const createIdem = `p11-create-${runSuffix}`;
      createdIdempotencyKeys.push(createIdem);
      const createRes = await fetch(`${env.functionsUrl}/create-booking`, {
        method: "POST",
        headers: {
          Apikey: env.anonKey,
          Authorization: `Bearer ${passenger1.accessToken}`,
          "Content-Type": "application/json",
          "Idempotency-Key": createIdem,
        },
        body: JSON.stringify({
          pickup: PICKUP,
          pickup_address: "Silchar Medical College, Silchar",
          destination: DEST,
          destination_address: "Tarapur, Silchar",
          payment_method: "cash",
        }),
      });
      const createJson = await createRes.json();
      assertEquals(createRes.status, 201, JSON.stringify(createJson));
      openOfferBookingId = createJson.data.booking.id as string;
      createdBookingIds.push(openOfferBookingId);
      assertEquals(createJson.data.booking.status, "offering");
      assertEquals(createJson.data.offers.length >= 1, true);
      openOfferId = createJson.data.offers[0].id as string;

      // 2. Active ride (in_progress) assigned to rider2
      const { data: activeRow, error: activeErr } = await adminClient
        .from("bookings")
        .insert({
          booking_code: `DF-P11-ACT-${runSuffix}`,
          user_id: passenger2.id,
          assigned_rider_id: rider2Id,
          status: "in_progress",
          dispatch_mode: "auto",
          payment_method: "cash",
          pickup_lat: PICKUP.lat,
          pickup_lng: PICKUP.lng,
          pickup_location: `SRID=4326;POINT(${PICKUP.lng} ${PICKUP.lat})`,
          pickup_address: "Club Road, Silchar",
          destination_lat: DEST.lat,
          destination_lng: DEST.lng,
          destination_location: `SRID=4326;POINT(${DEST.lng} ${DEST.lat})`,
          destination_address: "Civil Hospital, Silchar",
          estimated_distance_meters: 4000,
          per_km_rate_paise_snapshot: 1000,
          base_fare_paise_snapshot: 0,
          estimated_fare_paise: 10000,
          agreed_fare_paise: 10000,
          commission_rate_bps_snapshot: initialSettings.commission_rate_bps,
        })
        .select("id")
        .single();
      assertEquals(activeErr, null);
      activeRideBookingId = activeRow!.id as string;
      createdBookingIds.push(activeRideBookingId);

      // 3. Completed cash trip (10,000 paise) -> ledger accrual via transition_ride_status
      const { data: cashRow, error: cashErr } = await adminClient
        .from("bookings")
        .insert({
          booking_code: `DF-P11-CSH-${runSuffix}`,
          user_id: passenger3.id,
          assigned_rider_id: rider1Id,
          status: "in_progress",
          dispatch_mode: "auto",
          payment_method: "cash",
          pickup_lat: PICKUP.lat,
          pickup_lng: PICKUP.lng,
          pickup_location: `SRID=4326;POINT(${PICKUP.lng} ${PICKUP.lat})`,
          pickup_address: "Rangirkhari, Silchar",
          destination_lat: DEST.lat,
          destination_lng: DEST.lng,
          destination_location: `SRID=4326;POINT(${DEST.lng} ${DEST.lat})`,
          destination_address: "Link Road, Silchar",
          estimated_distance_meters: 4000,
          per_km_rate_paise_snapshot: 1000,
          base_fare_paise_snapshot: 0,
          estimated_fare_paise: 10000,
          agreed_fare_paise: 10000,
          commission_rate_bps_snapshot: initialSettings.commission_rate_bps,
        })
        .select("id")
        .single();
      assertEquals(cashErr, null);
      completedCashBookingId = cashRow!.id as string;
      createdBookingIds.push(completedCashBookingId);

      const { data: cashCompleteData, error: cashCompleteErr } = await rider1User
        .client.rpc("transition_ride_status", {
          p_booking_id: completedCashBookingId,
          p_next_status: "completed",
          p_rider_reported_fare_paise: 10000,
        });
      assertEquals(cashCompleteErr, null);
      const expectedCashComm = Math.round(
        (10000 * initialSettings.commission_rate_bps) / 10000,
      );
      assertEquals(
        cashCompleteData.commission_posted.commission_amount_paise,
        expectedCashComm,
      );

      // 4. Online ride booking (20,000 paise) -> order created (captured in paused mode below or verified here)
      const { data: onlineRow, error: onlineErr } = await adminClient
        .from("bookings")
        .insert({
          booking_code: `DF-P11-ONL-${runSuffix}`,
          user_id: passenger4.id,
          assigned_rider_id: rider3Id,
          status: "completed",
          dispatch_mode: "auto",
          payment_method: "online",
          pickup_lat: PICKUP.lat,
          pickup_lng: PICKUP.lng,
          pickup_location: `SRID=4326;POINT(${PICKUP.lng} ${PICKUP.lat})`,
          pickup_address: "Ambicapatty, Silchar",
          destination_lat: DEST.lat,
          destination_lng: DEST.lng,
          destination_location: `SRID=4326;POINT(${DEST.lng} ${DEST.lat})`,
          destination_address: "Tarapur, Silchar",
          estimated_distance_meters: 5000,
          per_km_rate_paise_snapshot: 1000,
          base_fare_paise_snapshot: 0,
          estimated_fare_paise: 20000,
          agreed_fare_paise: 20000,
          commission_rate_bps_snapshot: 200,
        })
        .select("id")
        .single();
      assertEquals(onlineErr, null);
      onlineBookingId = onlineRow!.id as string;
      createdBookingIds.push(onlineBookingId);

      const payIdem = `p11-pay-${runSuffix}`;
      createdIdempotencyKeys.push(payIdem);
      const payOrderRes = await fetch(
        `${env.functionsUrl}/create-ride-payment-order`,
        {
          method: "POST",
          headers: {
            Apikey: env.anonKey,
            Authorization: `Bearer ${passenger4.accessToken}`,
            "Content-Type": "application/json",
            "Idempotency-Key": payIdem,
          },
          body: JSON.stringify({ booking_id: onlineBookingId }),
        },
      );
      const payOrderJson = await payOrderRes.json();
      assertEquals(payOrderRes.status, 201, JSON.stringify(payOrderJson));
      onlinePaymentOrderId = payOrderJson.data.razorpay_order_id as string;
      createdRidePaymentIds.push(payOrderJson.data.ride_payment_id as string);

      // Capture online payment via signed razorpay-webhook
      const evtId = `evt_p11_cap_${runSuffix}`;
      createdWebhookEventIds.push(evtId);
      const rawWebhook = JSON.stringify({
        event: "payment.captured",
        payload: {
          payment: {
            entity: {
              id: `pay_p11_${runSuffix}`,
              order_id: onlinePaymentOrderId,
              amount: 20000,
              currency: "INR",
              status: "captured",
            },
          },
        },
      });
      const sig = await signRazorpayPayload(rawWebhook, env.webhookSecret);
      const webhookRes = await fetch(`${env.functionsUrl}/razorpay-webhook`, {
        method: "POST",
        headers: {
          Apikey: env.anonKey,
          "Content-Type": "application/json",
          "X-Razorpay-Signature": sig,
          "x-razorpay-event-id": evtId,
        },
        body: rawWebhook,
      });
      assertEquals(webhookRes.status, 200);

      // Reconcile fixture counts & ledger totals across our 4 bookings
      const { data: fixtureBookings } = await adminClient
        .from("bookings")
        .select("id, status, payment_method, ride_payment_status, commission_amount_paise")
        .in("id", [
          openOfferBookingId,
          activeRideBookingId,
          completedCashBookingId,
          onlineBookingId,
        ]);
      assertEquals(fixtureBookings?.length, 4);

      const statusCounts = (fixtureBookings ?? []).reduce<Record<string, number>>(
        (acc, row) => {
          const st = row.status as string;
          acc[st] = (acc[st] ?? 0) + 1;
          return acc;
        },
        {},
      );
      assertEquals(statusCounts, {
        offering: 1,
        in_progress: 1,
        completed: 2,
      });

      const { data: fixtureOffers } = await adminClient
        .from("booking_offers")
        .select("id, status")
        .eq("booking_id", openOfferBookingId);
      assertEquals(
        fixtureOffers?.some((o) => o.status === "pending"),
        true,
      );

      const { data: fixtureLedgers } = await adminClient
        .from("rider_commission_ledger")
        .select("entry_type, commission_delta_paise, rider_net_earnings_delta_paise, unpaid_cash_rides_delta")
        .in("booking_id", [completedCashBookingId, onlineBookingId]);
      assertEquals(fixtureLedgers?.length, 2);

      const cashLedger = fixtureLedgers?.find((l) =>
        l.entry_type === "cash_ride_commission"
      );
      const onlineLedger = fixtureLedgers?.find((l) =>
        l.entry_type === "online_ride_commission"
      );
      assertEquals(Number(cashLedger?.commission_delta_paise), expectedCashComm);
      assertEquals(cashLedger?.unpaid_cash_rides_delta, 1);
      assertEquals(Number(onlineLedger?.commission_delta_paise), 0);
      assertEquals(Number(onlineLedger?.rider_net_earnings_delta_paise), 19600);

      console.info("Phase 11.1 fixture reconciled", {
        statusCounts,
        cashCommissionPaise: expectedCashComm,
        onlineCommissionPaise: 400,
        onlineRiderNetPaise: 19600,
      });
    });

    await t.step("11.2 Compatibility controls: intake_mode gates, direct RPCs, Edge endpoints & active commitment preservation", async () => {
      // 1. Default mode is legacy & exposed via public_service_settings
      const { data: pubLegacy, error: pubLegacyErr } = await anonClient
        .from("public_service_settings")
        .select("intake_mode")
        .single();
      assertEquals(pubLegacyErr, null);
      assertEquals(pubLegacy?.intake_mode, "legacy");

      // Non-admin and anon cannot switch intake_mode
      const { error: nonAdminErr } = await passenger1.client.rpc(
        "admin_update_service_settings",
        { p_payload: { intake_mode: "paused" } },
      );
      assertExists(nonAdminErr);
      assertStringIncludes(nonAdminErr.message, "FORBIDDEN");

      const { error: invalidModeErr } = await adminUser.client.rpc(
        "admin_update_service_settings",
        { p_payload: { intake_mode: "hybrid" } },
      );
      assertExists(invalidModeErr);
      assertStringIncludes(invalidModeErr.message, "VALIDATION_ERROR");

      // In legacy mode, V2 gate helper rejects with CLIENT_UPGRADE_REQUIRED
      const { error: v2InLegacyErr } = await adminClient.rpc(
        "assert_v2_intake_enabled",
      );
      assertExists(v2InLegacyErr);
      assertStringIncludes(v2InLegacyErr.message, "CLIENT_UPGRADE_REQUIRED");

      // 2. Switch to PAUSED
      const { data: pauseRes, error: pauseErr } = await adminUser.client.rpc(
        "admin_update_service_settings",
        { p_payload: { intake_mode: "paused" } },
      );
      assertEquals(pauseErr, null);
      assertEquals(pauseRes.updated, true);
      assertEquals(pauseRes.settings.intake_mode, "paused");

      // Edge create-booking rejected with 409 INTAKE_PAUSED
      const pausedCreateIdem = `p11-paused-${runSuffix}`;
      createdIdempotencyKeys.push(pausedCreateIdem);
      const pausedCreateRes = await fetch(
        `${env.functionsUrl}/create-booking`,
        {
          method: "POST",
          headers: {
            Apikey: env.anonKey,
            Authorization: `Bearer ${passenger3.accessToken}`,
            "Content-Type": "application/json",
            "Idempotency-Key": pausedCreateIdem,
          },
          body: JSON.stringify({
            pickup: PICKUP,
            pickup_address: "Paused Pickup, Silchar",
            destination: DEST,
            destination_address: "Paused Dest, Silchar",
            payment_method: "cash",
          }),
        },
      );
      assertEquals(pausedCreateRes.status, 409);
      assertEquals((await pausedCreateRes.json()).error.code, "INTAKE_PAUSED");

      // Direct RPC create_booking_and_dispatch_wave rejected with INTAKE_PAUSED
      const { error: directCreatePausedErr } = await passenger3.client.rpc(
        "create_booking_and_dispatch_wave",
        {
          p_pickup_lat: PICKUP.lat,
          p_pickup_lng: PICKUP.lng,
          p_pickup_address: "Direct RPC Pickup, Silchar",
          p_destination_lat: DEST.lat,
          p_destination_lng: DEST.lng,
          p_destination_address: "Direct RPC Dest, Silchar",
          p_payment_method: "cash",
        },
      );
      assertExists(directCreatePausedErr);
      assertStringIncludes(directCreatePausedErr.message, "INTAKE_PAUSED");

      // Direct V2 gate rejected with INTAKE_PAUSED
      const { error: v2PausedErr } = await adminClient.rpc(
        "assert_v2_intake_enabled",
      );
      assertExists(v2PausedErr);
      assertStringIncludes(v2PausedErr.message, "INTAKE_PAUSED");

      // Direct dispatch_next_booking_wave on a fresh un-waved booking rejected with INTAKE_PAUSED
      const { data: freshReqRow } = await adminClient
        .from("bookings")
        .insert({
          booking_code: `DF-P11-FRSH-${runSuffix}`,
          user_id: passenger3.id,
          status: "requested",
          current_wave: 0,
          dispatch_mode: "auto",
          payment_method: "cash",
          pickup_lat: PICKUP.lat,
          pickup_lng: PICKUP.lng,
          pickup_location: `SRID=4326;POINT(${PICKUP.lng} ${PICKUP.lat})`,
          pickup_address: "Fresh Unwaved Pickup",
          destination_lat: DEST.lat,
          destination_lng: DEST.lng,
          destination_location: `SRID=4326;POINT(${DEST.lng} ${DEST.lat})`,
          destination_address: "Fresh Unwaved Dest",
          estimated_distance_meters: 4000,
          per_km_rate_paise_snapshot: 1000,
          base_fare_paise_snapshot: 0,
          estimated_fare_paise: 10000,
          agreed_fare_paise: 10000,
          commission_rate_bps_snapshot: 200,
        })
        .select("id")
        .single();
      const freshReqBookingId = freshReqRow!.id as string;
      createdBookingIds.push(freshReqBookingId);

      const { error: wavePausedErr } = await adminClient.rpc(
        "dispatch_next_booking_wave",
        { p_booking_id: freshReqBookingId },
      );
      assertExists(wavePausedErr);
      assertStringIncludes(wavePausedErr.message, "INTAKE_PAUSED");

      // Verify audit_logs recorded intake_mode = paused
      const { data: pauseAudit } = await adminClient
        .from("audit_logs")
        .select("action, after_state")
        .eq("action", "service_settings.updated")
        .order("created_at", { ascending: false })
        .limit(1)
        .single();
      assertEquals(pauseAudit?.after_state?.intake_mode, "paused");

      // Existing commitments & payment callbacks STILL WORK while PAUSED:
      // (a) Pre-pause open offer can be rejected via respond-booking-offer during drain (200)
      const rejectPausedRes = await fetch(
        `${env.functionsUrl}/respond-booking-offer`,
        {
          method: "POST",
          headers: {
            Apikey: env.anonKey,
            Authorization: `Bearer ${rider1User.accessToken}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            offer_id: openOfferId,
            action: "reject",
            reason: "Draining open offer during pause",
          }),
        },
      );
      assertEquals(rejectPausedRes.status, 200);

      // (b) Active ride progresses to completed via update-ride-status Edge Function
      const activeCompleteRes = await fetch(
        `${env.functionsUrl}/update-ride-status`,
        {
          method: "POST",
          headers: {
            Apikey: env.anonKey,
            Authorization: `Bearer ${rider2User.accessToken}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            booking_id: activeRideBookingId,
            next_status: "completed",
            rider_reported_fare_paise: 10000,
          }),
        },
      );
      assertEquals(activeCompleteRes.status, 200);
      assertEquals(
        (await activeCompleteRes.json()).data.booking.status,
        "completed",
      );

      // (c) Existing pre-pause booking can be cancelled via cancel-booking during drain
      const cancelPausedRes = await fetch(`${env.functionsUrl}/cancel-booking`, {
        method: "POST",
        headers: {
          Apikey: env.anonKey,
          Authorization: `Bearer ${passenger1.accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          booking_id: openOfferBookingId,
          reason: "Cancelled during pause drain",
        }),
      });
      assertEquals(cancelPausedRes.status, 200);
      assertEquals(
        (await cancelPausedRes.json()).data.booking.status,
        "cancelled_by_user",
      );

      // (d) Payment callback (reconcile + webhook) works while paused
      const { data: onlinePausedRow } = await adminClient
        .from("bookings")
        .insert({
          booking_code: `DF-P11-PAUSED-PAY-${runSuffix}`,
          user_id: passenger4.id,
          assigned_rider_id: rider3Id,
          status: "in_progress",
          dispatch_mode: "auto",
          payment_method: "online",
          pickup_lat: PICKUP.lat,
          pickup_lng: PICKUP.lng,
          pickup_location: `SRID=4326;POINT(${PICKUP.lng} ${PICKUP.lat})`,
          pickup_address: "Paused Online Pickup",
          destination_lat: DEST.lat,
          destination_lng: DEST.lng,
          destination_location: `SRID=4326;POINT(${DEST.lng} ${DEST.lat})`,
          destination_address: "Paused Online Dest",
          estimated_distance_meters: 4000,
          per_km_rate_paise_snapshot: 1000,
          base_fare_paise_snapshot: 0,
          estimated_fare_paise: 15000,
          agreed_fare_paise: 15000,
          commission_rate_bps_snapshot: 200,
        })
        .select("id")
        .single();
      const pausedOnlineBookingId = onlinePausedRow!.id as string;
      createdBookingIds.push(pausedOnlineBookingId);

      const pausedPayIdem = `p11-ppay-${runSuffix}`;
      createdIdempotencyKeys.push(pausedPayIdem);
      const pausedPayOrderRes = await fetch(
        `${env.functionsUrl}/create-ride-payment-order`,
        {
          method: "POST",
          headers: {
            Apikey: env.anonKey,
            Authorization: `Bearer ${passenger4.accessToken}`,
            "Content-Type": "application/json",
            "Idempotency-Key": pausedPayIdem,
          },
          body: JSON.stringify({ booking_id: pausedOnlineBookingId }),
        },
      );
      const pausedPayOrderJson = await pausedPayOrderRes.json();
      assertEquals(pausedPayOrderRes.status, 201);
      createdRidePaymentIds.push(
        pausedPayOrderJson.data.ride_payment_id as string,
      );

      const pausedEvtId = `evt_p11_paused_${runSuffix}`;
      createdWebhookEventIds.push(pausedEvtId);
      const pausedRawWebhook = JSON.stringify({
        event: "payment.captured",
        payload: {
          payment: {
            entity: {
              id: `pay_p11_paused_${runSuffix}`,
              order_id: pausedPayOrderJson.data.razorpay_order_id,
              amount: 15000,
              currency: "INR",
              status: "captured",
            },
          },
        },
      });
      const pausedSig = await signRazorpayPayload(
        pausedRawWebhook,
        env.webhookSecret,
      );
      const pausedWebhookRes = await fetch(
        `${env.functionsUrl}/razorpay-webhook`,
        {
          method: "POST",
          headers: {
            Apikey: env.anonKey,
            "Content-Type": "application/json",
            "X-Razorpay-Signature": pausedSig,
            "x-razorpay-event-id": pausedEvtId,
          },
          body: pausedRawWebhook,
        },
      );
      assertEquals(pausedWebhookRes.status, 200);

      // 3. Switch to V2
      const { data: v2Res, error: v2SwitchErr } = await adminUser.client.rpc(
        "admin_update_service_settings",
        { p_payload: { intake_mode: "v2" } },
      );
      assertEquals(v2SwitchErr, null);
      assertEquals(v2Res.settings.intake_mode, "v2");

      // Edge create-booking rejected with 409 CLIENT_UPGRADE_REQUIRED
      const v2CreateIdem = `p11-v2-${runSuffix}`;
      createdIdempotencyKeys.push(v2CreateIdem);
      const v2CreateRes = await fetch(`${env.functionsUrl}/create-booking`, {
        method: "POST",
        headers: {
          Apikey: env.anonKey,
          Authorization: `Bearer ${passenger3.accessToken}`,
          "Content-Type": "application/json",
          "Idempotency-Key": v2CreateIdem,
        },
        body: JSON.stringify({
          pickup: PICKUP,
          pickup_address: "V2 Blocked Pickup, Silchar",
          destination: DEST,
          destination_address: "V2 Blocked Dest, Silchar",
          payment_method: "cash",
        }),
      });
      assertEquals(v2CreateRes.status, 409);
      assertEquals(
        (await v2CreateRes.json()).error.code,
        "CLIENT_UPGRADE_REQUIRED",
      );

      // Direct RPC create_booking_and_dispatch_wave rejected with CLIENT_UPGRADE_REQUIRED
      const { error: directCreateV2Err } = await passenger3.client.rpc(
        "create_booking_and_dispatch_wave",
        {
          p_pickup_lat: PICKUP.lat,
          p_pickup_lng: PICKUP.lng,
          p_pickup_address: "Direct V2 Blocked Pickup",
          p_destination_lat: DEST.lat,
          p_destination_lng: DEST.lng,
          p_destination_address: "Direct V2 Blocked Dest",
          p_payment_method: "cash",
        },
      );
      assertExists(directCreateV2Err);
      assertStringIncludes(
        directCreateV2Err.message,
        "CLIENT_UPGRADE_REQUIRED",
      );

      // Edge respond-booking-offer & direct accept/reject_booking_offer rejected with CLIENT_UPGRADE_REQUIRED
      const v2OfferRes = await fetch(
        `${env.functionsUrl}/respond-booking-offer`,
        {
          method: "POST",
          headers: {
            Apikey: env.anonKey,
            Authorization: `Bearer ${rider1User.accessToken}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            offer_id: openOfferId,
            action: "accept",
          }),
        },
      );
      assertEquals(v2OfferRes.status, 409);
      assertEquals(
        (await v2OfferRes.json()).error.code,
        "CLIENT_UPGRADE_REQUIRED",
      );

      const { error: directAcceptV2Err } = await rider1User.client.rpc(
        "accept_booking_offer",
        { p_offer_id: openOfferId },
      );
      assertExists(directAcceptV2Err);
      assertStringIncludes(
        directAcceptV2Err.message,
        "CLIENT_UPGRADE_REQUIRED",
      );

      const { error: directRejectV2Err } = await rider1User.client.rpc(
        "reject_booking_offer",
        { p_offer_id: openOfferId, p_reason: "No longer available" },
      );
      assertExists(directRejectV2Err);
      assertStringIncludes(
        directRejectV2Err.message,
        "CLIENT_UPGRADE_REQUIRED",
      );

      // Direct dispatch_next_booking_wave rejected with CLIENT_UPGRADE_REQUIRED in v2
      const { error: waveV2Err } = await adminClient.rpc(
        "dispatch_next_booking_wave",
        { p_booking_id: freshReqBookingId },
      );
      assertExists(waveV2Err);
      assertStringIncludes(waveV2Err.message, "CLIENT_UPGRADE_REQUIRED");

      // V2 intake gate helper succeeds in 'v2'
      const { error: v2GatePassErr } = await adminClient.rpc(
        "assert_v2_intake_enabled",
      );
      assertEquals(v2GatePassErr, null);

      // Existing in-progress ride created earlier STILL completes & reconciles in 'v2'!
      const v2CompleteExistingRes = await fetch(
        `${env.functionsUrl}/update-ride-status`,
        {
          method: "POST",
          headers: {
            Apikey: env.anonKey,
            Authorization: `Bearer ${rider3User.accessToken}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            booking_id: pausedOnlineBookingId,
            next_status: "completed",
            rider_reported_fare_paise: 15000,
          }),
        },
      );
      assertEquals(v2CompleteExistingRes.status, 200);
      assertEquals(
        (await v2CompleteExistingRes.json()).data.booking.status,
        "completed",
      );

      // Restore back to legacy via admin RPC
      const { data: restoreRes, error: restoreErr } = await adminUser.client
        .rpc("admin_update_service_settings", {
          p_payload: { intake_mode: initialSettings.intake_mode },
        });
      assertEquals(restoreErr, null);
      assertEquals(restoreRes.settings.intake_mode, initialSettings.intake_mode);
    });
  } finally {
    await adminClient
      .from("service_settings")
      .update({ intake_mode: initialSettings.intake_mode })
      .eq("id", 1);

    if (createdWebhookEventIds.length > 0) {
      await adminClient
        .from("webhook_events")
        .delete()
        .in("event_id", createdWebhookEventIds);
    }

    if (createdRidePaymentIds.length > 0) {
      await adminClient
        .from("ride_payments")
        .delete()
        .in("id", createdRidePaymentIds);
    }

    if (createdRiderIds.length > 0) {
      await adminClient
        .from("rider_commission_ledger")
        .delete()
        .in("rider_id", createdRiderIds);
      await adminClient
        .from("rider_locations")
        .delete()
        .in("rider_id", createdRiderIds);
    }

    if (createdBookingIds.length > 0) {
      await adminClient
        .from("booking_offers")
        .delete()
        .in("booking_id", createdBookingIds);
      await adminClient
        .from("booking_events")
        .delete()
        .in("booking_id", createdBookingIds);
      await adminClient
        .from("bookings")
        .delete()
        .in("id", createdBookingIds);
    }

    if (createdIdempotencyKeys.length > 0) {
      await adminClient
        .from("idempotency_keys")
        .delete()
        .in("idempotency_key", createdIdempotencyKeys);
    }

    if (createdRiderIds.length > 0) {
      await adminClient.from("riders").delete().in("id", createdRiderIds);
    }
    if (createdApplicationIds.length > 0) {
      await adminClient
        .from("rider_applications")
        .delete()
        .in("id", createdApplicationIds);
    }
    for (const userId of createdUserIds) {
      await adminClient.auth.admin.deleteUser(userId);
    }
  }
});
