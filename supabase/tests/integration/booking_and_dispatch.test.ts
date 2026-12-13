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

  if (!apiUrl || !anonKey || !serviceRoleKey) {
    throw new Error(
      "Missing SUPABASE_URL, SUPABASE_ANON_KEY, or SUPABASE_SERVICE_ROLE_KEY in test environment.",
    );
  }

  return {
    apiUrl,
    functionsUrl,
    anonKey,
    serviceRoleKey,
  };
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

async function createApprovedRiderWithLocation(
  adminClient: SupabaseClient,
  opts: {
    userId: string;
    fullName: string;
    vehicleSuffix: string;
    lat: number;
    lng: number;
    isOnline?: boolean;
    isDuesBlocked?: boolean;
    unpaidCashRidesCount?: number;
    locationUpdatedAtIso?: string;
  },
): Promise<{ riderId: string; applicationId: string }> {
  const { data: app, error: appErr } = await adminClient
    .from("rider_applications")
    .insert({
      user_id: opts.userId,
      full_name: opts.fullName,
      phone: randomIndianPhone(),
      city_area: "Silchar",
      vehicle_number: `AS11P6${opts.vehicleSuffix}`,
      vehicle_type: "basic_life_support",
      driving_license_number: `DL-P6-${opts.vehicleSuffix}`,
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
      vehicle_number: `AS11P6${opts.vehicleSuffix}`,
      vehicle_type: "basic_life_support",
      driving_license_number: `DL-P6-${opts.vehicleSuffix}`,
      is_online: opts.isOnline ?? true,
      is_dues_blocked: opts.isDuesBlocked ?? false,
      unpaid_cash_rides_count: opts.unpaidCashRidesCount ?? 0,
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
      updated_at: opts.locationUpdatedAtIso ?? new Date().toISOString(),
    });
  if (locErr) {
    throw new Error(`Failed to upsert rider location: ${locErr.message}`);
  }

  return { riderId: rider.id, applicationId: app.id };
}

Deno.test("Phase 6 E2E: Per-KM Fare Estimation, Atomic Dispatch, Concurrent Acceptance, Escalation, Expiry, Cancel & Admin Dispatch", async (t) => {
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

  // Snapshot initial service_settings pricing so we always restore cleanly.
  const { data: initialSettings, error: settingsReadErr } = await adminClient
    .from("service_settings")
    .select("per_km_rate_paise, base_fare_paise, minimum_fare_paise, road_distance_multiplier, location_stale_seconds, emergency_phone")
    .eq("id", 1)
    .single();
  if (settingsReadErr || !initialSettings) {
    throw new Error(`Failed to read service_settings: ${settingsReadErr?.message}`);
  }

  // Silchar coordinates inside the 25km default radius (center: 24.8333, 92.7789)
  const PICKUP = { lat: 24.8333, lng: 92.7789 };
  const DEST = { lat: 24.8783, lng: 92.7789 }; // ~5 km north
  const ALT_DEST = { lat: 24.8533, lng: 92.7989 };

  let userA!: UserSession;
  let userB!: UserSession;
  let userC!: UserSession;
  let userD!: UserSession;
  let adminUser!: UserSession;

  let rider1User!: UserSession;
  let rider2User!: UserSession;
  let rider3User!: UserSession;
  let riderBlockedUser!: UserSession;
  let riderStaleUser!: UserSession;

  let rider1Id = "";
  let rider2Id = "";
  let rider3Id = "";
  let riderBlockedId = "";
  let riderStaleId = "";

  let bookingRate10Id = "";
  let bookingConcurrentId = "";
  let bookingEscalationId = "";
  let bookingCancelUserId = "";
  let bookingInProgressId = "";

  let concurrentOffer1Id = "";
  let concurrentOffer2Id = "";
  let escalationWave2OfferId = "";
  let staleLocationSeededAtMs = 0;

  try {
    // Create stale rider FIRST so its rider_locations.updated_at ages naturally
    // while remaining test users/riders and Step 1 run.
    riderStaleUser = await createUserSession(env, adminClient, {
      email: `p6-riderstl-${runSuffix}@example.test`,
      fullName: "Phase6 Rider Stale",
    });
    createdUserIds.push(riderStaleUser.id);

    const rStl = await createApprovedRiderWithLocation(adminClient, {
      userId: riderStaleUser.id,
      fullName: "Phase6 Rider Stale",
      vehicleSuffix: `STL${runSuffix.slice(0, 4)}`,
      lat: 24.8351,
      lng: 92.7789,
    });
    riderStaleId = rStl.riderId;
    createdRiderIds.push(rStl.riderId);
    createdApplicationIds.push(rStl.applicationId);
    staleLocationSeededAtMs = Date.now();

    userA = await createUserSession(env, adminClient, {
      email: `p6-usera-${runSuffix}@example.test`,
      fullName: "Phase6 User A",
    });
    createdUserIds.push(userA.id);

    userB = await createUserSession(env, adminClient, {
      email: `p6-userb-${runSuffix}@example.test`,
      fullName: "Phase6 User B",
    });
    createdUserIds.push(userB.id);

    userC = await createUserSession(env, adminClient, {
      email: `p6-userc-${runSuffix}@example.test`,
      fullName: "Phase6 User C",
    });
    createdUserIds.push(userC.id);

    userD = await createUserSession(env, adminClient, {
      email: `p6-userd-${runSuffix}@example.test`,
      fullName: "Phase6 User D",
    });
    createdUserIds.push(userD.id);

    adminUser = await createUserSession(env, adminClient, {
      email: `p6-admin-${runSuffix}@example.test`,
      fullName: "Phase6 Admin",
      role: "admin",
    });
    createdUserIds.push(adminUser.id);

    rider1User = await createUserSession(env, adminClient, {
      email: `p6-rider1-${runSuffix}@example.test`,
      fullName: "Phase6 Rider 1",
    });
    createdUserIds.push(rider1User.id);

    rider2User = await createUserSession(env, adminClient, {
      email: `p6-rider2-${runSuffix}@example.test`,
      fullName: "Phase6 Rider 2",
    });
    createdUserIds.push(rider2User.id);

    rider3User = await createUserSession(env, adminClient, {
      email: `p6-rider3-${runSuffix}@example.test`,
      fullName: "Phase6 Rider 3",
    });
    createdUserIds.push(rider3User.id);

    riderBlockedUser = await createUserSession(env, adminClient, {
      email: `p6-riderblk-${runSuffix}@example.test`,
      fullName: "Phase6 Rider Blocked",
    });
    createdUserIds.push(riderBlockedUser.id);

    // Ensure per_km_rate_paise starts at 1000 (₹10/km)
    await adminClient
      .from("service_settings")
      .update({
        per_km_rate_paise: 1000,
        base_fare_paise: 0,
        minimum_fare_paise: 0,
        road_distance_multiplier: 1.0,
      })
      .eq("id", 1);

    // Create remaining riders:
    // - Rider Blocked at ~0.5 km (excluded: is_dues_blocked = true)
    // - Rider Stale at ~0.2 km (seeded earlier; stale once >20s old with location_stale_seconds=20)
    // - Rider 1 at ~1.0 km (eligible Wave 1)
    // - Rider 2 at ~3.0 km (eligible Wave 1)
    // - Rider 3 at ~7.5 km (eligible Wave 2, outside Wave 1 5km radius)
    const rBlk = await createApprovedRiderWithLocation(adminClient, {
      userId: riderBlockedUser.id,
      fullName: "Phase6 Rider Blocked",
      vehicleSuffix: `BLK${runSuffix.slice(0, 4)}`,
      lat: 24.8378,
      lng: 92.7789,
      isDuesBlocked: true,
      unpaidCashRidesCount: 5,
    });
    riderBlockedId = rBlk.riderId;
    createdRiderIds.push(rBlk.riderId);
    createdApplicationIds.push(rBlk.applicationId);

    const r1 = await createApprovedRiderWithLocation(adminClient, {
      userId: rider1User.id,
      fullName: "Phase6 Rider 1",
      vehicleSuffix: `R1${runSuffix.slice(0, 5)}`,
      lat: 24.8423,
      lng: 92.7789,
    });
    rider1Id = r1.riderId;
    createdRiderIds.push(r1.riderId);
    createdApplicationIds.push(r1.applicationId);

    const r2 = await createApprovedRiderWithLocation(adminClient, {
      userId: rider2User.id,
      fullName: "Phase6 Rider 2",
      vehicleSuffix: `R2${runSuffix.slice(0, 5)}`,
      lat: 24.8603,
      lng: 92.7789,
    });
    rider2Id = r2.riderId;
    createdRiderIds.push(r2.riderId);
    createdApplicationIds.push(r2.applicationId);

    const r3 = await createApprovedRiderWithLocation(adminClient, {
      userId: rider3User.id,
      fullName: "Phase6 Rider 3",
      vehicleSuffix: `R3${runSuffix.slice(0, 5)}`,
      lat: 24.9008,
      lng: 92.7789,
    });
    rider3Id = r3.riderId;
    createdRiderIds.push(r3.riderId);
    createdApplicationIds.push(r3.applicationId);

    await t.step("1. Per-km fare estimation, OUT_OF_SERVICE_AREA, and dynamic admin rate snapshot isolation", async () => {
      // Unauthenticated estimate_ambulance_fare is denied
      const { error: anonErr } = await anonClient.rpc("estimate_ambulance_fare", {
        p_pickup_lat: PICKUP.lat,
        p_pickup_lng: PICKUP.lng,
        p_destination_lat: DEST.lat,
        p_destination_lng: DEST.lng,
      });
      assertExists(anonErr);

      // Outside service area (Guwahati ~190 km away) -> OUT_OF_SERVICE_AREA
      const { error: oosaErr } = await userA.client.rpc("estimate_ambulance_fare", {
        p_pickup_lat: 26.1445,
        p_pickup_lng: 91.7362,
        p_destination_lat: DEST.lat,
        p_destination_lng: DEST.lng,
      });
      assertExists(oosaErr);
      assertStringIncludes(oosaErr.message, "[OUT_OF_SERVICE_AREA]");

      // Valid estimate at ₹10/km (1000 paise)
      const { data: quote10, error: q10Err } = await userA.client.rpc(
        "estimate_ambulance_fare",
        {
          p_pickup_lat: PICKUP.lat,
          p_pickup_lng: PICKUP.lng,
          p_destination_lat: DEST.lat,
          p_destination_lng: DEST.lng,
        },
      );
      assertEquals(q10Err, null);
      assertEquals(quote10.per_km_rate_paise, 1000);
      assertEquals(quote10.estimated_distance_meters > 4000, true);
      assertEquals(quote10.estimated_fare_paise > 4000, true);

      // Create booking at ₹10/km -> snapshots per_km_rate_paise_snapshot = 1000
      const resCreate = await fetch(`${env.functionsUrl}/create-booking`, {
        method: "POST",
        headers: {
          Apikey: env.anonKey,
          Authorization: `Bearer ${userD.accessToken}`,
          "Content-Type": "application/json",
          "Idempotency-Key": `p6-rate10-${runSuffix}`,
        },
        body: JSON.stringify({
          pickup: PICKUP,
          pickup_address: "Silchar Center",
          destination: DEST,
          destination_address: "Silchar North",
          payment_method: "cash",
        }),
      });
      assertEquals(resCreate.status, 201);
      const bodyCreate = await resCreate.json();
      assertEquals(bodyCreate.ok, true);
      bookingRate10Id = bodyCreate.data.booking.id as string;
      createdBookingIds.push(bookingRate10Id);
      assertEquals(bodyCreate.data.booking.per_km_rate_paise_snapshot, 1000);
      assertEquals(
        bodyCreate.data.booking.estimated_fare_paise,
        quote10.estimated_fare_paise,
      );

      // Admin updates per_km_rate_paise from 1000 (₹10/km) to 1500 (₹15/km)
      const { error: updRateErr } = await adminClient
        .from("service_settings")
        .update({ per_km_rate_paise: 1500 })
        .eq("id", 1);
      assertEquals(updRateErr, null);

      const { data: quote15, error: q15Err } = await userA.client.rpc(
        "estimate_ambulance_fare",
        {
          p_pickup_lat: PICKUP.lat,
          p_pickup_lng: PICKUP.lng,
          p_destination_lat: DEST.lat,
          p_destination_lng: DEST.lng,
        },
      );
      assertEquals(q15Err, null);
      assertEquals(quote15.per_km_rate_paise, 1500);
      assertEquals(
        quote15.estimated_distance_meters,
        quote10.estimated_distance_meters,
      );
      assertEquals(
        quote15.estimated_fare_paise,
        Math.round((quote15.estimated_distance_meters / 1000) * 1500),
      );

      // Existing booking's snapshot and estimated_fare_paise remain untouched!
      const { data: existingBooking } = await adminClient
        .from("bookings")
        .select("per_km_rate_paise_snapshot, estimated_fare_paise")
        .eq("id", bookingRate10Id)
        .single();
      assertEquals(existingBooking?.per_km_rate_paise_snapshot, 1000);
      assertEquals(
        existingBooking?.estimated_fare_paise,
        quote10.estimated_fare_paise,
      );

      // Cancel userD's booking to keep rider offers clean for next steps & restore rate to 1000
      await adminClient
        .from("service_settings")
        .update({ per_km_rate_paise: 1000 })
        .eq("id", 1);

      const resCancelD = await fetch(`${env.functionsUrl}/cancel-booking`, {
        method: "POST",
        headers: {
          Apikey: env.anonKey,
          Authorization: `Bearer ${userD.accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          booking_id: bookingRate10Id,
          reason: "Test cleanup",
        }),
      });
      assertEquals(resCancelD.status, 200);
    });

    await t.step("2. create-booking: auth, Idempotency-Key replay/conflict, ACTIVE_BOOKING_EXISTS & nearest PostGIS matching", async () => {
      // Wait until Rider Stale's location is >21s old, set location_stale_seconds=20,
      // and refresh Rider 1, 2, 3, Blocked locations so ONLY Rider Stale is stale.
      const elapsedMs = Date.now() - staleLocationSeededAtMs;
      if (elapsedMs < 21_500) {
        await new Promise((r) => setTimeout(r, 21_500 - elapsedMs));
      }
      await adminClient
        .from("service_settings")
        .update({ location_stale_seconds: 20 })
        .eq("id", 1);
      await adminClient
        .from("rider_locations")
        .update({ latitude: 24.8423, longitude: 92.7789 })
        .eq("rider_id", rider1Id);
      await adminClient
        .from("rider_locations")
        .update({ latitude: 24.8603, longitude: 92.7789 })
        .eq("rider_id", rider2Id);
      await adminClient
        .from("rider_locations")
        .update({ latitude: 24.9008, longitude: 92.7789 })
        .eq("rider_id", rider3Id);
      await adminClient
        .from("rider_locations")
        .update({ latitude: 24.8378, longitude: 92.7789 })
        .eq("rider_id", riderBlockedId);

      // Unauthenticated -> 401 AUTH_REQUIRED
      const res401 = await fetch(`${env.functionsUrl}/create-booking`, {
        method: "POST",
        headers: {
          Apikey: env.anonKey,
          "Content-Type": "application/json",
          "Idempotency-Key": `p6-unauth-${runSuffix}`,
        },
        body: JSON.stringify({
          pickup: PICKUP,
          pickup_address: "Silchar Center",
          destination: DEST,
          destination_address: "Silchar North",
        }),
      });
      assertEquals(res401.status, 401);
      const body401 = await res401.json();
      assertEquals(body401.error.code, "AUTH_REQUIRED");

      // Outside service area -> 400 OUT_OF_SERVICE_AREA
      const resOosa = await fetch(`${env.functionsUrl}/create-booking`, {
        method: "POST",
        headers: {
          Apikey: env.anonKey,
          Authorization: `Bearer ${userA.accessToken}`,
          "Content-Type": "application/json",
          "Idempotency-Key": `p6-oosa-${runSuffix}`,
        },
        body: JSON.stringify({
          pickup: { lat: 26.1445, lng: 91.7362 },
          pickup_address: "Guwahati",
          destination: DEST,
          destination_address: "Silchar North",
        }),
      });
      assertEquals(resOosa.status, 400);
      const bodyOosa = await resOosa.json();
      assertEquals(bodyOosa.error.code, "OUT_OF_SERVICE_AREA");

      const idemKey = `p6-create-${runSuffix}`;
      const payload = {
        pickup: PICKUP,
        pickup_address: "Silchar Medical College",
        pickup_landmark: "Main Gate",
        destination: DEST,
        destination_address: "Civil Hospital",
        payment_method: "online",
        patient_name: "Test Patient",
        patient_phone: "9876543210",
        emergency_notes: "Oxygen needed",
      };

      const res1 = await fetch(`${env.functionsUrl}/create-booking`, {
        method: "POST",
        headers: {
          Apikey: env.anonKey,
          Authorization: `Bearer ${userA.accessToken}`,
          "Content-Type": "application/json",
          "Idempotency-Key": idemKey,
        },
        body: JSON.stringify(payload),
      });
      assertEquals(res1.status, 201);
      const body1 = await res1.json();
      assertEquals(body1.ok, true);
      assertEquals(body1.data.booking.status, "offering");
      assertEquals(body1.data.booking.current_wave, 1);
      assertEquals(body1.data.booking.payment_method, "online");
      assertEquals(body1.data.booking.patient_phone, "+919876543210");
      bookingConcurrentId = body1.data.booking.id as string;
      createdBookingIds.push(bookingConcurrentId);

      // Verify Wave 1 offers went ONLY to Rider 1 (~1km) and Rider 2 (~3km),
      // excluding Rider Blocked (0.5km), Rider Stale (0.2km), and Rider 3 (7.5km > 5km).
      const offers = body1.data.offers as Array<{
        id: string;
        rider_id: string;
        distance_meters: number;
        wave_number: number;
      }>;
      assertEquals(offers.length, 2);
      assertEquals(offers[0]?.rider_id, rider1Id);
      assertEquals(offers[1]?.rider_id, rider2Id);
      assertEquals(
        (offers[0]?.distance_meters ?? 0) < (offers[1]?.distance_meters ?? 0),
        true,
      );
      assertEquals(
        offers.some((o) =>
          o.rider_id === riderBlockedId ||
          o.rider_id === riderStaleId ||
          o.rider_id === rider3Id
        ),
        false,
      );
      concurrentOffer1Id = offers[0]!.id;
      concurrentOffer2Id = offers[1]!.id;

      // Exact replay with same Idempotency-Key -> returns same booking, no duplicate rows
      const resReplay = await fetch(`${env.functionsUrl}/create-booking`, {
        method: "POST",
        headers: {
          Apikey: env.anonKey,
          Authorization: `Bearer ${userA.accessToken}`,
          "Content-Type": "application/json",
          "Idempotency-Key": idemKey,
        },
        body: JSON.stringify(payload),
      });
      assertEquals(resReplay.status, 201);
      const bodyReplay = await resReplay.json();
      assertEquals(bodyReplay.data.booking.id, bookingConcurrentId);
      assertEquals(
        bodyReplay.data.booking.booking_code,
        body1.data.booking.booking_code,
      );

      // Reusing same Idempotency-Key with different payload -> 409 IDEMPOTENCY_CONFLICT
      const resConflict = await fetch(`${env.functionsUrl}/create-booking`, {
        method: "POST",
        headers: {
          Apikey: env.anonKey,
          Authorization: `Bearer ${userA.accessToken}`,
          "Content-Type": "application/json",
          "Idempotency-Key": idemKey,
        },
        body: JSON.stringify({
          ...payload,
          destination: ALT_DEST,
          destination_address: "Different Hospital",
        }),
      });
      assertEquals(resConflict.status, 409);
      const bodyConflict = await resConflict.json();
      assertEquals(bodyConflict.error.code, "IDEMPOTENCY_CONFLICT");

      // New Idempotency-Key while userA already has active booking -> 409 ACTIVE_BOOKING_EXISTS
      const resActive = await fetch(`${env.functionsUrl}/create-booking`, {
        method: "POST",
        headers: {
          Apikey: env.anonKey,
          Authorization: `Bearer ${userA.accessToken}`,
          "Content-Type": "application/json",
          "Idempotency-Key": `p6-second-${runSuffix}`,
        },
        body: JSON.stringify(payload),
      });
      assertEquals(resActive.status, 409);
      const bodyActive = await resActive.json();
      assertEquals(bodyActive.error.code, "ACTIVE_BOOKING_EXISTS");

      // Restore location_stale_seconds and take Rider Stale offline so it doesn't interfere with later steps
      await adminClient
        .from("service_settings")
        .update({ location_stale_seconds: initialSettings.location_stale_seconds })
        .eq("id", 1);
      await adminClient
        .from("riders")
        .update({ is_online: false })
        .eq("id", riderStaleId);
    });

    await t.step("3. True concurrent Promise.all offer acceptance -> strictly 1 winner (200) and 1 loser (409 BOOKING_ALREADY_ASSIGNED)", async () => {
      // Refresh Rider 1 and Rider 2 locations right before concurrent accept
      const nowIso = new Date().toISOString();
      await adminClient
        .from("rider_locations")
        .update({ updated_at: nowIso })
        .in("rider_id", [rider1Id, rider2Id]);

      const [resRider1, resRider2] = await Promise.all([
        fetch(`${env.functionsUrl}/respond-booking-offer`, {
          method: "POST",
          headers: {
            Apikey: env.anonKey,
            Authorization: `Bearer ${rider1User.accessToken}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            offer_id: concurrentOffer1Id,
            action: "accept",
          }),
        }),
        fetch(`${env.functionsUrl}/respond-booking-offer`, {
          method: "POST",
          headers: {
            Apikey: env.anonKey,
            Authorization: `Bearer ${rider2User.accessToken}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            offer_id: concurrentOffer2Id,
            action: "accept",
          }),
        }),
      ]);

      const json1 = await resRider1.json();
      const json2 = await resRider2.json();
      const responses = [
        { status: resRider1.status, body: json1, riderId: rider1Id, offerId: concurrentOffer1Id },
        { status: resRider2.status, body: json2, riderId: rider2Id, offerId: concurrentOffer2Id },
      ];

      const winners = responses.filter((r) => r.status === 200);
      const losers = responses.filter((r) => r.status === 409);

      assertEquals(winners.length, 1);
      assertEquals(losers.length, 1);

      const winner = winners[0]!;
      const loser = losers[0]!;

      assertEquals(winner.body.ok, true);
      assertEquals(winner.body.data.booking.status, "accepted");
      assertEquals(winner.body.data.booking.assigned_rider_id, winner.riderId);
      assertEquals(winner.body.data.offer.status, "accepted");

      assertEquals(loser.body.ok, false);
      assertEquals(loser.body.error.code, "BOOKING_ALREADY_ASSIGNED");

      // Losing offer in DB is superseded
      const { data: loserOfferRow } = await adminClient
        .from("booking_offers")
        .select("status")
        .eq("id", loser.offerId)
        .single();
      assertEquals(loserOfferRow?.status, "superseded");
    });

    await t.step("4. Wave escalation on rejection, OFFER_EXPIRED & process_expired_booking_offers() fallback", async () => {
      // Refresh Rider 1, 2, 3 locations; note the concurrent winner holds an active booking,
      // so only the non-busy Wave 1 rider (at <=5km) gets Wave 1 offer for User B's booking.
      const nowIso = new Date().toISOString();
      await adminClient
        .from("rider_locations")
        .update({ updated_at: nowIso })
        .in("rider_id", [rider1Id, rider2Id, rider3Id]);

      const resCreateB = await fetch(`${env.functionsUrl}/create-booking`, {
        method: "POST",
        headers: {
          Apikey: env.anonKey,
          Authorization: `Bearer ${userB.accessToken}`,
          "Content-Type": "application/json",
          "Idempotency-Key": `p6-esc-${runSuffix}`,
        },
        body: JSON.stringify({
          pickup: PICKUP,
          pickup_address: "Silchar Point B",
          destination: DEST,
          destination_address: "Civil Hospital",
          payment_method: "cash",
        }),
      });
      assertEquals(resCreateB.status, 201);
      const bodyCreateB = await resCreateB.json();
      bookingEscalationId = bodyCreateB.data.booking.id as string;
      createdBookingIds.push(bookingEscalationId);

      const wave1Offers = bodyCreateB.data.offers as Array<{
        id: string;
        rider_id: string;
      }>;
      assertEquals(wave1Offers.length, 1);
      const wave1Offer = wave1Offers[0]!;
      const wave1RiderUser = wave1Offer.rider_id === rider1Id ? rider1User : rider2User;

      // Wave 1 rider rejects offer -> automatically escalates to Wave 2 (10 km radius -> Rider 3)
      const resReject = await fetch(`${env.functionsUrl}/respond-booking-offer`, {
        method: "POST",
        headers: {
          Apikey: env.anonKey,
          Authorization: `Bearer ${wave1RiderUser.accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          offer_id: wave1Offer.id,
          action: "reject",
          reason: "Patient pickup too far",
        }),
      });
      assertEquals(resReject.status, 200);
      const bodyReject = await resReject.json();
      assertEquals(bodyReject.ok, true);
      assertEquals(bodyReject.data.offer.status, "rejected");
      assertEquals(bodyReject.data.escalation.escalated, true);
      assertEquals(bodyReject.data.escalation.wave_number, 2);

      const wave2Offers = bodyReject.data.escalation.offers as Array<{
        id: string;
        rider_id: string;
        wave_number: number;
      }>;
      assertEquals(wave2Offers.length, 1);
      assertEquals(wave2Offers[0]?.rider_id, rider3Id);
      assertEquals(wave2Offers[0]?.wave_number, 2);
      assertNotEquals(wave2Offers[0]?.rider_id, wave1Offer.rider_id);
      escalationWave2OfferId = wave2Offers[0]!.id;

      // Force Wave 2 offer expiration
      const pastIso = new Date(Date.now() - 15_000).toISOString();
      const { error: expireSeedErr } = await adminClient
        .from("booking_offers")
        .update({ expires_at: pastIso })
        .eq("id", escalationWave2OfferId);
      assertEquals(expireSeedErr, null);

      // Late acceptance by Rider 3 returns 409 OFFER_EXPIRED
      const resLateAccept = await fetch(`${env.functionsUrl}/respond-booking-offer`, {
        method: "POST",
        headers: {
          Apikey: env.anonKey,
          Authorization: `Bearer ${rider3User.accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          offer_id: escalationWave2OfferId,
          action: "accept",
        }),
      });
      assertEquals(resLateAccept.status, 409);
      const bodyLate = await resLateAccept.json();
      assertEquals(bodyLate.error.code, "OFFER_EXPIRED");

      // Run process_expired_booking_offers() -> expires Wave 2 offer, attempts Wave 3,
      // finds zero new eligible riders, and transitions to no_rider_available with emergency_phone
      const { data: cronRes, error: cronErr } = await adminClient.rpc(
        "process_expired_booking_offers",
      );
      assertEquals(cronErr, null);
      assertEquals(cronRes.expired_offers_count >= 1, true);
      assertEquals(cronRes.processed_bookings_count >= 1, true);

      const { data: escBooking } = await adminClient
        .from("bookings")
        .select("status, current_wave")
        .eq("id", bookingEscalationId)
        .single();
      assertEquals(escBooking?.status, "no_rider_available");
      assertEquals(escBooking?.current_wave, 3);

      const { data: expOffer } = await adminClient
        .from("booking_offers")
        .select("status")
        .eq("id", escalationWave2OfferId)
        .single();
      assertEquals(expOffer?.status, "expired");
    });

    await t.step("5. Cancellations by user, rider (reason required), and admin (including in_progress)", async () => {
      // Cancel concurrent booking by its assigned rider: first without reason -> 400 VALIDATION_ERROR
      const { data: concBooking } = await adminClient
        .from("bookings")
        .select("assigned_rider_id")
        .eq("id", bookingConcurrentId)
        .single();
      const concWinnerUser = concBooking?.assigned_rider_id === rider1Id
        ? rider1User
        : rider2User;

      const resRiderNoReason = await fetch(`${env.functionsUrl}/cancel-booking`, {
        method: "POST",
        headers: {
          Apikey: env.anonKey,
          Authorization: `Bearer ${concWinnerUser.accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ booking_id: bookingConcurrentId }),
      });
      assertEquals(resRiderNoReason.status, 400);
      const bodyRiderNoReason = await resRiderNoReason.json();
      assertEquals(bodyRiderNoReason.error.code, "VALIDATION_ERROR");

      // Rider cancels with reason -> 200 cancelled_by_rider
      const resRiderCancel = await fetch(`${env.functionsUrl}/cancel-booking`, {
        method: "POST",
        headers: {
          Apikey: env.anonKey,
          Authorization: `Bearer ${concWinnerUser.accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          booking_id: bookingConcurrentId,
          reason: "Ambulance tyre puncture",
        }),
      });
      assertEquals(resRiderCancel.status, 200);
      const bodyRiderCancel = await resRiderCancel.json();
      assertEquals(bodyRiderCancel.data.booking.status, "cancelled_by_rider");
      assertEquals(bodyRiderCancel.data.cancelled_by_role, "rider");

      // Refresh locations and create a new offering booking for User C -> User cancels it
      const nowIso = new Date().toISOString();
      await adminClient
        .from("rider_locations")
        .update({ updated_at: nowIso })
        .in("rider_id", [rider1Id, rider2Id, rider3Id]);

      const resCreateC = await fetch(`${env.functionsUrl}/create-booking`, {
        method: "POST",
        headers: {
          Apikey: env.anonKey,
          Authorization: `Bearer ${userC.accessToken}`,
          "Content-Type": "application/json",
          "Idempotency-Key": `p6-cancelu-${runSuffix}`,
        },
        body: JSON.stringify({
          pickup: PICKUP,
          pickup_address: "Silchar C",
          destination: DEST,
          destination_address: "Civil Hospital",
        }),
      });
      assertEquals(resCreateC.status, 201);
      const bodyCreateC = await resCreateC.json();
      bookingCancelUserId = bodyCreateC.data.booking.id as string;
      createdBookingIds.push(bookingCancelUserId);

      const resUserCancel = await fetch(`${env.functionsUrl}/cancel-booking`, {
        method: "POST",
        headers: {
          Apikey: env.anonKey,
          Authorization: `Bearer ${userC.accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          booking_id: bookingCancelUserId,
          reason: "No longer needed",
        }),
      });
      assertEquals(resUserCancel.status, 200);
      const bodyUserCancel = await resUserCancel.json();
      assertEquals(bodyUserCancel.data.booking.status, "cancelled_by_user");
      assertEquals(bodyUserCancel.data.cancelled_by_role, "user");

      // Verify pending offers on User C's booking were superseded
      const { data: pendingAfterUserCancel } = await adminClient
        .from("booking_offers")
        .select("id")
        .eq("booking_id", bookingCancelUserId)
        .eq("status", "pending");
      assertEquals(pendingAfterUserCancel?.length ?? 0, 0);

      // Create an accepted -> arrived_at_pickup -> in_progress booking for User D to test in_progress guardrails
      const resCreateD2 = await fetch(`${env.functionsUrl}/create-booking`, {
        method: "POST",
        headers: {
          Apikey: env.anonKey,
          Authorization: `Bearer ${userD.accessToken}`,
          "Content-Type": "application/json",
          "Idempotency-Key": `p6-inprog-${runSuffix}`,
        },
        body: JSON.stringify({
          pickup: PICKUP,
          pickup_address: "Silchar D",
          destination: DEST,
          destination_address: "Civil Hospital",
        }),
      });
      assertEquals(resCreateD2.status, 201);
      const bodyCreateD2 = await resCreateD2.json();
      bookingInProgressId = bodyCreateD2.data.booking.id as string;
      createdBookingIds.push(bookingInProgressId);
      const offerD2 = (bodyCreateD2.data.offers as Array<{ id: string; rider_id: string }>)[0]!;
      const offerD2User = offerD2.rider_id === rider1Id ? rider1User : rider2User;

      const resAccD2 = await fetch(`${env.functionsUrl}/respond-booking-offer`, {
        method: "POST",
        headers: {
          Apikey: env.anonKey,
          Authorization: `Bearer ${offerD2User.accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ offer_id: offerD2.id, action: "accept" }),
      });
      assertEquals(resAccD2.status, 200);

      await adminClient
        .from("bookings")
        .update({ status: "arrived_at_pickup" })
        .eq("id", bookingInProgressId);
      await adminClient
        .from("bookings")
        .update({ status: "in_progress" })
        .eq("id", bookingInProgressId);

      // User cannot cancel in_progress -> 409 INVALID_STATE_TRANSITION
      const resUserInProg = await fetch(`${env.functionsUrl}/cancel-booking`, {
        method: "POST",
        headers: {
          Apikey: env.anonKey,
          Authorization: `Bearer ${userD.accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ booking_id: bookingInProgressId, reason: "Cancel" }),
      });
      assertEquals(resUserInProg.status, 409);
      const bodyUserInProg = await resUserInProg.json();
      assertEquals(bodyUserInProg.error.code, "INVALID_STATE_TRANSITION");

      // Assigned rider cannot cancel in_progress -> 409 INVALID_STATE_TRANSITION
      const resRiderInProg = await fetch(`${env.functionsUrl}/cancel-booking`, {
        method: "POST",
        headers: {
          Apikey: env.anonKey,
          Authorization: `Bearer ${offerD2User.accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ booking_id: bookingInProgressId, reason: "Cancel" }),
      });
      assertEquals(resRiderInProg.status, 409);
      const bodyRiderInProg = await resRiderInProg.json();
      assertEquals(bodyRiderInProg.error.code, "INVALID_STATE_TRANSITION");

      // Admin CAN cancel in_progress with reason + writes audit_logs
      const resAdminInProg = await fetch(`${env.functionsUrl}/cancel-booking`, {
        method: "POST",
        headers: {
          Apikey: env.anonKey,
          Authorization: `Bearer ${adminUser.accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          booking_id: bookingInProgressId,
          reason: "Patient transferred via emergency control room",
        }),
      });
      assertEquals(resAdminInProg.status, 200);
      const bodyAdminInProg = await resAdminInProg.json();
      assertEquals(bodyAdminInProg.data.booking.status, "cancelled_by_admin");
      assertEquals(bodyAdminInProg.data.cancelled_by_role, "admin");

      const { data: cancelAudit } = await adminClient
        .from("audit_logs")
        .select("action, entity_id")
        .eq("entity_id", bookingInProgressId)
        .eq("action", "booking.cancelled_by_admin");
      assertEquals(cancelAudit?.length, 1);
    });

    await t.step("6. Admin manual dispatch, reassignment from arrived_at_pickup, RBAC & busy rider check", async () => {
      // Non-admin -> 403 FORBIDDEN
      const resNonAdmin = await fetch(`${env.functionsUrl}/admin-assign-rider`, {
        method: "POST",
        headers: {
          Apikey: env.anonKey,
          Authorization: `Bearer ${userA.accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          booking_id: bookingEscalationId,
          rider_id: rider2Id,
          reason: "Unauthorized attempt",
        }),
      });
      assertEquals(resNonAdmin.status, 403);
      const bodyNonAdmin = await resNonAdmin.json();
      assertEquals(bodyNonAdmin.error.code, "FORBIDDEN");

      // Admin manually assigns Rider 2 to no_rider_available booking (bookingEscalationId)
      const resAssign = await fetch(`${env.functionsUrl}/admin-assign-rider`, {
        method: "POST",
        headers: {
          Apikey: env.anonKey,
          Authorization: `Bearer ${adminUser.accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          booking_id: bookingEscalationId,
          rider_id: rider2Id,
          reason: "Manual helpline dispatch after wave timeout",
        }),
      });
      assertEquals(resAssign.status, 200);
      const bodyAssign = await resAssign.json();
      assertEquals(bodyAssign.ok, true);
      assertEquals(bodyAssign.data.booking.status, "accepted");
      assertEquals(bodyAssign.data.booking.dispatch_mode, "manual_admin");
      assertEquals(bodyAssign.data.booking.assigned_rider_id, rider2Id);
      assertEquals(bodyAssign.data.is_reassignment, false);

      // Advance bookingEscalationId to arrived_at_pickup
      await adminClient
        .from("bookings")
        .update({ status: "arrived_at_pickup" })
        .eq("id", bookingEscalationId);

      // Make Rider 1 busy on a separate active booking for userC, then verify admin cannot assign Rider 1
      const { data: busyBooking, error: busyErr } = await adminClient
        .from("bookings")
        .insert({
          booking_code: `DF-BUSY-${runSuffix}`,
          user_id: userC.id,
          assigned_rider_id: rider1Id,
          status: "accepted",
          dispatch_mode: "manual_admin",
          payment_method: "cash",
          pickup_location: `POINT(${PICKUP.lng} ${PICKUP.lat})`,
          pickup_lat: PICKUP.lat,
          pickup_lng: PICKUP.lng,
          pickup_address: "Silchar Busy Pickup",
          destination_location: `POINT(${DEST.lng} ${DEST.lat})`,
          destination_lat: DEST.lat,
          destination_lng: DEST.lng,
          destination_address: "Silchar Busy Dest",
          estimated_distance_meters: 5000,
          per_km_rate_paise_snapshot: 1000,
          base_fare_paise_snapshot: 0,
          estimated_fare_paise: 5000,
          agreed_fare_paise: 5000,
          commission_rate_bps_snapshot: 200,
          commission_amount_paise: 100,
        })
        .select("id")
        .single();
      assertEquals(busyErr, null);
      createdBookingIds.push(busyBooking!.id as string);

      const resBusy = await fetch(`${env.functionsUrl}/admin-assign-rider`, {
        method: "POST",
        headers: {
          Apikey: env.anonKey,
          Authorization: `Bearer ${adminUser.accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          booking_id: bookingEscalationId,
          rider_id: rider1Id,
          reason: "Attempt assigning busy rider",
        }),
      });
      assertEquals(resBusy.status, 409);
      const bodyBusy = await resBusy.json();
      assertEquals(bodyBusy.error.code, "RIDER_ALREADY_BUSY");

      // Reassign bookingEscalationId from arrived_at_pickup (Rider 2) -> Rider 3
      const resReassign = await fetch(`${env.functionsUrl}/admin-assign-rider`, {
        method: "POST",
        headers: {
          Apikey: env.anonKey,
          Authorization: `Bearer ${adminUser.accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          booking_id: bookingEscalationId,
          rider_id: rider3Id,
          reason: "Reassigning due to traffic block",
        }),
      });
      assertEquals(resReassign.status, 200);
      const bodyReassign = await resReassign.json();
      assertEquals(bodyReassign.ok, true);
      assertEquals(bodyReassign.data.booking.status, "accepted");
      assertEquals(bodyReassign.data.booking.dispatch_mode, "manual_admin");
      assertEquals(bodyReassign.data.booking.assigned_rider_id, rider3Id);
      assertEquals(bodyReassign.data.booking.arrived_at, null);
      assertEquals(bodyReassign.data.previous_rider_id, rider2Id);
      assertEquals(bodyReassign.data.new_rider_id, rider3Id);
      assertEquals(bodyReassign.data.is_reassignment, true);

      // Verify booking_events and audit_logs recorded both manual assignment & reassignment
      const { data: events } = await adminClient
        .from("booking_events")
        .select("event_type")
        .eq("booking_id", bookingEscalationId);
      const eventTypes = (events ?? []).map((e) => e.event_type);
      assertEquals(eventTypes.includes("admin_assigned_rider"), true);
      assertEquals(eventTypes.includes("admin_reassigned_rider"), true);

      const { data: audits } = await adminClient
        .from("audit_logs")
        .select("action")
        .eq("entity_id", bookingEscalationId);
      const auditActions = (audits ?? []).map((a) => a.action);
      assertEquals(auditActions.includes("booking.manual_assigned"), true);
      assertEquals(auditActions.includes("booking.reassigned"), true);
    });

    await t.step("7. Internal RPCs (process_expired_booking_offers & dispatch_next_booking_wave) denied for anon and authenticated", async () => {
      const { error: anonExpErr } = await anonClient.rpc(
        "process_expired_booking_offers",
      );
      assertExists(anonExpErr);

      const { error: authExpErr } = await userA.client.rpc(
        "process_expired_booking_offers",
      );
      assertExists(authExpErr);

      const { error: anonDispErr } = await anonClient.rpc(
        "dispatch_next_booking_wave",
        { p_booking_id: bookingEscalationId },
      );
      assertExists(anonDispErr);

      const { error: authDispErr } = await userA.client.rpc(
        "dispatch_next_booking_wave",
        { p_booking_id: bookingEscalationId },
      );
      assertExists(authDispErr);
    });
  } finally {
    // Restore original service_settings pricing and staleness
    await adminClient
      .from("service_settings")
      .update({
        per_km_rate_paise: initialSettings.per_km_rate_paise,
        base_fare_paise: initialSettings.base_fare_paise,
        minimum_fare_paise: initialSettings.minimum_fare_paise,
        road_distance_multiplier: initialSettings.road_distance_multiplier,
        location_stale_seconds: initialSettings.location_stale_seconds,
      })
      .eq("id", 1);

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

    if (createdUserIds.length > 0) {
      await adminClient
        .from("idempotency_keys")
        .delete()
        .in("actor_id", createdUserIds);
    }

    if (createdRiderIds.length > 0) {
      await adminClient
        .from("rider_locations")
        .delete()
        .in("rider_id", createdRiderIds);
      await adminClient
        .from("riders")
        .delete()
        .in("id", createdRiderIds);
    }

    if (createdApplicationIds.length > 0) {
      await adminClient
        .from("rider_applications")
        .delete()
        .in("id", createdApplicationIds);
    }

    for (const uid of createdUserIds) {
      await adminClient.auth.admin.deleteUser(uid);
    }
  }
});
