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
  return `+9196${suffix}`;
}

async function createApprovedRider(
  adminClient: SupabaseClient,
  opts: {
    userId: string;
    fullName: string;
    vehicleSuffix: string;
  },
): Promise<{ riderId: string; applicationId: string }> {
  const { data: app, error: appErr } = await adminClient
    .from("rider_applications")
    .insert({
      user_id: opts.userId,
      full_name: opts.fullName,
      phone: randomIndianPhone(),
      city_area: "Silchar",
      vehicle_number: `AS11P8${opts.vehicleSuffix}`,
      vehicle_type: "basic_life_support",
      driving_license_number: `DL-P8-${opts.vehicleSuffix}`,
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
      vehicle_number: `AS11P8${opts.vehicleSuffix}`,
      vehicle_type: "basic_life_support",
      vehicle_model: "Force Traveller",
      driving_license_number: `DL-P8-${opts.vehicleSuffix}`,
      is_online: false,
      is_dues_blocked: false,
    })
    .select("id")
    .single();
  if (riderErr || !rider) {
    throw new Error(`Failed to create rider: ${riderErr?.message}`);
  }

  return { riderId: rider.id, applicationId: app.id };
}

Deno.test("Phase 8 E2E: Fare Change Accountability, Terminal Auto-Expiry, Mismatch Flagging, Feedback, Complaints & Audited Admin Resolution", async (t) => {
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
  const createdComplaintIds: string[] = [];
  const createdIdempotencyKeys: string[] = [];

  try {
    const { data: settings, error: settingsErr } = await adminClient
      .from("service_settings")
      .select("commission_rate_bps")
      .eq("id", 1)
      .single();
    if (settingsErr || !settings) {
      throw new Error(`Failed to load service_settings: ${settingsErr?.message}`);
    }

    const userA = await createUserSession(env, adminClient, {
      email: `p8.usera.${runSuffix.toLowerCase()}@example.test`,
      fullName: "Phase 8 User A",
    });
    createdUserIds.push(userA.id);

    const userB = await createUserSession(env, adminClient, {
      email: `p8.userb.${runSuffix.toLowerCase()}@example.test`,
      fullName: "Phase 8 User B",
    });
    createdUserIds.push(userB.id);

    const rider1User = await createUserSession(env, adminClient, {
      email: `p8.rider1.${runSuffix.toLowerCase()}@example.test`,
      fullName: "Phase 8 Rider 1",
    });
    createdUserIds.push(rider1User.id);

    const rider1 = await createApprovedRider(adminClient, {
      userId: rider1User.id,
      fullName: "Phase 8 Rider 1",
      vehicleSuffix: `1${runSuffix.slice(0, 3)}`,
    });
    createdRiderIds.push(rider1.riderId);
    createdApplicationIds.push(rider1.applicationId);

    const rider2User = await createUserSession(env, adminClient, {
      email: `p8.rider2.${runSuffix.toLowerCase()}@example.test`,
      fullName: "Phase 8 Rider 2",
    });
    createdUserIds.push(rider2User.id);

    const rider2 = await createApprovedRider(adminClient, {
      userId: rider2User.id,
      fullName: "Phase 8 Rider 2",
      vehicleSuffix: `2${runSuffix.slice(0, 3)}`,
    });
    createdRiderIds.push(rider2.riderId);
    createdApplicationIds.push(rider2.applicationId);

    const adminUser = await createUserSession(env, adminClient, {
      email: `p8.admin.${runSuffix.toLowerCase()}@example.test`,
      fullName: "Phase 8 Admin",
      role: "admin",
    });
    createdUserIds.push(adminUser.id);

    // Seed primary cash booking assigned to rider1 (initial agreed fare = 10000 paise)
    const { data: cashBooking, error: cashBookingErr } = await adminClient
      .from("bookings")
      .insert({
        booking_code: `DF-P8-${runSuffix}-01`,
        user_id: userA.id,
        assigned_rider_id: rider1.riderId,
        status: "accepted",
        payment_method: "cash",
        pickup_lat: 24.8333,
        pickup_lng: 92.7789,
        pickup_address: "Tarapur Silchar",
        destination_lat: 24.845,
        destination_lng: 92.79,
        destination_address: "SMCH Silchar",
        estimated_distance_meters: 10000,
        per_km_rate_paise_snapshot: 1000,
        base_fare_paise_snapshot: 0,
        estimated_fare_paise: 10000,
        agreed_fare_paise: 10000,
        commission_rate_bps_snapshot: settings.commission_rate_bps,
        commission_amount_paise: Math.round(
          (10000 * settings.commission_rate_bps) / 10000,
        ),
        accepted_at: new Date().toISOString(),
      })
      .select("id")
      .single();
    if (cashBookingErr || !cashBooking) {
      throw new Error(`Failed to create cash booking: ${cashBookingErr?.message}`);
    }
    createdBookingIds.push(cashBooking.id);

    let rejectedReqId = "";
    let approvedReqId = "";
    let cancelledBookingId = "";
    let mismatchBookingId = "";
    let bookingComplaintId = "";

    await t.step("1. request-fare-change enforces auth, idempotency, conflict, validation & post-capture online block", async () => {
      // Unassigned rider -> 403 FORBIDDEN
      const nonAssignedKey = `p8-fc-r2-${runSuffix}`;
      createdIdempotencyKeys.push(nonAssignedKey);
      const nonAssignedRes = await fetch(
        `${env.functionsUrl}/request-fare-change`,
        {
          method: "POST",
          headers: {
            Apikey: env.anonKey,
            Authorization: `Bearer ${rider2User.accessToken}`,
            "Content-Type": "application/json",
            "Idempotency-Key": nonAssignedKey,
          },
          body: JSON.stringify({
            booking_id: cashBooking.id,
            proposed_fare_paise: 12000,
            reason: "Unauthorized rider attempt",
          }),
        },
      );
      assertEquals(nonAssignedRes.status, 403);
      assertEquals((await nonAssignedRes.json()).error.code, "FORBIDDEN");

      // Passenger -> 403 FORBIDDEN
      const passengerKey = `p8-fc-pa-${runSuffix}`;
      createdIdempotencyKeys.push(passengerKey);
      const passengerRes = await fetch(
        `${env.functionsUrl}/request-fare-change`,
        {
          method: "POST",
          headers: {
            Apikey: env.anonKey,
            Authorization: `Bearer ${userA.accessToken}`,
            "Content-Type": "application/json",
            "Idempotency-Key": passengerKey,
          },
          body: JSON.stringify({
            booking_id: cashBooking.id,
            proposed_fare_paise: 12000,
            reason: "Passenger cannot propose fare change",
          }),
        },
      );
      assertEquals(passengerRes.status, 403);
      assertEquals((await passengerRes.json()).error.code, "FORBIDDEN");

      // Equal fare -> 400 VALIDATION_ERROR
      const equalFareKey = `p8-fc-eq-${runSuffix}`;
      createdIdempotencyKeys.push(equalFareKey);
      const equalRes = await fetch(
        `${env.functionsUrl}/request-fare-change`,
        {
          method: "POST",
          headers: {
            Apikey: env.anonKey,
            Authorization: `Bearer ${rider1User.accessToken}`,
            "Content-Type": "application/json",
            "Idempotency-Key": equalFareKey,
          },
          body: JSON.stringify({
            booking_id: cashBooking.id,
            proposed_fare_paise: 10000,
            reason: "Same as agreed fare",
          }),
        },
      );
      assertEquals(equalRes.status, 400);
      assertEquals((await equalRes.json()).error.code, "VALIDATION_ERROR");

      // Valid request by assigned rider -> 201
      const req1Key = `p8-fc-req1-${runSuffix}`;
      createdIdempotencyKeys.push(req1Key);
      const req1Payload = {
        booking_id: cashBooking.id,
        proposed_fare_paise: 13000,
        reason: "Traffic detour around bridge closure",
      };
      const req1Res = await fetch(`${env.functionsUrl}/request-fare-change`, {
        method: "POST",
        headers: {
          Apikey: env.anonKey,
          Authorization: `Bearer ${rider1User.accessToken}`,
          "Content-Type": "application/json",
          "Idempotency-Key": req1Key,
        },
        body: JSON.stringify(req1Payload),
      });
      const req1Json = await req1Res.json();
      assertEquals(req1Res.status, 201, JSON.stringify(req1Json));
      assertEquals(req1Json.data.fare_change_request.status, "pending");
      assertEquals(req1Json.data.fare_change_request.previous_fare_paise, 10000);
      assertEquals(req1Json.data.fare_change_request.proposed_fare_paise, 13000);
      assertEquals(req1Json.data.booking_user_id, userA.id);
      rejectedReqId = req1Json.data.fare_change_request.id as string;

      // Exact replay with same Idempotency-Key -> replayed 201 with identical request ID
      const replayRes = await fetch(`${env.functionsUrl}/request-fare-change`, {
        method: "POST",
        headers: {
          Apikey: env.anonKey,
          Authorization: `Bearer ${rider1User.accessToken}`,
          "Content-Type": "application/json",
          "Idempotency-Key": req1Key,
        },
        body: JSON.stringify(req1Payload),
      });
      const replayJson = await replayRes.json();
      assertEquals(replayRes.status, 201);
      assertEquals(replayJson.data.fare_change_request.id, rejectedReqId);

      // Same Idempotency-Key with different payload -> 409 IDEMPOTENCY_CONFLICT
      const conflictIdemRes = await fetch(
        `${env.functionsUrl}/request-fare-change`,
        {
          method: "POST",
          headers: {
            Apikey: env.anonKey,
            Authorization: `Bearer ${rider1User.accessToken}`,
            "Content-Type": "application/json",
            "Idempotency-Key": req1Key,
          },
          body: JSON.stringify({
            booking_id: cashBooking.id,
            proposed_fare_paise: 14000,
            reason: "Different payload",
          }),
        },
      );
      assertEquals(conflictIdemRes.status, 409);
      assertEquals(
        (await conflictIdemRes.json()).error.code,
        "IDEMPOTENCY_CONFLICT",
      );

      // Second pending request on same booking -> 409 CONFLICT
      const dupKey = `p8-fc-dup-${runSuffix}`;
      createdIdempotencyKeys.push(dupKey);
      const dupRes = await fetch(`${env.functionsUrl}/request-fare-change`, {
        method: "POST",
        headers: {
          Apikey: env.anonKey,
          Authorization: `Bearer ${rider1User.accessToken}`,
          "Content-Type": "application/json",
          "Idempotency-Key": dupKey,
        },
        body: JSON.stringify({
          booking_id: cashBooking.id,
          proposed_fare_paise: 14000,
          reason: "Second concurrent request",
        }),
      });
      assertEquals(dupRes.status, 409);
      assertEquals((await dupRes.json()).error.code, "CONFLICT");

      // Online booking already captured -> 409 INVALID_STATE_TRANSITION (ADR-006)
      const { data: capturedOnlineBooking, error: cobErr } = await adminClient
        .from("bookings")
        .insert({
          booking_code: `DF-P8-${runSuffix}-ONL`,
          user_id: userB.id,
          assigned_rider_id: rider2.riderId,
          status: "in_progress",
          payment_method: "online",
          ride_payment_status: "captured",
          pickup_lat: 24.8333,
          pickup_lng: 92.7789,
          pickup_address: "Tarapur Silchar",
          destination_lat: 24.845,
          destination_lng: 92.79,
          destination_address: "SMCH Silchar",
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
      if (cobErr || !capturedOnlineBooking) {
        throw new Error(
          `Failed to create captured online booking: ${cobErr?.message}`,
        );
      }
      createdBookingIds.push(capturedOnlineBooking.id);

      const postCapKey = `p8-fc-cap-${runSuffix}`;
      createdIdempotencyKeys.push(postCapKey);
      const postCapRes = await fetch(
        `${env.functionsUrl}/request-fare-change`,
        {
          method: "POST",
          headers: {
            Apikey: env.anonKey,
            Authorization: `Bearer ${rider2User.accessToken}`,
            "Content-Type": "application/json",
            "Idempotency-Key": postCapKey,
          },
          body: JSON.stringify({
            booking_id: capturedOnlineBooking.id,
            proposed_fare_paise: 15000,
            reason: "Attempting post-capture fare hike",
          }),
        },
      );
      assertEquals(postCapRes.status, 409);
      assertEquals(
        (await postCapRes.json()).error.code,
        "INVALID_STATE_TRANSITION",
      );

      // Clean up captured online booking early so rider2 is free for later steps
      await adminClient
        .from("bookings")
        .update({ status: "completed", completed_at: new Date().toISOString() })
        .eq("id", capturedOnlineBooking.id);
    });

    await t.step("2. respond-fare-change handles rejection, approval, commission recomputation & cash completion accrual", async () => {
      // Unrelated userB cannot respond -> 403 FORBIDDEN
      const badRespRes = await fetch(
        `${env.functionsUrl}/respond-fare-change`,
        {
          method: "POST",
          headers: {
            Apikey: env.anonKey,
            Authorization: `Bearer ${userB.accessToken}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            request_id: rejectedReqId,
            decision: "approved",
          }),
        },
      );
      assertEquals(badRespRes.status, 403);
      assertEquals((await badRespRes.json()).error.code, "FORBIDDEN");

      // Passenger rejects first request -> agreed_fare_paise remains 10000
      const rejectRes = await fetch(`${env.functionsUrl}/respond-fare-change`, {
        method: "POST",
        headers: {
          Apikey: env.anonKey,
          Authorization: `Bearer ${userA.accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          request_id: rejectedReqId,
          decision: "rejected",
        }),
      });
      const rejectJson = await rejectRes.json();
      assertEquals(rejectRes.status, 200, JSON.stringify(rejectJson));
      assertEquals(rejectJson.data.fare_change_request.status, "rejected");
      assertEquals(rejectJson.data.booking.agreed_fare_paise, 10000);
      assertEquals(rejectJson.data.rider_user_id, rider1User.id);

      // Rider submits second request (10000 -> 15000 paise)
      const req2Key = `p8-fc-req2-${runSuffix}`;
      createdIdempotencyKeys.push(req2Key);
      const req2Res = await fetch(`${env.functionsUrl}/request-fare-change`, {
        method: "POST",
        headers: {
          Apikey: env.anonKey,
          Authorization: `Bearer ${rider1User.accessToken}`,
          "Content-Type": "application/json",
          "Idempotency-Key": req2Key,
        },
        body: JSON.stringify({
          booking_id: cashBooking.id,
          proposed_fare_paise: 15000,
          reason: "Waiting charges and oxygen support",
        }),
      });
      const req2Json = await req2Res.json();
      assertEquals(req2Res.status, 201, JSON.stringify(req2Json));
      approvedReqId = req2Json.data.fare_change_request.id as string;

      // Passenger approves second request -> agreed_fare_paise = 15000, commission_amount_paise recomputed
      const expectedCommission = Math.round(
        (15000 * settings.commission_rate_bps) / 10000,
      );
      const approveRes = await fetch(
        `${env.functionsUrl}/respond-fare-change`,
        {
          method: "POST",
          headers: {
            Apikey: env.anonKey,
            Authorization: `Bearer ${userA.accessToken}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            request_id: approvedReqId,
            decision: "approved",
          }),
        },
      );
      const approveJson = await approveRes.json();
      assertEquals(approveRes.status, 200, JSON.stringify(approveJson));
      assertEquals(approveJson.data.fare_change_request.status, "approved");
      assertEquals(approveJson.data.booking.agreed_fare_paise, 15000);
      assertEquals(
        approveJson.data.booking.commission_amount_paise,
        expectedCommission,
      );

      // Re-responding to approved request fails -> 409 INVALID_STATE_TRANSITION
      const repeatRespRes = await fetch(
        `${env.functionsUrl}/respond-fare-change`,
        {
          method: "POST",
          headers: {
            Apikey: env.anonKey,
            Authorization: `Bearer ${userA.accessToken}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            request_id: approvedReqId,
            decision: "rejected",
          }),
        },
      );
      assertEquals(repeatRespRes.status, 409);
      assertEquals(
        (await repeatRespRes.json()).error.code,
        "INVALID_STATE_TRANSITION",
      );

      // Progress ride to completed via update-ride-status with rider_reported_fare_paise = 15000
      for (const nextStatus of ["arrived_at_pickup", "in_progress"]) {
        const stepRes = await fetch(`${env.functionsUrl}/update-ride-status`, {
          method: "POST",
          headers: {
            Apikey: env.anonKey,
            Authorization: `Bearer ${rider1User.accessToken}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            booking_id: cashBooking.id,
            next_status: nextStatus,
          }),
        });
        assertEquals(stepRes.status, 200);
      }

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
            rider_reported_fare_paise: 15000,
          }),
        },
      );
      const completeJson = await completeRes.json();
      assertEquals(completeRes.status, 200, JSON.stringify(completeJson));
      assertEquals(completeJson.data.booking.status, "completed");
      assertEquals(completeJson.data.booking.fare_mismatch, false);
      assertEquals(
        completeJson.data.commission_posted.commission_amount_paise,
        expectedCommission,
      );
      assertEquals(
        completeJson.data.commission_posted.commission_due_paise,
        expectedCommission,
      );
    });

    await t.step("3. Pending fare change auto-expires via trigger when booking cancels or completes", async () => {
      // 3a. Cancellation auto-expiry
      const { data: cancelTarget, error: ctErr } = await adminClient
        .from("bookings")
        .insert({
          booking_code: `DF-P8-${runSuffix}-CXL`,
          user_id: userA.id,
          assigned_rider_id: rider2.riderId,
          status: "accepted",
          payment_method: "cash",
          pickup_lat: 24.8333,
          pickup_lng: 92.7789,
          pickup_address: "Tarapur Silchar",
          destination_lat: 24.845,
          destination_lng: 92.79,
          destination_address: "SMCH Silchar",
          estimated_distance_meters: 10000,
          per_km_rate_paise_snapshot: 1000,
          base_fare_paise_snapshot: 0,
          estimated_fare_paise: 10000,
          agreed_fare_paise: 10000,
          commission_rate_bps_snapshot: settings.commission_rate_bps,
          accepted_at: new Date().toISOString(),
        })
        .select("id")
        .single();
      if (ctErr || !cancelTarget) {
        throw new Error(`Failed to create cancel target booking: ${ctErr?.message}`);
      }
      cancelledBookingId = cancelTarget.id;
      createdBookingIds.push(cancelledBookingId);

      const cxlKey = `p8-fc-cxl-${runSuffix}`;
      createdIdempotencyKeys.push(cxlKey);
      const cxlReqRes = await fetch(
        `${env.functionsUrl}/request-fare-change`,
        {
          method: "POST",
          headers: {
            Apikey: env.anonKey,
            Authorization: `Bearer ${rider2User.accessToken}`,
            "Content-Type": "application/json",
            "Idempotency-Key": cxlKey,
          },
          body: JSON.stringify({
            booking_id: cancelledBookingId,
            proposed_fare_paise: 14000,
            reason: "Detour before cancellation",
          }),
        },
      );
      const cxlReqJson = await cxlReqRes.json();
      assertEquals(cxlReqRes.status, 201, JSON.stringify(cxlReqJson));
      const cxlReqId = cxlReqJson.data.fare_change_request.id as string;

      // Cancel booking -> trigger expires pending fare change
      const cancelRes = await fetch(`${env.functionsUrl}/cancel-booking`, {
        method: "POST",
        headers: {
          Apikey: env.anonKey,
          Authorization: `Bearer ${userA.accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          booking_id: cancelledBookingId,
          reason: "Patient shifted elsewhere",
        }),
      });
      assertEquals(cancelRes.status, 200);

      const { data: expiredOnCancel } = await adminClient
        .from("fare_change_requests")
        .select("status, responded_at")
        .eq("id", cxlReqId)
        .single();
      assertEquals(expiredOnCancel?.status, "expired");
      assertExists(expiredOnCancel?.responded_at);

      // Late user response fails with 409 INVALID_STATE_TRANSITION
      const lateRespRes = await fetch(
        `${env.functionsUrl}/respond-fare-change`,
        {
          method: "POST",
          headers: {
            Apikey: env.anonKey,
            Authorization: `Bearer ${userA.accessToken}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            request_id: cxlReqId,
            decision: "approved",
          }),
        },
      );
      assertEquals(lateRespRes.status, 409);
      assertEquals(
        (await lateRespRes.json()).error.code,
        "INVALID_STATE_TRANSITION",
      );

      // 3b. Completion auto-expiry (also used for mismatch step below)
      const { data: completeTarget, error: compErr } = await adminClient
        .from("bookings")
        .insert({
          booking_code: `DF-P8-${runSuffix}-MIS`,
          user_id: userA.id,
          assigned_rider_id: rider2.riderId,
          status: "in_progress",
          payment_method: "cash",
          pickup_lat: 24.8333,
          pickup_lng: 92.7789,
          pickup_address: "Ambicapatty Silchar",
          destination_lat: 24.845,
          destination_lng: 92.79,
          destination_address: "Civil Hospital",
          estimated_distance_meters: 12000,
          per_km_rate_paise_snapshot: 1000,
          base_fare_paise_snapshot: 0,
          estimated_fare_paise: 15000,
          agreed_fare_paise: 15000,
          commission_rate_bps_snapshot: settings.commission_rate_bps,
          accepted_at: new Date().toISOString(),
          arrived_at: new Date().toISOString(),
          started_at: new Date().toISOString(),
        })
        .select("id")
        .single();
      if (compErr || !completeTarget) {
        throw new Error(`Failed to create completion target booking: ${compErr?.message}`);
      }
      mismatchBookingId = completeTarget.id;
      createdBookingIds.push(mismatchBookingId);

      const compKey = `p8-fc-comp-${runSuffix}`;
      createdIdempotencyKeys.push(compKey);
      const compReqRes = await fetch(
        `${env.functionsUrl}/request-fare-change`,
        {
          method: "POST",
          headers: {
            Apikey: env.anonKey,
            Authorization: `Bearer ${rider2User.accessToken}`,
            "Content-Type": "application/json",
            "Idempotency-Key": compKey,
          },
          body: JSON.stringify({
            booking_id: mismatchBookingId,
            proposed_fare_paise: 17000,
            reason: "Unapproved mid-ride fare request",
          }),
        },
      );
      const compReqJson = await compReqRes.json();
      assertEquals(compReqRes.status, 201, JSON.stringify(compReqJson));
      const compReqId = compReqJson.data.fare_change_request.id as string;

      const compRideRes = await fetch(
        `${env.functionsUrl}/update-ride-status`,
        {
          method: "POST",
          headers: {
            Apikey: env.anonKey,
            Authorization: `Bearer ${rider2User.accessToken}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            booking_id: mismatchBookingId,
            next_status: "completed",
            rider_reported_fare_paise: 15000,
          }),
        },
      );
      assertEquals(compRideRes.status, 200);

      const { data: expiredOnComplete } = await adminClient
        .from("fare_change_requests")
        .select("status, responded_at")
        .eq("id", compReqId)
        .single();
      assertEquals(expiredOnComplete?.status, "expired");
      assertExists(expiredOnComplete?.responded_at);

      const lateCompResp = await fetch(
        `${env.functionsUrl}/respond-fare-change`,
        {
          method: "POST",
          headers: {
            Apikey: env.anonKey,
            Authorization: `Bearer ${userA.accessToken}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            request_id: compReqId,
            decision: "approved",
          }),
        },
      );
      assertEquals(lateCompResp.status, 409);
      assertEquals(
        (await lateCompResp.json()).error.code,
        "INVALID_STATE_TRANSITION",
      );
    });

    await t.step("4. submit_user_fare_confirmation validates matching, idempotency, conflict & mismatch flagging", async () => {
      // Unrelated userB -> FORBIDDEN
      const { error: forbidErr } = await userB.client.rpc(
        "submit_user_fare_confirmation",
        {
          p_booking_id: cashBooking.id,
          p_confirmed_fare_paise: 15000,
        },
      );
      assertExists(forbidErr);
      assertStringIncludes(forbidErr.message, "FORBIDDEN");

      // Non-completed booking -> INVALID_STATE_TRANSITION
      const { error: nonCompErr } = await userA.client.rpc(
        "submit_user_fare_confirmation",
        {
          p_booking_id: cancelledBookingId,
          p_confirmed_fare_paise: 10000,
        },
      );
      assertExists(nonCompErr);
      assertStringIncludes(nonCompErr.message, "INVALID_STATE_TRANSITION");

      // Matching confirmation on cashBooking (15000 == agreed 15000 == rider_reported 15000)
      const { data: matchRes, error: matchErr } = await userA.client.rpc(
        "submit_user_fare_confirmation",
        {
          p_booking_id: cashBooking.id,
          p_confirmed_fare_paise: 15000,
        },
      );
      assertEquals(matchErr, null);
      assertEquals(matchRes.already_confirmed, false);
      assertEquals(matchRes.fare_mismatch, false);
      assertEquals(matchRes.booking.fare_dispute_status, "none");

      // Exact repeat -> idempotent already_confirmed: true
      const { data: replayRes, error: replayErr } = await userA.client.rpc(
        "submit_user_fare_confirmation",
        {
          p_booking_id: cashBooking.id,
          p_confirmed_fare_paise: 15000,
        },
      );
      assertEquals(replayErr, null);
      assertEquals(replayRes.already_confirmed, true);
      assertEquals(replayRes.fare_mismatch, false);

      // Different amount -> CONFLICT
      const { error: diffErr } = await userA.client.rpc(
        "submit_user_fare_confirmation",
        {
          p_booking_id: cashBooking.id,
          p_confirmed_fare_paise: 16000,
        },
      );
      assertExists(diffErr);
      assertStringIncludes(diffErr.message, "CONFLICT");

      // Mismatch confirmation on mismatchBookingId (rider reported 15000, user confirms 18000)
      const { data: misRes, error: misErr } = await userA.client.rpc(
        "submit_user_fare_confirmation",
        {
          p_booking_id: mismatchBookingId,
          p_confirmed_fare_paise: 18000,
        },
      );
      assertEquals(misErr, null);
      assertEquals(misRes.already_confirmed, false);
      assertEquals(misRes.fare_mismatch, true);
      assertEquals(misRes.booking.fare_mismatch, true);
      assertEquals(misRes.booking.fare_dispute_status, "flagged");

      const { data: misEvents } = await adminClient
        .from("booking_events")
        .select("event_type, metadata")
        .eq("booking_id", mismatchBookingId)
        .eq("event_type", "fare_mismatch_flagged");
      assertEquals(misEvents?.length, 1);
    });

    await t.step("5. submit_ride_feedback enforces ownership, completed state, server-derived rider_id & one-per-booking", async () => {
      const { error: forbidErr } = await userB.client.rpc(
        "submit_ride_feedback",
        {
          p_booking_id: cashBooking.id,
          p_rating: 5,
          p_comment: "Unauthorized feedback",
        },
      );
      assertExists(forbidErr);
      assertStringIncludes(forbidErr.message, "FORBIDDEN");

      const { error: nonCompErr } = await userA.client.rpc(
        "submit_ride_feedback",
        {
          p_booking_id: cancelledBookingId,
          p_rating: 4,
          p_comment: "Cancelled ride",
        },
      );
      assertExists(nonCompErr);
      assertStringIncludes(nonCompErr.message, "INVALID_STATE_TRANSITION");

      const { data: fb, error: fbErr } = await userA.client.rpc(
        "submit_ride_feedback",
        {
          p_booking_id: cashBooking.id,
          p_rating: 5,
          p_comment: "Quick arrival and helpful crew",
        },
      );
      assertEquals(fbErr, null);
      assertEquals(fb.booking_id, cashBooking.id);
      assertEquals(fb.user_id, userA.id);
      assertEquals(fb.rider_id, rider1.riderId);
      assertEquals(fb.rating, 5);

      // Duplicate feedback -> CONFLICT
      const { error: dupFbErr } = await userA.client.rpc(
        "submit_ride_feedback",
        {
          p_booking_id: cashBooking.id,
          p_rating: 4,
        },
      );
      assertExists(dupFbErr);
      assertStringIncludes(dupFbErr.message, "CONFLICT");
    });

    await t.step("6. submit_complaint supports general & booking-linked complaints and rejects unrelated bookings", async () => {
      // General complaint (no booking)
      const { data: genComp, error: genErr } = await userA.client.rpc(
        "submit_complaint",
        {
          p_booking_id: null,
          p_category: "delay",
          p_description: "Ambulance availability took longer than expected.",
        },
      );
      assertEquals(genErr, null);
      assertEquals(genComp.booking_id, null);
      assertEquals(genComp.against_rider_id, null);
      assertEquals(genComp.reporter_user_id, userA.id);
      assertEquals(genComp.status, "open");
      createdComplaintIds.push(genComp.id as string);

      // Booking-linked complaint auto-populates against_rider_id
      const { data: linkComp, error: linkErr } = await userA.client.rpc(
        "submit_complaint",
        {
          p_booking_id: mismatchBookingId,
          p_category: "overcharging",
          p_description: "Rider demanded ₹180 instead of the agreed ₹150.",
        },
      );
      assertEquals(linkErr, null);
      assertEquals(linkComp.booking_id, mismatchBookingId);
      assertEquals(linkComp.against_rider_id, rider2.riderId);
      assertEquals(linkComp.reporter_user_id, userA.id);
      assertEquals(linkComp.status, "open");
      bookingComplaintId = linkComp.id as string;
      createdComplaintIds.push(bookingComplaintId);

      // Unrelated userB cannot attach complaint to userA's booking
      const { error: forbidCompErr } = await userB.client.rpc(
        "submit_complaint",
        {
          p_booking_id: mismatchBookingId,
          p_category: "safety",
          p_description: "Trying to attach someone else's booking.",
        },
      );
      assertExists(forbidCompErr);
      assertStringIncludes(forbidCompErr.message, "FORBIDDEN");
    });

    await t.step("7. admin_resolve_fare_dispute & admin_update_complaint enforce RBAC, lifecycle, idempotency & audit_logs", async () => {
      // Non-admin blocked -> FORBIDDEN
      const { error: nonAdminDispErr } = await userA.client.rpc(
        "admin_resolve_fare_dispute",
        {
          p_booking_id: mismatchBookingId,
          p_status: "under_review",
          p_notes: "Non-admin attempt",
        },
      );
      assertExists(nonAdminDispErr);
      assertStringIncludes(nonAdminDispErr.message, "FORBIDDEN");

      const { error: nonAdminCompErr } = await userA.client.rpc(
        "admin_update_complaint",
        {
          p_complaint_id: bookingComplaintId,
          p_status: "in_review",
          p_resolution_notes: "Non-admin attempt",
        },
      );
      assertExists(nonAdminCompErr);
      assertStringIncludes(nonAdminCompErr.message, "FORBIDDEN");

      // Non-flagged booking -> INVALID_STATE_TRANSITION
      const { error: noDisputeErr } = await adminUser.client.rpc(
        "admin_resolve_fare_dispute",
        {
          p_booking_id: cashBooking.id,
          p_status: "under_review",
          p_notes: "No mismatch exists",
        },
      );
      assertExists(noDisputeErr);
      assertStringIncludes(noDisputeErr.message, "INVALID_STATE_TRANSITION");

      // Admin moves flagged dispute -> under_review -> resolved
      const { data: revDisp, error: revDispErr } = await adminUser.client.rpc(
        "admin_resolve_fare_dispute",
        {
          p_booking_id: mismatchBookingId,
          p_status: "under_review",
          p_notes: "Reviewing passenger and rider fare statements",
        },
      );
      assertEquals(revDispErr, null);
      assertEquals(revDisp.updated, true);
      assertEquals(revDisp.booking.fare_dispute_status, "under_review");

      const { data: resDisp, error: resDispErr } = await adminUser.client.rpc(
        "admin_resolve_fare_dispute",
        {
          p_booking_id: mismatchBookingId,
          p_status: "resolved",
          p_notes: "Verified ₹30 overcharge and issued warning to rider",
        },
      );
      assertEquals(resDispErr, null);
      assertEquals(resDisp.updated, true);
      assertEquals(resDisp.booking.fare_dispute_status, "resolved");
      assertEquals(resDisp.booking.fare_dispute_resolved_by, adminUser.id);
      assertExists(resDisp.booking.fare_dispute_resolved_at);

      // Idempotent replay of resolved dispute -> updated: false
      const { data: idemDisp, error: idemDispErr } = await adminUser.client.rpc(
        "admin_resolve_fare_dispute",
        {
          p_booking_id: mismatchBookingId,
          p_status: "resolved",
          p_notes: "Verified ₹30 overcharge and issued warning to rider",
        },
      );
      assertEquals(idemDispErr, null);
      assertEquals(idemDisp.updated, false);

      // Reopening or modifying resolved dispute -> INVALID_STATE_TRANSITION
      const { error: reopenDispErr } = await adminUser.client.rpc(
        "admin_resolve_fare_dispute",
        {
          p_booking_id: mismatchBookingId,
          p_status: "under_review",
          p_notes: "Attempt to reopen",
        },
      );
      assertExists(reopenDispErr);
      assertStringIncludes(reopenDispErr.message, "INVALID_STATE_TRANSITION");

      const { error: overwriteDispErr } = await adminUser.client.rpc(
        "admin_resolve_fare_dispute",
        {
          p_booking_id: mismatchBookingId,
          p_status: "resolved",
          p_notes: "Attempt to overwrite closed dispute notes",
        },
      );
      assertExists(overwriteDispErr);
      assertStringIncludes(overwriteDispErr.message, "INVALID_STATE_TRANSITION");

      // Verify booking audit_logs & booking_events
      const { data: dispAudits } = await adminClient
        .from("audit_logs")
        .select("action, entity_id, reason")
        .eq("entity_type", "booking")
        .eq("entity_id", mismatchBookingId)
        .eq("action", "booking.fare_dispute_updated");
      assertEquals(dispAudits?.length, 2);

      // Admin moves complaint open -> in_review with initial notes, then replays with NULL notes -> no-op
      const { data: inRevComp, error: inRevErr } = await adminUser.client.rpc(
        "admin_update_complaint",
        {
          p_complaint_id: bookingComplaintId,
          p_status: "in_review",
          p_resolution_notes: "Initial triage in progress",
        },
      );
      assertEquals(inRevErr, null);
      assertEquals(inRevComp.updated, true);
      assertEquals(inRevComp.complaint.status, "in_review");

      const { data: inRevNoop, error: inRevNoopErr } = await adminUser.client
        .rpc("admin_update_complaint", {
          p_complaint_id: bookingComplaintId,
          p_status: "in_review",
          p_resolution_notes: null,
        });
      assertEquals(inRevNoopErr, null);
      assertEquals(inRevNoop.updated, false);

      // Closing complaint without notes -> VALIDATION_ERROR
      const { error: missingNotesErr } = await adminUser.client.rpc(
        "admin_update_complaint",
        {
          p_complaint_id: bookingComplaintId,
          p_status: "resolved",
          p_resolution_notes: null,
        },
      );
      assertExists(missingNotesErr);
      assertStringIncludes(missingNotesErr.message, "VALIDATION_ERROR");

      const { data: resolvedComp, error: resolvedCompErr } = await adminUser
        .client.rpc("admin_update_complaint", {
          p_complaint_id: bookingComplaintId,
          p_status: "resolved",
          p_resolution_notes: "Confirmed overcharge and resolved with user",
        });
      assertEquals(resolvedCompErr, null);
      assertEquals(resolvedComp.updated, true);
      assertEquals(resolvedComp.complaint.status, "resolved");
      assertEquals(resolvedComp.complaint.resolved_by, adminUser.id);
      assertExists(resolvedComp.complaint.resolved_at);

      // Idempotent replay of closed complaint -> updated: false
      const { data: idemComp, error: idemCompErr } = await adminUser.client.rpc(
        "admin_update_complaint",
        {
          p_complaint_id: bookingComplaintId,
          p_status: "resolved",
          p_resolution_notes: "Confirmed overcharge and resolved with user",
        },
      );
      assertEquals(idemCompErr, null);
      assertEquals(idemComp.updated, false);

      // Mutating closed complaint -> INVALID_STATE_TRANSITION
      const { error: reopenCompErr } = await adminUser.client.rpc(
        "admin_update_complaint",
        {
          p_complaint_id: bookingComplaintId,
          p_status: "dismissed",
          p_resolution_notes: "Attempting to change closed complaint",
        },
      );
      assertExists(reopenCompErr);
      assertStringIncludes(reopenCompErr.message, "INVALID_STATE_TRANSITION");

      // Verify complaint audit_logs
      const { data: compAudits } = await adminClient
        .from("audit_logs")
        .select("action, entity_id, reason")
        .eq("entity_type", "complaint")
        .eq("entity_id", bookingComplaintId)
        .eq("action", "complaint.status_updated");
      assertEquals(compAudits?.length, 2);
    });

    await t.step("8. Hardening checks: PostgREST direct INSERT blocked, open online payment guard & reassignment expiry", async () => {
      // 8a. Direct PostgREST INSERT into complaints & ride_feedback denied by RLS
      const { error: directCompErr } = await userA.client
        .from("complaints")
        .insert({
          booking_id: mismatchBookingId,
          reporter_user_id: userA.id,
          against_rider_id: rider1.riderId,
          category: "other",
          description: "Bypass attempt via PostgREST",
          resolution_notes: "Spoofed notes",
        });
      assertExists(directCompErr);
      assertEquals(directCompErr.code, "42501");

      const { error: directFbErr } = await userA.client
        .from("ride_feedback")
        .insert({
          booking_id: mismatchBookingId,
          user_id: userA.id,
          rider_id: rider2.riderId,
          rating: 1,
          comment: "Bypass attempt via PostgREST",
        });
      assertExists(directFbErr);
      assertEquals(directFbErr.code, "42501");

      // 8b. Reassignment expires pending fare_change_requests & online booking guards
      const { data: reassignBooking, error: rbErr } = await adminClient
        .from("bookings")
        .insert({
          booking_code: `DF-P8-${runSuffix}-RSN`,
          user_id: userB.id,
          assigned_rider_id: rider1.riderId,
          status: "accepted",
          payment_method: "online",
          pickup_lat: 24.8333,
          pickup_lng: 92.7789,
          pickup_address: "Tarapur Silchar",
          destination_lat: 24.845,
          destination_lng: 92.79,
          destination_address: "SMCH Silchar",
          estimated_distance_meters: 10000,
          per_km_rate_paise_snapshot: 1000,
          base_fare_paise_snapshot: 0,
          estimated_fare_paise: 10000,
          agreed_fare_paise: 10000,
          commission_rate_bps_snapshot: settings.commission_rate_bps,
          accepted_at: new Date().toISOString(),
        })
        .select("id")
        .single();
      if (rbErr || !reassignBooking) {
        throw new Error(`Failed to create reassign booking: ${rbErr?.message}`);
      }
      createdBookingIds.push(reassignBooking.id);

      // 0-paise proposed fare rejected on online booking -> 400 VALIDATION_ERROR
      const zeroKey = `p8-fc-zero-${runSuffix}`;
      createdIdempotencyKeys.push(zeroKey);
      const zeroRes = await fetch(`${env.functionsUrl}/request-fare-change`, {
        method: "POST",
        headers: {
          Apikey: env.anonKey,
          Authorization: `Bearer ${rider1User.accessToken}`,
          "Content-Type": "application/json",
          "Idempotency-Key": zeroKey,
        },
        body: JSON.stringify({
          booking_id: reassignBooking.id,
          proposed_fare_paise: 0,
          reason: "Invalid zero fare on online ride",
        }),
      });
      assertEquals(zeroRes.status, 400);
      assertEquals((await zeroRes.json()).error.code, "VALIDATION_ERROR");

      // Rider 1 creates pending fare change request
      const rsnReq1Key = `p8-fc-rsn1-${runSuffix}`;
      createdIdempotencyKeys.push(rsnReq1Key);
      const rsnReq1Res = await fetch(
        `${env.functionsUrl}/request-fare-change`,
        {
          method: "POST",
          headers: {
            Apikey: env.anonKey,
            Authorization: `Bearer ${rider1User.accessToken}`,
            "Content-Type": "application/json",
            "Idempotency-Key": rsnReq1Key,
          },
          body: JSON.stringify({
            booking_id: reassignBooking.id,
            proposed_fare_paise: 12000,
            reason: "Rider 1 detour request",
          }),
        },
      );
      const rsnReq1Json = await rsnReq1Res.json();
      assertEquals(rsnReq1Res.status, 201, JSON.stringify(rsnReq1Json));
      const rsnReq1Id = rsnReq1Json.data.fare_change_request.id as string;

      // Admin reassigns booking to Rider 2 -> Rider 1's pending request auto-expires
      const assignRes = await fetch(`${env.functionsUrl}/admin-assign-rider`, {
        method: "POST",
        headers: {
          Apikey: env.anonKey,
          Authorization: `Bearer ${adminUser.accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          booking_id: reassignBooking.id,
          rider_id: rider2.riderId,
          reason: "Reassigning to closer vehicle",
        }),
      });
      assertEquals(assignRes.status, 200);

      const { data: rsnExpired } = await adminClient
        .from("fare_change_requests")
        .select("status")
        .eq("id", rsnReq1Id)
        .single();
      assertEquals(rsnExpired?.status, "expired");

      // Rider 2 can now submit a fare change request without conflict
      const rsnReq2Key = `p8-fc-rsn2-${runSuffix}`;
      createdIdempotencyKeys.push(rsnReq2Key);
      const rsnReq2Res = await fetch(
        `${env.functionsUrl}/request-fare-change`,
        {
          method: "POST",
          headers: {
            Apikey: env.anonKey,
            Authorization: `Bearer ${rider2User.accessToken}`,
            "Content-Type": "application/json",
            "Idempotency-Key": rsnReq2Key,
          },
          body: JSON.stringify({
            booking_id: reassignBooking.id,
            proposed_fare_paise: 12500,
            reason: "Rider 2 route adjustment",
          }),
        },
      );
      const rsnReq2Json = await rsnReq2Res.json();
      assertEquals(rsnReq2Res.status, 201, JSON.stringify(rsnReq2Json));
      const rsnReq2Id = rsnReq2Json.data.fare_change_request.id as string;

      // Initiating an online ride payment order expires pending request & blocks new fare changes
      const payOrderKey = `p8-pay-ord-${runSuffix}`;
      createdIdempotencyKeys.push(payOrderKey);
      const payOrderRes = await fetch(
        `${env.functionsUrl}/create-ride-payment-order`,
        {
          method: "POST",
          headers: {
            Apikey: env.anonKey,
            Authorization: `Bearer ${userB.accessToken}`,
            "Content-Type": "application/json",
            "Idempotency-Key": payOrderKey,
          },
          body: JSON.stringify({ booking_id: reassignBooking.id }),
        },
      );
      assertEquals(payOrderRes.status, 201);

      const { data: orderExpiredReq } = await adminClient
        .from("fare_change_requests")
        .select("status")
        .eq("id", rsnReq2Id)
        .single();
      assertEquals(orderExpiredReq?.status, "expired");

      const postOrderKey = `p8-fc-ord-${runSuffix}`;
      createdIdempotencyKeys.push(postOrderKey);
      const postOrderRes = await fetch(
        `${env.functionsUrl}/request-fare-change`,
        {
          method: "POST",
          headers: {
            Apikey: env.anonKey,
            Authorization: `Bearer ${rider2User.accessToken}`,
            "Content-Type": "application/json",
            "Idempotency-Key": postOrderKey,
          },
          body: JSON.stringify({
            booking_id: reassignBooking.id,
            proposed_fare_paise: 14000,
            reason: "Should be blocked while payment order is open",
          }),
        },
      );
      assertEquals(postOrderRes.status, 409);
      assertEquals(
        (await postOrderRes.json()).error.code,
        "INVALID_STATE_TRANSITION",
      );

      // Clean up ride_payments before bookings delete in finally
      await adminClient
        .from("ride_payments")
        .delete()
        .eq("booking_id", reassignBooking.id);
    });
  } finally {
    if (createdComplaintIds.length > 0) {
      await adminClient
        .from("complaints")
        .delete()
        .in("id", createdComplaintIds);
    }
    if (createdIdempotencyKeys.length > 0) {
      await adminClient
        .from("idempotency_keys")
        .delete()
        .in("idempotency_key", createdIdempotencyKeys);
    }
    if (createdBookingIds.length > 0) {
      await adminClient
        .from("ride_payments")
        .delete()
        .in("booking_id", createdBookingIds);
      await adminClient
        .from("ride_feedback")
        .delete()
        .in("booking_id", createdBookingIds);
      await adminClient
        .from("fare_change_requests")
        .delete()
        .in("booking_id", createdBookingIds);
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
