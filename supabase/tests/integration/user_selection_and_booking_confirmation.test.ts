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
  const functionsUrl =
    Deno.env.get("SUPABASE_FUNCTIONS_URL")?.trim() || `${apiUrl}/functions/v1`;
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY")?.trim() ?? "";
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")?.trim() ??
    "";

  if (!apiUrl || !anonKey || !serviceRoleKey) {
    throw new Error(
      "Missing SUPABASE_URL, SUPABASE_ANON_KEY, or SUPABASE_SERVICE_ROLE_KEY in test environment.",
    );
  }

  return { apiUrl, functionsUrl, anonKey, serviceRoleKey };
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
    throw new Error(
      `Failed to create user ${opts.email}: ${createErr?.message}`,
    );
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

const MINIMAL_PNG_BYTES = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
  0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
  0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01,
  0x08, 0x02, 0x00, 0x00, 0x00, 0x90, 0x77, 0x53,
  0xde, 0x00, 0x00, 0x00, 0x0c, 0x49, 0x44, 0x41,
  0x54, 0x08, 0xd7, 0x63, 0xf8, 0xcf, 0xc0, 0x00,
  0x00, 0x03, 0x01, 0x01, 0x00, 0x18, 0xdd, 0x8d,
  0xb0, 0x00, 0x00, 0x00, 0x00, 0x49, 0x45, 0x4e,
  0x44, 0xae, 0x42, 0x60, 0x82,
]);

interface OnboardedDriver {
  user: UserSession;
  riderId: string;
  ambulanceId: string;
  portraitPath: string;
  ambulancePhotoPath: string;
}

async function onboardV2DriverWithMedia(
  env: TestEnv,
  driver: UserSession,
  adminUser: UserSession,
  opts: {
    cityId: string;
    facilityIds: string[];
    category: "basic" | "medium" | "advanced";
    model: string;
    regNumber: string;
    suffix: string;
    fullName: string;
    ratePaisePerKm: number;
  },
): Promise<OnboardedDriver> {
  const { data: idRes, error: idErr } = await driver.client.rpc(
    "ensure_pending_rider_identity",
  );
  if (idErr || !idRes?.rider_id) {
    throw new Error(`Failed to ensure pending rider: ${idErr?.message}`);
  }
  const riderId = idRes.rider_id as string;

  const docIds: Record<string, string> = {};
  for (
    const docType of [
      "driving_license",
      "aadhaar_or_id",
      "vehicle_rc",
      "vehicle_insurance",
      "ambulance_permit",
    ] as const
  ) {
    const path = `${driver.id}/${docType}/${opts.suffix}-${docType}.pdf`;
    const { data: doc, error: docErr } = await driver.client.rpc(
      "register_rider_document",
      {
        p_document_type: docType,
        p_storage_path: path,
        p_mime_type: "application/pdf",
        p_file_size_bytes: 2048,
      },
    );
    if (docErr || !doc?.id) {
      throw new Error(`Failed to register doc ${docType}: ${docErr?.message}`);
    }
    docIds[docType] = doc.id as string;
  }

  const { data: ambRes, error: ambErr } = await driver.client.rpc(
    "register_ambulance",
    {
      p_registration_number: opts.regNumber,
      p_model: opts.model,
      p_category: opts.category,
      p_facility_ids: opts.facilityIds,
    },
  );
  if (ambErr || !ambRes?.ambulance?.id) {
    throw new Error(`Failed to register ambulance: ${ambErr?.message}`);
  }
  const ambulanceId = ambRes.ambulance.id as string;

  const portraitForm = new FormData();
  portraitForm.append(
    "file",
    new Blob([MINIMAL_PNG_BYTES], { type: "image/png" }),
    "portrait.png",
  );
  const portraitUploadRes = await fetch(
    `${env.functionsUrl}/upload-driver-photo`,
    {
      method: "POST",
      headers: {
        Apikey: env.anonKey,
        Authorization: `Bearer ${driver.accessToken}`,
      },
      body: portraitForm,
    },
  );
  const portraitUploadJson = await portraitUploadRes.json();
  if (portraitUploadRes.status !== 201 || !portraitUploadJson?.data?.asset?.id) {
    throw new Error(
      `Failed to upload driver portrait (${portraitUploadRes.status}): ${
        JSON.stringify(portraitUploadJson)
      }`,
    );
  }
  const portraitId = portraitUploadJson.data.asset.id as string;
  const portraitPath = portraitUploadJson.data.asset.storage_path as string;

  const ambForm = new FormData();
  ambForm.append("ambulance_id", ambulanceId);
  ambForm.append(
    "file",
    new Blob([MINIMAL_PNG_BYTES], { type: "image/png" }),
    "ambulance.png",
  );
  const ambUploadRes = await fetch(
    `${env.functionsUrl}/upload-ambulance-photo`,
    {
      method: "POST",
      headers: {
        Apikey: env.anonKey,
        Authorization: `Bearer ${driver.accessToken}`,
      },
      body: ambForm,
    },
  );
  const ambUploadJson = await ambUploadRes.json();
  if (ambUploadRes.status !== 201 || !ambUploadJson?.data?.asset?.id) {
    throw new Error(
      `Failed to upload ambulance photo (${ambUploadRes.status}): ${
        JSON.stringify(ambUploadJson)
      }`,
    );
  }
  const ambulancePhotoId = ambUploadJson.data.asset.id as string;
  const ambulancePhotoPath = ambUploadJson.data.asset.storage_path as string;

  const { data: appRes, error: appErr } = await driver.client.rpc(
    "submit_driver_application",
    {
      p_profile: {
        full_name: opts.fullName,
        phone: randomIndianPhone(),
        driving_license_number: `DL-${opts.suffix}`,
        experience_years: 5,
      },
      p_city_id: opts.cityId,
      p_ambulance_id: ambulanceId,
      p_document_ids: docIds,
      p_portrait_asset_id: portraitId,
      p_ambulance_photo_id: ambulancePhotoId,
      p_rate_paise_per_km: opts.ratePaisePerKm,
    },
  );
  if (appErr || !appRes?.application?.id) {
    throw new Error(`Failed to submit application: ${appErr?.message}`);
  }

  const facilitiesDecision: Record<string, { status: "verified" }> = {};
  for (const fid of opts.facilityIds) {
    facilitiesDecision[fid] = { status: "verified" };
  }

  const { error: revErr } = await adminUser.client.rpc("admin_review_driver", {
    p_application_id: appRes.application.id,
    p_decisions: {
      application_decision: "approved",
      documents: {
        driving_license: { status: "verified" },
        aadhaar_or_id: { status: "verified" },
        vehicle_rc: { status: "verified" },
        vehicle_insurance: { status: "verified" },
        ambulance_permit: { status: "verified" },
      },
      portrait: { status: "approved" },
      ambulance_photo: { status: "approved" },
      ambulance: { status: "approved" },
      facilities: facilitiesDecision,
      service_city: { status: "approved" },
    },
  });
  if (revErr) {
    throw new Error(`Failed to approve driver: ${revErr.message}`);
  }

  const windows = [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({
    weekday,
    start_minute: 0,
    end_minute: 1440,
  }));
  const { error: schedErr } = await driver.client.rpc("set_driver_schedule", {
    p_weekly_windows: windows,
    p_revision: 1,
  });
  if (schedErr) {
    throw new Error(`Failed to set schedule: ${schedErr.message}`);
  }

  const { error: availErr } = await driver.client.rpc(
    "set_request_availability",
    { p_enabled: true },
  );
  if (availErr) {
    throw new Error(`Failed to enable requests: ${availErr.message}`);
  }

  return {
    user: driver,
    riderId,
    ambulanceId,
    portraitPath,
    ambulancePhotoPath,
  };
}

Deno.test("Phase 17 E2E: Booking Constraints, Atomic Confirmation, Races, Reschedule & Cancellation", async (t) => {
  const env = resolveTestEnv();
  const adminClient = createClient(
    env.apiUrl,
    env.serviceRoleKey,
    CLIENT_OPTIONS,
  );

  const runSuffix = crypto.randomUUID().slice(0, 8).toUpperCase();
  const createdUserIds: string[] = [];
  const createdRiderIds: string[] = [];
  const createdRequestIds: string[] = [];
  const createdBookingIds: string[] = [];
  const createdDisplayStoragePaths: string[] = [];

  const { data: initialSettings, error: initSettingsErr } = await adminClient
    .from("service_settings")
    .select(
      "intake_mode, request_expiry_seconds, request_rate_limit_max, request_rate_limit_window_seconds",
    )
    .eq("id", 1)
    .single();
  if (initSettingsErr || !initialSettings) {
    throw new Error(
      `Failed to read initial service_settings: ${initSettingsErr?.message}`,
    );
  }

  // Close Pune route (approx 8 km) -> short 30-min grid slots so many non-overlapping slots exist per day
  const PUNE_PICKUP = {
    lat: 18.5204,
    lng: 73.8567,
    address: "101 Shivajinagar Main Rd, Pune 411005",
  };
  const PUNE_DEST = {
    lat: 18.5642,
    lng: 73.7769,
    address: "202 Baner Medical Center, Pune 411045",
  };

  try {
    const { data: puneCity, error: cityErr } = await adminClient
      .from("service_cities")
      .select("id")
      .eq("code", "pune")
      .single();
    assertEquals(cityErr, null);
    const puneCityId = puneCity!.id as string;

    const { data: facilitiesData, error: facErr } = await adminClient
      .from("ambulance_facilities")
      .select("id, code")
      .in("code", ["oxygen", "stretcher"]);
    assertEquals(facErr, null);
    const facilityIds = facilitiesData!.map((f) => f.id as string);

    const adminUser = await createUserSession(env, adminClient, {
      email: `p17-admin-${runSuffix}@example.test`,
      fullName: "Phase17 Admin",
      role: "admin",
    });
    createdUserIds.push(adminUser.id);

    const ownerA = await createUserSession(env, adminClient, {
      email: `p17-ownerA-${runSuffix}@example.test`,
      fullName: "Phase17 OwnerA",
    });
    createdUserIds.push(ownerA.id);

    const ownerB = await createUserSession(env, adminClient, {
      email: `p17-ownerB-${runSuffix}@example.test`,
      fullName: "Phase17 OwnerB",
    });
    createdUserIds.push(ownerB.id);

    const stranger = await createUserSession(env, adminClient, {
      email: `p17-stranger-${runSuffix}@example.test`,
      fullName: "Phase17 Stranger",
    });
    createdUserIds.push(stranger.id);

    // Enable V2 mode
    const { error: modeErr } = await adminUser.client.rpc(
      "admin_update_service_settings",
      {
        p_payload: {
          intake_mode: "v2",
          request_expiry_seconds: 900,
          request_rate_limit_max: 50,
          request_rate_limit_window_seconds: 600,
        },
      },
    );
    assertEquals(modeErr, null);

    // Onboard 3 Pune drivers
    const drivers: OnboardedDriver[] = [];
    for (let i = 1; i <= 3; i++) {
      const dUser = await createUserSession(env, adminClient, {
        email: `p17-d${i}-${runSuffix}@example.test`,
        fullName: `Phase17 Driver${i}`,
      });
      createdUserIds.push(dUser.id);

      const drv = await onboardV2DriverWithMedia(env, dUser, adminUser, {
        cityId: puneCityId,
        facilityIds,
        category: i === 1 ? "basic" : i === 2 ? "medium" : "advanced",
        model: `Ambulance Model ${i}`,
        regNumber: `MH12P17${runSuffix.slice(0, 4)}${i}`,
        suffix: `${runSuffix}-D${i}`,
        fullName: `Phase17 Driver${i}`,
        ratePaisePerKm: 1500 + i * 200,
      });
      createdRiderIds.push(drv.riderId);
      createdDisplayStoragePaths.push(drv.portraitPath, drv.ambulancePhotoPath);
      drivers.push(drv);
    }
    const d1 = drivers[0]!;
    const d2 = drivers[1]!;
    const d3 = drivers[2]!;

    const createReq = async (
      user: UserSession,
      idemKey: string = crypto.randomUUID(),
    ): Promise<string> => {
      const { data, error } = await user.client.rpc("create_ambulance_request", {
        p_pickup_lat: PUNE_PICKUP.lat,
        p_pickup_lng: PUNE_PICKUP.lng,
        p_pickup_address: PUNE_PICKUP.address,
        p_destination_lat: PUNE_DEST.lat,
        p_destination_lng: PUNE_DEST.lng,
        p_destination_address: PUNE_DEST.address,
        p_idempotency_key: idemKey,
      });
      if (error) {
        throw new Error(`create_ambulance_request failed: ${error.message}`);
      }
      const reqId = data.request.id as string;
      createdRequestIds.push(reqId);
      return reqId;
    };

    const getRecipientForDriver = async (
      reqId: string,
      riderId: string,
    ): Promise<{ recipientId: string; responseId: string }> => {
      const { data, error } = await adminClient
        .from("driver_responses")
        .select("id, recipient_id")
        .eq("request_id", reqId)
        .eq("rider_id", riderId)
        .single();
      if (error || !data) {
        throw new Error(`Missing recipient/response for driver ${riderId}: ${error?.message}`);
      }
      return {
        recipientId: data.recipient_id as string,
        responseId: data.id as string,
      };
    };

    const tomorrowDate = new Date(Date.now() + 2 * 86400_000)
      .toISOString()
      .slice(0, 10);

    // =========================================================================
    // 17.1: Booking Constraints, Cross-Entity Validation & Multi-Trip Allowance
    // =========================================================================
    await t.step("17.1 rejects mixed legacy/V2 links, mismatched entities, two winners & duplicate bookings", async () => {
      const reqId = await createReq(ownerA);
      const r1 = await getRecipientForDriver(reqId, d1.riderId);
      const r2 = await getRecipientForDriver(reqId, d2.riderId);
      const r3 = await getRecipientForDriver(reqId, d3.riderId);

      // d1 and d2 accept; d3 stays pending
      const { error: acc1Err } = await d1.user.client.rpc("accept_request", {
        p_recipient_id: r1.recipientId,
        p_expected_rate_paise_per_km: 1700,
      });
      assertEquals(acc1Err, null);

      const { error: acc2Err } = await d2.user.client.rpc("accept_request", {
        p_recipient_id: r2.recipientId,
        p_expected_rate_paise_per_km: 1900,
      });
      assertEquals(acc2Err, null);

      const slotStart = `${tomorrowDate}T10:00:00+05:30`;
      const slotEnd = `${tomorrowDate}T10:30:00+05:30`;

      // Mixed legacy dispatch_mode + V2 status or links
      const { error: mix1Err } = await adminClient.from("bookings").insert({
        booking_code: `DF-MIX1-${runSuffix}`,
        user_id: ownerA.id,
        assigned_rider_id: d1.riderId,
        status: "confirmed",
        dispatch_mode: "auto",
        pickup_lat: PUNE_PICKUP.lat,
        pickup_lng: PUNE_PICKUP.lng,
        pickup_address: PUNE_PICKUP.address,
        destination_lat: PUNE_DEST.lat,
        destination_lng: PUNE_DEST.lng,
        destination_address: PUNE_DEST.address,
      });
      assertExists(mix1Err);

      const { error: mix2Err } = await adminClient.from("bookings").insert({
        booking_code: `DF-MIX2-${runSuffix}`,
        user_id: ownerA.id,
        assigned_rider_id: d1.riderId,
        status: "accepted",
        dispatch_mode: "user_selected",
        request_id: reqId,
        selected_response_id: r1.responseId,
        ambulance_id: d1.ambulanceId,
        city_id: puneCityId,
        scheduled_start_at: slotStart,
        expected_end_at: slotEnd,
        pickup_lat: PUNE_PICKUP.lat,
        pickup_lng: PUNE_PICKUP.lng,
        pickup_address: PUNE_PICKUP.address,
        destination_lat: PUNE_DEST.lat,
        destination_lng: PUNE_DEST.lng,
        destination_address: PUNE_DEST.address,
      });
      assertExists(mix2Err);

      // Mismatched owner
      const { error: mismatchOwnerErr } = await adminClient.from("bookings").insert({
        booking_code: `DF-MOWN-${runSuffix}`,
        user_id: ownerB.id,
        assigned_rider_id: d1.riderId,
        status: "confirmed",
        dispatch_mode: "user_selected",
        request_id: reqId,
        selected_response_id: r1.responseId,
        ambulance_id: d1.ambulanceId,
        city_id: puneCityId,
        scheduled_start_at: slotStart,
        expected_end_at: slotEnd,
        pickup_lat: PUNE_PICKUP.lat,
        pickup_lng: PUNE_PICKUP.lng,
        pickup_address: PUNE_PICKUP.address,
        destination_lat: PUNE_DEST.lat,
        destination_lng: PUNE_DEST.lng,
        destination_address: PUNE_DEST.address,
      });
      assertExists(mismatchOwnerErr);
      assertStringIncludes(mismatchOwnerErr.message, "VALIDATION_ERROR");

      // Mismatched ambulance (d2's vehicle with d1's response)
      const { error: mismatchVehErr } = await adminClient.from("bookings").insert({
        booking_code: `DF-MVEH-${runSuffix}`,
        user_id: ownerA.id,
        assigned_rider_id: d1.riderId,
        status: "confirmed",
        dispatch_mode: "user_selected",
        request_id: reqId,
        selected_response_id: r1.responseId,
        ambulance_id: d2.ambulanceId,
        city_id: puneCityId,
        scheduled_start_at: slotStart,
        expected_end_at: slotEnd,
        pickup_lat: PUNE_PICKUP.lat,
        pickup_lng: PUNE_PICKUP.lng,
        pickup_address: PUNE_PICKUP.address,
        destination_lat: PUNE_DEST.lat,
        destination_lng: PUNE_DEST.lng,
        destination_address: PUNE_DEST.address,
      });
      assertExists(mismatchVehErr);
      assertStringIncludes(mismatchVehErr.message, "VALIDATION_ERROR");

      // Pending response cannot be booked
      const { error: pendingRespErr } = await adminClient.from("bookings").insert({
        booking_code: `DF-PEND-${runSuffix}`,
        user_id: ownerA.id,
        assigned_rider_id: d3.riderId,
        status: "confirmed",
        dispatch_mode: "user_selected",
        request_id: reqId,
        selected_response_id: r3.responseId,
        ambulance_id: d3.ambulanceId,
        city_id: puneCityId,
        scheduled_start_at: slotStart,
        expected_end_at: slotEnd,
        pickup_lat: PUNE_PICKUP.lat,
        pickup_lng: PUNE_PICKUP.lng,
        pickup_address: PUNE_PICKUP.address,
        destination_lat: PUNE_DEST.lat,
        destination_lng: PUNE_DEST.lng,
        destination_address: PUNE_DEST.address,
      });
      assertExists(pendingRespErr);
      assertStringIncludes(pendingRespErr.message, "RESPONSE_UNAVAILABLE");

      // Cancel this scratch request so ownerA is clean for 17.2
      const { error: cancelReqErr } = await ownerA.client.rpc("cancel_ambulance_request", {
        p_request_id: reqId,
        p_reason: "Done testing 17.1 constraints",
      });
      assertEquals(cancelReqErr, null);
    });

    // =========================================================================
    // 17.2: Atomic Confirmation, Concurrency Races, Replay & Sibling Closure
    // =========================================================================
    let booking1Id = "";
    let booking1Code = "";
    let booking1ReqId = "";
    let booking1StartAt = "";
    let booking1RespId = "";

    await t.step("17.2 races two cards on one request, replays idempotently, isolates winner notices & allows multiple future bookings", async () => {
      const reqId = await createReq(ownerA);
      booking1ReqId = reqId;
      const r1 = await getRecipientForDriver(reqId, d1.riderId);
      const r2 = await getRecipientForDriver(reqId, d2.riderId);
      const r3 = await getRecipientForDriver(reqId, d3.riderId);

      // d1 accepts at 1700 paise/km, then edits rate to 2500 paise/km -> frozen quote stays 1700!
      const { data: acc1Data, error: acc1Err } = await d1.user.client.rpc("accept_request", {
        p_recipient_id: r1.recipientId,
        p_expected_rate_paise_per_km: 1700,
      });
      assertEquals(acc1Err, null);
      const frozenEstimate = acc1Data.response.estimated_fare_paise as number;

      const { error: rateEditErr } = await d1.user.client.rpc("update_driver_rate", {
        p_rate_paise_per_km: 2500,
      });
      assertEquals(rateEditErr, null);

      const { error: acc2Err } = await d2.user.client.rpc("accept_request", {
        p_recipient_id: r2.recipientId,
        p_expected_rate_paise_per_km: 1900,
      });
      assertEquals(acc2Err, null);
      // d3 remains pending

      // Query available slots for d1
      const { data: slotsData, error: slotsErr } = await ownerA.client.rpc("get_available_slots", {
        p_response_id: r1.responseId,
        p_from_date: tomorrowDate,
        p_to_date: tomorrowDate,
      });
      assertEquals(slotsErr, null);
      const slots = slotsData.slots as Array<{ start_at: string; expected_end_at: string }>;
      assertEquals(slots.length > 4, true);
      booking1StartAt = slots[0]!.start_at;
      booking1RespId = r1.responseId;

      // Unauthorized user cannot confirm
      const { error: unauthErr } = await stranger.client.rpc("confirm_selected_booking", {
        p_request_id: reqId,
        p_response_id: r1.responseId,
        p_start_at: booking1StartAt,
        p_payment_method: "cash",
      });
      assertExists(unauthErr);
      assertStringIncludes(unauthErr.message, "FORBIDDEN");

      // Race two cards on the SAME request simultaneously via Promise.all
      const card1IdemKey = crypto.randomUUID();
      const card2IdemKey = crypto.randomUUID();
      const [resCard1, resCard2] = await Promise.all([
        ownerA.client.rpc("confirm_selected_booking", {
          p_request_id: reqId,
          p_response_id: r1.responseId,
          p_start_at: booking1StartAt,
          p_payment_method: "online",
          p_idempotency_key: card1IdemKey,
        }),
        ownerA.client.rpc("confirm_selected_booking", {
          p_request_id: reqId,
          p_response_id: r2.responseId,
          p_start_at: slots[1]!.start_at,
          p_payment_method: "cash",
          p_idempotency_key: card2IdemKey,
        }),
      ]);

      const successes = [resCard1, resCard2].filter((r) => !r.error);
      const failures = [resCard1, resCard2].filter((r) => r.error);
      assertEquals(successes.length, 1);
      assertEquals(failures.length, 1);
      assertStringIncludes(failures[0]!.error!.message, "REQUEST_CLOSED");

      const winnerData = successes[0]!.data;
      booking1Id = winnerData.booking.id as string;
      booking1Code = winnerData.booking.booking_code as string;
      createdBookingIds.push(booking1Id);

      assertEquals(winnerData.request_status, "confirmed");
      assertEquals(winnerData.booking.status, "confirmed");
      assertEquals(winnerData.booking.dispatch_mode, "user_selected");
      assertEquals(winnerData.booking.schedule_revision, 1);

      const card1Won = !resCard1.error;
      const winIdemKey = card1Won ? card1IdemKey : card2IdemKey;
      if (card1Won) {
        assertEquals(winnerData.booking.agreed_fare_paise, frozenEstimate);
        booking1RespId = r1.responseId;
      } else {
        booking1RespId = r2.responseId;
      }

      // Idempotent replay with the winner's key + payload returns identical booking without duplicates
      const { count: preReplayEventsCount } = await adminClient
        .from("booking_events")
        .select("id", { count: "exact", head: true })
        .eq("booking_id", booking1Id);

      const replayRes = await ownerA.client.rpc("confirm_selected_booking", {
        p_request_id: reqId,
        p_response_id: booking1RespId,
        p_start_at: card1Won ? booking1StartAt : slots[1]!.start_at,
        p_payment_method: card1Won ? "online" : "cash",
        p_idempotency_key: winIdemKey,
      });
      assertEquals(replayRes.error, null);
      assertEquals(replayRes.data.booking.id, booking1Id);
      assertEquals(replayRes.data.booking.booking_code, booking1Code);

      const { count: postReplayEventsCount } = await adminClient
        .from("booking_events")
        .select("id", { count: "exact", head: true })
        .eq("booking_id", booking1Id);
      assertEquals(postReplayEventsCount, preReplayEventsCount);

      // Reusing same key with different payload -> IDEMPOTENCY_CONFLICT
      const conflictIdemRes = await ownerA.client.rpc("confirm_selected_booking", {
        p_request_id: reqId,
        p_response_id: booking1RespId,
        p_start_at: slots[2]!.start_at,
        p_payment_method: "cash",
        p_idempotency_key: winIdemKey,
      });
      assertExists(conflictIdemRes.error);
      assertStringIncludes(conflictIdemRes.error.message, "IDEMPOTENCY_CONFLICT");

      // Check notifications: only chosen driver got v2_booking_confirmed; siblings got v2_request_closed without winner info
      const { data: notifRows, error: notifErr } = await adminClient
        .from("notifications")
        .select("id, user_id, type, title, body, data, booking_id, recipient_id, reminder_offset_minutes, delivery_state")
        .eq("request_id", reqId)
        .in("type", ["v2_booking_confirmed", "v2_booking_reminder", "v2_request_closed"]);
      assertEquals(notifErr, null);

      const confirmedNotifs = notifRows!.filter((n) => n.type === "v2_booking_confirmed");
      assertEquals(confirmedNotifs.length, 2); // ownerA + winning driver ONLY

      const closedNotifs = notifRows!.filter((n) => n.type === "v2_request_closed");
      assertEquals(closedNotifs.length, 2); // 2 sibling drivers
      for (const cn of closedNotifs) {
        assertEquals(cn.booking_id, null);
        assertEquals(JSON.stringify(cn.data).includes(booking1Code), false);
        assertEquals((cn.body as string).includes(booking1Code), false);
      }

      const reminderNotifs = notifRows!.filter((n) => n.type === "v2_booking_reminder");
      // 2 days ahead -> both 1440m (24h) and 60m (1h) reminders for both parties = 4 intents
      assertEquals(reminderNotifs.length, 4);

      // Verify get_my_requests returns linked booking_id
      const { data: myReqs, error: myReqsErr } = await ownerA.client.rpc("get_my_requests", {
        p_status: "confirmed",
      });
      assertEquals(myReqsErr, null);
      const matchedReq = (myReqs.items as Array<{ id: string; booking_id: string }>).find(
        (item) => item.id === reqId,
      );
      assertExists(matchedReq);
      assertEquals(matchedReq.booking_id, booking1Id);

      // Verify two-winner / duplicate booking uniqueness at DB level
      const { error: dupWinnerErr } = await adminClient
        .from("driver_responses")
        .update({ status: "selected" })
        .eq("id", r3.responseId);
      assertExists(dupWinnerErr);

      // Multiple future non-overlapping confirmed bookings for same user & driver succeed!
      const reqId2 = await createReq(ownerA);
      const r1Second = await getRecipientForDriver(reqId2, d1.riderId);
      const { error: acc1SecondErr } = await d1.user.client.rpc("accept_request", {
        p_recipient_id: r1Second.recipientId,
        p_expected_rate_paise_per_km: 2500,
      });
      assertEquals(acc1SecondErr, null);

      const { data: slots2Data } = await ownerA.client.rpc("get_available_slots", {
        p_response_id: r1Second.responseId,
        p_from_date: tomorrowDate,
        p_to_date: tomorrowDate,
      });
      const secondSlot = (slots2Data.slots as Array<{ start_at: string }>)[5]!.start_at;

      const { data: conf2Data, error: conf2Err } = await ownerA.client.rpc(
        "confirm_selected_booking",
        {
          p_request_id: reqId2,
          p_response_id: r1Second.responseId,
          p_start_at: secondSlot,
          p_payment_method: "cash",
          p_idempotency_key: crypto.randomUUID(),
        },
      );
      assertEquals(conf2Err, null);
      createdBookingIds.push(conf2Data.booking.id as string);
      assertEquals(conf2Data.booking.status, "confirmed");
    });

    await t.step("17.2 races two users for the same slot (loser keeps request open) and handles withdrawn/expired requests", async () => {
      // Ensure d1 is the confirmed driver on booking1 or pick a clean driver d3
      const reqA = await createReq(ownerA);
      const reqB = await createReq(ownerB);

      const rA = await getRecipientForDriver(reqA, d3.riderId);
      const rB = await getRecipientForDriver(reqB, d3.riderId);
      const rB_d2 = await getRecipientForDriver(reqB, d2.riderId);

      assertEquals((await d3.user.client.rpc("accept_request", {
        p_recipient_id: rA.recipientId,
        p_expected_rate_paise_per_km: 2100,
      })).error, null);

      assertEquals((await d3.user.client.rpc("accept_request", {
        p_recipient_id: rB.recipientId,
        p_expected_rate_paise_per_km: 2100,
      })).error, null);

      assertEquals((await d2.user.client.rpc("accept_request", {
        p_recipient_id: rB_d2.recipientId,
        p_expected_rate_paise_per_km: 1900,
      })).error, null);

      const day3 = new Date(Date.now() + 3 * 86400_000).toISOString().slice(0, 10);
      const { data: d3Slots } = await ownerA.client.rpc("get_available_slots", {
        p_response_id: rA.responseId,
        p_from_date: day3,
        p_to_date: day3,
      });
      const contestedSlot = (d3Slots.slots as Array<{ start_at: string }>)[2]!.start_at;
      const altSlot = (d3Slots.slots as Array<{ start_at: string }>)[8]!.start_at;

      const [raceA, raceB] = await Promise.all([
        ownerA.client.rpc("confirm_selected_booking", {
          p_request_id: reqA,
          p_response_id: rA.responseId,
          p_start_at: contestedSlot,
          p_payment_method: "cash",
          p_idempotency_key: crypto.randomUUID(),
        }),
        ownerB.client.rpc("confirm_selected_booking", {
          p_request_id: reqB,
          p_response_id: rB.responseId,
          p_start_at: contestedSlot,
          p_payment_method: "cash",
          p_idempotency_key: crypto.randomUUID(),
        }),
      ]);

      const winners = [
        { user: ownerA, reqId: reqA, respId: rA.responseId, res: raceA },
        { user: ownerB, reqId: reqB, respId: rB.responseId, res: raceB },
      ].filter((x) => !x.res.error);
      const losers = [
        { user: ownerA, reqId: reqA, respId: rA.responseId, res: raceA },
        { user: ownerB, reqId: reqB, respId: rB.responseId, res: raceB },
      ].filter((x) => x.res.error);

      assertEquals(winners.length, 1);
      assertEquals(losers.length, 1);
      createdBookingIds.push(winners[0]!.res.data.booking.id as string);
      assertStringIncludes(losers[0]!.res.error!.message, "SLOT_UNAVAILABLE");

      // Losing request MUST remain 'collecting' with responses intact
      const { data: loserReqRow } = await adminClient
        .from("ambulance_requests")
        .select("status")
        .eq("id", losers[0]!.reqId)
        .single();
      assertEquals(loserReqRow!.status, "collecting");

      // Test withdrawn response rejection on the still-open losing request (if ownerB lost, withdraw d2; if ownerA lost, use rA vs altSlot)
      if (losers[0]!.reqId === reqB) {
        const { error: withdrawErr } = await d2.user.client.rpc("withdraw_response", {
          p_response_id: rB_d2.responseId,
          p_reason: "Cannot make it",
        });
        assertEquals(withdrawErr, null);

        const { error: withdrawnConfirmErr } = await ownerB.client.rpc(
          "confirm_selected_booking",
          {
            p_request_id: reqB,
            p_response_id: rB_d2.responseId,
            p_start_at: altSlot,
            p_payment_method: "cash",
          },
        );
        assertExists(withdrawnConfirmErr);
        assertStringIncludes(withdrawnConfirmErr.message, "RESPONSE_UNAVAILABLE");
      }

      // Loser can now confirm an alternative free slot on the same still-open request!
      const { data: loserWinData, error: loserWinErr } = await losers[0]!.user.client.rpc(
        "confirm_selected_booking",
        {
          p_request_id: losers[0]!.reqId,
          p_response_id: losers[0]!.respId,
          p_start_at: altSlot,
          p_payment_method: "cash",
        },
      );
      assertEquals(loserWinErr, null);
      createdBookingIds.push(loserWinData.booking.id as string);

      // Expired request rejection
      const expReqId = await createReq(ownerB);
      const rExp = await getRecipientForDriver(expReqId, d2.riderId);
      assertEquals((await d2.user.client.rpc("accept_request", {
        p_recipient_id: rExp.recipientId,
        p_expected_rate_paise_per_km: 1900,
      })).error, null);

      // Force deadline into the past
      await adminClient
        .from("ambulance_requests")
        .update({ expires_at: new Date(Date.now() - 5000).toISOString() })
        .eq("id", expReqId);

      const { error: expConfirmErr } = await ownerB.client.rpc("confirm_selected_booking", {
        p_request_id: expReqId,
        p_response_id: rExp.responseId,
        p_start_at: altSlot,
        p_payment_method: "cash",
      });
      assertExists(expConfirmErr);
      assertStringIncludes(expConfirmErr.message, "REQUEST_EXPIRED");
    });

    // =========================================================================
    // 17.3: get_my_bookings, Versioned Rescheduling & Actor-Aware Cancellation
    // =========================================================================
    await t.step("17.3 enforces booking visibility, preserves slot on failed reschedule, allows reschedule when driver pauses requests, and frees slot on cancel", async () => {
      // Create a fresh clean booking with d2 on day 4 so we have deterministic slots
      const day4 = new Date(Date.now() + 4 * 86400_000).toISOString().slice(0, 10);
      const reqMain = await createReq(ownerA);
      const rMain = await getRecipientForDriver(reqMain, d2.riderId);
      assertEquals((await d2.user.client.rpc("accept_request", {
        p_recipient_id: rMain.recipientId,
        p_expected_rate_paise_per_km: 1900,
      })).error, null);

      const { data: day4SlotsData } = await ownerA.client.rpc("get_available_slots", {
        p_response_id: rMain.responseId,
        p_from_date: day4,
        p_to_date: day4,
      });
      const day4Slots = day4SlotsData.slots as Array<{ start_at: string; expected_end_at: string }>;
      const initialSlot = day4Slots[1]!.start_at;
      const busySlot = day4Slots[6]!.start_at;
      const freeSlot = day4Slots[12]!.start_at;

      const { data: mainConf, error: mainConfErr } = await ownerA.client.rpc(
        "confirm_selected_booking",
        {
          p_request_id: reqMain,
          p_response_id: rMain.responseId,
          p_start_at: initialSlot,
          p_payment_method: "online",
          p_idempotency_key: crypto.randomUUID(),
        },
      );
      assertEquals(mainConfErr, null);
      const mainBookingId = mainConf.booking.id as string;
      const mainBookingPrice = mainConf.booking.agreed_fare_paise as number;
      createdBookingIds.push(mainBookingId);

      // Occupy busySlot via ownerB with d2
      const reqOccupier = await createReq(ownerB);
      const rOcc = await getRecipientForDriver(reqOccupier, d2.riderId);
      assertEquals((await d2.user.client.rpc("accept_request", {
        p_recipient_id: rOcc.recipientId,
        p_expected_rate_paise_per_km: 1900,
      })).error, null);
      const { data: occConf, error: occConfErr } = await ownerB.client.rpc(
        "confirm_selected_booking",
        {
          p_request_id: reqOccupier,
          p_response_id: rOcc.responseId,
          p_start_at: busySlot,
          p_payment_method: "cash",
        },
      );
      assertEquals(occConfErr, null);
      const occBookingId = occConf.booking.id as string;
      createdBookingIds.push(occBookingId);

      // get_my_bookings visibility: ownerA and d2 see mainBookingId; stranger and d1 do NOT
      const { data: ownerBookings } = await ownerA.client.rpc("get_my_bookings");
      assertEquals(
        (ownerBookings.items as Array<{ id: string }>).some((b) => b.id === mainBookingId),
        true,
      );
      const { data: d2Bookings } = await d2.user.client.rpc("get_my_bookings");
      assertEquals(
        (d2Bookings.items as Array<{ id: string }>).some((b) => b.id === mainBookingId),
        true,
      );
      const { data: strangerBookings } = await stranger.client.rpc("get_my_bookings");
      assertEquals(
        (strangerBookings.items as Array<{ id: string }>).some((b) => b.id === mainBookingId),
        false,
      );

      // Stale revision rejected
      const { error: staleErr } = await ownerA.client.rpc("reschedule_booking", {
        p_booking_id: mainBookingId,
        p_start_at: freeSlot,
        p_revision: 99,
      });
      assertExists(staleErr);
      assertStringIncludes(staleErr.message, "STALE_REVISION");

      // Competing reschedule onto busySlot fails cleanly & preserves original slot
      const { error: compReschedErr } = await ownerA.client.rpc("reschedule_booking", {
        p_booking_id: mainBookingId,
        p_start_at: busySlot,
        p_revision: 1,
      });
      assertExists(compReschedErr);
      assertStringIncludes(compReschedErr.message, "SLOT_UNAVAILABLE");

      const { data: preservedRow } = await adminClient
        .from("bookings")
        .select("scheduled_start_at, schedule_revision")
        .eq("id", mainBookingId)
        .single();
      assertEquals(preservedRow!.schedule_revision, 1);
      assertEquals(
        new Date(preservedRow!.scheduled_start_at as string).getTime(),
        new Date(initialSlot).getTime(),
      );

      // Driver disables requests_enabled -> ownerA CAN still reschedule to freeSlot
      assertEquals((await d2.user.client.rpc("set_request_availability", {
        p_enabled: false,
      })).error, null);

      const reschedIdemKey = crypto.randomUUID();
      const { data: reschedOk, error: reschedErr } = await ownerA.client.rpc(
        "reschedule_booking",
        {
          p_booking_id: mainBookingId,
          p_start_at: freeSlot,
          p_revision: 1,
          p_idempotency_key: reschedIdemKey,
        },
      );
      assertEquals(reschedErr, null);
      assertEquals(reschedOk.schedule_revision, 2);
      assertEquals(reschedOk.booking.agreed_fare_paise, mainBookingPrice);

      // Idempotent replay with revision 1 returns revision 2 booking
      const { data: reschedReplay, error: reschedReplayErr } = await ownerA.client.rpc(
        "reschedule_booking",
        {
          p_booking_id: mainBookingId,
          p_start_at: freeSlot,
          p_revision: 1,
          p_idempotency_key: reschedIdemKey,
        },
      );
      assertEquals(reschedReplayErr, null);
      assertEquals(reschedReplay.schedule_revision, 2);

      // Old revision 1 reminders are superseded; revision 2 reminders exist
      const { data: revNotifs } = await adminClient
        .from("notifications")
        .select("type, schedule_revision, delivery_state")
        .eq("booking_id", mainBookingId);
      const rev1Reminders = revNotifs!.filter(
        (n) => n.type === "v2_booking_reminder" && n.schedule_revision === 1,
      );
      const rev2Reminders = revNotifs!.filter(
        (n) => n.type === "v2_booking_reminder" && n.schedule_revision === 2,
      );
      assertEquals(rev1Reminders.every((n) => n.delivery_state === "superseded"), true);
      assertEquals(rev2Reminders.length, 4);

      // Re-enable d2 availability for remaining tests
      assertEquals((await d2.user.client.rpc("set_request_availability", {
        p_enabled: true,
      })).error, null);

      // Cancel mainBookingId without reason fails
      const { error: missingReasonErr } = await ownerA.client.rpc("cancel_booking", {
        p_booking_id: mainBookingId,
        p_reason: "   ",
      });
      assertExists(missingReasonErr);
      assertStringIncludes(missingReasonErr.message, "VALIDATION_ERROR");

      // Cancel mainBookingId via Edge Function -> releases slot immediately
      const cancelRes = await fetch(`${env.functionsUrl}/cancel-booking`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Apikey: env.anonKey,
          Authorization: `Bearer ${ownerA.accessToken}`,
          "Idempotency-Key": crypto.randomUUID(),
        },
        body: JSON.stringify({
          booking_id: mainBookingId,
          reason: "Patient recovered, cancelling scheduled trip",
        }),
      });
      const cancelJson = await cancelRes.json();
      assertEquals(cancelRes.status, 200);
      assertEquals(cancelJson.ok, true);
      assertEquals(cancelJson.data.cancelled_by_role, "user");
      assertEquals(cancelJson.data.booking.status, "cancelled");
      assertEquals(cancelJson.data.booking.cancelled_by_role, "user");

      const { data: releasedBlock } = await adminClient
        .from("booking_schedule_blocks")
        .select("released_at")
        .eq("booking_id", mainBookingId)
        .single();
      assertExists(releasedBlock!.released_at);

      // Reschedule after departure ('driver_en_route') is rejected
      await adminClient
        .from("bookings")
        .update({ status: "driver_en_route" })
        .eq("id", occBookingId);

      const { error: afterDepErr } = await ownerB.client.rpc("reschedule_booking", {
        p_booking_id: occBookingId,
        p_start_at: freeSlot,
        p_revision: 1,
      });
      assertExists(afterDepErr);
      assertStringIncludes(afterDepErr.message, "INVALID_STATE_TRANSITION");

      // Another user (stranger) can immediately book the freed freeSlot with d2!
      const reqFreed = await createReq(stranger);
      const rFreed = await getRecipientForDriver(reqFreed, d2.riderId);
      assertEquals((await d2.user.client.rpc("accept_request", {
        p_recipient_id: rFreed.recipientId,
        p_expected_rate_paise_per_km: 1900,
      })).error, null);
      const { data: freedConf, error: freedConfErr } = await stranger.client.rpc(
        "confirm_selected_booking",
        {
          p_request_id: reqFreed,
          p_response_id: rFreed.responseId,
          p_start_at: freeSlot,
          p_payment_method: "cash",
        },
      );
      assertEquals(freedConfErr, null);
      assertNotEquals(freedConf.booking.id, mainBookingId);
      createdBookingIds.push(freedConf.booking.id as string);

      // Verify claim_due_notification_intents validates V2 cancellation & confirmation intents cleanly
      const cancelIntentIds = Array.isArray(cancelJson.data.notification_intent_ids)
        ? (cancelJson.data.notification_intent_ids as string[])
        : [];
      const confirmIntentIds = Array.isArray(freedConf.notification_intent_ids)
        ? (freedConf.notification_intent_ids as string[])
        : [];
      const { data: claimedConfirm, error: claimConfErr } = await adminClient.rpc(
        "claim_due_notification_intents",
        {
          p_batch_size: 20,
          p_notification_ids: confirmIntentIds,
        },
      );
      assertEquals(claimConfErr, null);
      assertEquals(Array.isArray(claimedConfirm), true);
      assertEquals(
        (claimedConfirm as Array<{ is_still_valid: boolean }>).every((i) => i.is_still_valid),
        true,
      );
      if (cancelIntentIds.length > 0) {
        const { data: cancelNotifRows } = await adminClient
          .from("notifications")
          .select("delivery_state, type")
          .in("id", cancelIntentIds);
        assertEquals(cancelNotifRows![0]!.type, "v2_booking_cancelled");
        assertEquals(cancelNotifRows![0]!.delivery_state, "skipped");
      }
    });
  } finally {
    await adminClient
      .from("service_settings")
      .update({
        intake_mode: initialSettings.intake_mode,
        request_expiry_seconds: initialSettings.request_expiry_seconds,
        request_rate_limit_max: initialSettings.request_rate_limit_max,
        request_rate_limit_window_seconds:
          initialSettings.request_rate_limit_window_seconds,
      })
      .eq("id", 1);

    if (createdDisplayStoragePaths.length > 0) {
      await adminClient.storage
        .from("driver-display-media")
        .remove(createdDisplayStoragePaths);
    }

    if (createdBookingIds.length > 0) {
      await adminClient
        .from("booking_schedule_blocks")
        .delete()
        .in("booking_id", createdBookingIds);
      await adminClient
        .from("bookings")
        .delete()
        .in("id", createdBookingIds);
    }

    if (createdRequestIds.length > 0) {
      await adminClient
        .from("notifications")
        .delete()
        .in("request_id", createdRequestIds);
      await adminClient
        .from("booking_events")
        .delete()
        .in("request_id", createdRequestIds);
      await adminClient
        .from("driver_responses")
        .delete()
        .in("request_id", createdRequestIds);
      await adminClient
        .from("request_recipients")
        .delete()
        .in("request_id", createdRequestIds);
      await adminClient
        .from("ambulance_requests")
        .delete()
        .in("id", createdRequestIds);
    }

    if (createdRiderIds.length > 0) {
      await adminClient
        .from("driver_application_reviews")
        .delete()
        .in("rider_id", createdRiderIds);
      await adminClient
        .from("rider_applications")
        .delete()
        .in("rider_id", createdRiderIds);
      await adminClient
        .from("ambulance_photos")
        .delete()
        .in("rider_id", createdRiderIds);
      await adminClient
        .from("driver_portraits")
        .delete()
        .in("rider_id", createdRiderIds);
      await adminClient
        .from("ambulances")
        .delete()
        .in("rider_id", createdRiderIds);
      await adminClient
        .from("driver_service_locations")
        .delete()
        .in("rider_id", createdRiderIds);
      await adminClient
        .from("driver_availability_exceptions")
        .delete()
        .in("rider_id", createdRiderIds);
      await adminClient
        .from("driver_availability_rules")
        .delete()
        .in("rider_id", createdRiderIds);
      await adminClient
        .from("rider_documents")
        .delete()
        .in("rider_id", createdRiderIds);
      await adminClient
        .from("riders")
        .delete()
        .in("id", createdRiderIds);
    }

    for (const uid of createdUserIds) {
      await adminClient.from("rider_applications").delete().eq("user_id", uid);
      await adminClient.from("idempotency_keys").delete().eq("actor_id", uid);
      await adminClient.auth.admin.deleteUser(uid);
    }
  }
});
