import {
  assertEquals,
  assertExists,
  assertNotEquals,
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

  if (!apiUrl || !anonKey || !serviceRoleKey) {
    throw new Error(
      "Missing SUPABASE_URL, SUPABASE_ANON_KEY, or SUPABASE_SERVICE_ROLE_KEY in test environment.",
    );
  }
  if (!webhookSecret) {
    throw new Error(
      "Missing RAZORPAY_WEBHOOK_SECRET in test environment.",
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
  return `+9197${suffix}`;
}

async function createRiderRecord(
  adminClient: SupabaseClient,
  opts: {
    userId: string;
    fullName: string;
    vehicleSuffix: string;
    approvalStatus?: "pending" | "approved";
    isOnline?: boolean;
    unpaidCashRidesCount?: number;
    commissionDuePaise?: number;
  },
): Promise<{ riderId: string; applicationId: string }> {
  const approvalStatus = opts.approvalStatus ?? "approved";

  const { data: app, error: appErr } = await adminClient
    .from("rider_applications")
    .insert({
      user_id: opts.userId,
      full_name: opts.fullName,
      phone: randomIndianPhone(),
      city_area: "Silchar",
      vehicle_number: `AS11P7${opts.vehicleSuffix}`,
      vehicle_type: "basic_life_support",
      driving_license_number: `DL-P7-${opts.vehicleSuffix}`,
      status: approvalStatus,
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
      approval_status: approvalStatus,
      vehicle_number: `AS11P7${opts.vehicleSuffix}`,
      vehicle_type: "basic_life_support",
      vehicle_model: "Force Traveller",
      driving_license_number: `DL-P7-${opts.vehicleSuffix}`,
      is_online: opts.isOnline ?? false,
      is_dues_blocked: false,
      unpaid_cash_rides_count: opts.unpaidCashRidesCount ?? 0,
      commission_due_paise: opts.commissionDuePaise ?? 0,
    })
    .select("id")
    .single();
  if (riderErr || !rider) {
    throw new Error(`Failed to create rider: ${riderErr?.message}`);
  }

  return { riderId: rider.id, applicationId: app.id };
}

Deno.test("Phase 7 E2E: Live Location Upsert, Privacy-Scoped Tracking, Ride Lifecycle, Cash Commission Cap Block & Unblock", async (t) => {
  const env = resolveTestEnv();
  const adminClient = createClient(
    env.apiUrl,
    env.serviceRoleKey,
    CLIENT_OPTIONS,
  );

  const runSuffix = crypto.randomUUID().slice(0, 8).toUpperCase();
  const createdUserIds: string[] = [];
  const createdRiderIds: string[] = [];
  const createdApplicationIds: string[] = [];
  const createdBookingIds: string[] = [];
  const createdWebhookEventIds: string[] = [];
  const createdIdempotencyKeys: string[] = [];

  try {
    const { data: settings, error: settingsErr } = await adminClient
      .from("service_settings")
      .select(
        "commission_rate_bps, max_unpaid_cash_rides, idle_location_interval_seconds, active_ride_location_interval_seconds",
      )
      .eq("id", 1)
      .single();
    if (settingsErr || !settings) {
      throw new Error(`Failed to load service_settings: ${settingsErr?.message}`);
    }

    const userA = await createUserSession(env, adminClient, {
      email: `p7.usera.${runSuffix.toLowerCase()}@example.test`,
      fullName: "Phase 7 User A",
    });
    createdUserIds.push(userA.id);

    const userB = await createUserSession(env, adminClient, {
      email: `p7.userb.${runSuffix.toLowerCase()}@example.test`,
      fullName: "Phase 7 User B",
    });
    createdUserIds.push(userB.id);

    const pendingRiderUser = await createUserSession(env, adminClient, {
      email: `p7.pending.${runSuffix.toLowerCase()}@example.test`,
      fullName: "Phase 7 Pending Rider",
    });
    createdUserIds.push(pendingRiderUser.id);

    const pendingRider = await createRiderRecord(adminClient, {
      userId: pendingRiderUser.id,
      fullName: "Phase 7 Pending Rider",
      vehicleSuffix: `P${runSuffix.slice(0, 4)}`,
      approvalStatus: "pending",
      isOnline: false,
    });
    createdRiderIds.push(pendingRider.riderId);
    createdApplicationIds.push(pendingRider.applicationId);

    const rider1User = await createUserSession(env, adminClient, {
      email: `p7.rider1.${runSuffix.toLowerCase()}@example.test`,
      fullName: "Phase 7 Rider 1",
    });
    createdUserIds.push(rider1User.id);

    const rider1 = await createRiderRecord(adminClient, {
      userId: rider1User.id,
      fullName: "Phase 7 Rider 1",
      vehicleSuffix: `1${runSuffix.slice(0, 4)}`,
      approvalStatus: "approved",
      isOnline: true,
    });
    createdRiderIds.push(rider1.riderId);
    createdApplicationIds.push(rider1.applicationId);

    const rider2User = await createUserSession(env, adminClient, {
      email: `p7.rider2.${runSuffix.toLowerCase()}@example.test`,
      fullName: "Phase 7 Rider 2",
    });
    createdUserIds.push(rider2User.id);

    const rider2 = await createRiderRecord(adminClient, {
      userId: rider2User.id,
      fullName: "Phase 7 Rider 2",
      vehicleSuffix: `2${runSuffix.slice(0, 4)}`,
      approvalStatus: "approved",
      isOnline: false,
    });
    createdRiderIds.push(rider2.riderId);
    createdApplicationIds.push(rider2.applicationId);

    const adminUser = await createUserSession(env, adminClient, {
      email: `p7.admin.${runSuffix.toLowerCase()}@example.test`,
      fullName: "Phase 7 Admin",
      role: "admin",
    });
    createdUserIds.push(adminUser.id);

    await t.step("1. upsert_rider_location maintains strictly one row, checks approval & bounds, and returns adaptive intervals", async () => {
      // Unapproved / pending rider rejected
      const { error: pendingErr } = await pendingRiderUser.client.rpc(
        "upsert_rider_location",
        { p_lat: 24.8333, p_lng: 92.7789 },
      );
      assertExists(pendingErr);
      assertStringIncludes(pendingErr.message, "RIDER_NOT_APPROVED");

      // Regular user without rider record rejected
      const { error: regularErr } = await userA.client.rpc(
        "upsert_rider_location",
        { p_lat: 24.8333, p_lng: 92.7789 },
      );
      assertExists(regularErr);
      assertStringIncludes(regularErr.message, "RIDER_NOT_APPROVED");

      // Invalid latitude / negative speed rejected
      const { error: badLatErr } = await rider1User.client.rpc(
        "upsert_rider_location",
        { p_lat: 95, p_lng: 92.7789 },
      );
      assertExists(badLatErr);
      assertStringIncludes(badLatErr.message, "VALIDATION_ERROR");

      const { error: badSpeedErr } = await rider1User.client.rpc(
        "upsert_rider_location",
        { p_lat: 24.8333, p_lng: 92.7789, p_speed_mps: -1 },
      );
      assertExists(badSpeedErr);
      assertStringIncludes(badSpeedErr.message, "VALIDATION_ERROR");

      // Non-finite telemetry ('Infinity', 'NaN') must be rejected at SQL layer
      for (const nonFinite of ["Infinity", "NaN"]) {
        const { error: infSpeedErr } = await rider1User.client.rpc(
          "upsert_rider_location",
          { p_lat: 24.8333, p_lng: 92.7789, p_speed_mps: nonFinite },
        );
        assertExists(infSpeedErr);
        assertStringIncludes(infSpeedErr.message, "VALIDATION_ERROR");

        const { error: infAccErr } = await rider1User.client.rpc(
          "upsert_rider_location",
          { p_lat: 24.8333, p_lng: 92.7789, p_accuracy_meters: nonFinite },
        );
        assertExists(infAccErr);
        assertStringIncludes(infAccErr.message, "VALIDATION_ERROR");
      }

      // Push 3 consecutive updates for rider1 (2 inside service area, 1 outside then back inside)
      const { data: ping1, error: ping1Err } = await rider1User.client.rpc(
        "upsert_rider_location",
        {
          p_lat: 24.8333,
          p_lng: 92.7789,
          p_heading: 45,
          p_speed_mps: 5.5,
          p_accuracy_meters: 10,
        },
      );
      assertEquals(ping1Err, null);
      assertEquals(ping1.has_active_ride, false);
      assertEquals(ping1.within_service_area, true);
      assertEquals(
        ping1.recommended_interval_seconds,
        settings.idle_location_interval_seconds,
      );

      const { data: ping2, error: ping2Err } = await rider1User.client.rpc(
        "upsert_rider_location",
        {
          p_lat: 26.1445,
          p_lng: 91.7362,
          p_heading: 180,
          p_speed_mps: 0,
          p_accuracy_meters: 12,
        },
      );
      assertEquals(ping2Err, null);
      assertEquals(ping2.within_service_area, false);

      const { data: ping3, error: ping3Err } = await rider1User.client.rpc(
        "upsert_rider_location",
        {
          p_lat: 24.834,
          p_lng: 92.7795,
          p_heading: 90,
          p_speed_mps: 7.2,
          p_accuracy_meters: 8,
        },
      );
      assertEquals(ping3Err, null);
      assertEquals(ping3.within_service_area, true);
      assertEquals(ping3.latitude, 24.834);
      assertEquals(ping3.longitude, 92.7795);

      const { count: locCount, data: locRows } = await adminClient
        .from("rider_locations")
        .select("rider_id, latitude, longitude, heading, speed_mps", {
          count: "exact",
        })
        .eq("rider_id", rider1.riderId);

      assertEquals(locCount, 1);
      assertEquals(locRows?.length, 1);
      assertEquals(locRows?.[0]?.latitude, 24.834);
    });

    await t.step("2. Privacy-scoped tracking, sequential ride transitions, and cash-ride commission cap -> block -> settlement -> unblock", async () => {
      // Seed rider1 just below cash dues cap so the next cash ride triggers auto-block
      const ridesBeforeCap = settings.max_unpaid_cash_rides - 1;
      const preExistingDuePaise = ridesBeforeCap * 200;

      const { error: prepRiderErr } = await adminClient
        .from("riders")
        .update({
          unpaid_cash_rides_count: ridesBeforeCap,
          commission_due_paise: preExistingDuePaise,
          is_dues_blocked: false,
          is_online: true,
        })
        .eq("id", rider1.riderId);
      if (prepRiderErr) {
        throw new Error(`Failed to seed rider1 dues: ${prepRiderErr.message}`);
      }

      // Create an offering booking via create-booking (or deterministic insert + offer) so rider1 is offered
      const bookingCode1 = `DF-P7-${runSuffix}-01`;
      const { data: cashBooking, error: cbErr } = await adminClient
        .from("bookings")
        .insert({
          booking_code: bookingCode1,
          user_id: userA.id,
          status: "offering",
          payment_method: "cash",
          pickup_lat: 24.8333,
          pickup_lng: 92.7789,
          pickup_address: "Silchar Medical College",
          destination_lat: 24.842,
          destination_lng: 92.785,
          destination_address: "Civil Hospital Silchar",
          patient_name: "Rohan Das",
          estimated_distance_meters: 10000,
          per_km_rate_paise_snapshot: 1000,
          base_fare_paise_snapshot: 0,
          estimated_fare_paise: 10000,
          agreed_fare_paise: 10000,
          commission_rate_bps_snapshot: settings.commission_rate_bps,
        })
        .select("id")
        .single();
      if (cbErr || !cashBooking) {
        throw new Error(`Failed to create cash booking: ${cbErr?.message}`);
      }
      createdBookingIds.push(cashBooking.id);

      const { data: offer1, error: offerErr } = await adminClient
        .from("booking_offers")
        .insert({
          booking_id: cashBooking.id,
          rider_id: rider1.riderId,
          wave_number: 1,
          distance_meters: 150,
          status: "pending",
          expires_at: new Date(Date.now() + 120_000).toISOString(),
        })
        .select("id")
        .single();
      if (offerErr || !offer1) {
        throw new Error(`Failed to create offer: ${offerErr?.message}`);
      }

      const pending = await adminClient.from("booking_offers")
        .select("status").eq("booking_id", cashBooking.id);
      assertEquals(pending.error, null);
      assertEquals(pending.data, [{ status: "pending" }]);

      // While offering: userA tracking_active = false, rider_location = null; userB = FORBIDDEN
      const { data: offerTrackA, error: offerTrackAErr } = await userA.client
        .rpc("get_active_ride_tracking", { p_booking_id: cashBooking.id });
      assertEquals(offerTrackAErr, null);
      assertEquals(offerTrackA.tracking_active, false);
      assertEquals(offerTrackA.rider_location, null);

      const { error: offerTrackBErr } = await userB.client
        .rpc("get_active_ride_tracking", { p_booking_id: cashBooking.id });
      assertExists(offerTrackBErr);
      assertStringIncludes(offerTrackBErr.message, "FORBIDDEN");

      const { data: preAcceptDirect } = await userA.client
        .from("rider_locations")
        .select("rider_id")
        .eq("rider_id", rider1.riderId);
      assertEquals(preAcceptDirect?.length ?? 0, 0);

      // Rider1 accepts offer
      const { data: acceptData, error: acceptErr } = await rider1User.client
        .rpc("accept_booking_offer", { p_offer_id: offer1.id });
      assertEquals(acceptErr, null);
      assertEquals(acceptData.booking.status, "accepted");

      // Active ride ping switches interval to active_ride_location_interval_seconds
      const { data: activePing, error: activePingErr } = await rider1User.client
        .rpc("upsert_rider_location", {
          p_lat: 24.835,
          p_lng: 92.78,
          p_heading: 120,
          p_speed_mps: 9.5,
          p_accuracy_meters: 5,
        });
      assertEquals(activePingErr, null);
      assertEquals(activePing.has_active_ride, true);
      assertEquals(
        activePing.recommended_interval_seconds,
        settings.active_ride_location_interval_seconds,
      );

      // userA now sees live rider_location & safe assigned_rider (no KYC/license/dues fields)
      const { data: activeTrackA, error: activeTrackAErr } = await userA.client
        .rpc("get_active_ride_tracking", { p_booking_id: cashBooking.id });
      assertEquals(activeTrackAErr, null);
      assertEquals(activeTrackA.tracking_active, true);
      assertEquals(activeTrackA.rider_location.latitude, 24.835);
      assertEquals(activeTrackA.rider_location.is_stale, false);
      assertEquals(activeTrackA.assigned_rider.rider_id, rider1.riderId);
      assertEquals(
        "driving_license_number" in activeTrackA.assigned_rider,
        false,
      );
      assertEquals(
        "commission_due_paise" in activeTrackA.assigned_rider,
        false,
      );
      assertEquals(
        "unpaid_cash_rides_count" in activeTrackA.assigned_rider,
        false,
      );

      // Direct PostgREST rider_locations returns 1 row for userA, 0 rows for userB
      const { data: activeDirectA } = await userA.client
        .from("rider_locations")
        .select("rider_id, latitude")
        .eq("rider_id", rider1.riderId);
      assertEquals(activeDirectA?.length, 1);

      const { data: activeDirectB } = await userB.client
        .from("rider_locations")
        .select("rider_id")
        .eq("rider_id", rider1.riderId);
      assertEquals(activeDirectB?.length ?? 0, 0);

      // Unauthenticated call to update-ride-status -> 401 AUTH_REQUIRED
      const unauthRes = await fetch(`${env.functionsUrl}/update-ride-status`, {
        method: "POST",
        headers: {
          Apikey: env.anonKey,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          booking_id: cashBooking.id,
          next_status: "arrived_at_pickup",
        }),
      });
      assertEquals(unauthRes.status, 401);
      const unauthJson = await unauthRes.json();
      assertEquals(unauthJson.error.code, "AUTH_REQUIRED");

      // Passenger (userA) and non-assigned rider (rider2) -> 403 FORBIDDEN
      const passRes = await fetch(`${env.functionsUrl}/update-ride-status`, {
        method: "POST",
        headers: {
          Apikey: env.anonKey,
          Authorization: `Bearer ${userA.accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          booking_id: cashBooking.id,
          next_status: "arrived_at_pickup",
        }),
      });
      assertEquals(passRes.status, 403);
      assertEquals((await passRes.json()).error.code, "FORBIDDEN");

      const otherRiderRes = await fetch(
        `${env.functionsUrl}/update-ride-status`,
        {
          method: "POST",
          headers: {
            Apikey: env.anonKey,
            Authorization: `Bearer ${rider2User.accessToken}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            booking_id: cashBooking.id,
            next_status: "arrived_at_pickup",
          }),
        },
      );
      assertEquals(otherRiderRes.status, 403);
      assertEquals((await otherRiderRes.json()).error.code, "FORBIDDEN");

      // Non-rider probing existing vs non-existent booking UUIDs receives uniform RIDER_NOT_APPROVED (no UUID existence oracle)
      for (const probeBookingId of [cashBooking.id, crypto.randomUUID()]) {
        const probeRes = await fetch(`${env.functionsUrl}/update-ride-status`, {
          method: "POST",
          headers: {
            Apikey: env.anonKey,
            Authorization: `Bearer ${userB.accessToken}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            booking_id: probeBookingId,
            next_status: "arrived_at_pickup",
          }),
        });
        assertEquals(probeRes.status, 403);
        assertEquals((await probeRes.json()).error.code, "RIDER_NOT_APPROVED");
      }

      // Over-int4 rider_reported_fare_paise -> 400 VALIDATION_ERROR (not 500 INTERNAL_ERROR)
      const overMaxFareRes = await fetch(
        `${env.functionsUrl}/update-ride-status`,
        {
          method: "POST",
          headers: {
            Apikey: env.anonKey,
            Authorization: `Bearer ${rider1User.accessToken}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            booking_id: cashBooking.id,
            next_status: "completed",
            rider_reported_fare_paise: 3_000_000_000,
          }),
        },
      );
      assertEquals(overMaxFareRes.status, 400);
      assertEquals((await overMaxFareRes.json()).error.code, "VALIDATION_ERROR");

      // Invalid transition skips: accepted -> in_progress & accepted -> completed -> 409 INVALID_STATE_TRANSITION
      const skip1Res = await fetch(`${env.functionsUrl}/update-ride-status`, {
        method: "POST",
        headers: {
          Apikey: env.anonKey,
          Authorization: `Bearer ${rider1User.accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          booking_id: cashBooking.id,
          next_status: "in_progress",
        }),
      });
      assertEquals(skip1Res.status, 409);
      assertEquals((await skip1Res.json()).error.code, "INVALID_STATE_TRANSITION");

      const skip2Res = await fetch(`${env.functionsUrl}/update-ride-status`, {
        method: "POST",
        headers: {
          Apikey: env.anonKey,
          Authorization: `Bearer ${rider1User.accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          booking_id: cashBooking.id,
          next_status: "completed",
          rider_reported_fare_paise: 10000,
        }),
      });
      assertEquals(skip2Res.status, 409);
      assertEquals((await skip2Res.json()).error.code, "INVALID_STATE_TRANSITION");

      // Valid transition: accepted -> arrived_at_pickup
      const arrivedRes = await fetch(`${env.functionsUrl}/update-ride-status`, {
        method: "POST",
        headers: {
          Apikey: env.anonKey,
          Authorization: `Bearer ${rider1User.accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          booking_id: cashBooking.id,
          next_status: "arrived_at_pickup",
        }),
      });
      assertEquals(arrivedRes.status, 200);
      const arrivedJson = await arrivedRes.json();
      assertEquals(arrivedJson.data.booking.status, "arrived_at_pickup");
      assertExists(arrivedJson.data.booking.arrived_at);

      // Valid transition: arrived_at_pickup -> in_progress
      const startRes = await fetch(`${env.functionsUrl}/update-ride-status`, {
        method: "POST",
        headers: {
          Apikey: env.anonKey,
          Authorization: `Bearer ${rider1User.accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          booking_id: cashBooking.id,
          next_status: "in_progress",
        }),
      });
      assertEquals(startRes.status, 200);
      const startJson = await startRes.json();
      assertEquals(startJson.data.booking.status, "in_progress");
      assertExists(startJson.data.booking.started_at);

      // Cash completion without rider_reported_fare_paise -> 400 VALIDATION_ERROR
      const missingFareRes = await fetch(
        `${env.functionsUrl}/update-ride-status`,
        {
          method: "POST",
          headers: {
            Apikey: env.anonKey,
            Authorization: `Bearer ${rider1User.accessToken}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            booking_id: cashBooking.id,
            next_status: "completed",
          }),
        },
      );
      assertEquals(missingFareRes.status, 400);
      assertEquals((await missingFareRes.json()).error.code, "VALIDATION_ERROR");

      // Complete cash ride -> triggers commission accrual + auto-block at max_unpaid_cash_rides
      const expectedCommissionPaise = Math.round(
        (10000 * settings.commission_rate_bps) / 10000,
      );
      const completeRes = await fetch(
        `${env.functionsUrl}/update-ride-status`,
        {
          method: "POST",
          headers: {
            Apikey: env.anonKey,
            Authorization: `Bearer ${rider1User.accessToken}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            booking_id: cashBooking.id,
            next_status: "completed",
            rider_reported_fare_paise: 10000,
          }),
        },
      );
      assertEquals(completeRes.status, 200);
      const completeJson = await completeRes.json();
      assertEquals(completeJson.data.booking.status, "completed");
      assertExists(completeJson.data.booking.completed_at);
      assertEquals(completeJson.data.booking.fare_mismatch, false);
      assertEquals(
        completeJson.data.booking.commission_amount_paise,
        expectedCommissionPaise,
      );
      assertEquals(
        completeJson.data.commission_posted.unpaid_cash_rides_count,
        settings.max_unpaid_cash_rides,
      );
      assertEquals(
        completeJson.data.commission_posted.commission_due_paise,
        preExistingDuePaise + expectedCommissionPaise,
      );
      assertEquals(completeJson.data.commission_posted.is_dues_blocked, true);

      // Completed -> in_progress rejected with 409 INVALID_STATE_TRANSITION
      const afterCompleteSkip = await fetch(
        `${env.functionsUrl}/update-ride-status`,
        {
          method: "POST",
          headers: {
            Apikey: env.anonKey,
            Authorization: `Bearer ${rider1User.accessToken}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            booking_id: cashBooking.id,
            next_status: "in_progress",
          }),
        },
      );
      assertEquals(afterCompleteSkip.status, 409);
      assertEquals(
        (await afterCompleteSkip.json()).error.code,
        "INVALID_STATE_TRANSITION",
      );

      // Immediately upon completion, userA loses rider_locations access!
      const { data: postTrackA, error: postTrackAErr } = await userA.client
        .rpc("get_active_ride_tracking", { p_booking_id: cashBooking.id });
      assertEquals(postTrackAErr, null);
      assertEquals(postTrackA.tracking_active, false);
      assertEquals(postTrackA.rider_location, null);

      const { data: postDirectA } = await userA.client
        .from("rider_locations")
        .select("rider_id")
        .eq("rider_id", rider1.riderId);
      assertEquals(postDirectA?.length ?? 0, 0);

      // Verify rider1 DB state, immutable ledger row, and blocked online toggle
      const { data: blockedRider } = await adminClient
        .from("riders")
        .select(
          "unpaid_cash_rides_count, commission_due_paise, is_dues_blocked, is_online",
        )
        .eq("id", rider1.riderId)
        .single();
      assertEquals(
        blockedRider?.unpaid_cash_rides_count,
        settings.max_unpaid_cash_rides,
      );
      assertEquals(
        Number(blockedRider?.commission_due_paise),
        preExistingDuePaise + expectedCommissionPaise,
      );
      assertEquals(blockedRider?.is_dues_blocked, true);
      assertEquals(blockedRider?.is_online, false);

      const { data: ledgerRows } = await adminClient
        .from("rider_commission_ledger")
        .select(
          "entry_type, commission_delta_paise, unpaid_cash_rides_delta, commission_due_after_paise, unpaid_cash_rides_after",
        )
        .eq("rider_id", rider1.riderId)
        .eq("booking_id", cashBooking.id);
      assertEquals(ledgerRows?.length, 1);
      assertEquals(ledgerRows?.[0]?.entry_type, "cash_ride_commission");
      assertEquals(
        Number(ledgerRows?.[0]?.commission_delta_paise),
        expectedCommissionPaise,
      );
      assertEquals(ledgerRows?.[0]?.unpaid_cash_rides_delta, 1);

      console.info("Phase 11.1 cash ledger", {
        entries: ledgerRows?.length,
        deltaPaise: expectedCommissionPaise,
        unpaidDelta: 1,
      });

      const { error: blockedOnlineErr } = await rider1User.client.rpc(
        "set_rider_online_status",
        { p_is_online: true },
      );
      assertExists(blockedOnlineErr);
      assertStringIncludes(
        blockedOnlineErr.message,
        "COMMISSION_DUES_LIMIT_REACHED",
      );

      // Blocked rider settles dues via Phase 5 create-commission-settlement-order + signed razorpay-webhook
      const commIdemKey = `p7-comm-${runSuffix}`;
      createdIdempotencyKeys.push(commIdemKey);
      const commRes = await fetch(
        `${env.functionsUrl}/create-commission-settlement-order`,
        {
          method: "POST",
          headers: {
            Apikey: env.anonKey,
            Authorization: `Bearer ${rider1User.accessToken}`,
            "Content-Type": "application/json",
            "Idempotency-Key": commIdemKey,
          },
          body: JSON.stringify({}),
        },
      );
      const commBody = await commRes.json();
      assertEquals(commRes.status, 201, JSON.stringify(commBody));
      const commOrderId = commBody.data.razorpay_order_id as string;
      const expectedTotalDue = preExistingDuePaise + expectedCommissionPaise;
      assertEquals(commBody.data.amount_paise, expectedTotalDue);

      const commEventId = `evt_p7_comm_${runSuffix}`;
      createdWebhookEventIds.push(commEventId);
      const commRaw = JSON.stringify({
        event: "payment.captured",
        payload: {
          payment: {
            entity: {
              id: `pay_p7_comm_${runSuffix}`,
              order_id: commOrderId,
              amount: expectedTotalDue,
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
          "x-razorpay-event-id": commEventId,
        },
        body: commRaw,
      });
      const whBody = await whRes.json();
      assertEquals(whRes.status, 200, JSON.stringify(whBody));
      assertEquals(whBody.data.outcome, "captured");

      // Refresh GPS and confirm rider1 is unblocked and can go online immediately
      await rider1User.client.rpc("upsert_rider_location", {
        p_lat: 24.835,
        p_lng: 92.78,
      });

      const { data: unblockedOnline, error: unblockedErr } = await rider1User
        .client.rpc("set_rider_online_status", { p_is_online: true });
      assertEquals(unblockedErr, null);
      assertEquals(unblockedOnline.is_online, true);

      const { data: unblockedRiderRow } = await adminClient
        .from("riders")
        .select(
          "unpaid_cash_rides_count, commission_due_paise, is_dues_blocked",
        )
        .eq("id", rider1.riderId)
        .single();
      assertEquals(unblockedRiderRow?.unpaid_cash_rides_count, 0);
      assertEquals(Number(unblockedRiderRow?.commission_due_paise), 0);
      assertEquals(unblockedRiderRow?.is_dues_blocked, false);
    });

    await t.step("3. Online ride completion does NOT increment cash-ride dues or block rider", async () => {
      const { data: onlineBooking, error: obErr } = await adminClient
        .from("bookings")
        .insert({
          booking_code: `DF-P7-${runSuffix}-02`,
          user_id: userA.id,
          assigned_rider_id: rider1.riderId,
          status: "in_progress",
          payment_method: "online",
          pickup_lat: 24.8333,
          pickup_lng: 92.7789,
          pickup_address: "Tarapur Silchar",
          destination_lat: 24.84,
          destination_lng: 92.785,
          destination_address: "SMCH Silchar",
          estimated_distance_meters: 5000,
          per_km_rate_paise_snapshot: 1000,
          base_fare_paise_snapshot: 0,
          estimated_fare_paise: 5000,
          agreed_fare_paise: 5000,
          commission_rate_bps_snapshot: settings.commission_rate_bps,
          accepted_at: new Date().toISOString(),
          arrived_at: new Date().toISOString(),
          started_at: new Date().toISOString(),
        })
        .select("id")
        .single();
      if (obErr || !onlineBooking) {
        throw new Error(`Failed to create online booking: ${obErr?.message}`);
      }
      createdBookingIds.push(onlineBooking.id);

      const res = await fetch(`${env.functionsUrl}/update-ride-status`, {
        method: "POST",
        headers: {
          Apikey: env.anonKey,
          Authorization: `Bearer ${rider1User.accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          booking_id: onlineBooking.id,
          next_status: "completed",
        }),
      });
      assertEquals(res.status, 200);
      const body = await res.json();
      assertEquals(body.data.booking.status, "completed");
      assertEquals(body.data.commission_posted.payment_method, "online");
      assertEquals(body.data.commission_posted.unpaid_cash_rides_count, 0);
      assertEquals(body.data.commission_posted.commission_due_paise, 0);
      assertEquals(body.data.commission_posted.is_dues_blocked, false);

      const { data: riderAfterOnline } = await adminClient
        .from("riders")
        .select(
          "unpaid_cash_rides_count, commission_due_paise, is_dues_blocked",
        )
        .eq("id", rider1.riderId)
        .single();
      assertEquals(riderAfterOnline?.unpaid_cash_rides_count, 0);
      assertEquals(Number(riderAfterOnline?.commission_due_paise), 0);
      assertEquals(riderAfterOnline?.is_dues_blocked, false);
    });

    await t.step("4. Cash ride fare mismatch immediately flags dispute & records fare_mismatch_flagged event", async () => {
      const { data: mismatchBooking, error: mbErr } = await adminClient
        .from("bookings")
        .insert({
          booking_code: `DF-P7-${runSuffix}-03`,
          user_id: userA.id,
          assigned_rider_id: rider1.riderId,
          status: "in_progress",
          payment_method: "cash",
          pickup_lat: 24.8333,
          pickup_lng: 92.7789,
          pickup_address: "Ambicapatty Silchar",
          destination_lat: 24.845,
          destination_lng: 92.79,
          destination_address: "District Hospital",
          estimated_distance_meters: 10000,
          per_km_rate_paise_snapshot: 1000,
          base_fare_paise_snapshot: 0,
          estimated_fare_paise: 10000,
          agreed_fare_paise: 10000,
          commission_rate_bps_snapshot: settings.commission_rate_bps,
          accepted_at: new Date().toISOString(),
          arrived_at: new Date().toISOString(),
          started_at: new Date().toISOString(),
        })
        .select("id")
        .single();
      if (mbErr || !mismatchBooking) {
        throw new Error(`Failed to create mismatch booking: ${mbErr?.message}`);
      }
      createdBookingIds.push(mismatchBooking.id);

      const res = await fetch(`${env.functionsUrl}/update-ride-status`, {
        method: "POST",
        headers: {
          Apikey: env.anonKey,
          Authorization: `Bearer ${rider1User.accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          booking_id: mismatchBooking.id,
          next_status: "completed",
          rider_reported_fare_paise: 15000,
        }),
      });
      assertEquals(res.status, 200);
      const body = await res.json();
      assertEquals(body.data.booking.fare_mismatch, true);
      assertEquals(body.data.booking.fare_dispute_status, "flagged");
      assertEquals(body.data.booking.rider_reported_fare_paise, 15000);

      const { data: mismatchEvents } = await adminClient
        .from("booking_events")
        .select("event_type, metadata")
        .eq("booking_id", mismatchBooking.id)
        .eq("event_type", "fare_mismatch_flagged");
      assertEquals(mismatchEvents?.length, 1);
    });

    await t.step("5. get_my_ride_history enforces pagination, status filter, and user/rider isolation", async () => {
      // userA has 3 completed bookings
      const { data: page1, error: p1Err } = await userA.client.rpc(
        "get_my_ride_history",
        {
          p_mode: "user",
          p_status: "completed",
          p_page: 1,
          p_page_size: 2,
        },
      );
      assertEquals(p1Err, null);
      assertEquals(page1.pagination.total, 3);
      assertEquals(page1.pagination.total_pages, 2);
      assertEquals(page1.items.length, 2);
      assertNotEquals(page1.items[0].assigned_rider, null);
      assertEquals("rider_location" in page1.items[0], false);

      const { data: page2, error: p2Err } = await userA.client.rpc(
        "get_my_ride_history",
        {
          p_mode: "user",
          p_status: "completed",
          p_page: 2,
          p_page_size: 2,
        },
      );
      assertEquals(p2Err, null);
      assertEquals(page2.items.length, 1);

      // userB sees 0 rides
      const { data: userBHist, error: userBHistErr } = await userB.client.rpc(
        "get_my_ride_history",
        {
          p_mode: "user",
          p_page: 1,
          p_page_size: 20,
        },
      );
      assertEquals(userBHistErr, null);
      assertEquals(userBHist.pagination.total, 0);
      assertEquals(userBHist.items.length, 0);

      // rider1 sees 3 completed rides with passenger summary, rider2 sees 0
      const { data: rider1Hist, error: r1HistErr } = await rider1User.client.rpc(
        "get_my_ride_history",
        {
          p_mode: "rider",
          p_status: "completed",
          p_page: 1,
          p_page_size: 10,
        },
      );
      assertEquals(r1HistErr, null);
      assertEquals(rider1Hist.pagination.total, 3);
      assertEquals(rider1Hist.items[0].passenger.full_name, "Phase 7 User A");

      const { data: rider2Hist, error: r2HistErr } = await rider2User.client.rpc(
        "get_my_ride_history",
        {
          p_mode: "rider",
          p_page: 1,
          p_page_size: 10,
        },
      );
      assertEquals(r2HistErr, null);
      assertEquals(rider2Hist.pagination.total, 0);

      // Large p_page that would overflow int4 (21474837 * 100) must succeed cleanly
      const { data: hugePageHist, error: hugePageErr } = await userA.client.rpc(
        "get_my_ride_history",
        {
          p_mode: "user",
          p_page: 21474838,
          p_page_size: 100,
        },
      );
      assertEquals(hugePageErr, null);
      assertEquals(hugePageHist.items.length, 0);
      assertEquals(hugePageHist.pagination.page, 21474838);
    });

    await t.step("6. Already-blocked rider completing a cash ride below cap preserves is_dues_blocked = true", async () => {
      // Simulate a rider already dues-blocked with unpaid_cash_rides_count below max_unpaid_cash_rides
      const { error: seedBlockedErr } = await adminClient
        .from("riders")
        .update({
          unpaid_cash_rides_count: 1,
          commission_due_paise: 200,
          is_dues_blocked: true,
          is_online: false,
        })
        .eq("id", rider1.riderId);
      if (seedBlockedErr) {
        throw new Error(`Failed to seed blocked rider1: ${seedBlockedErr.message}`);
      }

      const { data: blockedBooking, error: bbErr } = await adminClient
        .from("bookings")
        .insert({
          booking_code: `DF-P7-${runSuffix}-04`,
          user_id: userA.id,
          assigned_rider_id: rider1.riderId,
          status: "in_progress",
          dispatch_mode: "manual_admin",
          payment_method: "cash",
          pickup_lat: 24.8333,
          pickup_lng: 92.7789,
          pickup_address: "Tarapur Silchar",
          destination_lat: 24.845,
          destination_lng: 92.79,
          destination_address: "District Hospital",
          estimated_distance_meters: 10000,
          per_km_rate_paise_snapshot: 1000,
          base_fare_paise_snapshot: 0,
          estimated_fare_paise: 10000,
          agreed_fare_paise: 10000,
          commission_rate_bps_snapshot: settings.commission_rate_bps,
          accepted_at: new Date().toISOString(),
          arrived_at: new Date().toISOString(),
          started_at: new Date().toISOString(),
        })
        .select("id")
        .single();
      if (bbErr || !blockedBooking) {
        throw new Error(`Failed to create blocked rider booking: ${bbErr?.message}`);
      }
      createdBookingIds.push(blockedBooking.id);

      const res = await fetch(`${env.functionsUrl}/update-ride-status`, {
        method: "POST",
        headers: {
          Apikey: env.anonKey,
          Authorization: `Bearer ${rider1User.accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          booking_id: blockedBooking.id,
          next_status: "completed",
          rider_reported_fare_paise: 10000,
        }),
      });
      assertEquals(res.status, 200);
      const body = await res.json();
      assertEquals(body.data.commission_posted.is_dues_blocked, true);
      assertEquals(body.data.commission_posted.unpaid_cash_rides_count, 2);

      const { data: stillBlocked } = await adminClient
        .from("riders")
        .select("is_dues_blocked, unpaid_cash_rides_count")
        .eq("id", rider1.riderId)
        .single();
      assertEquals(stillBlocked?.is_dues_blocked, true);
      assertEquals(stillBlocked?.unpaid_cash_rides_count, 2);
    });
  } finally {
    if (createdWebhookEventIds.length > 0) {
      await adminClient
        .from("webhook_events")
        .delete()
        .in("event_id", createdWebhookEventIds);
    }
    if (createdIdempotencyKeys.length > 0) {
      await adminClient
        .from("idempotency_keys")
        .delete()
        .in("idempotency_key", createdIdempotencyKeys);
    }
    if (createdBookingIds.length > 0) {
      await adminClient
        .from("booking_events")
        .delete()
        .in("booking_id", createdBookingIds);
      await adminClient
        .from("booking_offers")
        .delete()
        .in("booking_id", createdBookingIds);
      await adminClient
        .from("bookings")
        .delete()
        .in("id", createdBookingIds);
    }
    if (createdRiderIds.length > 0) {
      await adminClient
        .from("rider_locations")
        .delete()
        .in("rider_id", createdRiderIds);
    }
    for (const riderId of createdRiderIds) {
      // Delete individually so riders without ledger entries (pendingRider, rider2) clean up cleanly
      await adminClient
        .from("riders")
        .delete()
        .eq("id", riderId)
        .then(() => undefined, () => undefined);
    }
    for (const appId of createdApplicationIds) {
      await adminClient
        .from("rider_applications")
        .delete()
        .eq("id", appId)
        .then(() => undefined, () => undefined);
    }
    for (const userId of createdUserIds) {
      await adminClient.auth.admin.deleteUser(userId).catch(() => {});
    }
  }
});
