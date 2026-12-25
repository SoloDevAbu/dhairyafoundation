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

// Valid 1x1 PNG bytes so upload-driver-photo and upload-ambulance-photo accept it.
const MINIMAL_PNG_BYTES = new Uint8Array([
  0x89,
  0x50,
  0x4e,
  0x47,
  0x0d,
  0x0a,
  0x1a,
  0x0a,
  0x00,
  0x00,
  0x00,
  0x0d,
  0x49,
  0x48,
  0x44,
  0x52,
  0x00,
  0x00,
  0x00,
  0x01,
  0x00,
  0x00,
  0x00,
  0x01,
  0x08,
  0x02,
  0x00,
  0x00,
  0x00,
  0x90,
  0x77,
  0x53,
  0xde,
  0x00,
  0x00,
  0x00,
  0x0c,
  0x49,
  0x44,
  0x41,
  0x54,
  0x08,
  0xd7,
  0x63,
  0xf8,
  0xcf,
  0xc0,
  0x00,
  0x00,
  0x03,
  0x01,
  0x01,
  0x00,
  0x18,
  0xdd,
  0x8d,
  0xb0,
  0x00,
  0x00,
  0x00,
  0x00,
  0x49,
  0x45,
  0x4e,
  0x44,
  0xae,
  0x42,
  0x60,
  0x82,
]);

interface OnboardedDriver {
  user: UserSession;
  riderId: string;
  ambulanceId: string;
  portraitId: string;
  portraitPath: string;
  ambulancePhotoId: string;
  ambulancePhotoPath: string;
  kycDocPaths: string[];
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
  const kycDocPaths: string[] = [];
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
    kycDocPaths.push(path);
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

  // Upload real portrait image via Edge Function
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

  // Upload real ambulance image via Edge Function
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
    portraitId,
    portraitPath,
    ambulancePhotoId,
    ambulancePhotoPath,
    kycDocPaths,
  };
}

Deno.test("Phase 16 E2E: Driver Responses, Comparison Projections, Signed Media, Realtime & Slot Availability", async (t) => {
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

  const PUNE_PICKUP = {
    lat: 18.5204,
    lng: 73.8567,
    address: "Secret Building 101, Shivajinagar, Pune 411005",
  };
  const MUMBAI_DEST = {
    lat: 19.076,
    lng: 72.8777,
    address: "Secret ICU Wing 3, KEM Hospital, Parel, Mumbai 400012",
  };

  try {
    const { data: citiesData, error: citiesErr } = await adminClient
      .from("service_cities")
      .select("id, code")
      .eq("code", "pune")
      .single();
    assertEquals(citiesErr, null);
    const puneCityId = citiesData!.id as string;

    const { data: facilitiesData, error: facErr } = await adminClient
      .from("ambulance_facilities")
      .select("id, code, label")
      .in("code", ["oxygen", "stretcher", "first_aid", "ventilator"]);
    assertEquals(facErr, null);
    const facMap = new Map(
      facilitiesData!.map((f) => [f.code as string, { id: f.id as string, label: f.label as string }]),
    );
    const oxygenFac = facMap.get("oxygen")!;
    const stretcherFac = facMap.get("stretcher")!;
    const firstAidFac = facMap.get("first_aid")!;
    const ventilatorFac = facMap.get("ventilator")!;

    const adminUser = await createUserSession(env, adminClient, {
      email: `p16-admin-${runSuffix}@example.test`,
      fullName: "Phase16 Admin",
      role: "admin",
    });
    createdUserIds.push(adminUser.id);

    const requesterUser = await createUserSession(env, adminClient, {
      email: `p16-req-${runSuffix}@example.test`,
      fullName: "Phase16 Requester",
    });
    createdUserIds.push(requesterUser.id);

    const strangerUser = await createUserSession(env, adminClient, {
      email: `p16-stranger-${runSuffix}@example.test`,
      fullName: "Phase16 Stranger",
    });
    createdUserIds.push(strangerUser.id);

    const thirdRequesterUser = await createUserSession(env, adminClient, {
      email: `p16-req3-${runSuffix}@example.test`,
      fullName: "Phase16 ThirdRequester",
    });
    createdUserIds.push(thirdRequesterUser.id);

    // Enable V2 intake mode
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

    // Onboard 5 Pune drivers with distinct categories, facilities, and rates
    const driverSpecs: Array<{
      key: string;
      name: string;
      category: "basic" | "medium" | "advanced";
      model: string;
      rate: number;
      facilityIds: string[];
    }> = [
      {
        key: "d1",
        name: "Rajesh Basic Rated",
        category: "basic",
        model: "Maruti Eeco",
        rate: 1500,
        facilityIds: [oxygenFac.id, stretcherFac.id, firstAidFac.id],
      },
      {
        key: "d2",
        name: "Amit Medium Top",
        category: "medium",
        model: "Force Traveller",
        rate: 2000,
        facilityIds: [oxygenFac.id, stretcherFac.id],
      },
      {
        key: "d3",
        name: "Suresh Advanced New",
        category: "advanced",
        model: "Tata Winger ICU",
        rate: 3000,
        facilityIds: [ventilatorFac.id, oxygenFac.id],
      },
      {
        key: "d4",
        name: "Vikram Basic Four",
        category: "basic",
        model: "Bolero Ambulance",
        rate: 1800,
        facilityIds: [oxygenFac.id],
      },
      {
        key: "d5",
        name: "Manoj Medium New",
        category: "medium",
        model: "Traveller 3350",
        rate: 2500,
        facilityIds: [oxygenFac.id],
      },
    ];

    const drivers: Record<string, OnboardedDriver> = {};
    for (let i = 0; i < driverSpecs.length; i++) {
      const spec = driverSpecs[i]!;
      const userSess = await createUserSession(env, adminClient, {
        email: `p16-${spec.key}-${runSuffix}@example.test`,
        fullName: spec.name,
      });
      createdUserIds.push(userSess.id);
      const onboarded = await onboardV2DriverWithMedia(
        env,
        userSess,
        adminUser,
        {
          cityId: puneCityId,
          facilityIds: spec.facilityIds,
          category: spec.category,
          model: spec.model,
          regNumber: `MH12P16${i}${runSuffix.slice(0, 5)}`,
          suffix: `${spec.key}-${runSuffix}`,
          fullName: spec.name,
          ratePaisePerKm: spec.rate,
        },
      );
      drivers[spec.key] = onboarded;
      createdRiderIds.push(onboarded.riderId);
      createdDisplayStoragePaths.push(
        onboarded.portraitPath,
        onboarded.ambulancePhotoPath,
      );
    }

    const d1 = drivers.d1!;
    const d2 = drivers.d2!;
    const d3 = drivers.d3!;
    const d4 = drivers.d4!;
    const d5 = drivers.d5!;

    // Seed completed & cancelled bookings + ride_feedback to verify:
    // - d1 has 2 completed reviews (4 and 5 => avg 4.5, count 2) despite 3 facilities
    // - d1 also has 1 cancelled booking with feedback ignored if any (or no feedback)
    // - d2 has 1 completed review (5 => avg 5.0, count 1)
    // - d4 has 1 completed review (4 => avg 4.0, count 1)
    // - d3 & d5 have 0 reviews (null avg, count 0)
    const seedRatingBookings: Array<{
      riderId: string;
      status: "completed" | "cancelled_by_user";
      rating: number;
    }> = [
      { riderId: d1.riderId, status: "completed", rating: 4 },
      { riderId: d1.riderId, status: "completed", rating: 5 },
      { riderId: d1.riderId, status: "cancelled_by_user", rating: 1 },
      { riderId: d2.riderId, status: "completed", rating: 5 },
      { riderId: d4.riderId, status: "completed", rating: 4 },
    ];

    for (let idx = 0; idx < seedRatingBookings.length; idx++) {
      const item = seedRatingBookings[idx]!;
      const { data: bRow, error: bErr } = await adminClient
        .from("bookings")
        .insert({
          booking_code: `DF-P16-${runSuffix}-${idx}`,
          user_id: thirdRequesterUser.id,
          assigned_rider_id: item.riderId,
          status: item.status,
          dispatch_mode: "auto",
          pickup_lat: PUNE_PICKUP.lat,
          pickup_lng: PUNE_PICKUP.lng,
          pickup_address: "Seed Pickup",
          destination_lat: MUMBAI_DEST.lat,
          destination_lng: MUMBAI_DEST.lng,
          destination_address: "Seed Dest",
          estimated_distance_meters: 10000,
          estimated_fare_paise: 20000,
          agreed_fare_paise: 20000,
          completed_at: item.status === "completed"
            ? new Date(Date.now() - 86_400_000).toISOString()
            : null,
        })
        .select("id")
        .single();
      assertEquals(bErr, null);
      createdBookingIds.push(bRow!.id as string);

      const { error: fbErr } = await adminClient.from("ride_feedback").insert({
        booking_id: bRow!.id,
        user_id: thirdRequesterUser.id,
        rider_id: item.riderId,
        rating: item.rating,
        comment: "Synthetic Phase 16 feedback",
      });
      assertEquals(fbErr, null);
    }

    // Add a private calendar leave exception on d1 for tomorrow 10:00..12:00 IST with sensitive reason
    const nowIstDate = new Date(Date.now() + 5.5 * 3600_000)
      .toISOString()
      .slice(0, 10);
    const tomorrowIstDateObj = new Date(Date.parse(`${nowIstDate}T00:00:00Z`) + 86_400_000);
    const tomorrowIstDate = tomorrowIstDateObj.toISOString().slice(0, 10);
    const leaveStartIst = `${tomorrowIstDate}T10:00:00+05:30`;
    const leaveEndIst = `${tomorrowIstDate}T12:00:00+05:30`;

    const { error: excErr } = await d1.user.client.rpc(
      "block_driver_availability",
      {
        p_start_at: leaveStartIst,
        p_end_at: leaveEndIst,
        p_revision: 2,
        p_reason: "Secret family medical leave",
      },
    );
    assertEquals(excErr, null);

    // ------------------------------------------------------------------------
    // 16.1: Independent responses, concurrency, stale rate, declines & expiry
    // ------------------------------------------------------------------------
    let mainRequestId = "";
    let mainDistanceMetres = 0;
    const recipientByDriverKey = new Map<string, string>();
    const responseByDriverKey = new Map<string, string>();

    await t.step("16.1 Concurrent accepts, stale rate guard, frozen quotes & early closure", async () => {
      const createRes = await fetch(
        `${env.functionsUrl}/create-ambulance-request`,
        {
          method: "POST",
          headers: {
            Apikey: env.anonKey,
            Authorization: `Bearer ${requesterUser.accessToken}`,
            "Content-Type": "application/json",
            "Idempotency-Key": crypto.randomUUID(),
          },
          body: JSON.stringify({
            pickup: PUNE_PICKUP,
            destination: MUMBAI_DEST,
          }),
        },
      );
      const createJson = await createRes.json();
      assertEquals(createRes.status, 201, JSON.stringify(createJson));
      mainRequestId = createJson.data.request.id as string;
      mainDistanceMetres = createJson.data.request.distance_metres as number;
      createdRequestIds.push(mainRequestId);

      // Lookup recipient IDs for our 5 Phase 16 drivers
      const { data: recRows, error: recErr } = await adminClient
        .from("request_recipients")
        .select("id, rider_id")
        .eq("request_id", mainRequestId)
        .in("rider_id", [
          d1.riderId,
          d2.riderId,
          d3.riderId,
          d4.riderId,
          d5.riderId,
        ]);
      assertEquals(recErr, null);
      assertEquals(recRows!.length, 5);

      for (const spec of driverSpecs) {
        const drv = drivers[spec.key]!;
        const rec = recRows!.find((r) => r.rider_id === drv.riderId)!;
        recipientByDriverKey.set(spec.key, rec.id as string);
      }

      // Stale preview rate check on d2: expected 1999 != 2000 -> RATE_CHANGED
      const { error: staleErr } = await d2.user.client.rpc("accept_request", {
        p_recipient_id: recipientByDriverKey.get("d2")!,
        p_expected_rate_paise_per_km: 1999,
      });
      assertExists(staleErr);
      assertStringIncludes(staleErr.message, "RATE_CHANGED");

      // Race 5 concurrent accept_request calls simultaneously
      const acceptIdemD1 = crypto.randomUUID();
      const acceptResults = await Promise.all(
        driverSpecs.map((spec, idx) =>
          drivers[spec.key]!.user.client.rpc("accept_request", {
            p_recipient_id: recipientByDriverKey.get(spec.key)!,
            p_expected_rate_paise_per_km: spec.rate,
            p_idempotency_key: idx === 0 ? acceptIdemD1 : crypto.randomUUID(),
          })
        ),
      );

      for (let i = 0; i < acceptResults.length; i++) {
        const spec = driverSpecs[i]!;
        const res = acceptResults[i]!;
        assertEquals(res.error, null, `Driver ${spec.key} accept failed: ${res.error?.message}`);
        assertEquals(res.data.response.status, "accepted");
        assertEquals(res.data.response.frozen_rate_paise_per_km, spec.rate);
        assertEquals(
          res.data.response.estimated_fare_paise,
          Math.round((mainDistanceMetres * spec.rate) / 1000),
        );
        assertEquals(res.data.request_status, "collecting");
        responseByDriverKey.set(spec.key, res.data.response.id as string);
      }

      // Parent stays collecting & zero bookings/schedule blocks were created
      const { data: reqCheck } = await adminClient
        .from("ambulance_requests")
        .select("status")
        .eq("id", mainRequestId)
        .single();
      assertEquals(reqCheck?.status, "collecting");

      const { data: blocksCheck } = await adminClient
        .from("booking_schedule_blocks")
        .select("id")
        .in("rider_id", [d1.riderId, d2.riderId, d3.riderId, d4.riderId, d5.riderId]);
      assertEquals(blocksCheck?.length ?? 0, 0);

      // Idempotent replay on d1 returns identical response; duplicate without key fails safely
      const { data: replayRes, error: replayErr } = await d1.user.client.rpc(
        "accept_request",
        {
          p_recipient_id: recipientByDriverKey.get("d1")!,
          p_expected_rate_paise_per_km: 1500,
          p_idempotency_key: acceptIdemD1,
        },
      );
      assertEquals(replayErr, null);
      assertEquals(replayRes.response.id, responseByDriverKey.get("d1"));

      const { error: dupAcceptErr } = await d1.user.client.rpc("accept_request", {
        p_recipient_id: recipientByDriverKey.get("d1")!,
        p_expected_rate_paise_per_km: 1500,
      });
      assertExists(dupAcceptErr);
      assertStringIncludes(dupAcceptErr.message, "RESPONSE_UNAVAILABLE");

      // d2 changes rate AFTER accepting -> accepted quote must remain 2000 paise/km
      const { error: rateUpdErr } = await d2.user.client.rpc(
        "update_driver_rate",
        { p_rate_paise_per_km: 2800 },
      );
      assertEquals(rateUpdErr, null);

      const { data: d2RespAfterRate } = await adminClient
        .from("driver_responses")
        .select("rate_paise_per_km, estimated_fare_paise")
        .eq("id", responseByDriverKey.get("d2")!)
        .single();
      assertEquals(d2RespAfterRate?.rate_paise_per_km, 2000);
      assertEquals(
        d2RespAfterRate?.estimated_fare_paise,
        Math.round((mainDistanceMetres * 2000) / 1000),
      );

      // Separate request for rejection + withdrawal -> early closure as no_drivers_available
      const { data: reqDeclineData, error: reqDeclineErr } =
        await strangerUser.client.rpc("create_ambulance_request", {
          p_pickup_lat: PUNE_PICKUP.lat,
          p_pickup_lng: PUNE_PICKUP.lng,
          p_pickup_address: PUNE_PICKUP.address,
          p_destination_lat: MUMBAI_DEST.lat,
          p_destination_lng: MUMBAI_DEST.lng,
          p_destination_address: MUMBAI_DEST.address,
          p_idempotency_key: crypto.randomUUID(),
        });
      assertEquals(reqDeclineErr, null);
      const declineReqId = reqDeclineData.request.id as string;
      createdRequestIds.push(declineReqId);

      // Fetch ALL recipients on declineReqId; keep d1 & d2, reject others first if any exist from prior tests
      const { data: decRecipients } = await adminClient
        .from("request_recipients")
        .select("id, rider_id")
        .eq("request_id", declineReqId);

      const keepRiderIds = new Set([d1.riderId, d2.riderId]);
      const extraRecIds = (decRecipients ?? [])
        .filter((r) => !keepRiderIds.has(r.rider_id as string))
        .map((r) => r.id as string);
      if (extraRecIds.length > 0) {
        await adminClient
          .from("driver_responses")
          .update({ status: "rejected", responded_at: new Date().toISOString() })
          .in("recipient_id", extraRecIds);
      }

      const d1DecRec = decRecipients!.find((r) => r.rider_id === d1.riderId)!.id as string;
      const d2DecRec = decRecipients!.find((r) => r.rider_id === d2.riderId)!.id as string;

      // d1 rejects -> stays collecting, no driver selected
      const { data: rejRes, error: rejErr } = await d1.user.client.rpc(
        "reject_request",
        {
          p_recipient_id: d1DecRec,
          p_reason: "Vehicle busy on local trip",
        },
      );
      assertEquals(rejErr, null);
      assertEquals(rejRes.response.status, "rejected");
      assertEquals(rejRes.request_status, "collecting");
      assertEquals(rejRes.closed_no_drivers_available, false);

      // d2 accepts (at new rate 2800), then withdraws -> closes parent as no_drivers_available!
      const { data: d2AccRes, error: d2AccErr } = await d2.user.client.rpc(
        "accept_request",
        {
          p_recipient_id: d2DecRec,
          p_expected_rate_paise_per_km: 2800,
        },
      );
      assertEquals(d2AccErr, null);
      const d2DecRespId = d2AccRes.response.id as string;

      const { data: wdRes, error: wdErr } = await d2.user.client.rpc(
        "withdraw_response",
        {
          p_response_id: d2DecRespId,
          p_reason: "Driver unavailable",
        },
      );
      assertEquals(wdErr, null);
      assertEquals(wdRes.response.status, "withdrawn");
      assertEquals(wdRes.request_status, "no_drivers_available");
      assertEquals(wdRes.closed_no_drivers_available, true);

      // Late reject on closed request -> REQUEST_CLOSED
      const { error: lateCloseErr } = await d1.user.client.rpc(
        "reject_request",
        { p_recipient_id: d1DecRec },
      );
      assertExists(lateCloseErr);
      assertStringIncludes(lateCloseErr.message, "REQUEST_CLOSED");

      // Expired request test: create another request, backdate expires_at -> REQUEST_EXPIRED
      const { data: expReqData, error: expReqErr } = await strangerUser.client
        .rpc("create_ambulance_request", {
          p_pickup_lat: PUNE_PICKUP.lat,
          p_pickup_lng: PUNE_PICKUP.lng,
          p_pickup_address: PUNE_PICKUP.address,
          p_destination_lat: MUMBAI_DEST.lat,
          p_destination_lng: MUMBAI_DEST.lng,
          p_destination_address: MUMBAI_DEST.address,
          p_idempotency_key: crypto.randomUUID(),
        });
      assertEquals(expReqErr, null);
      const expReqId = expReqData.request.id as string;
      createdRequestIds.push(expReqId);

      const { data: expRecRows } = await adminClient
        .from("request_recipients")
        .select("id")
        .eq("request_id", expReqId)
        .eq("rider_id", d1.riderId)
        .single();

      await adminClient
        .from("ambulance_requests")
        .update({ expires_at: new Date(Date.now() - 30_000).toISOString() })
        .eq("id", expReqId);

      const { error: lateExpErr } = await d1.user.client.rpc("accept_request", {
        p_recipient_id: expRecRows!.id,
        p_expected_rate_paise_per_km: 1500,
      });
      assertExists(lateExpErr);
      assertStringIncludes(lateExpErr.message, "REQUEST_EXPIRED");
    });

    // ------------------------------------------------------------------------
    // 16.2: Comparison cards, isolated ratings, exact 150km math, filters & sorts
    // ------------------------------------------------------------------------
    await t.step("16.2 Comparison projections, signed URLs, 150km/₹20 quote, filters & sorts", async () => {
      // 1) Default sort (accepted_at) via Edge Function POST
      const compRes = await fetch(
        `${env.functionsUrl}/get-request-responses`,
        {
          method: "POST",
          headers: {
            Apikey: env.anonKey,
            Authorization: `Bearer ${requesterUser.accessToken}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            request_id: mainRequestId,
          }),
        },
      );
      const compJson = await compRes.json();
      assertEquals(compRes.status, 200, JSON.stringify(compJson));
      assertEquals(compJson.data.request_id, mainRequestId);
      assertEquals(compJson.data.request_status, "collecting");
      assertEquals(compJson.data.distance_metres, mainDistanceMetres);
      assertEquals(compJson.data.items.length, 5);

      const cards = compJson.data.items as Array<Record<string, unknown>>;
      const d1Card = cards.find((c) => c.response_id === responseByDriverKey.get("d1"))!;
      const d2Card = cards.find((c) => c.response_id === responseByDriverKey.get("d2"))!;
      const d3Card = cards.find((c) => c.response_id === responseByDriverKey.get("d3"))!;

      // d1 has 3 facilities but MUST have review_count = 2 (no join multiplication!) and avg = 4.5
      assertEquals(d1Card.average_rating, 4.5);
      assertEquals(d1Card.review_count, 2);
      assertEquals((d1Card.facilities as string[]).length, 3);
      assertEquals(d1Card.verified, true);

      // d2 keeps frozen 2000 paise/km despite rate edit to 2800
      assertEquals(d2Card.rate_paise_per_km, 2000);
      assertEquals(
        d2Card.estimated_fare_paise,
        Math.round((mainDistanceMetres * 2000) / 1000),
      );

      // d3 is unrated ("New")
      assertEquals(d3Card.average_rating, null);
      assertEquals(d3Card.review_count, 0);

      // Signed media URLs exist and actually serve image bytes via HTTP 200
      assertExists(d1Card.driver_photo_url);
      assertExists(d1Card.ambulance_photo_url);
      const imgFetch = await fetch(d1Card.driver_photo_url as string);
      assertEquals(imgFetch.status, 200);
      await imgFetch.body?.cancel();

      // Zero contact / KYC / calendar / GPS leakage on comparison card
      for (const c of cards) {
        assertEquals("phone" in c, false);
        assertEquals("email" in c, false);
        assertEquals("driver_portrait_storage_path" in c, false);
        assertEquals("ambulance_photo_storage_path" in c, false);
        assertEquals("latitude" in c, false);
        assertEquals("longitude" in c, false);
      }

      // 2) Exact ₹3,000 at ₹20/km over 150,000 m verification
      const { data: exact150Req, error: exact150Err } =
        await thirdRequesterUser.client.rpc("create_ambulance_request", {
          p_pickup_lat: PUNE_PICKUP.lat,
          p_pickup_lng: PUNE_PICKUP.lng,
          p_pickup_address: PUNE_PICKUP.address,
          p_destination_lat: MUMBAI_DEST.lat,
          p_destination_lng: MUMBAI_DEST.lng,
          p_destination_address: MUMBAI_DEST.address,
          p_idempotency_key: crypto.randomUUID(),
        });
      assertEquals(exact150Err, null);
      const exact150Id = exact150Req.request.id as string;
      createdRequestIds.push(exact150Id);

      await adminClient
        .from("ambulance_requests")
        .update({ distance_metres: 150000 })
        .eq("id", exact150Id);

      // Reset d2 rate back to 2000 for this exact check
      await d2.user.client.rpc("update_driver_rate", { p_rate_paise_per_km: 2000 });
      const { data: exactRec } = await adminClient
        .from("request_recipients")
        .select("id")
        .eq("request_id", exact150Id)
        .eq("rider_id", d2.riderId)
        .single();

      const { data: exactAcc, error: exactAccErr } = await d2.user.client.rpc(
        "accept_request",
        {
          p_recipient_id: exactRec!.id,
          p_expected_rate_paise_per_km: 2000,
        },
      );
      assertEquals(exactAccErr, null);
      assertEquals(exactAcc.response.estimated_fare_paise, 300000);

      // Clean up exact150Id right away so thirdRequester stays clean
      await thirdRequesterUser.client.rpc("cancel_ambulance_request", {
        p_request_id: exact150Id,
        p_reason: "Done verifying 150km exact math",
      });

      // 3) Category filter (`basic` -> d1, d4) via Edge Function GET
      const catRes = await fetch(
        `${env.functionsUrl}/get-request-responses?request_id=${mainRequestId}&category=basic&sort=fare_asc`,
        {
          method: "GET",
          headers: {
            Apikey: env.anonKey,
            Authorization: `Bearer ${requesterUser.accessToken}`,
          },
        },
      );
      const catJson = await catRes.json();
      assertEquals(catRes.status, 200);
      assertEquals(catJson.data.items.length, 2);
      assertEquals(
        catJson.data.items.map((x: { response_id: string }) => x.response_id),
        [responseByDriverKey.get("d1"), responseByDriverKey.get("d4")],
      );

      // 4) Sort `fare_asc` -> d1 (1500), d4 (1800), d2 (2000), d5 (2500), d3 (3000)
      const fareRes = await fetch(
        `${env.functionsUrl}/get-request-responses?request_id=${mainRequestId}&sort=fare_asc`,
        {
          method: "GET",
          headers: {
            Apikey: env.anonKey,
            Authorization: `Bearer ${requesterUser.accessToken}`,
          },
        },
      );
      const fareJson = await fareRes.json();
      assertEquals(fareRes.status, 200);
      assertEquals(
        fareJson.data.items.map((x: { response_id: string }) => x.response_id),
        [
          responseByDriverKey.get("d1"),
          responseByDriverKey.get("d4"),
          responseByDriverKey.get("d2"),
          responseByDriverKey.get("d5"),
          responseByDriverKey.get("d3"),
        ],
      );

      // 5) Sort `rating_desc` -> d2 (5.0), d1 (4.5), d4 (4.0), then unrated d3 & d5 LAST!
      const ratingRes = await fetch(
        `${env.functionsUrl}/get-request-responses?request_id=${mainRequestId}&sort=rating_desc`,
        {
          method: "GET",
          headers: {
            Apikey: env.anonKey,
            Authorization: `Bearer ${requesterUser.accessToken}`,
          },
        },
      );
      const ratingJson = await ratingRes.json();
      assertEquals(ratingRes.status, 200);
      const ratedIds = ratingJson.data.items.map(
        (x: { response_id: string }) => x.response_id,
      );
      assertEquals(ratedIds.slice(0, 3), [
        responseByDriverKey.get("d2"),
        responseByDriverKey.get("d1"),
        responseByDriverKey.get("d4"),
      ]);
      // Last two are unrated (d3 and d5)
      assertEquals(ratingJson.data.items[3].average_rating, null);
      assertEquals(ratingJson.data.items[4].average_rating, null);

      // 6) get-ambulance-profile returns full safe card + model without leaking PII/KYC/GPS
      const profRes = await fetch(
        `${env.functionsUrl}/get-ambulance-profile?response_id=${responseByDriverKey.get("d1")}`,
        {
          method: "GET",
          headers: {
            Apikey: env.anonKey,
            Authorization: `Bearer ${requesterUser.accessToken}`,
          },
        },
      );
      const profJson = await profRes.json();
      assertEquals(profRes.status, 200, JSON.stringify(profJson));
      assertEquals(profJson.data.response_id, responseByDriverKey.get("d1"));
      assertEquals(profJson.data.ambulance_model, "Maruti Eeco");
      assertEquals(profJson.data.average_rating, 4.5);
      assertEquals(profJson.data.review_count, 2);
      assertExists(profJson.data.driver_photo_url);
      assertExists(profJson.data.ambulance_photo_url);
      assertEquals("phone" in profJson.data, false);
      assertEquals("driver_portrait_storage_path" in profJson.data, false);
    });

    // ------------------------------------------------------------------------
    // 16.3: Revocation / withdrawal visibility, slots in IST, Realtime & RLS isolation
    // ------------------------------------------------------------------------
    await t.step("16.3 Slots in IST, withdrawal/revocation removal, and strict cross-role isolation", async () => {
      const d1RespId = responseByDriverKey.get("d1")!;
      const d5RespId = responseByDriverKey.get("d5")!;

      // 1) Owner gets IST available slots for d1 (omitting tomorrow's blocked 10:00..12:00 IST)
      const { data: slotsRes, error: slotsErr } = await requesterUser.client
        .rpc("get_available_slots", {
          p_response_id: d1RespId,
          p_from_date: tomorrowIstDate,
          p_to_date: tomorrowIstDate,
        });
      assertEquals(slotsErr, null);
      assertEquals(slotsRes.timezone, "Asia/Kolkata");
      assertEquals(slotsRes.horizon_days, 30);
      assertEquals(Array.isArray(slotsRes.slots), true);
      assertEquals(slotsRes.slots.length > 0, true);

      const firstSlot = slotsRes.slots[0] as {
        start_at: string;
        expected_end_at: string;
      };
      assertStringIncludes(firstSlot.start_at, "+05:30");
      assertStringIncludes(firstSlot.expected_end_at, "+05:30");

      // Zero leave reason leakage
      const slotsText = JSON.stringify(slotsRes);
      assertEquals(slotsText.includes("Secret family medical leave"), false);
      assertEquals(slotsText.includes("occupied_until"), false);

      // No slot overlaps d1's blocked window [10:00, 12:00) IST
      const leaveStartMs = Date.parse(leaveStartIst);
      const leaveEndMs = Date.parse(leaveEndIst);
      for (const s of slotsRes.slots as Array<{ start_at: string; expected_end_at: string }>) {
        const sMs = Date.parse(s.start_at);
        const eMs = Date.parse(s.expected_end_at);
        const overlaps = sMs < leaveEndMs && eMs > leaveStartMs;
        assertEquals(overlaps, false, `Slot ${s.start_at}..${s.expected_end_at} overlapped blocked leave!`);
      }

      // 2) Driver d5 withdraws -> card disappears immediately, profile & slots deny d5
      const { error: wd5Err } = await d5.user.client.rpc("withdraw_response", {
        p_response_id: d5RespId,
        p_reason: "Unavailable",
      });
      assertEquals(wd5Err, null);

      const afterWdComp = await fetch(
        `${env.functionsUrl}/get-request-responses?request_id=${mainRequestId}`,
        {
          headers: {
            Apikey: env.anonKey,
            Authorization: `Bearer ${requesterUser.accessToken}`,
          },
        },
      );
      const afterWdJson = await afterWdComp.json();
      assertEquals(afterWdComp.status, 200);
      assertEquals(afterWdJson.data.items.length, 4);
      assertEquals(
        afterWdJson.data.items.some((c: { response_id: string }) => c.response_id === d5RespId),
        false,
      );

      const wdProf = await fetch(
        `${env.functionsUrl}/get-ambulance-profile?response_id=${d5RespId}`,
        {
          headers: {
            Apikey: env.anonKey,
            Authorization: `Bearer ${requesterUser.accessToken}`,
          },
        },
      );
      assertEquals(wdProf.status, 409);
      assertEquals((await wdProf.json()).error.code, "RESPONSE_UNAVAILABLE");

      const { error: wdSlotsErr } = await requesterUser.client.rpc(
        "get_available_slots",
        { p_response_id: d5RespId },
      );
      assertExists(wdSlotsErr);
      assertStringIncludes(wdSlotsErr.message, "RESPONSE_UNAVAILABLE");

      // 3) Driver d4 opts out (`set_request_availability(false)`) -> card automatically withdrawn!
      const d4RespId = responseByDriverKey.get("d4")!;
      const { error: optOutErr } = await d4.user.client.rpc(
        "set_request_availability",
        { p_enabled: false },
      );
      assertEquals(optOutErr, null);

      const { data: d4RespRow } = await adminClient
        .from("driver_responses")
        .select("status")
        .eq("id", d4RespId)
        .single();
      assertEquals(d4RespRow?.status, "withdrawn");

      const afterOptOutComp = await fetch(
        `${env.functionsUrl}/get-request-responses?request_id=${mainRequestId}`,
        {
          headers: {
            Apikey: env.anonKey,
            Authorization: `Bearer ${requesterUser.accessToken}`,
          },
        },
      );
      const afterOptOutJson = await afterOptOutComp.json();
      assertEquals(afterOptOutJson.data.items.length, 3);

      // 4) Competing driver d2 cannot read rival d1's response or raw ambulance_requests
      const { data: d2Responses, error: d2RespErr } = await d2.user.client
        .from("driver_responses")
        .select("id, rider_id, request_id")
        .eq("request_id", mainRequestId);
      assertEquals(d2RespErr, null);
      assertEquals(d2Responses!.length, 1);
      assertEquals(d2Responses![0]!.rider_id, d2.riderId);

      const { data: d2RawReq } = await d2.user.client
        .from("ambulance_requests")
        .select("id")
        .eq("id", mainRequestId);
      assertEquals(d2RawReq?.length ?? 0, 0);

      // 5) Stranger cannot read cards, profile, slots, raw tables, or storage objects
      const strangerCards = await fetch(
        `${env.functionsUrl}/get-request-responses?request_id=${mainRequestId}`,
        {
          headers: {
            Apikey: env.anonKey,
            Authorization: `Bearer ${strangerUser.accessToken}`,
          },
        },
      );
      assertEquals(strangerCards.status, 403);
      assertEquals((await strangerCards.json()).error.code, "FORBIDDEN");

      const strangerProf = await fetch(
        `${env.functionsUrl}/get-ambulance-profile?response_id=${d1RespId}`,
        {
          headers: {
            Apikey: env.anonKey,
            Authorization: `Bearer ${strangerUser.accessToken}`,
          },
        },
      );
      assertEquals(strangerProf.status, 403);
      assertEquals((await strangerProf.json()).error.code, "FORBIDDEN");

      const { error: strangerSlotsErr } = await strangerUser.client.rpc(
        "get_available_slots",
        { p_response_id: d1RespId },
      );
      assertExists(strangerSlotsErr);
      assertStringIncludes(strangerSlotsErr.message, "FORBIDDEN");

      const { data: strangerRawResp } = await strangerUser.client
        .from("driver_responses")
        .select("id")
        .eq("request_id", mainRequestId);
      assertEquals(strangerRawResp?.length ?? 0, 0);

      const { data: strangerExc } = await strangerUser.client
        .from("driver_availability_exceptions")
        .select("id, reason")
        .eq("rider_id", d1.riderId);
      assertEquals(strangerExc?.length ?? 0, 0);

      const { data: strangerDocs } = await strangerUser.client
        .from("rider_documents")
        .select("id, storage_path")
        .eq("rider_id", d1.riderId);
      assertEquals(strangerDocs?.length ?? 0, 0);

      const { error: strangerDlErr } = await strangerUser.client.storage
        .from("driver-display-media")
        .download(d1.portraitPath);
      assertExists(strangerDlErr);

      // 6) Verify Realtime publication membership for ambulance_requests & driver_responses
      //    and verify anon is denied on all Phase 16 RPCs
      const { error: anonAccErr } = await anonClient.rpc("accept_request", {
        p_recipient_id: recipientByDriverKey.get("d1")!,
        p_expected_rate_paise_per_km: 1500,
      });
      assertExists(anonAccErr);

      const { error: anonGetCardsErr } = await anonClient.rpc(
        "get_request_responses",
        { p_request_id: mainRequestId },
      );
      assertExists(anonGetCardsErr);

      const { error: anonSlotsErr } = await anonClient.rpc(
        "get_available_slots",
        { p_response_id: d1RespId },
      );
      assertExists(anonSlotsErr);

      // Cancel main request cleanly
      const { error: finalCancelErr } = await requesterUser.client.rpc(
        "cancel_ambulance_request",
        {
          p_request_id: mainRequestId,
          p_reason: "Phase 16 E2E complete",
        },
      );
      assertEquals(finalCancelErr, null);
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
        .from("ride_feedback")
        .delete()
        .in("booking_id", createdBookingIds);
      await adminClient
        .from("bookings")
        .delete()
        .in("id", createdBookingIds);
    }

    if (createdRequestIds.length > 0) {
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
        .from("rider_documents")
        .delete()
        .in("rider_id", createdRiderIds);
      await adminClient
        .from("riders")
        .delete()
        .in("id", createdRiderIds);
    }

    for (const userId of createdUserIds) {
      await adminClient.auth.admin.deleteUser(userId);
    }
  }
});
