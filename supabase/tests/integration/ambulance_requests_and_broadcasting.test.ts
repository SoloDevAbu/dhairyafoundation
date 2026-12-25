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

interface OnboardedDriver {
  user: UserSession;
  riderId: string;
  ambulanceId: string;
}

async function onboardV2Driver(
  adminClient: SupabaseClient,
  driver: UserSession,
  adminUser: UserSession,
  opts: {
    cityId: string;
    facilityId: string;
    regNumber: string;
    suffix: string;
    ratePaisePerKm: number;
    approve?: boolean;
    enableRequests?: boolean;
    addWeeklySchedule?: boolean;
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
    const { data: doc, error: docErr } = await driver.client.rpc(
      "register_rider_document",
      {
        p_document_type: docType,
        p_storage_path: `${driver.id}/${docType}/${opts.suffix}-${docType}.pdf`,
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
      p_model: "Force Traveller",
      p_category: "medium",
      p_facility_ids: [opts.facilityId],
    },
  );
  if (ambErr || !ambRes?.ambulance?.id) {
    throw new Error(`Failed to register ambulance: ${ambErr?.message}`);
  }
  const ambulanceId = ambRes.ambulance.id as string;

  const { data: portraitRes, error: pErr } = await driver.client.rpc(
    "register_driver_portrait_upload",
    {
      p_storage_path: `${driver.id}/driver-portrait/${opts.suffix}-p.png`,
      p_mime_type: "image/png",
      p_file_size_bytes: 2048,
    },
  );
  if (pErr || !portraitRes?.id) {
    throw new Error(`Failed to register portrait: ${pErr?.message}`);
  }

  const { data: ambPhotoRes, error: apErr } = await driver.client.rpc(
    "register_ambulance_photo_upload",
    {
      p_ambulance_id: ambulanceId,
      p_storage_path:
        `${driver.id}/ambulance-photo/${ambulanceId}/${opts.suffix}-a.jpg`,
      p_mime_type: "image/jpeg",
      p_file_size_bytes: 2048,
    },
  );
  if (apErr || !ambPhotoRes?.id) {
    throw new Error(`Failed to register ambulance photo: ${apErr?.message}`);
  }

  const { data: appRes, error: appErr } = await driver.client.rpc(
    "submit_driver_application",
    {
      p_profile: {
        full_name: `Driver ${opts.suffix}`,
        phone: randomIndianPhone(),
        driving_license_number: `DL-${opts.suffix}`,
        experience_years: 4,
      },
      p_city_id: opts.cityId,
      p_ambulance_id: ambulanceId,
      p_document_ids: docIds,
      p_portrait_asset_id: portraitRes.id,
      p_ambulance_photo_id: ambPhotoRes.id,
      p_rate_paise_per_km: opts.ratePaisePerKm,
    },
  );
  if (appErr || !appRes?.application?.id) {
    throw new Error(`Failed to submit application: ${appErr?.message}`);
  }

  if (opts.approve !== false) {
    const { error: revErr } = await adminUser.client.rpc(
      "admin_review_driver",
      {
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
          facilities: { [opts.facilityId]: { status: "verified" } },
          service_city: { status: "approved" },
        },
      },
    );
    if (revErr) {
      throw new Error(`Failed to approve driver: ${revErr.message}`);
    }
  }

  if (opts.addWeeklySchedule !== false) {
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
  }

  if (opts.enableRequests !== false && opts.approve !== false) {
    const { error: availErr } = await driver.client.rpc(
      "set_request_availability",
      { p_enabled: true },
    );
    if (availErr) {
      throw new Error(`Failed to enable requests: ${availErr.message}`);
    }
  }

  // Verify no rider_locations row is needed for V2 eligibility
  const { error: cleanLocErr } = await adminClient
    .from("rider_locations")
    .delete()
    .eq("rider_id", riderId);
  if (cleanLocErr) {
    throw new Error(`Failed to clear rider location: ${cleanLocErr.message}`);
  }

  return { user: driver, riderId, ambulanceId };
}

Deno.test("Phase 15 E2E: Ambulance Requests, Pickup-City Broadcast, Durable Notifications & Idle Request Closure", async (t) => {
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
    address: "Secret Flat 99, Shivajinagar, Pune 411005",
  };
  const MUMBAI_DEST = {
    lat: 19.076,
    lng: 72.8777,
    address: "Secret Ward 4, KEM Hospital, Parel, Mumbai 400012",
  };
  const SILCHAR_PICKUP = {
    lat: 24.8333,
    lng: 92.7789,
    address: "Silchar Medical College, Silchar",
  };
  const SILCHAR_DEST = {
    lat: 24.8683,
    lng: 92.7889,
    address: "Tarapur, Silchar",
  };

  try {
    const { data: citiesData, error: citiesErr } = await adminClient
      .from("service_cities")
      .select("id, code")
      .in("code", ["pune", "mumbai", "silchar"]);
    assertEquals(citiesErr, null);
    const puneCityId = citiesData!.find((c) => c.code === "pune")!.id as string;
    const mumbaiCityId = citiesData!.find((c) => c.code === "mumbai")!
      .id as string;

    const { data: facilityData, error: facErr } = await adminClient
      .from("ambulance_facilities")
      .select("id")
      .eq("code", "oxygen")
      .single();
    assertEquals(facErr, null);
    const facilityId = facilityData!.id as string;

    const adminUser = await createUserSession(env, adminClient, {
      email: `p15-admin-${runSuffix}@example.test`,
      fullName: "Phase15 Admin",
      role: "admin",
    });
    createdUserIds.push(adminUser.id);

    const requesterUser = await createUserSession(env, adminClient, {
      email: `p15-req-${runSuffix}@example.test`,
      fullName: "Phase15 Requester",
    });
    createdUserIds.push(requesterUser.id);

    const otherRequesterUser = await createUserSession(env, adminClient, {
      email: `p15-other-${runSuffix}@example.test`,
      fullName: "Phase15 Other Requester",
    });
    createdUserIds.push(otherRequesterUser.id);

    // Onboard requester as an eligible Pune driver too, to prove self-exclusion
    const selfDriver = await onboardV2Driver(
      adminClient,
      requesterUser,
      adminUser,
      {
        cityId: puneCityId,
        facilityId,
        regNumber: `MH12S${runSuffix.slice(0, 5)}`,
        suffix: `SELF${runSuffix}`,
        ratePaisePerKm: 1800,
      },
    );
    createdRiderIds.push(selfDriver.riderId);

    // Create 10 eligible Pune drivers
    const puneDrivers: OnboardedDriver[] = [];
    for (let i = 0; i < 10; i++) {
      const driverSession = await createUserSession(env, adminClient, {
        email: `p15-pune-${i}-${runSuffix}@example.test`,
        fullName: `Pune Driver ${i}`,
      });
      createdUserIds.push(driverSession.id);

      const onboarded = await onboardV2Driver(
        adminClient,
        driverSession,
        adminUser,
        {
          cityId: puneCityId,
          facilityId,
          regNumber: `MH12P${i}${runSuffix.slice(0, 4)}`,
          suffix: `P${i}${runSuffix}`,
          ratePaisePerKm: 1500 + i * 100,
        },
      );
      createdRiderIds.push(onboarded.riderId);
      puneDrivers.push(onboarded);
    }

    // Driver 0: explicitly NO device token and NO live GPS
    // Driver 1: stale GPS (2 days old) + a device token
    await adminClient.from("rider_locations").upsert({
      rider_id: puneDrivers[1]!.riderId,
      latitude: 18.52,
      longitude: 73.85,
      location: "SRID=4326;POINT(73.85 18.52)",
      updated_at: new Date(Date.now() - 48 * 3600 * 1000).toISOString(),
    });
    const driver1TestToken = `p15-test-token-d1-${runSuffix}-123456`;
    await puneDrivers[1]!.user.client.rpc("register_device_token", {
      p_fcm_token: driver1TestToken,
      p_platform: "android",
      p_device_id: `dev-d1-${runSuffix}`,
    });

    // Control 1: Mumbai-only driver (different city)
    const mumbaiUser = await createUserSession(env, adminClient, {
      email: `p15-mum-${runSuffix}@example.test`,
      fullName: "Mumbai Driver",
    });
    createdUserIds.push(mumbaiUser.id);
    const mumbaiDriver = await onboardV2Driver(
      adminClient,
      mumbaiUser,
      adminUser,
      {
        cityId: mumbaiCityId,
        facilityId,
        regNumber: `MH01M${runSuffix.slice(0, 5)}`,
        suffix: `MUM${runSuffix}`,
        ratePaisePerKm: 2000,
      },
    );
    createdRiderIds.push(mumbaiDriver.riderId);

    // Control 2: Opted-out Pune driver (requests_enabled = false)
    const optedOutUser = await createUserSession(env, adminClient, {
      email: `p15-optout-${runSuffix}@example.test`,
      fullName: "Opted Out Pune Driver",
    });
    createdUserIds.push(optedOutUser.id);
    const optedOutDriver = await onboardV2Driver(
      adminClient,
      optedOutUser,
      adminUser,
      {
        cityId: puneCityId,
        facilityId,
        regNumber: `MH12O${runSuffix.slice(0, 5)}`,
        suffix: `OPT${runSuffix}`,
        ratePaisePerKm: 1900,
        enableRequests: false,
      },
    );
    createdRiderIds.push(optedOutDriver.riderId);

    // Control 3: Unverified Pune driver
    const unverifiedUser = await createUserSession(env, adminClient, {
      email: `p15-unv-${runSuffix}@example.test`,
      fullName: "Unverified Pune Driver",
    });
    createdUserIds.push(unverifiedUser.id);
    const unverifiedDriver = await onboardV2Driver(
      adminClient,
      unverifiedUser,
      adminUser,
      {
        cityId: puneCityId,
        facilityId,
        regNumber: `MH12U${runSuffix.slice(0, 5)}`,
        suffix: `UNV${runSuffix}`,
        ratePaisePerKm: 1900,
        approve: false,
      },
    );
    createdRiderIds.push(unverifiedDriver.riderId);

    // Control 4: Dues-blocked Pune driver
    const blockedUser = await createUserSession(env, adminClient, {
      email: `p15-blk-${runSuffix}@example.test`,
      fullName: "Dues Blocked Pune Driver",
    });
    createdUserIds.push(blockedUser.id);
    const blockedDriver = await onboardV2Driver(
      adminClient,
      blockedUser,
      adminUser,
      {
        cityId: puneCityId,
        facilityId,
        regNumber: `MH12B${runSuffix.slice(0, 5)}`,
        suffix: `BLK${runSuffix}`,
        ratePaisePerKm: 1900,
      },
    );
    createdRiderIds.push(blockedDriver.riderId);
    await adminClient
      .from("riders")
      .update({ is_dues_blocked: true, unpaid_cash_rides_count: 5 })
      .eq("id", blockedDriver.riderId);

    // Control 5: Unavailable Pune driver (all 35 days blocked via exception -> 0 feasible slots)
    const unavailableUser = await createUserSession(env, adminClient, {
      email: `p15-unavail-${runSuffix}@example.test`,
      fullName: "Unavailable Pune Driver",
    });
    createdUserIds.push(unavailableUser.id);
    const unavailableDriver = await onboardV2Driver(
      adminClient,
      unavailableUser,
      adminUser,
      {
        cityId: puneCityId,
        facilityId,
        regNumber: `MH12N${runSuffix.slice(0, 5)}`,
        suffix: `NAV${runSuffix}`,
        ratePaisePerKm: 1900,
      },
    );
    createdRiderIds.push(unavailableDriver.riderId);
    await unavailableUser.client.rpc("block_driver_availability", {
      p_start_at: new Date(Date.now() - 3600 * 1000).toISOString(),
      p_end_at: new Date(Date.now() + 40 * 24 * 3600 * 1000).toISOString(),
      p_revision: 2,
      p_reason: "Out of station for 40 days",
    });

    // Control 6: Suspended Pune driver
    const suspendedUser = await createUserSession(env, adminClient, {
      email: `p15-susp-${runSuffix}@example.test`,
      fullName: "Suspended Pune Driver",
    });
    createdUserIds.push(suspendedUser.id);
    const suspendedDriver = await onboardV2Driver(
      adminClient,
      suspendedUser,
      adminUser,
      {
        cityId: puneCityId,
        facilityId,
        regNumber: `MH12X${runSuffix.slice(0, 5)}`,
        suffix: `SUS${runSuffix}`,
        ratePaisePerKm: 1900,
      },
    );
    createdRiderIds.push(suspendedDriver.riderId);
    await adminUser.client.rpc("admin_set_rider_status", {
      p_rider_id: suspendedDriver.riderId,
      p_approval_status: "suspended",
      p_reason: "Compliance audit hold",
    });

    let firstRequestId = "";
    let firstDistanceMetres = 0;

    await t.step("15.1 Intake gates, pin/distance validation, idempotency replay & single-open-request enforcement", async () => {
      // Ensure baseline is legacy and V2 intake rejects with 409 CLIENT_UPGRADE_REQUIRED
      const legacyIdem = crypto.randomUUID();
      const legacyEdgeRes = await fetch(
        `${env.functionsUrl}/create-ambulance-request`,
        {
          method: "POST",
          headers: {
            Apikey: env.anonKey,
            Authorization: `Bearer ${requesterUser.accessToken}`,
            "Content-Type": "application/json",
            "Idempotency-Key": legacyIdem,
          },
          body: JSON.stringify({
            pickup: PUNE_PICKUP,
            destination: MUMBAI_DEST,
          }),
        },
      );
      const legacyEdgeJson = await legacyEdgeRes.json();
      assertEquals(legacyEdgeRes.status, 409);
      assertEquals(legacyEdgeJson.error.code, "CLIENT_UPGRADE_REQUIRED");

      const { error: directLegacyErr } = await requesterUser.client.rpc(
        "create_ambulance_request",
        {
          p_pickup_lat: PUNE_PICKUP.lat,
          p_pickup_lng: PUNE_PICKUP.lng,
          p_pickup_address: PUNE_PICKUP.address,
          p_destination_lat: MUMBAI_DEST.lat,
          p_destination_lng: MUMBAI_DEST.lng,
          p_destination_address: MUMBAI_DEST.address,
        },
      );
      assertExists(directLegacyErr);
      assertStringIncludes(directLegacyErr.message, "CLIENT_UPGRADE_REQUIRED");

      // Paused mode rejects with 409 INTAKE_PAUSED
      await adminUser.client.rpc("admin_update_service_settings", {
        p_payload: { intake_mode: "paused" },
      });
      const pausedEdgeRes = await fetch(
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
      assertEquals(pausedEdgeRes.status, 409);
      assertEquals((await pausedEdgeRes.json()).error.code, "INTAKE_PAUSED");

      // Switch to V2 mode
      const { error: v2ModeErr } = await adminUser.client.rpc(
        "admin_update_service_settings",
        { p_payload: { intake_mode: "v2" } },
      );
      assertEquals(v2ModeErr, null);

      // Invalid pickup outside all active cities -> 400 UNSUPPORTED_PICKUP, 0 invitations
      const unsupportedRes = await fetch(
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
            pickup: {
              lat: 28.6139,
              lng: 77.209,
              address: "Connaught Place, New Delhi",
            },
            destination: MUMBAI_DEST,
          }),
        },
      );
      const unsupportedJson = await unsupportedRes.json();
      assertEquals(unsupportedRes.status, 400);
      assertEquals(unsupportedJson.error.code, "UNSUPPORTED_PICKUP");

      // Zero distance (same coordinates) -> 400 VALIDATION_ERROR
      const zeroDistRes = await fetch(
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
            destination: {
              lat: PUNE_PICKUP.lat,
              lng: PUNE_PICKUP.lng,
              address: "Exact Same Spot, Pune",
            },
          }),
        },
      );
      assertEquals(zeroDistRes.status, 400);
      assertEquals((await zeroDistRes.json()).error.code, "VALIDATION_ERROR");

      // Verify no requests created yet for requesterUser
      const { data: preReqs } = await adminClient
        .from("ambulance_requests")
        .select("id")
        .eq("user_id", requesterUser.id);
      assertEquals(preReqs?.length ?? 0, 0);

      // Valid Pune -> Mumbai request via Edge Function
      const reqIdemKey1 = crypto.randomUUID();
      const createRes = await fetch(
        `${env.functionsUrl}/create-ambulance-request`,
        {
          method: "POST",
          headers: {
            Apikey: env.anonKey,
            Authorization: `Bearer ${requesterUser.accessToken}`,
            "Content-Type": "application/json",
            "Idempotency-Key": reqIdemKey1,
          },
          body: JSON.stringify({
            pickup: PUNE_PICKUP,
            destination: MUMBAI_DEST,
          }),
        },
      );
      const createJson = await createRes.json();
      assertEquals(createRes.status, 201, JSON.stringify(createJson));
      assertEquals(createJson.ok, true);
      firstRequestId = createJson.data.request.id as string;
      firstDistanceMetres = createJson.data.request.distance_metres as number;
      createdRequestIds.push(firstRequestId);

      assertEquals(createJson.data.request.status, "collecting");
      assertEquals(createJson.data.request.city_id, puneCityId);
      assertEquals(createJson.data.request.pickup_coarse_label, "Pune");
      assertEquals(createJson.data.request.destination_coarse_label, "Mumbai");
      assertEquals(firstDistanceMetres > 100_000, true);
      assertEquals(createJson.data.recipient_count, 10);
      assertEquals(createJson.data.notification_intent_ids.length, 10);
      assertExists(createJson.data.emergency_phone);

      // Duplicate submission with SAME Idempotency-Key returns same ID & recipient set
      const dupRes = await fetch(
        `${env.functionsUrl}/create-ambulance-request`,
        {
          method: "POST",
          headers: {
            Apikey: env.anonKey,
            Authorization: `Bearer ${requesterUser.accessToken}`,
            "Content-Type": "application/json",
            "Idempotency-Key": reqIdemKey1,
          },
          body: JSON.stringify({
            pickup: PUNE_PICKUP,
            destination: MUMBAI_DEST,
          }),
        },
      );
      const dupJson = await dupRes.json();
      assertEquals(dupRes.status, 201, JSON.stringify(dupJson));
      assertEquals(dupJson.data.request.id, firstRequestId);
      assertEquals(dupJson.data.recipient_count, 10);

      // Same Idempotency-Key with DIFFERENT payload -> 409 IDEMPOTENCY_CONFLICT
      const conflictRes = await fetch(
        `${env.functionsUrl}/create-ambulance-request`,
        {
          method: "POST",
          headers: {
            Apikey: env.anonKey,
            Authorization: `Bearer ${requesterUser.accessToken}`,
            "Content-Type": "application/json",
            "Idempotency-Key": reqIdemKey1,
          },
          body: JSON.stringify({
            pickup: PUNE_PICKUP,
            destination: {
              ...MUMBAI_DEST,
              address: "Different Destination, Mumbai",
            },
          }),
        },
      );
      assertEquals(conflictRes.status, 409);
      assertEquals(
        (await conflictRes.json()).error.code,
        "IDEMPOTENCY_CONFLICT",
      );

      // Another open request with NEW Idempotency-Key -> 409 REQUEST_ALREADY_OPEN
      const secondOpenRes = await fetch(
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
      assertEquals(secondOpenRes.status, 409);
      assertEquals(
        (await secondOpenRes.json()).error.code,
        "REQUEST_ALREADY_OPEN",
      );
    });

    await t.step("15.2 Broadcast recipient snapshot, inbox privacy, RLS isolation & Edge delivery worker", async () => {
      // Verify exact recipient set: 10 Pune drivers only
      const { data: recRows, error: recErr } = await adminClient
        .from("request_recipients")
        .select("id, rider_id, ambulance_id, notification_id")
        .eq("request_id", firstRequestId);
      assertEquals(recErr, null);
      assertEquals(recRows?.length, 10);

      const invitedRiderIds = new Set(recRows!.map((r) => r.rider_id as string));
      for (const d of puneDrivers) {
        assertEquals(
          invitedRiderIds.has(d.riderId),
          true,
          `Expected Pune driver ${d.riderId} to be invited`,
        );
      }
      assertEquals(invitedRiderIds.has(selfDriver.riderId), false);
      assertEquals(invitedRiderIds.has(mumbaiDriver.riderId), false);
      assertEquals(invitedRiderIds.has(optedOutDriver.riderId), false);
      assertEquals(invitedRiderIds.has(unverifiedDriver.riderId), false);
      assertEquals(invitedRiderIds.has(blockedDriver.riderId), false);
      assertEquals(invitedRiderIds.has(unavailableDriver.riderId), false);
      assertEquals(invitedRiderIds.has(suspendedDriver.riderId), false);

      // Verify 10 pending driver_responses
      const { data: respRows } = await adminClient
        .from("driver_responses")
        .select("id, rider_id, status")
        .eq("request_id", firstRequestId);
      assertEquals(respRows?.length, 10);
      assertEquals(respRows!.every((r) => r.status === "pending"), true);

      // Verify Driver 0 (no GPS, no device token) receives an inbox entry with coarse labels only
      const { data: d0Inbox, error: d0Err } = await puneDrivers[0]!.user.client
        .rpc("list_incoming_requests", { p_status: "pending" });
      assertEquals(d0Err, null);
      assertEquals(d0Inbox.items.length, 1);

      const d0Item = d0Inbox.items[0];
      assertEquals(d0Item.request_id, firstRequestId);
      assertEquals(d0Item.pickup_coarse_label, "Pune");
      assertEquals(d0Item.destination_coarse_label, "Mumbai");
      assertEquals(d0Item.distance_metres, firstDistanceMetres);
      assertEquals(d0Item.rate_paise_per_km, 1500);
      assertEquals(
        d0Item.estimated_fare_paise,
        Math.round((firstDistanceMetres * 1500) / 1000),
      );
      assertEquals(d0Item.response_status, "pending");
      assertEquals(d0Item.request_status, "collecting");

      // Privacy check: zero exact address or requester PII in inbox payload
      const d0Serialized = JSON.stringify(d0Item);
      assertEquals(d0Serialized.includes("Secret Flat 99"), false);
      assertEquals(d0Serialized.includes("Secret Ward 4"), false);
      assertEquals(d0Serialized.includes(requesterUser.id), false);
      assertEquals("pickup_address" in d0Item, false);
      assertEquals("destination_address" in d0Item, false);
      assertEquals("pickup_lat" in d0Item, false);

      // Driver cannot directly read ambulance_requests (RLS denial)
      const { data: directReqRead } = await puneDrivers[0]!.user.client
        .from("ambulance_requests")
        .select("id, pickup_address")
        .eq("id", firstRequestId);
      assertEquals(directReqRead?.length ?? 0, 0);

      // Driver 0 cannot read Driver 1's recipient or response rows via RLS
      const { data: d0RecRead } = await puneDrivers[0]!.user.client
        .from("request_recipients")
        .select("rider_id")
        .eq("request_id", firstRequestId);
      assertEquals(d0RecRead?.length, 1);
      assertEquals(d0RecRead![0]!.rider_id, puneDrivers[0]!.riderId);

      // Driver 0's notification intent was marked skipped (no device token), inbox intact
      const { data: d0Notif } = await adminClient
        .from("notifications")
        .select("delivery_state, fcm_status")
        .eq("request_id", firstRequestId)
        .eq("user_id", puneDrivers[0]!.user.id)
        .single();
      assertEquals(d0Notif?.delivery_state, "skipped");
      assertEquals(d0Notif?.fcm_status, "skipped");

      // Mumbai driver sees 0 incoming requests
      const { data: mumInbox } = await mumbaiDriver.user.client.rpc(
        "list_incoming_requests",
      );
      assertEquals(mumInbox.items.length, 0);

      // deliver-booking-notifications Edge Function RBAC checks
      const noAuthDelRes = await fetch(
        `${env.functionsUrl}/deliver-booking-notifications`,
        {
          method: "POST",
          headers: {
            Apikey: env.anonKey,
            "Content-Type": "application/json",
          },
          body: "{}",
        },
      );
      await noAuthDelRes.body?.cancel();
      assertEquals(noAuthDelRes.status, 401);

      const userAuthDelRes = await fetch(
        `${env.functionsUrl}/deliver-booking-notifications`,
        {
          method: "POST",
          headers: {
            Apikey: env.anonKey,
            Authorization: `Bearer ${requesterUser.accessToken}`,
            "Content-Type": "application/json",
          },
          body: "{}",
        },
      );
      assertEquals(userAuthDelRes.status, 403);
      assertEquals((await userAuthDelRes.json()).error.code, "FORBIDDEN");

      const serviceDelRes = await fetch(
        `${env.functionsUrl}/deliver-booking-notifications`,
        {
          method: "POST",
          headers: {
            Apikey: env.anonKey,
            Authorization: `Bearer ${env.serviceRoleKey}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            batch_size: 20,
            request_id: firstRequestId,
          }),
        },
      );
      const serviceDelJson = await serviceDelRes.json();
      assertEquals(serviceDelRes.status, 200, JSON.stringify(serviceDelJson));
      assertEquals(serviceDelJson.ok, true);

      // Verify finalize_notification_intent_delivery retires invalid tokens & schedules retry
      const { data: d1NotifRow } = await adminClient
        .from("notifications")
        .select("id")
        .eq("request_id", firstRequestId)
        .eq("user_id", puneDrivers[1]!.user.id)
        .single();
      assertExists(d1NotifRow?.id);

      const { data: finRetryRes, error: finRetryErr } = await adminClient.rpc(
        "finalize_notification_intent_delivery",
        {
          p_notification_id: d1NotifRow!.id,
          p_delivery_state: "retry_scheduled",
          p_fcm_status: "failed",
          p_fcm_error: "UNREGISTERED; UNAVAILABLE",
          p_invalid_tokens: [driver1TestToken],
          p_device_results: [{ token_fingerprint: "abc", outcome: "invalid_retired" }],
          p_retry_count: 1,
          p_next_retry_at: new Date(Date.now() + 30_000).toISOString(),
        },
      );
      assertEquals(finRetryErr, null);
      assertEquals(finRetryRes.deactivated_tokens_count, 1);

      const { data: tokAfter } = await adminClient
        .from("device_tokens")
        .select("is_active")
        .eq("fcm_token", driver1TestToken)
        .single();
      assertEquals(tokAfter?.is_active, false);

      // Verify booking_events recorded created -> broadcasting -> collecting
      const { data: reqEvents } = await adminClient
        .from("booking_events")
        .select("event_type, request_from_status, request_to_status")
        .eq("request_id", firstRequestId)
        .order("created_at", { ascending: true });
      assertEquals(reqEvents?.length, 2);
      assertEquals(reqEvents![0]!.event_type, "request_created");
      assertEquals(reqEvents![0]!.request_to_status, "created");
      assertEquals(reqEvents![1]!.event_type, "request_broadcasted");
      assertEquals(reqEvents![1]!.request_from_status, "broadcasting");
      assertEquals(reqEvents![1]!.request_to_status, "collecting");
    });

    await t.step("15.3 Zero-recipient closure, get_my_requests, cancel, synchronous deadline & expiry job", async () => {
      // 1. Zero recipients in Silchar closes immediately as no_drivers_available
      const zeroRecRes = await fetch(
        `${env.functionsUrl}/create-ambulance-request`,
        {
          method: "POST",
          headers: {
            Apikey: env.anonKey,
            Authorization: `Bearer ${otherRequesterUser.accessToken}`,
            "Content-Type": "application/json",
            "Idempotency-Key": crypto.randomUUID(),
          },
          body: JSON.stringify({
            pickup: SILCHAR_PICKUP,
            destination: SILCHAR_DEST,
          }),
        },
      );
      const zeroRecJson = await zeroRecRes.json();
      assertEquals(zeroRecRes.status, 201, JSON.stringify(zeroRecJson));
      const silcharReqId = zeroRecJson.data.request.id as string;
      createdRequestIds.push(silcharReqId);
      assertEquals(zeroRecJson.data.request.status, "no_drivers_available");
      assertEquals(zeroRecJson.data.recipient_count, 0);
      assertEquals(zeroRecJson.data.notification_intent_ids, []);

      // Subsequent request by same user succeeds immediately because terminal
      const zeroRec2Res = await fetch(
        `${env.functionsUrl}/create-ambulance-request`,
        {
          method: "POST",
          headers: {
            Apikey: env.anonKey,
            Authorization: `Bearer ${otherRequesterUser.accessToken}`,
            "Content-Type": "application/json",
            "Idempotency-Key": crypto.randomUUID(),
          },
          body: JSON.stringify({
            pickup: SILCHAR_PICKUP,
            destination: SILCHAR_DEST,
          }),
        },
      );
      const zeroRec2Json = await zeroRec2Res.json();
      assertEquals(zeroRec2Res.status, 201);
      createdRequestIds.push(zeroRec2Json.data.request.id as string);

      // 2. get_my_requests returns owner requests with counts; hides other users' requests
      const { data: myReqs, error: myReqsErr } = await requesterUser.client.rpc(
        "get_my_requests",
        { p_status: "collecting" },
      );
      assertEquals(myReqsErr, null);
      assertEquals(myReqs.items.length, 1);
      assertEquals(myReqs.items[0].id, firstRequestId);
      assertEquals(myReqs.items[0].recipient_count, 10);
      assertEquals(myReqs.items[0].accepted_count, 0);

      // Non-owner cannot cancel requesterUser's request
      const { error: nonOwnerCancelErr } = await otherRequesterUser.client.rpc(
        "cancel_ambulance_request",
        { p_request_id: firstRequestId, p_reason: "Unauthorized attempt" },
      );
      assertExists(nonOwnerCancelErr);
      assertStringIncludes(nonOwnerCancelErr.message, "FORBIDDEN");

      // Owner cancels open request -> cancelled + responses expired + notifications superseded
      const cancelIdem = crypto.randomUUID();
      const { data: cancelRes, error: cancelErr } = await requesterUser.client
        .rpc("cancel_ambulance_request", {
          p_request_id: firstRequestId,
          p_reason: "Arranged private transport",
          p_idempotency_key: cancelIdem,
        });
      assertEquals(cancelErr, null);
      assertEquals(cancelRes.cancelled, true);
      assertEquals(cancelRes.expired, false);
      assertEquals(cancelRes.invalidated_responses_count, 10);
      assertEquals(cancelRes.request.status, "cancelled");

      // Idempotent cancel replay returns same payload
      const { data: cancelReplay, error: cancelReplayErr } = await requesterUser
        .client.rpc("cancel_ambulance_request", {
          p_request_id: firstRequestId,
          p_reason: "Arranged private transport",
          p_idempotency_key: cancelIdem,
        });
      assertEquals(cancelReplayErr, null);
      assertEquals(cancelReplay.cancelled, true);

      // Late expiry batch cannot reopen cancelled request
      const { data: afterCancelExpire } = await adminClient.rpc(
        "expire_ambulance_requests",
        { p_batch_size: 100 },
      );
      assertEquals(afterCancelExpire.expired_requests_count, 0);

      const { data: cancelledCheck } = await adminClient
        .from("ambulance_requests")
        .select("status")
        .eq("id", firstRequestId)
        .single();
      assertEquals(cancelledCheck?.status, "cancelled");

      // 3. Retry after closure creates a NEW request ID (req2)
      const { data: req2Res, error: req2Err } = await requesterUser.client.rpc(
        "create_ambulance_request",
        {
          p_pickup_lat: PUNE_PICKUP.lat,
          p_pickup_lng: PUNE_PICKUP.lng,
          p_pickup_address: PUNE_PICKUP.address,
          p_destination_lat: MUMBAI_DEST.lat,
          p_destination_lng: MUMBAI_DEST.lng,
          p_destination_address: MUMBAI_DEST.address,
          p_idempotency_key: crypto.randomUUID(),
        },
      );
      assertEquals(req2Err, null);
      const req2Id = req2Res.request.id as string;
      createdRequestIds.push(req2Id);
      assertNotEquals(req2Id, firstRequestId);
      assertEquals(req2Res.request.status, "collecting");

      // Simulate one driver having accepted req2 before deadline, then past deadline:
      await adminClient
        .from("driver_responses")
        .update({
          status: "accepted",
          responded_at: new Date().toISOString(),
          rate_paise_per_km: 1600,
          estimated_fare_paise: Math.round((firstDistanceMetres * 1600) / 1000),
        })
        .eq("request_id", req2Id)
        .eq("rider_id", puneDrivers[1]!.riderId);

      await adminClient
        .from("ambulance_requests")
        .update({
          expires_at: new Date(Date.now() - 60_000).toISOString(),
        })
        .eq("id", req2Id);

      // Synchronous deadline enforcement on cancel closes as 'expired' (not 'cancelled')
      const { data: syncCancelRes, error: syncCancelErr } = await requesterUser
        .client.rpc("cancel_ambulance_request", {
          p_request_id: req2Id,
          p_reason: "Too late",
        });
      assertEquals(syncCancelErr, null);
      assertEquals(syncCancelRes.cancelled, false);
      assertEquals(syncCancelRes.expired, true);
      assertEquals(syncCancelRes.request.status, "expired");
      assertEquals(syncCancelRes.invalidated_responses_count, 10);

      // Calling cancel again on expired request rejects with REQUEST_EXPIRED
      const { error: expiredCancelAgainErr } = await requesterUser.client.rpc(
        "cancel_ambulance_request",
        { p_request_id: req2Id },
      );
      assertExists(expiredCancelAgainErr);
      assertStringIncludes(expiredCancelAgainErr.message, "REQUEST_EXPIRED");

      // 4. Batch expiry via expire_ambulance_requests()
      const { data: req3Res, error: req3Err } = await requesterUser.client.rpc(
        "create_ambulance_request",
        {
          p_pickup_lat: PUNE_PICKUP.lat,
          p_pickup_lng: PUNE_PICKUP.lng,
          p_pickup_address: PUNE_PICKUP.address,
          p_destination_lat: MUMBAI_DEST.lat,
          p_destination_lng: MUMBAI_DEST.lng,
          p_destination_address: MUMBAI_DEST.address,
          p_idempotency_key: crypto.randomUUID(),
        },
      );
      assertEquals(req3Err, null);
      const req3Id = req3Res.request.id as string;
      createdRequestIds.push(req3Id);

      await adminClient
        .from("ambulance_requests")
        .update({
          expires_at: new Date(Date.now() - 60_000).toISOString(),
        })
        .eq("id", req3Id);

      // Pending notification for req3 becomes superseded when deliver worker checks obsolete intent
      const { data: expBatch1, error: expBatch1Err } = await adminClient.rpc(
        "expire_ambulance_requests",
        { p_batch_size: 100 },
      );
      assertEquals(expBatch1Err, null);
      assertEquals(expBatch1.expired_requests_count, 1);
      assertEquals(expBatch1.expired_responses_count, 10);
      assertEquals(expBatch1.request_ids.includes(req3Id), true);

      // Repeated cleanup is idempotent and safe
      const { data: expBatch2, error: expBatch2Err } = await adminClient.rpc(
        "expire_ambulance_requests",
        { p_batch_size: 100 },
      );
      assertEquals(expBatch2Err, null);
      assertEquals(expBatch2.expired_requests_count, 0);
      assertEquals(expBatch2.expired_responses_count, 0);

      // 5. Synchronous expiry inside create_ambulance_request allows retry even before cron runs
      const { data: req4Res, error: req4Err } = await requesterUser.client.rpc(
        "create_ambulance_request",
        {
          p_pickup_lat: PUNE_PICKUP.lat,
          p_pickup_lng: PUNE_PICKUP.lng,
          p_pickup_address: PUNE_PICKUP.address,
          p_destination_lat: MUMBAI_DEST.lat,
          p_destination_lng: MUMBAI_DEST.lng,
          p_destination_address: MUMBAI_DEST.address,
          p_idempotency_key: crypto.randomUUID(),
        },
      );
      assertEquals(req4Err, null);
      const req4Id = req4Res.request.id as string;
      createdRequestIds.push(req4Id);

      await adminClient
        .from("ambulance_requests")
        .update({
          expires_at: new Date(Date.now() - 60_000).toISOString(),
        })
        .eq("id", req4Id);

      const { data: req5Res, error: req5Err } = await requesterUser.client.rpc(
        "create_ambulance_request",
        {
          p_pickup_lat: PUNE_PICKUP.lat,
          p_pickup_lng: PUNE_PICKUP.lng,
          p_pickup_address: PUNE_PICKUP.address,
          p_destination_lat: MUMBAI_DEST.lat,
          p_destination_lng: MUMBAI_DEST.lng,
          p_destination_address: MUMBAI_DEST.address,
          p_idempotency_key: crypto.randomUUID(),
        },
      );
      assertEquals(req5Err, null);
      const req5Id = req5Res.request.id as string;
      createdRequestIds.push(req5Id);
      assertNotEquals(req5Id, req4Id);

      const { data: req4Check } = await adminClient
        .from("ambulance_requests")
        .select("status")
        .eq("id", req4Id)
        .single();
      assertEquals(req4Check?.status, "expired");

      // Cancel req5 so user has no open request, then verify rate limiting
      await requesterUser.client.rpc("cancel_ambulance_request", {
        p_request_id: req5Id,
        p_reason: "Testing rate limit",
      });

      // Lower request_rate_limit_max to 1 and verify with a fresh user in the window
      const rlUser = await createUserSession(env, adminClient, {
        email: `p15-rl-${runSuffix}@example.test`,
        fullName: "Phase15 RateLimit User",
      });
      createdUserIds.push(rlUser.id);

      await adminUser.client.rpc("admin_update_service_settings", {
        p_payload: { request_rate_limit_max: 1 },
      });

      const rlIdem = crypto.randomUUID();
      const rlRes1 = await fetch(
        `${env.functionsUrl}/create-ambulance-request`,
        {
          method: "POST",
          headers: {
            Apikey: env.anonKey,
            Authorization: `Bearer ${rlUser.accessToken}`,
            "Content-Type": "application/json",
            "Idempotency-Key": rlIdem,
          },
          body: JSON.stringify({
            pickup: SILCHAR_PICKUP,
            destination: SILCHAR_DEST,
          }),
        },
      );
      assertEquals(rlRes1.status, 201);
      const rlJson1 = await rlRes1.json();
      createdRequestIds.push(rlJson1.data.request.id as string);

      // Replay with same key still succeeds even though rate limit is exhausted!
      const rlReplay = await fetch(
        `${env.functionsUrl}/create-ambulance-request`,
        {
          method: "POST",
          headers: {
            Apikey: env.anonKey,
            Authorization: `Bearer ${rlUser.accessToken}`,
            "Content-Type": "application/json",
            "Idempotency-Key": rlIdem,
          },
          body: JSON.stringify({
            pickup: SILCHAR_PICKUP,
            destination: SILCHAR_DEST,
          }),
        },
      );
      assertEquals(rlReplay.status, 201);
      assertEquals((await rlReplay.json()).data.request.id, rlJson1.data.request.id);

      // New key exceeds rate limit -> 429 RATE_LIMITED
      const rlExceed = await fetch(
        `${env.functionsUrl}/create-ambulance-request`,
        {
          method: "POST",
          headers: {
            Apikey: env.anonKey,
            Authorization: `Bearer ${rlUser.accessToken}`,
            "Content-Type": "application/json",
            "Idempotency-Key": crypto.randomUUID(),
          },
          body: JSON.stringify({
            pickup: SILCHAR_PICKUP,
            destination: SILCHAR_DEST,
          }),
        },
      );
      assertEquals(rlExceed.status, 429);
      assertEquals((await rlExceed.json()).error.code, "RATE_LIMITED");

      // Verify 100% RLS security snapshot
      const { data: secSnap, error: secErr } = await adminClient.rpc(
        "backend_security_audit_snapshot",
      );
      assertEquals(secErr, null);
      assertEquals(secSnap.all_rls_enabled, true);
      assertEquals(secSnap.tables_without_rls, []);

      // Verify anon cannot call any V2 RPC
      const { error: anonReqErr } = await anonClient.rpc(
        "create_ambulance_request",
        {
          p_pickup_lat: PUNE_PICKUP.lat,
          p_pickup_lng: PUNE_PICKUP.lng,
          p_pickup_address: PUNE_PICKUP.address,
          p_destination_lat: MUMBAI_DEST.lat,
          p_destination_lng: MUMBAI_DEST.lng,
          p_destination_address: MUMBAI_DEST.address,
        },
      );
      assertExists(anonReqErr);

      const { error: anonExpErr } = await anonClient.rpc(
        "expire_ambulance_requests",
      );
      assertExists(anonExpErr);
    });
  } finally {
    // Always restore service_settings (including intake_mode = 'legacy')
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
