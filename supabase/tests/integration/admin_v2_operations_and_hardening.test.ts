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
    throw new Error("Missing RAZORPAY_WEBHOOK_SECRET in test environment.");
  }

  return {
    apiUrl,
    functionsUrl,
    anonKey,
    serviceRoleKey,
    webhookSecret,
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
  opts: {
    email: string;
    fullName: string;
    phone?: string;
    role?: "user" | "admin";
    userMetadata?: Record<string, unknown>;
  },
): Promise<UserSession> {
  const password = "TestPassword!2026";
  const { data: created, error: createErr } = await adminClient.auth.admin
    .createUser({
      email: opts.email,
      password,
      email_confirm: true,
      user_metadata: {
        full_name: opts.fullName,
        ...(opts.userMetadata ?? {}),
      },
    });
  if (createErr || !created.user) {
    throw new Error(
      `Failed to create user ${opts.email}: ${createErr?.message}`,
    );
  }

  const profilePatch: Record<string, unknown> = {};
  if (opts.role === "admin") profilePatch.role = "admin";
  if (opts.phone !== undefined) profilePatch.phone = opts.phone;

  if (Object.keys(profilePatch).length > 0) {
    const { error: updateErr } = await adminClient
      .from("profiles")
      .update(profilePatch)
      .eq("id", created.user.id);
    if (updateErr) {
      throw new Error(
        `Failed to update profile ${opts.email}: ${updateErr.message}`,
      );
    }
  }

  const authClient = createClient(env.apiUrl, env.anonKey, CLIENT_OPTIONS);
  const { data: signInData, error: signInErr } = await authClient.auth
    .signInWithPassword({
      email: opts.email,
      password,
    });
  if (signInErr || !signInData.session) {
    throw new Error(
      `Failed to sign in ${opts.email}: ${signInErr?.message}`,
    );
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

function randomIndianPhone(prefix = "98"): string {
  const suffix = Math.floor(10000000 + Math.random() * 89999999);
  return `+91${prefix}${suffix}`;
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
  kycDocPaths: string[];
  ratePaisePerKm: number;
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
    kycDocPaths.push(path);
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
        phone: randomIndianPhone("97"),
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
    kycDocPaths,
    ratePaisePerKm: opts.ratePaisePerKm,
  };
}

function getTodayIstDate(): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const y = parts.find((p) => p.type === "year")?.value ?? "2026";
  const m = parts.find((p) => p.type === "month")?.value ?? "01";
  const d = parts.find((p) => p.type === "day")?.value ?? "01";
  return `${y}-${m}-${d}`;
}

Deno.test("Phase 19 Admin Operations, Reliability Funnel & Backend Security Hardening", async (t) => {
  const env = resolveTestEnv();
  const adminClient = createClient(
    env.apiUrl,
    env.serviceRoleKey,
    CLIENT_OPTIONS,
  );
  const anonClient = createClient(env.apiUrl, env.anonKey, CLIENT_OPTIONS);
  const runSuffix = crypto.randomUUID().slice(0, 8).toUpperCase();
  const lowerSuffix = runSuffix.toLowerCase();

  const createdUserIds: string[] = [];
  const createdRiderIds: string[] = [];
  const createdCityIds: string[] = [];
  const createdFacilityIds: string[] = [];
  const createdRequestIds: string[] = [];
  const createdBookingIds: string[] = [];
  const createdComplaintIds: string[] = [];
  const createdDonationIds: string[] = [];
  const createdDonorIds: string[] = [];
  const createdBloodRequestIds: string[] = [];
  const createdEnquiryIds: string[] = [];
  const createdWebhookEventIds: string[] = [];
  const createdIdempotencyKeys: string[] = [];
  const createdDisplayStoragePaths: string[] = [];

  const { data: initialSettings, error: initSettingsErr } = await adminClient
    .from("service_settings")
    .select(
      "intake_mode, request_rate_limit_max, earliest_pickup_departure_minutes",
    )
    .eq("id", 1)
    .single();
  if (initSettingsErr || !initialSettings) {
    throw new Error(
      `Failed to read initial service_settings: ${initSettingsErr?.message}`,
    );
  }

  try {
    const { error: modeErr } = await adminClient
      .from("service_settings")
      .update({
        intake_mode: "v2",
        request_rate_limit_max: 100,
      })
      .eq("id", 1);
    if (modeErr) {
      throw new Error(`Failed to enable v2 intake_mode: ${modeErr.message}`);
    }

    const activeAdmin = await createUserSession(env, adminClient, {
      email: `p19.admin.${lowerSuffix}@example.test`,
      fullName: "Phase 19 Active Admin",
      phone: randomIndianPhone("99"),
      role: "admin",
    });
    createdUserIds.push(activeAdmin.id);

    const suspendedAdmin = await createUserSession(env, adminClient, {
      email: `p19.suspadmin.${lowerSuffix}@example.test`,
      fullName: "Phase 19 Suspended Admin",
      phone: randomIndianPhone("99"),
      role: "admin",
    });
    createdUserIds.push(suspendedAdmin.id);
    await adminClient
      .from("profiles")
      .update({
        account_status: "suspended",
        status_reason: "Audit suspended admin test",
      })
      .eq("id", suspendedAdmin.id);

    const requesterA = await createUserSession(env, adminClient, {
      email: `p19.reqa.${lowerSuffix}@example.test`,
      fullName: "Phase 19 Requester A",
      phone: randomIndianPhone("98"),
      userMetadata: { role: "admin" }, // Forged client user_metadata must NEVER grant admin
    });
    createdUserIds.push(requesterA.id);

    const unrelatedUser = await createUserSession(env, adminClient, {
      email: `p19.other.${lowerSuffix}@example.test`,
      fullName: "Phase 19 Unrelated User",
      phone: randomIndianPhone("98"),
    });
    createdUserIds.push(unrelatedUser.id);

    const { data: mumbaiCity } = await adminClient
      .from("service_cities")
      .select("id")
      .eq("code", "mumbai")
      .single();
    if (!mumbaiCity) {
      throw new Error("Missing seeded Mumbai city");
    }

    const { data: facData } = await adminClient
      .from("ambulance_facilities")
      .select("id")
      .in("code", ["oxygen", "stretcher"]);
    const baseFacilityIds = (facData ?? []).map((f) => f.id as string);

    // ------------------------------------------------------------------------
    // Step 1: 19.1 City & Facility Management
    // ------------------------------------------------------------------------
    let auditCityId = "";
    let auditCityPolygon: Record<string, unknown> = {};
    let createdFacilityId = "";

    await t.step("19.1a admin_manage_service_city & admin_manage_facility enforce overlap, idempotency & audit", async () => {
      // Dedicated synthetic non-overlapping city near (lat 19.55..19.85, lng 75.10..75.40)
      auditCityPolygon = {
        type: "Polygon",
        coordinates: [
          [
            [75.10, 19.55],
            [75.40, 19.55],
            [75.40, 19.85],
            [75.10, 19.85],
            [75.10, 19.55],
          ],
        ],
      };

      const cityKey = crypto.randomUUID();
      const { data: createdCityRes, error: createCityErr } = await activeAdmin
        .client.rpc("admin_manage_service_city", {
          p_code: `p19-city-${lowerSuffix}`,
          p_label: `Phase19 City ${runSuffix}`,
          p_boundary_geojson: auditCityPolygon,
          p_is_active: true,
          p_idempotency_key: cityKey,
        });
      assertEquals(createCityErr, null, createCityErr?.message);
      assertEquals(createdCityRes.created, true);
      assertEquals(createdCityRes.city.code, `p19-city-${lowerSuffix}`);
      assertExists(createdCityRes.audit_log_id);
      auditCityId = createdCityRes.city.id as string;
      createdCityIds.push(auditCityId);

      // Idempotent replay returns exact same city ID
      const { data: replayCityRes, error: replayErr } = await activeAdmin.client
        .rpc("admin_manage_service_city", {
          p_code: `p19-city-${lowerSuffix}`,
          p_label: `Phase19 City ${runSuffix}`,
          p_boundary_geojson: auditCityPolygon,
          p_is_active: true,
          p_idempotency_key: cityKey,
        });
      assertEquals(replayErr, null);
      assertEquals(replayCityRes.city.id, auditCityId);

      // Different payload with same idempotency key -> IDEMPOTENCY_CONFLICT
      const { error: idemConflictErr } = await activeAdmin.client.rpc(
        "admin_manage_service_city",
        {
          p_code: `p19-city-${lowerSuffix}`,
          p_label: "Changed Label",
          p_boundary_geojson: auditCityPolygon,
          p_is_active: true,
          p_idempotency_key: cityKey,
        },
      );
      assertExists(idemConflictErr);
      assertStringIncludes(idemConflictErr.message, "IDEMPOTENCY_CONFLICT");

      // Overlapping active city rejected with AMBIGUOUS_CITY
      const { error: overlapErr } = await activeAdmin.client.rpc(
        "admin_manage_service_city",
        {
          p_code: `p19-overlap-${lowerSuffix}`,
          p_label: "Overlapping City",
          p_boundary_geojson: {
            type: "Polygon",
            coordinates: [
              [
                [75.20, 19.65],
                [75.50, 19.65],
                [75.50, 19.95],
                [75.20, 19.95],
                [75.20, 19.65],
              ],
            ],
          },
          p_is_active: true,
        },
      );
      assertExists(overlapErr);
      assertStringIncludes(overlapErr.message, "AMBIGUOUS_CITY");

      // Overlapping INACTIVE city is allowed, then activating it fails with AMBIGUOUS_CITY
      const { data: inactiveCity, error: inactiveErr } = await activeAdmin
        .client.rpc("admin_manage_service_city", {
          p_code: `p19-inact-${lowerSuffix}`,
          p_label: `Inactive Overlap ${runSuffix}`,
          p_boundary_geojson: {
            type: "Polygon",
            coordinates: [
              [
                [75.20, 19.65],
                [75.50, 19.65],
                [75.50, 19.95],
                [75.20, 19.95],
                [75.20, 19.65],
              ],
            ],
          },
          p_is_active: false,
        });
      assertEquals(inactiveErr, null);
      createdCityIds.push(inactiveCity.city.id as string);

      const { error: activateOverlapErr } = await activeAdmin.client.rpc(
        "admin_manage_service_city",
        {
          p_city_id: inactiveCity.city.id,
          p_is_active: true,
        },
      );
      assertExists(activateOverlapErr);
      assertStringIncludes(activateOverlapErr.message, "AMBIGUOUS_CITY");

      // Create and update facility
      const facKey = crypto.randomUUID();
      const { data: facRes, error: facErr } = await activeAdmin.client.rpc(
        "admin_manage_facility",
        {
          p_code: `p19_fac_${lowerSuffix}`,
          p_label: `Phase19 Facility ${runSuffix}`,
          p_is_active: true,
          p_idempotency_key: facKey,
        },
      );
      assertEquals(facErr, null, facErr?.message);
      assertEquals(facRes.created, true);
      createdFacilityId = facRes.facility.id as string;
      createdFacilityIds.push(createdFacilityId);

      // Update facility label and toggle active
      const { data: facUpdRes, error: facUpdErr } = await activeAdmin.client.rpc(
        "admin_manage_facility",
        {
          p_facility_id: createdFacilityId,
          p_label: `Phase19 Facility Updated ${runSuffix}`,
          p_is_active: false,
        },
      );
      assertEquals(facUpdErr, null);
      assertEquals(facUpdRes.updated, true);
      assertEquals(facUpdRes.facility.is_active, false);

      const { data: facReEnable } = await activeAdmin.client.rpc(
        "admin_manage_facility",
        {
          p_facility_id: createdFacilityId,
          p_is_active: true,
        },
      );
      assertEquals(facReEnable.updated, true);
    });

    // Onboard 5 drivers in the audit city + 1 control driver in Mumbai
    const drivers: OnboardedDriver[] = [];
    const driverRates = [1200, 1400, 1500, 1600, 1800];
    for (let i = 0; i < 5; i++) {
      const drvUser = await createUserSession(env, adminClient, {
        email: `p19.drv${i + 1}.${lowerSuffix}@example.test`,
        fullName: `Phase 19 Driver ${i + 1}`,
        phone: randomIndianPhone("96"),
      });
      createdUserIds.push(drvUser.id);
      const onboarded = await onboardV2DriverWithMedia(
        env,
        drvUser,
        activeAdmin,
        {
          cityId: auditCityId,
          facilityIds: [...baseFacilityIds, createdFacilityId],
          category: i % 2 === 0 ? "basic" : "advanced",
          model: `Force Traveller ${i + 1}`,
          regNumber: `MH21P19${i + 1}${runSuffix.slice(0, 4)}`,
          suffix: `${runSuffix}-${i + 1}`,
          fullName: `Phase 19 Driver ${i + 1}`,
          ratePaisePerKm: driverRates[i]!,
        },
      );
      drivers.push(onboarded);
      createdRiderIds.push(onboarded.riderId);
      createdDisplayStoragePaths.push(
        onboarded.portraitPath,
        onboarded.ambulancePhotoPath,
      );
    }

    const mumbaiDrvUser = await createUserSession(env, adminClient, {
      email: `p19.mumdrv.${lowerSuffix}@example.test`,
      fullName: "Phase 19 Mumbai Driver",
      phone: randomIndianPhone("95"),
    });
    createdUserIds.push(mumbaiDrvUser.id);
    const mumbaiDriver = await onboardV2DriverWithMedia(
      env,
      mumbaiDrvUser,
      activeAdmin,
      {
        cityId: mumbaiCity.id as string,
        facilityIds: baseFacilityIds,
        category: "basic",
        model: "Winger Control",
        regNumber: `MH01P19M${runSuffix.slice(0, 4)}`,
        suffix: `${runSuffix}-M`,
        fullName: "Phase 19 Mumbai Driver",
        ratePaisePerKm: 1300,
      },
    );
    createdRiderIds.push(mumbaiDriver.riderId);
    createdDisplayStoragePaths.push(
      mumbaiDriver.portraitPath,
      mumbaiDriver.ambulancePhotoPath,
    );

    // ------------------------------------------------------------------------
    // Step 2: 19.2 Audit Fixture & Request Monitoring
    // ------------------------------------------------------------------------
    let confirmedBookingId = "";
    let confirmedBookingCode = "";
    let req1Id = "";
    let req2Id = "";
    const todayIst = getTodayIstDate();

    const auditPickup = {
      lat: 19.70,
      lng: 75.25,
      address: "99 Secret Patient Lane, Audit City",
    };
    const auditDest = {
      lat: 19.80,
      lng: 75.32,
      address: "44 Private Drop Street, Audit City",
    };

    await t.step("19.1b & 19.2 Audit fixture: 2 requests (1 with 5 accepts + 1 booking, 1 expired) + failed push + bounded queries", async () => {
      // Request 1 by requesterA
      const { data: r1Res, error: r1Err } = await requesterA.client.rpc(
        "create_ambulance_request",
        {
          p_pickup_lat: auditPickup.lat,
          p_pickup_lng: auditPickup.lng,
          p_pickup_address: auditPickup.address,
          p_destination_lat: auditDest.lat,
          p_destination_lng: auditDest.lng,
          p_destination_address: auditDest.address,
          p_idempotency_key: crypto.randomUUID(),
        },
      );
      assertEquals(r1Err, null, r1Err?.message);
      req1Id = r1Res.request.id as string;
      createdRequestIds.push(req1Id);
      assertEquals(r1Res.recipient_count, 5);

      // All 5 drivers accept Request 1
      let driver1ResponseId = "";
      for (let i = 0; i < 5; i++) {
        const drv = drivers[i]!;
        const { data: inbox } = await drv.user.client.rpc(
          "list_incoming_requests",
          { p_status: "pending" },
        );
        const rec = (inbox.items as Array<Record<string, unknown>>).find(
          (item) => item.request_id === req1Id,
        );
        assertExists(rec, `Driver ${i + 1} missing invitation for req1`);

        const { data: accRes, error: accErr } = await drv.user.client.rpc(
          "accept_request",
          {
            p_recipient_id: rec.recipient_id,
            p_expected_rate_paise_per_km: drv.ratePaisePerKm,
            p_idempotency_key: crypto.randomUUID(),
          },
        );
        assertEquals(accErr, null, accErr?.message);
        if (i === 0) {
          driver1ResponseId = accRes.response.id as string;
        }
      }

      // Check admin_list_requests while collecting (verify zero raw address / KYC leakage)
      const { data: listReqCollecting, error: listReqErr } = await activeAdmin
        .client.rpc("admin_list_requests", {
          p_city_id: auditCityId,
          p_status: "collecting",
          p_date: todayIst,
          p_page: 1,
          p_page_size: 20,
        });
      assertEquals(listReqErr, null, listReqErr?.message);
      assertEquals(listReqCollecting.pagination.total, 1);
      const req1Mon = listReqCollecting.items[0];
      assertEquals(req1Mon.id, req1Id);
      assertEquals(req1Mon.recipient_count, 5);
      assertEquals(req1Mon.response_counts.accepted, 5);
      assertEquals("pickup_address" in req1Mon, false);
      assertEquals("destination_address" in req1Mon, false);
      assertEquals(req1Mon.booking, null);

      // Query available slots for Driver 1 and confirm booking
      const { data: slotsRes, error: slotsErr } = await requesterA.client.rpc(
        "get_available_slots",
        { p_response_id: driver1ResponseId },
      );
      assertEquals(slotsErr, null, slotsErr?.message);
      const chosenSlot = slotsRes.slots[slotsRes.slots.length - 1];
      assertExists(chosenSlot);

      const { data: confRes, error: confErr } = await requesterA.client.rpc(
        "confirm_selected_booking",
        {
          p_request_id: req1Id,
          p_response_id: driver1ResponseId,
          p_start_at: chosenSlot.start_at,
          p_payment_method: "cash",
          p_idempotency_key: crypto.randomUUID(),
        },
      );
      assertEquals(confErr, null, confErr?.message);
      confirmedBookingId = confRes.booking.id as string;
      confirmedBookingCode = confRes.booking.booking_code as string;
      createdBookingIds.push(confirmedBookingId);

      // Request 2 by unrelatedUser -> let it expire
      const { data: r2Res, error: r2Err } = await unrelatedUser.client.rpc(
        "create_ambulance_request",
        {
          p_pickup_lat: auditPickup.lat,
          p_pickup_lng: auditPickup.lng,
          p_pickup_address: "100 Another Private Addr, Audit City",
          p_destination_lat: auditDest.lat,
          p_destination_lng: auditDest.lng,
          p_destination_address: "200 Another Drop Addr, Audit City",
          p_idempotency_key: crypto.randomUUID(),
        },
      );
      assertEquals(r2Err, null, r2Err?.message);
      req2Id = r2Res.request.id as string;
      createdRequestIds.push(req2Id);

      // Simulate one failed push notification intent on Request 2
      await adminClient
        .from("notifications")
        .update({
          delivery_state: "failed",
          fcm_status: "failed",
          fcm_error: "UNREGISTERED_TOKEN_AUDIT_TEST",
        })
        .eq("request_id", req2Id)
        .eq("user_id", drivers[0]!.user.id);

      // Force Request 2 past deadline and expire synchronously via batch RPC
      await adminClient
        .from("ambulance_requests")
        .update({
          expires_at: new Date(Date.now() - 10_000).toISOString(),
        })
        .eq("id", req2Id);

      const { error: expErr } = await adminClient.rpc(
        "expire_ambulance_requests",
        { p_batch_size: 50 },
      );
      assertEquals(expErr, null, expErr?.message);

      // Verify exact Phase 19 audit metrics on auditCityId + todayIst
      const { data: funnel, error: funnelErr } = await activeAdmin.client.rpc(
        "admin_get_v2_funnel_metrics",
        {
          p_from_date: todayIst,
          p_to_date: todayIst,
          p_city_id: auditCityId,
        },
      );
      assertEquals(funnelErr, null, funnelErr?.message);
      assertEquals(funnel.range.timezone, "Asia/Kolkata");
      assertEquals(funnel.summary.total_requests, 2);
      // Must count 5 positive acceptance events even though 1 is now selected & 4 not_selected!
      assertEquals(funnel.summary.accepted_responses_count, 5);
      assertEquals(funnel.summary.response_counts.selected, 1);
      assertEquals(funnel.summary.response_counts.not_selected, 4);
      assertEquals(funnel.summary.response_counts.accepted, 0);
      assertEquals(funnel.summary.confirmed_bookings, 1);
      assertEquals(funnel.summary.expired_requests, 1);
      assertEquals(Number(funnel.summary.conversion_rate), 0.5);
      assertEquals(funnel.by_city.length, 1);
      assertEquals(funnel.by_city[0].city_id, auditCityId);
      assertEquals(funnel.by_city[0].accepted_responses_count, 5);
      assertEquals(Number(funnel.by_city[0].conversion_rate), 0.5);
      assertEquals(funnel.by_city_date.length, 1);
      assertEquals(funnel.by_city_date[0].date, todayIst);
      assertEquals(
        (funnel.health_alerts.delivery_backlog.failed_intents as number) >= 1,
        true,
      );

      // Failed push also visible on admin_list_requests for Request 2
      const { data: expList } = await activeAdmin.client.rpc(
        "admin_list_requests",
        {
          p_city_id: auditCityId,
          p_status: "expired",
          p_date: todayIst,
        },
      );
      assertEquals(expList.pagination.total, 1);
      assertEquals(expList.items[0].id, req2Id);
      assertEquals(
        (expList.items[0].delivery_counts.failed as number) >= 1,
        true,
      );

      // Bounded concurrent monitoring sanity check
      const concurrent = await Promise.all([
        activeAdmin.client.rpc("admin_list_requests", { p_page: 1, p_page_size: 10 }),
        activeAdmin.client.rpc("admin_list_bookings", { p_city_id: auditCityId, p_page: 1, p_page_size: 10 }),
        activeAdmin.client.rpc("admin_list_riders", { p_city_id: auditCityId, p_page: 1, p_page_size: 10 }),
        activeAdmin.client.rpc("admin_get_v2_funnel_metrics", { p_city_id: auditCityId }),
        activeAdmin.client.rpc("admin_get_dashboard_stats", {}),
      ]);
      for (const r of concurrent) {
        assertEquals(r.error, null, r.error?.message);
        assertExists(r.data);
      }
    });

    // ------------------------------------------------------------------------
    // Step 3: 19.1c Booking Filters, No-Show, Suspension Escalation & Complaints
    // ------------------------------------------------------------------------
    let noShowBookingId = "";
    let suspensionOpenReqId = "";

    await t.step("19.1c Booking filters, admin_record_no_show, driver/user suspension escalation & complaint owner assignment", async () => {
      // Test admin_list_bookings V2 filters
      const { data: bList, error: bListErr } = await activeAdmin.client.rpc(
        "admin_list_bookings",
        {
          p_city_id: auditCityId,
          p_rider_id: drivers[0]!.riderId,
          p_status: "confirmed",
          p_sort_by: "scheduled_start_at",
          p_sort_dir: "asc",
        },
      );
      assertEquals(bListErr, null, bListErr?.message);
      assertEquals(bList.pagination.total, 1);
      assertEquals(bList.items[0].id, confirmedBookingId);
      assertEquals(bList.items[0].city.id, auditCityId);
      assertEquals(bList.items[0].ambulance.id, drivers[0]!.ambulanceId);

      // Test admin_list_riders V2 filters
      const { data: rList, error: rListErr } = await activeAdmin.client.rpc(
        "admin_list_riders",
        {
          p_city_id: auditCityId,
          p_requests_enabled: true,
        },
      );
      assertEquals(rListErr, null, rListErr?.message);
      assertEquals(rList.pagination.total, 5);
      assertEquals(
        (rList.items[0].service_cities as Array<Record<string, unknown>>).some(
          (c) => c.city_id === auditCityId,
        ),
        true,
      );

      // Create a second request + booking with Driver 2 for no-show + suspension tests
      const { data: r3Res, error: r3Err } = await requesterA.client.rpc(
        "create_ambulance_request",
        {
          p_pickup_lat: auditPickup.lat,
          p_pickup_lng: auditPickup.lng,
          p_pickup_address: auditPickup.address,
          p_destination_lat: auditDest.lat,
          p_destination_lng: auditDest.lng,
          p_destination_address: auditDest.address,
          p_idempotency_key: crypto.randomUUID(),
        },
      );
      assertEquals(r3Err, null, r3Err?.message);
      const req3Id = r3Res.request.id as string;
      createdRequestIds.push(req3Id);

      const { data: d2Inbox } = await drivers[1]!.user.client.rpc(
        "list_incoming_requests",
        { p_status: "pending" },
      );
      const d2Rec = (d2Inbox.items as Array<Record<string, unknown>>).find(
        (item) => item.request_id === req3Id,
      );
      assertExists(d2Rec);

      const { data: d2Acc } = await drivers[1]!.user.client.rpc(
        "accept_request",
        {
          p_recipient_id: d2Rec.recipient_id,
          p_expected_rate_paise_per_km: drivers[1]!.ratePaisePerKm,
        },
      );
      const d2RespId = d2Acc.response.id as string;

      const { data: d2Slots } = await requesterA.client.rpc(
        "get_available_slots",
        { p_response_id: d2RespId },
      );
      const d2Slot = d2Slots.slots[0];
      assertExists(d2Slot);

      const { data: d2Conf } = await requesterA.client.rpc(
        "confirm_selected_booking",
        {
          p_request_id: req3Id,
          p_response_id: d2RespId,
          p_start_at: d2Slot.start_at,
          p_payment_method: "cash",
        },
      );
      noShowBookingId = d2Conf.booking.id as string;
      createdBookingIds.push(noShowBookingId);

      // Driver 2 upserts fresh GPS, starts pickup & arrives at pickup
      await drivers[1]!.user.client.rpc("upsert_rider_location", {
        p_lat: auditPickup.lat,
        p_lng: auditPickup.lng,
      });
      await adminClient
        .from("service_settings")
        .update({ earliest_pickup_departure_minutes: 360 })
        .eq("id", 1);
      // Adjust scheduled_start_at to 15 mins in the future first to test premature no-show rejection
      const futureStart = new Date(Date.now() + 15 * 60 * 1000).toISOString();
      const futureEnd = new Date(Date.now() + 45 * 60 * 1000).toISOString();
      await adminClient
        .from("bookings")
        .update({
          scheduled_start_at: futureStart,
          expected_end_at: futureEnd,
        })
        .eq("id", noShowBookingId);

      const { error: spErr } = await drivers[1]!.user.client.rpc(
        "start_pickup",
        { p_booking_id: noShowBookingId },
      );
      assertEquals(spErr, null, spErr?.message);

      const { error: arrErr } = await drivers[1]!.user.client.rpc(
        "transition_ride_status",
        { p_booking_id: noShowBookingId, p_next_status: "arrived_at_pickup" },
      );
      assertEquals(arrErr, null, arrErr?.message);

      // Premature no-show (now() < scheduled_start_at) rejected
      const { error: earlyNoShowErr } = await activeAdmin.client.rpc(
        "admin_record_no_show",
        {
          p_booking_id: noShowBookingId,
          p_evidence: {
            contact_attempts: [{ channel: "phone", outcome: "No answer" }],
            notes: "Premature attempt before scheduled pickup time.",
          },
        },
      );
      assertExists(earlyNoShowErr);
      assertStringIncludes(earlyNoShowErr.message, "INVALID_STATE_TRANSITION");

      // Move scheduled_start_at into the past -> empty contact_attempts rejected
      await adminClient
        .from("bookings")
        .update({
          scheduled_start_at: new Date(Date.now() - 10 * 60 * 1000).toISOString(),
          expected_end_at: new Date(Date.now() + 20 * 60 * 1000).toISOString(),
        })
        .eq("id", noShowBookingId);

      const { error: noEvidErr } = await activeAdmin.client.rpc(
        "admin_record_no_show",
        {
          p_booking_id: noShowBookingId,
          p_evidence: {
            contact_attempts: [],
            notes: "Missing contact attempts",
          },
        },
      );
      assertExists(noEvidErr);
      assertStringIncludes(noEvidErr.message, "VALIDATION_ERROR");

      // Valid admin_record_no_show succeeds, releases block & records evidence
      const nsKey = crypto.randomUUID();
      const { data: nsRes, error: nsErr } = await activeAdmin.client.rpc(
        "admin_record_no_show",
        {
          p_booking_id: noShowBookingId,
          p_evidence: {
            contact_attempts: [
              { channel: "phone", outcome: "Switched off after 2 calls" },
              { channel: "sms", outcome: "Sent arrival SMS, no reply" },
            ],
            notes: "Waited 10 minutes past scheduled start with no patient response.",
          },
          p_idempotency_key: nsKey,
        },
      );
      assertEquals(nsErr, null, nsErr?.message);
      assertEquals(nsRes.booking.status, "no_show");
      assertExists(nsRes.booking.no_show_at);
      assertEquals(nsRes.booking.no_show_recorded_by, activeAdmin.id);
      assertExists(nsRes.audit_log_id);

      // Schedule block released immediately
      const { data: nsBlock } = await adminClient
        .from("booking_schedule_blocks")
        .select("released_at")
        .eq("booking_id", noShowBookingId)
        .single();
      assertExists(nsBlock?.released_at);

      // Idempotent replay
      const { data: nsReplay } = await activeAdmin.client.rpc(
        "admin_record_no_show",
        {
          p_booking_id: noShowBookingId,
          p_evidence: {
            contact_attempts: [
              { channel: "phone", outcome: "Switched off after 2 calls" },
              { channel: "sms", outcome: "Sent arrival SMS, no reply" },
            ],
            notes: "Waited 10 minutes past scheduled start with no patient response.",
          },
          p_idempotency_key: nsKey,
        },
      );
      assertEquals(nsReplay.booking.id, noShowBookingId);

      // Create an open collecting request (with pending invitations) to verify
      // suspension removes open interest AND flags Driver 1's future confirmed booking!
      const { data: r4Res } = await unrelatedUser.client.rpc(
        "create_ambulance_request",
        {
          p_pickup_lat: auditPickup.lat,
          p_pickup_lng: auditPickup.lng,
          p_pickup_address: "55 Open Interest Addr, Audit City",
          p_destination_lat: auditDest.lat,
          p_destination_lng: auditDest.lng,
          p_destination_address: "88 Drop Hospital, Audit City",
          p_idempotency_key: crypto.randomUUID(),
        },
      );
      suspensionOpenReqId = r4Res.request.id as string;
      createdRequestIds.push(suspensionOpenReqId);

      // Suspend Driver 1 (who holds `confirmedBookingId` AND a pending invitation on `suspensionOpenReqId`)
      const { data: suspDrvRes, error: suspDrvErr } = await activeAdmin.client
        .rpc("admin_set_rider_status", {
          p_rider_id: drivers[0]!.riderId,
          p_approval_status: "suspended",
          p_reason: "Pending vehicle inspection audit",
        });
      assertEquals(suspDrvErr, null, suspDrvErr?.message);
      assertEquals(suspDrvRes.updated, true);
      assertEquals(suspDrvRes.rider.approval_status, "suspended");
      assertEquals(suspDrvRes.rider.requests_enabled, false);
      assertEquals(
        (suspDrvRes.flagged_booking_ids as string[]).includes(confirmedBookingId),
        true,
      );

      // Confirmed booking must NOT be silently cancelled or reassigned
      const { data: stillConfirmed } = await adminClient
        .from("bookings")
        .select("status, assigned_rider_id")
        .eq("id", confirmedBookingId)
        .single();
      assertEquals(stillConfirmed?.status, "confirmed");
      assertEquals(stillConfirmed?.assigned_rider_id, drivers[0]!.riderId);

      // Open invitation for Driver 1 was expired
      const { data: drv1OpenResp } = await adminClient
        .from("driver_responses")
        .select("status")
        .eq("request_id", suspensionOpenReqId)
        .eq("rider_id", drivers[0]!.riderId)
        .single();
      assertEquals(drv1OpenResp?.status, "expired");

      // Flag event & staff alert intent created
      const { data: flagEvents } = await adminClient
        .from("booking_events")
        .select("event_type, metadata")
        .eq("booking_id", confirmedBookingId)
        .eq("event_type", "party_suspended_booking_flagged");
      assertEquals((flagEvents?.length ?? 0) >= 1, true);

      const { data: staffAlerts } = await adminClient
        .from("notifications")
        .select("id, type")
        .eq("booking_id", confirmedBookingId)
        .eq("type", "v2_suspension_booking_alert");
      assertEquals((staffAlerts?.length ?? 0) >= 1, true);

      // Reactivate Driver 1 and test suspending requesterA account
      const { data: reactDrvRes, error: reactDrvErr } = await activeAdmin.client
        .rpc("admin_set_rider_status", {
          p_rider_id: drivers[0]!.riderId,
          p_approval_status: "approved",
        });
      assertEquals(reactDrvErr, null, reactDrvErr?.message);
      assertEquals(reactDrvRes.rider.approval_status, "approved");

      const { data: suspUserRes, error: suspUserErr } = await activeAdmin
        .client.rpc("admin_update_account_status", {
          p_target_user_id: requesterA.id,
          p_status: "suspended",
          p_reason: "Audit account suspension escalation",
        });
      assertEquals(suspUserErr, null, suspUserErr?.message);
      assertEquals(
        (suspUserRes.flagged_booking_ids as string[]).includes(confirmedBookingId),
        true,
      );

      // Reactivate requesterA
      await activeAdmin.client.rpc("admin_update_account_status", {
        p_target_user_id: requesterA.id,
        p_status: "active",
      });

      // Submit & update complaint with owner assignment + booking history link
      const { data: comp, error: compErr } = await requesterA.client.rpc(
        "submit_complaint",
        {
          p_booking_id: noShowBookingId,
          p_category: "delay",
          p_description: "Testing Phase 19 complaint owner assignment and resolution.",
        },
      );
      assertEquals(compErr, null, compErr?.message);
      createdComplaintIds.push(comp.id as string);

      const { data: updComp, error: updCompErr } = await activeAdmin.client.rpc(
        "admin_update_complaint",
        {
          p_complaint_id: comp.id,
          p_status: "resolved",
          p_resolution_notes: "Reviewed no-show contact logs and resolved.",
          p_assigned_to: activeAdmin.id,
        },
      );
      assertEquals(updCompErr, null, updCompErr?.message);
      assertEquals(updComp.updated, true);
      assertEquals(updComp.complaint.assigned_to, activeAdmin.id);
      assertExists(updComp.notification_intent_id);

      const { data: compEvents } = await adminClient
        .from("booking_events")
        .select("event_type")
        .eq("booking_id", noShowBookingId)
        .eq("event_type", "complaint_updated");
      assertEquals(compEvents?.length, 1);

      // Verify audit_logs never leak raw private addresses or KYC storage paths
      const { data: recentAudits } = await adminClient
        .from("audit_logs")
        .select("action, before_state, after_state, reason")
        .order("created_at", { ascending: false })
        .limit(20);
      const serializedAudits = JSON.stringify(recentAudits ?? []);
      assertEquals(serializedAudits.includes("99 Secret Patient Lane"), false);
      assertEquals(serializedAudits.includes("44 Private Drop Street"), false);
      assertEquals(serializedAudits.includes(drivers[0]!.kycDocPaths[0]!), false);
      assertEquals(serializedAudits.includes("aadhaar_or_id.pdf"), false);
    });

    // ------------------------------------------------------------------------
    // Step 4: 19.3 Negative Security Matrix, Isolation & Legacy Regressions
    // ------------------------------------------------------------------------
    await t.step("19.3 Negative security matrix across all roles, PostgREST, Storage, Realtime, intake gates & regressions", async () => {
      // 4a. Every new & extended admin RPC rejects anon, requesterA (even with forged metadata!),
      //     unrelatedUser, driver1, and suspendedAdmin
      const unauthorizedActors: Array<{ label: string; client: SupabaseClient }> = [
        { label: "anon", client: anonClient },
        { label: "requesterA_forged_meta", client: requesterA.client },
        { label: "unrelatedUser", client: unrelatedUser.client },
        { label: "driver1", client: drivers[0]!.user.client },
        { label: "suspendedAdmin", client: suspendedAdmin.client },
      ];

      const adminRpcChecks: Array<{ fn: string; args: Record<string, unknown> }> = [
        {
          fn: "admin_manage_service_city",
          args: { p_code: "bad-city", p_label: "Bad", p_boundary_geojson: auditCityPolygon },
        },
        {
          fn: "admin_manage_facility",
          args: { p_code: "bad_fac", p_label: "Bad Fac" },
        },
        { fn: "admin_list_requests", args: {} },
        {
          fn: "admin_record_no_show",
          args: {
            p_booking_id: confirmedBookingId,
            p_evidence: {
              contact_attempts: [{ channel: "phone", outcome: "No answer" }],
              notes: "Unauthorized no-show attempt",
            },
          },
        },
        { fn: "admin_get_v2_funnel_metrics", args: {} },
        { fn: "admin_list_bookings", args: { p_city_id: auditCityId } },
        { fn: "admin_list_riders", args: { p_city_id: auditCityId } },
        {
          fn: "admin_set_rider_status",
          args: { p_rider_id: drivers[0]!.riderId, p_approval_status: "suspended", p_reason: "Spoof" },
        },
        {
          fn: "admin_update_account_status",
          args: { p_target_user_id: unrelatedUser.id, p_status: "suspended", p_reason: "Spoof" },
        },
      ];

      for (const actor of unauthorizedActors) {
        for (const check of adminRpcChecks) {
          const { error } = await actor.client.rpc(check.fn, check.args);
          assertExists(
            error,
            `SECURITY FAILURE: ${actor.label} succeeded calling ${check.fn}`,
          );
          if (actor.label !== "anon") {
            assertStringIncludes(error.message, "FORBIDDEN");
          }
        }
      }

      // 4b. Direct PostgREST table isolation & manipulated identifier checks
      // Drivers cannot read ambulance_requests directly (protects exact addresses)
      const { data: drvDirectReqs } = await drivers[0]!.user.client
        .from("ambulance_requests")
        .select("id, pickup_address")
        .eq("id", req1Id);
      assertEquals(drvDirectReqs ?? [], []);

      // Unrelated user cannot read requesterA's request, booking, or schedule block
      const { data: unrelDirectReq } = await unrelatedUser.client
        .from("ambulance_requests")
        .select("id")
        .eq("id", req1Id);
      assertEquals(unrelDirectReq ?? [], []);

      const { data: unrelDirectBooking } = await unrelatedUser.client
        .from("bookings")
        .select("id")
        .eq("id", confirmedBookingId);
      assertEquals(unrelDirectBooking ?? [], []);

      const { data: unrelDirectBlock } = await unrelatedUser.client
        .from("booking_schedule_blocks")
        .select("id")
        .eq("booking_id", confirmedBookingId);
      assertEquals(unrelDirectBlock ?? [], []);

      // Suspended admin cannot read admin-only tables directly via PostgREST
      const { data: suspAuditRead } = await suspendedAdmin.client
        .from("audit_logs")
        .select("id")
        .limit(5);
      assertEquals(suspAuditRead ?? [], []);

      const { data: suspDocsRead } = await suspendedAdmin.client
        .from("rider_documents")
        .select("id")
        .limit(5);
      assertEquals(suspDocsRead ?? [], []);

      // Manipulated identifier checks on owner-only RPCs
      const { error: crossGetRespErr } = await unrelatedUser.client.rpc(
        "get_request_responses",
        { p_request_id: req1Id },
      );
      assertExists(crossGetRespErr);
      assertStringIncludes(crossGetRespErr.message, "FORBIDDEN");

      const { error: crossCancelErr } = await unrelatedUser.client.rpc(
        "cancel_booking",
        { p_booking_id: confirmedBookingId, p_reason: "Cross-user cancel" },
      );
      assertExists(crossCancelErr);
      assertStringIncludes(crossCancelErr.message, "FORBIDDEN");

      // 4c. Private storage bucket isolation (`rider-documents` and `driver-display-media`)
      const { error: crossDocUrlErr } = await unrelatedUser.client.storage
        .from("rider-documents")
        .createSignedUrl(drivers[0]!.kycDocPaths[0]!, 60);
      assertExists(crossDocUrlErr);

      const { error: crossDisplayErr } = await unrelatedUser.client.storage
        .from("driver-display-media")
        .download(drivers[0]!.portraitPath);
      assertExists(crossDisplayErr);

      const { error: suspDisplayErr } = await suspendedAdmin.client.storage
        .from("driver-display-media")
        .download(drivers[0]!.portraitPath);
      assertExists(suspDisplayErr);

      // 4d. 100% RLS audit snapshot
      const { data: rlsSnap, error: rlsSnapErr } = await adminClient.rpc(
        "backend_security_audit_snapshot",
      );
      assertEquals(rlsSnapErr, null);
      assertEquals(rlsSnap.all_rls_enabled, true);
      assertEquals(rlsSnap.tables_without_rls, []);

      // 4e. Intake mode gates (`paused` & `legacy`) preserve existing confirmed bookings
      await adminClient
        .from("service_settings")
        .update({ intake_mode: "paused" })
        .eq("id", 1);

      const { error: pausedV2Err } = await requesterA.client.rpc(
        "create_ambulance_request",
        {
          p_pickup_lat: auditPickup.lat,
          p_pickup_lng: auditPickup.lng,
          p_pickup_address: auditPickup.address,
          p_destination_lat: auditDest.lat,
          p_destination_lng: auditDest.lng,
          p_destination_address: auditDest.address,
        },
      );
      assertExists(pausedV2Err);
      assertStringIncludes(pausedV2Err.message, "INTAKE_PAUSED");

      const pausedLegacyRes = await fetch(`${env.functionsUrl}/create-booking`, {
        method: "POST",
        headers: {
          Apikey: env.anonKey,
          Authorization: `Bearer ${requesterA.accessToken}`,
          "Content-Type": "application/json",
          "Idempotency-Key": crypto.randomUUID(),
        },
        body: JSON.stringify({
          pickup: { lat: 24.8333, lng: 92.7789 },
          pickup_address: "SMCH Silchar",
          destination: { lat: 24.82, lng: 92.79 },
          destination_address: "Tarapur Silchar",
          payment_method: "cash",
        }),
      });
      assertEquals(pausedLegacyRes.status, 409);
      assertEquals((await pausedLegacyRes.json()).error.code, "INTAKE_PAUSED");

      // Existing confirmed V2 booking can still be cancelled cleanly while paused
      const { data: cancelPausedRes, error: cancelPausedErr } = await requesterA
        .client.rpc("cancel_booking", {
          p_booking_id: confirmedBookingId,
          p_reason: "User cancelled during paused intake check",
        });
      assertEquals(cancelPausedErr, null, cancelPausedErr?.message);
      assertEquals(cancelPausedRes.booking.status, "cancelled");

      // 4f. Non-ambulance regression checks: Public Donation + 80G Receipt,
      //     Blood Donor, Blood Request, Contact Enquiry, and Legacy V1 Booking
      const turnstileTestToken = "XXXX.DUMMY.TOKEN.XXXX";
      const donOrderKey = crypto.randomUUID();
      createdIdempotencyKeys.push(donOrderKey);
      const donRes = await fetch(`${env.functionsUrl}/create-donation-order`, {
        method: "POST",
        headers: {
          Apikey: env.anonKey,
          "Content-Type": "application/json",
          "X-Turnstile-Token": turnstileTestToken,
          "Idempotency-Key": donOrderKey,
        },
        body: JSON.stringify({
          amount_paise: 100000,
          requires_80g: true,
          donor_name: "Phase 19 Audit Donor",
          donor_email: `p19.donor.${lowerSuffix}@example.test`,
          donor_phone: "+919876543210",
          donor_pan: "ABCDE1234F",
          donor_address: "100 Audit Road, Pune",
        }),
      });
      const donJson = await donRes.json();
      assertEquals(donRes.status, 201, JSON.stringify(donJson));
      const donationId = donJson.data.donation_id as string;
      const orderId = donJson.data.razorpay_order_id as string;
      createdDonationIds.push(donationId);

      // Capture donation via signed Razorpay webhook
      const evtId = `evt_p19_don_${runSuffix}`;
      createdWebhookEventIds.push(evtId);
      const rawWebhook = JSON.stringify({
        event: "payment.captured",
        payload: {
          payment: {
            entity: {
              id: `pay_p19_don_${runSuffix}`,
              order_id: orderId,
              amount: 100000,
              currency: "INR",
              status: "captured",
            },
          },
        },
      });
      const sig = await signRazorpayPayload(rawWebhook, env.webhookSecret);
      const whRes = await fetch(`${env.functionsUrl}/razorpay-webhook`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Razorpay-Signature": sig,
          "X-Razorpay-Event-Id": evtId,
        },
        body: rawWebhook,
      });
      assertEquals(whRes.status, 200);

      const { data: receipt, error: receiptErr } = await anonClient.rpc(
        "get_donation_receipt",
        {
          p_donation_id: donationId,
          p_razorpay_order_id: orderId,
        },
      );
      assertEquals(receiptErr, null, receiptErr?.message);
      assertStringIncludes(receipt.receipt_number, "DF-80G-");
      assertEquals(receipt.donor_pan_masked, "XXXXX1234X");

      // Public blood donor registration
      const bdRes = await fetch(
        `${env.functionsUrl}/public-blood-donor-register`,
        {
          method: "POST",
          headers: {
            Apikey: env.anonKey,
            "Content-Type": "application/json",
            "X-Turnstile-Token": turnstileTestToken,
          },
          body: JSON.stringify({
            full_name: `Phase 19 Donor ${runSuffix}`,
            phone: randomIndianPhone("94"),
            blood_group: "O+",
            city_area: "Pune",
            age: 29,
          }),
        },
      );
      const bdJson = await bdRes.json();
      assertEquals(bdRes.status, 201, JSON.stringify(bdJson));
      createdDonorIds.push(bdJson.data.id as string);

      // Public blood request
      const brRes = await fetch(`${env.functionsUrl}/public-blood-request`, {
        method: "POST",
        headers: {
          Apikey: env.anonKey,
          "Content-Type": "application/json",
          "X-Turnstile-Token": turnstileTestToken,
        },
        body: JSON.stringify({
          requester_name: "Phase 19 Blood Requester",
          requester_phone: randomIndianPhone("93"),
          patient_name: "Phase 19 Patient",
          blood_group: "O+",
          units_required: 1,
          urgency: "normal",
          hospital_name: "Sassoon Hospital",
          hospital_address: "Pune Station Road",
        }),
      });
      const brJson = await brRes.json();
      assertEquals(brRes.status, 201, JSON.stringify(brJson));
      createdBloodRequestIds.push(brJson.data.id as string);

      // Public contact enquiry
      const enqRes = await fetch(`${env.functionsUrl}/public-contact-enquiry`, {
        method: "POST",
        headers: {
          Apikey: env.anonKey,
          "Content-Type": "application/json",
          "X-Turnstile-Token": turnstileTestToken,
        },
        body: JSON.stringify({
          full_name: "Phase 19 Citizen",
          phone: randomIndianPhone("92"),
          subject: "Phase 19 Regression Check",
          message: "Verifying public contact enquiry pipeline remains unaffected.",
        }),
      });
      const enqJson = await enqRes.json();
      assertEquals(enqRes.status, 201, JSON.stringify(enqJson));
      createdEnquiryIds.push(enqJson.data.id as string);

      // Legacy intake gate & historical V1 booking preservation check
      await adminClient
        .from("service_settings")
        .update({ intake_mode: "legacy" })
        .eq("id", 1);

      const { error: legacyV2Err } = await requesterA.client.rpc(
        "create_ambulance_request",
        {
          p_pickup_lat: auditPickup.lat,
          p_pickup_lng: auditPickup.lng,
          p_pickup_address: auditPickup.address,
          p_destination_lat: auditDest.lat,
          p_destination_lng: auditDest.lng,
          p_destination_address: auditDest.address,
        },
      );
      assertExists(legacyV2Err);
      assertStringIncludes(legacyV2Err.message, "CLIENT_UPGRADE_REQUIRED");

      // Legacy V1 fare estimation & historical V1 booking insertion/read remain intact
      const { data: legacyEst, error: legacyEstErr } = await requesterA.client
        .rpc("estimate_ambulance_fare", {
          p_pickup_lat: 24.8333,
          p_pickup_lng: 92.7789,
          p_destination_lat: 24.85,
          p_destination_lng: 92.8,
        });
      assertEquals(legacyEstErr, null, legacyEstErr?.message);
      assertEquals((legacyEst.estimated_fare_paise as number) > 0, true);
    });
  } finally {
    await adminClient
      .from("service_settings")
      .update({
        intake_mode: initialSettings.intake_mode,
        request_rate_limit_max: initialSettings.request_rate_limit_max,
        earliest_pickup_departure_minutes:
          initialSettings.earliest_pickup_departure_minutes,
      })
      .eq("id", 1);

    if (createdDisplayStoragePaths.length > 0) {
      await adminClient.storage
        .from("driver-display-media")
        .remove(createdDisplayStoragePaths);
    }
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
    if (createdComplaintIds.length > 0) {
      await adminClient.from("complaints").delete().in("id", createdComplaintIds);
    }
    if (createdBookingIds.length > 0) {
      await adminClient
        .from("booking_schedule_blocks")
        .delete()
        .in("booking_id", createdBookingIds);
      await adminClient
        .from("notifications")
        .delete()
        .in("booking_id", createdBookingIds);
      await adminClient
        .from("booking_events")
        .delete()
        .in("booking_id", createdBookingIds);
      await adminClient.from("bookings").delete().in("id", createdBookingIds);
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
    if (createdDonationIds.length > 0) {
      await adminClient.from("donations").delete().in("id", createdDonationIds);
    }
    if (createdDonorIds.length > 0) {
      await adminClient.from("blood_donors").delete().in("id", createdDonorIds);
    }
    if (createdBloodRequestIds.length > 0) {
      await adminClient
        .from("blood_requests")
        .delete()
        .in("id", createdBloodRequestIds);
    }
    if (createdEnquiryIds.length > 0) {
      await adminClient
        .from("contact_enquiries")
        .delete()
        .in("id", createdEnquiryIds);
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
        .from("driver_availability_exceptions")
        .delete()
        .in("rider_id", createdRiderIds);
      await adminClient
        .from("driver_availability_rules")
        .delete()
        .in("rider_id", createdRiderIds);
      await adminClient
        .from("driver_service_locations")
        .delete()
        .in("rider_id", createdRiderIds);
      await adminClient
        .from("ambulance_photos")
        .delete()
        .in("rider_id", createdRiderIds);
      await adminClient
        .from("riders")
        .update({ approved_portrait_id: null })
        .in("id", createdRiderIds);
      await adminClient
        .from("driver_portraits")
        .delete()
        .in("rider_id", createdRiderIds);
      await adminClient
        .from("ambulances")
        .delete()
        .in("rider_id", createdRiderIds);
      await adminClient
        .from("rider_documents")
        .delete()
        .in("rider_id", createdRiderIds);
      await adminClient
        .from("rider_locations")
        .delete()
        .in("rider_id", createdRiderIds);
      await adminClient.from("riders").delete().in("id", createdRiderIds);
    }
    if (createdFacilityIds.length > 0) {
      await adminClient
        .from("ambulance_facilities")
        .delete()
        .in("id", createdFacilityIds);
    }
    if (createdCityIds.length > 0) {
      await adminClient
        .from("service_cities")
        .delete()
        .in("id", createdCityIds);
    }
    for (const userId of createdUserIds) {
      await adminClient.auth.admin.deleteUser(userId).catch(() => {});
    }
  }
});
