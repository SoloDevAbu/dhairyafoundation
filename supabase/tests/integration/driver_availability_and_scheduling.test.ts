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

async function onboardApprovedV2Driver(
  adminClient: SupabaseClient,
  driver: UserSession,
  adminUser: UserSession,
  opts: {
    cityId: string;
    facilityId: string;
    regNumber: string;
    suffix: string;
    ratePaisePerKm?: number;
  },
): Promise<{ riderId: string; ambulanceId: string }> {
  const { data: idRes, error: idErr } = await driver.client.rpc(
    "ensure_pending_rider_identity",
  );
  if (idErr || !idRes?.rider_id) {
    throw new Error(`Failed to ensure pending rider: ${idErr?.message}`);
  }
  const riderId = idRes.rider_id as string;

  const docIds: Record<string, string> = {};
  for (const docType of [
    "driving_license",
    "aadhaar_or_id",
    "vehicle_rc",
    "vehicle_insurance",
    "ambulance_permit",
  ] as const) {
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
      },
      p_city_id: opts.cityId,
      p_ambulance_id: ambulanceId,
      p_document_ids: docIds,
      p_portrait_asset_id: portraitRes.id,
      p_ambulance_photo_id: ambPhotoRes.id,
      p_rate_paise_per_km: opts.ratePaisePerKm ?? 2000,
    },
  );
  if (appErr || !appRes?.application?.id) {
    throw new Error(`Failed to submit application: ${appErr?.message}`);
  }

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

  // Ensure no leftover dues block
  await adminClient
    .from("riders")
    .update({ is_dues_blocked: false, unpaid_cash_rides_count: 0 })
    .eq("id", riderId);

  return { riderId, ambulanceId };
}

function addDaysIstDate(baseIsoDate: string, days: number): string {
  const parts = baseIsoDate.split("-").map(Number);
  const y = parts[0]!;
  const m = parts[1]!;
  const d = parts[2]!;
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(dt.getUTCDate()).padStart(2, "0");
  return `${yy}-${mm}-${dd}`;
}

function getWeekdayFromIsoDate(isoDate: string): number {
  const parts = isoDate.split("-").map(Number);
  return new Date(Date.UTC(parts[0]!, parts[1]! - 1, parts[2]!)).getUTCDay();
}

function getCurrentIstDate(): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const y = parts.find((p) => p.type === "year")!.value;
  const m = parts.find((p) => p.type === "month")!.value;
  const d = parts.find((p) => p.type === "day")!.value;
  return `${y}-${m}-${d}`;
}

Deno.test("Phase 14 E2E: Driver Availability, Capacity Calculation & Conflict Protection (14.1–14.3)", async (t) => {
  const env = resolveTestEnv();
  const adminClient = createClient(
    env.apiUrl,
    env.serviceRoleKey,
    CLIENT_OPTIONS,
  );
  const anonClient = createClient(env.apiUrl, env.anonKey, CLIENT_OPTIONS);

  const runSuffix = crypto.randomUUID().slice(0, 8).toLowerCase();
  const createdUserIds: string[] = [];
  const createdRiderIds: string[] = [];
  const createdBookingIds: string[] = [];

  try {
    const userA = await createUserSession(env, adminClient, {
      email: `p14-usera-${runSuffix}@example.test`,
      fullName: "Phase14 User A",
    });
    createdUserIds.push(userA.id);

    const userB = await createUserSession(env, adminClient, {
      email: `p14-userb-${runSuffix}@example.test`,
      fullName: "Phase14 User B",
    });
    createdUserIds.push(userB.id);

    const driverA = await createUserSession(env, adminClient, {
      email: `p14-drivera-${runSuffix}@example.test`,
      fullName: "Phase14 Driver A",
    });
    createdUserIds.push(driverA.id);

    const driverB = await createUserSession(env, adminClient, {
      email: `p14-driverb-${runSuffix}@example.test`,
      fullName: "Phase14 Driver B",
    });
    createdUserIds.push(driverB.id);

    const driverC = await createUserSession(env, adminClient, {
      email: `p14-driverc-${runSuffix}@example.test`,
      fullName: "Phase14 Driver C",
    });
    createdUserIds.push(driverC.id);

    const adminUser = await createUserSession(env, adminClient, {
      email: `p14-admin-${runSuffix}@example.test`,
      fullName: "Phase14 Admin",
      role: "admin",
    });
    createdUserIds.push(adminUser.id);

    const { data: citiesRes } = await driverA.client.rpc("list_service_cities");
    const puneId = (citiesRes.items as Array<{ id: string; code: string }>)
      .find((c) => c.code === "pune")?.id;
    assertExists(puneId);

    const { data: facRes } = await driverA.client.rpc("list_facilities");
    const oxygenId = (facRes.items as Array<{ id: string; code: string }>)
      .find((f) => f.code === "oxygen")?.id;
    assertExists(oxygenId);

    const regSuffix = runSuffix.slice(0, 4).toUpperCase();
    const drvA = await onboardApprovedV2Driver(adminClient, driverA, adminUser, {
      cityId: puneId,
      facilityId: oxygenId,
      regNumber: `MH12A${regSuffix}`,
      suffix: `a-${runSuffix}`,
    });
    createdRiderIds.push(drvA.riderId);

    const drvB = await onboardApprovedV2Driver(adminClient, driverB, adminUser, {
      cityId: puneId,
      facilityId: oxygenId,
      regNumber: `MH12B${regSuffix}`,
      suffix: `b-${runSuffix}`,
    });
    createdRiderIds.push(drvB.riderId);

    const drvC = await onboardApprovedV2Driver(adminClient, driverC, adminUser, {
      cityId: puneId,
      facilityId: oxygenId,
      regNumber: `MH12C${regSuffix}`,
      suffix: `c-${runSuffix}`,
    });
    createdRiderIds.push(drvC.riderId);

    const todayIst = getCurrentIstDate();
    const day1Ist = addDaysIstDate(todayIst, 1);
    const day2Ist = addDaysIstDate(todayIst, 2);
    const day3Ist = addDaysIstDate(todayIst, 3);
    const day1Wd = getWeekdayFromIsoDate(day1Ist);
    const day2Wd = getWeekdayFromIsoDate(day2Ist);
    const day3Wd = getWeekdayFromIsoDate(day3Ist);

    // Helper to create a synthetic booking row for schedule block / conflict tests
    async function insertTestBooking(opts: {
      userId: string;
      riderId: string | null;
      status: string;
      codeSuffix: string;
    }): Promise<string> {
      const { data: row, error } = await adminClient
        .from("bookings")
        .insert({
          booking_code: `DF-P14-${runSuffix}-${opts.codeSuffix}`.toUpperCase(),
          user_id: opts.userId,
          assigned_rider_id: opts.riderId,
          status: opts.status,
          dispatch_mode: "manual_admin",
          payment_method: "cash",
          pickup_location: "SRID=4326;POINT(73.8567 18.5204)",
          pickup_lat: 18.5204,
          pickup_lng: 73.8567,
          pickup_address: "Shivajinagar, Pune",
          destination_location: "SRID=4326;POINT(72.8777 19.0760)",
          destination_lat: 19.076,
          destination_lng: 72.8777,
          destination_address: "KEM Hospital, Mumbai",
          estimated_distance_meters: 150000,
          estimated_fare_paise: 300000,
          agreed_fare_paise: 300000,
        })
        .select("id")
        .single();
      if (error || !row?.id) {
        throw new Error(`Failed to insert test booking: ${error?.message}`);
      }
      createdBookingIds.push(row.id);
      return row.id;
    }

    await t.step(
      "14.1 Persist calendar: overnight hours, adjacent ranges, exceptions, expired exceptions, STALE_REVISION, SCHEDULE_CONFLICT & cross-driver denial",
      async () => {
        // Direct client update of riders.schedule_revision is blocked by guard trigger
        const { error: tamperErr } = await driverA.client
          .from("riders")
          .update({ schedule_revision: 99 })
          .eq("id", drvA.riderId);
        assertExists(tamperErr);

        // Overlapping weekly windows rejected as INVALID_SCHEDULE
        const { error: overlapRuleErr } = await driverA.client.rpc(
          "set_driver_schedule",
          {
            p_weekly_windows: [
              { weekday: day1Wd, start_minute: 480, end_minute: 780 },
              { weekday: day1Wd, start_minute: 720, end_minute: 1080 },
            ],
            p_revision: 1,
          },
        );
        assertExists(overlapRuleErr);
        assertStringIncludes(overlapRuleErr.message, "[INVALID_SCHEDULE]");

        // Set overnight hours on day1 (22:00..06:00 -> 1320..1800) and adjacent ranges on day2 (08:00..12:00 + 12:00..18:00)
        const { data: sched1, error: sched1Err } = await driverA.client.rpc(
          "set_driver_schedule",
          {
            p_weekly_windows: [
              { weekday: day1Wd, start_minute: 1320, end_minute: 1800 },
              { weekday: day2Wd, start_minute: 480, end_minute: 720 },
              { weekday: day2Wd, start_minute: 720, end_minute: 1080 },
              { weekday: day3Wd, start_minute: 480, end_minute: 1080 },
            ],
            p_revision: 1,
          },
        );
        assertEquals(sched1Err, null);
        assertEquals(sched1.schedule_revision, 2);
        assertEquals(sched1.rules.length, 4);

        // Stale revision rejected
        const { error: staleErr } = await driverA.client.rpc(
          "set_driver_schedule",
          {
            p_weekly_windows: [
              { weekday: day3Wd, start_minute: 480, end_minute: 1080 },
            ],
            p_revision: 1,
          },
        );
        assertExists(staleErr);
        assertStringIncludes(staleErr.message, "[STALE_REVISION]");

        // Concurrent edits at revision 2: exactly 1 succeeds, 1 fails with STALE_REVISION
        const [race1, race2] = await Promise.all([
          driverA.client.rpc("set_driver_schedule", {
            p_weekly_windows: [
              { weekday: day1Wd, start_minute: 1320, end_minute: 1800 },
              { weekday: day2Wd, start_minute: 480, end_minute: 720 },
              { weekday: day2Wd, start_minute: 720, end_minute: 1080 },
              { weekday: day3Wd, start_minute: 480, end_minute: 1080 },
            ],
            p_revision: 2,
          }),
          driverA.client.rpc("set_driver_schedule", {
            p_weekly_windows: [
              { weekday: day1Wd, start_minute: 1320, end_minute: 1800 },
              { weekday: day2Wd, start_minute: 480, end_minute: 720 },
              { weekday: day2Wd, start_minute: 720, end_minute: 1080 },
              { weekday: day3Wd, start_minute: 480, end_minute: 1080 },
            ],
            p_revision: 2,
          }),
        ]);
        const raceSuccesses = [race1, race2].filter((r) => !r.error);
        const raceFailures = [race1, race2].filter((r) => r.error);
        assertEquals(raceSuccesses.length, 1);
        assertEquals(raceFailures.length, 1);
        assertStringIncludes(
          raceFailures[0]!.error!.message,
          "[STALE_REVISION]",
        );
        assertEquals(raceSuccesses[0]!.data.schedule_revision, 3);

        // Invalid exception interval rejected
        const { error: badExcErr } = await driverA.client.rpc(
          "block_driver_availability",
          {
            p_start_at: `${day3Ist}T13:00:00+05:30`,
            p_end_at: `${day3Ist}T12:00:00+05:30`,
            p_revision: 3,
          },
        );
        assertExists(badExcErr);
        assertStringIncludes(badExcErr.message, "[INVALID_SCHEDULE]");

        // Block future leave exception (12:00..13:00 on day3) and an expired past exception
        const { data: excRes, error: excErr } = await driverA.client.rpc(
          "block_driver_availability",
          {
            p_start_at: `${day3Ist}T12:00:00+05:30`,
            p_end_at: `${day3Ist}T13:00:00+05:30`,
            p_revision: 3,
            p_reason: "Private family appointment",
          },
        );
        assertEquals(excErr, null);
        assertEquals(excRes.schedule_revision, 4);

        const pastDay = addDaysIstDate(todayIst, -3);
        const { data: pastExcRes, error: pastExcErr } = await driverA.client
          .rpc("block_driver_availability", {
            p_start_at: `${pastDay}T09:00:00+05:30`,
            p_end_at: `${pastDay}T11:00:00+05:30`,
            p_revision: 4,
            p_reason: "Expired dental visit",
          });
        assertEquals(pastExcErr, null);
        assertEquals(pastExcRes.schedule_revision, 5);

        // Cross-driver calendar denial & RLS isolation
        const { error: crossCalErr } = await driverB.client.rpc(
          "get_driver_calendar",
          {
            p_from: `${pastDay}T00:00:00+05:30`,
            p_to: `${day3Ist}T23:59:59+05:30`,
            p_rider_id: drvA.riderId,
          },
        );
        assertExists(crossCalErr);
        assertStringIncludes(crossCalErr.message, "[FORBIDDEN]");

        const { error: nonDriverCalErr } = await userA.client.rpc(
          "get_driver_calendar",
          {
            p_from: `${todayIst}T00:00:00+05:30`,
            p_to: `${day3Ist}T23:59:59+05:30`,
          },
        );
        assertExists(nonDriverCalErr);
        assertStringIncludes(nonDriverCalErr.message, "[FORBIDDEN]");

        const { data: crossRules } = await driverB.client
          .from("driver_availability_rules")
          .select("id")
          .eq("rider_id", drvA.riderId);
        assertEquals(crossRules?.length ?? 0, 0);

        const { data: crossExcs } = await driverB.client
          .from("driver_availability_exceptions")
          .select("id")
          .eq("rider_id", drvA.riderId);
        assertEquals(crossExcs?.length ?? 0, 0);

        // Own driver calendar returns rules, exceptions (with is_expired), and revision
        const { data: calRes, error: calErr } = await driverA.client.rpc(
          "get_driver_calendar",
          {
            p_from: `${pastDay}T00:00:00+05:30`,
            p_to: `${day3Ist}T23:59:59+05:30`,
          },
        );
        assertEquals(calErr, null);
        assertEquals(calRes.schedule_revision, 5);
        assertEquals(calRes.rules.length, 4);
        assertEquals(calRes.exceptions.length, 2);
        const expiredFlag = (
          calRes.exceptions as Array<{ reason: string; is_expired: boolean }>
        ).find((e) => e.reason === "Expired dental visit")?.is_expired;
        const futureFlag = (
          calRes.exceptions as Array<{ reason: string; is_expired: boolean }>
        ).find((e) => e.reason === "Private family appointment")?.is_expired;
        assertEquals(expiredFlag, true);
        assertEquals(futureFlag, false);

        // Committed booking schedule block prevents removing committed hours or blocking over it
        const committedBookingId = await insertTestBooking({
          userId: userA.id,
          riderId: drvA.riderId,
          status: "completed",
          codeSuffix: "c1",
        });
        const { error: blockInsErr } = await adminClient
          .from("booking_schedule_blocks")
          .insert({
            booking_id: committedBookingId,
            rider_id: drvA.riderId,
            ambulance_id: drvA.ambulanceId,
            user_id: userA.id,
            occupied_range:
              `[${day3Ist}T13:30:00+05:30,${day3Ist}T18:00:00+05:30)`,
          });
        assertEquals(blockInsErr, null);

        // Removing day3 hours or clearing schedule hits SCHEDULE_CONFLICT with booking ID
        const { error: conflictSchedErr } = await driverA.client.rpc(
          "set_driver_schedule",
          {
            p_weekly_windows: [],
            p_revision: 5,
          },
        );
        assertExists(conflictSchedErr);
        assertStringIncludes(conflictSchedErr.message, "[SCHEDULE_CONFLICT]");
        assertStringIncludes(conflictSchedErr.message, committedBookingId);

        // Blocking leave overlapping the committed booking hits SCHEDULE_CONFLICT with booking ID
        const { error: conflictExcErr } = await driverA.client.rpc(
          "block_driver_availability",
          {
            p_start_at: `${day3Ist}T14:00:00+05:30`,
            p_end_at: `${day3Ist}T15:00:00+05:30`,
            p_revision: 5,
            p_reason: "Overlap attempt",
          },
        );
        assertExists(conflictExcErr);
        assertStringIncludes(conflictExcErr.message, "[SCHEDULE_CONFLICT]");
        assertStringIncludes(conflictExcErr.message, committedBookingId);

        // Clean up this test block for step 14.2 tests (will re-insert in 14.2)
        await adminClient
          .from("booking_schedule_blocks")
          .delete()
          .eq("booking_id", committedBookingId);
        await adminClient.from("bookings").delete().eq("id", committedBookingId);
      },
    );

    await t.step(
      "14.2 Calculate capacity: 150 km math, overnight spill, adjacent merge, 12:00-13:00 exception, horizon boundaries, busy/free drivers & privacy",
      async () => {
        // Verify public_service_settings does not leak internal scheduling config
        const { data: pubSettings } = await anonClient
          .from("public_service_settings")
          .select("*")
          .single();
        assertExists(pubSettings);
        assertEquals("calendar_timezone" in pubSettings, false);
        assertEquals("planning_speed_kmh" in pubSettings, false);

        // Verify admin_update_service_settings can update and restore scheduling config
        const { data: updSettings, error: updSettingsErr } = await adminUser
          .client
          .rpc("admin_update_service_settings", {
            p_payload: { planning_speed_kmh: 45 },
          });
        assertEquals(updSettingsErr, null);
        assertEquals(updSettings.settings.planning_speed_kmh, 45);
        await adminUser.client.rpc("admin_update_service_settings", {
          p_payload: { planning_speed_kmh: 40 },
        });

        // Driver B has no working hours yet -> get_driver_v2_eligibility and set_request_availability enforce working hours
        const { data: eligB } = await driverB.client.rpc(
          "get_driver_v2_eligibility",
        );
        assertEquals(eligB.is_eligible_for_requests, false);
        assertEquals(eligB.checks.working_hours_configured, false);
        assertEquals(
          (eligB.blocking_reasons as string[]).includes(
            "WORKING_HOURS_NOT_CONFIGURED",
          ),
          true,
        );
        assertEquals("calendar_gated_until_phase_14" in eligB, false);

        const { error: noHoursEnableErr } = await driverB.client.rpc(
          "set_request_availability",
          { p_enabled: true },
        );
        assertExists(noHoursEnableErr);
        assertStringIncludes(noHoursEnableErr.message, "[DRIVER_INELIGIBLE]");

        // Driver A has working hours -> can enable requests
        const { data: enableA, error: enableAErr } = await driverA.client.rpc(
          "set_request_availability",
          { p_enabled: true },
        );
        assertEquals(enableAErr, null);
        assertEquals(enableA.is_currently_receiving_requests, true);

        // 14.2a: Adjacent merge on day2 (08:00..12:00 + 12:00..18:00 = 08:00..18:00) for 150 km @ default settings
        // Reference time = day2 07:00 IST -> 08:00 occupies [08:00, 12:30), last start = 13:30 [13:30, 18:00)
        const { data: day2Slots, error: day2Err } = await driverA.client.rpc(
          "preview_driver_available_slots",
          {
            p_distance_metres: 150000,
            p_from_date: day2Ist,
            p_to_date: day2Ist,
            p_reference_time: `${day2Ist}T07:00:00+05:30`,
          },
        );
        assertEquals(day2Err, null);
        const day2List = day2Slots.slots as Array<{
          start_at: string;
          expected_end_at: string;
          occupied_until: string;
          duration_minutes: number;
          turnaround_minutes: number;
        }>;
        // Starts from 08:00 to 13:30 every 30 min = 12 slots
        assertEquals(day2List.length, 12);
        const firstDay2Slot = day2List[0]!;
        const lastDay2Slot = day2List[day2List.length - 1]!;
        assertEquals(firstDay2Slot.duration_minutes, 240);
        assertEquals(firstDay2Slot.turnaround_minutes, 30);
        assertEquals(
          new Date(firstDay2Slot.start_at).getTime(),
          Date.parse(`${day2Ist}T08:00:00+05:30`),
        );
        assertEquals(
          new Date(firstDay2Slot.expected_end_at).getTime(),
          Date.parse(`${day2Ist}T12:00:00+05:30`),
        );
        assertEquals(
          new Date(firstDay2Slot.occupied_until).getTime(),
          Date.parse(`${day2Ist}T12:30:00+05:30`),
        );
        assertEquals(
          new Date(lastDay2Slot.start_at).getTime(),
          Date.parse(`${day2Ist}T13:30:00+05:30`),
        );

        // Exact boundary: when reference_time = 08:00:00 IST, 08:00 is excluded, first start is 08:30
        const { data: exactBoundSlots } = await driverA.client.rpc(
          "preview_driver_available_slots",
          {
            p_distance_metres: 150000,
            p_from_date: day2Ist,
            p_to_date: day2Ist,
            p_reference_time: `${day2Ist}T08:00:00+05:30`,
          },
        );
        assertEquals(
          new Date(exactBoundSlots.slots[0].start_at).getTime(),
          Date.parse(`${day2Ist}T08:30:00+05:30`),
        );

        // 14.2b: Spec 12:00-13:00 exception on day3 (08:00..18:00) leaves ONLY 13:00 and 13:30 for 150 km
        const { data: day3Slots } = await driverA.client.rpc(
          "preview_driver_available_slots",
          {
            p_distance_metres: 150000,
            p_from_date: day3Ist,
            p_to_date: day3Ist,
            p_reference_time: `${day3Ist}T07:00:00+05:30`,
          },
        );
        const day3Starts = (
          day3Slots.slots as Array<{ start_at: string }>
        ).map((s) => new Date(s.start_at).getTime());
        assertEquals(day3Starts, [
          Date.parse(`${day3Ist}T13:00:00+05:30`),
          Date.parse(`${day3Ist}T13:30:00+05:30`),
        ]);

        // Competing booking at 13:30 removes both 13:00 and 13:30 on day3
        const competingId = await insertTestBooking({
          userId: userA.id,
          riderId: drvA.riderId,
          status: "completed",
          codeSuffix: "c2",
        });
        await adminClient.from("booking_schedule_blocks").insert({
          booking_id: competingId,
          rider_id: drvA.riderId,
          ambulance_id: drvA.ambulanceId,
          user_id: userA.id,
          occupied_range:
            `[${day3Ist}T13:30:00+05:30,${day3Ist}T18:00:00+05:30)`,
        });

        const { data: day3AfterBooking } = await driverA.client.rpc(
          "preview_driver_available_slots",
          {
            p_distance_metres: 150000,
            p_from_date: day3Ist,
            p_to_date: day3Ist,
            p_reference_time: `${day3Ist}T07:00:00+05:30`,
          },
        );
        assertEquals(day3AfterBooking.slots.length, 0);

        // Busy driver with later availability (day2 08:00..12:30 occupied, reference 08:30 -> 12:30, 13:00, 13:30 open)
        const busyMorningId = await insertTestBooking({
          userId: userB.id,
          riderId: drvA.riderId,
          status: "completed",
          codeSuffix: "c3",
        });
        await adminClient.from("booking_schedule_blocks").insert({
          booking_id: busyMorningId,
          rider_id: drvA.riderId,
          ambulance_id: drvA.ambulanceId,
          user_id: userB.id,
          occupied_range:
            `[${day2Ist}T08:00:00+05:30,${day2Ist}T12:30:00+05:30)`,
        });

        const { data: laterAvailSlots } = await driverA.client.rpc(
          "preview_driver_available_slots",
          {
            p_distance_metres: 150000,
            p_from_date: day2Ist,
            p_to_date: day2Ist,
            p_reference_time: `${day2Ist}T08:30:00+05:30`,
          },
        );
        const laterStarts = (
          laterAvailSlots.slots as Array<{ start_at: string }>
        ).map((s) => new Date(s.start_at).getTime());
        assertEquals(laterStarts, [
          Date.parse(`${day2Ist}T12:30:00+05:30`),
          Date.parse(`${day2Ist}T13:00:00+05:30`),
          Date.parse(`${day2Ist}T13:30:00+05:30`),
        ]);

        const { data: busyEligible } = await adminClient.rpc(
          "is_driver_v2_slot_eligible",
          {
            p_rider_id: drvA.riderId,
            p_distance_metres: 150000,
            p_reference_time: `${day2Ist}T08:30:00+05:30`,
          },
        );
        assertEquals(busyEligible, true);

        // 14.2c: Previous-day spill (day1 22:00..06:00 spills onto day2 00:00..06:00)
        // Querying ONLY day2Ist with 10 km (30 min + 30 min turnaround = 60 min) at ref 00:15 IST
        const { data: spillSlots } = await driverA.client.rpc(
          "preview_driver_available_slots",
          {
            p_distance_metres: 10000,
            p_from_date: day2Ist,
            p_to_date: day2Ist,
            p_reference_time: `${day2Ist}T00:15:00+05:30`,
          },
        );
        const spillEarlyStarts = (
          spillSlots.slots as Array<{ start_at: string }>
        )
          .map((s) => new Date(s.start_at).getTime())
          .filter((ms) => ms < Date.parse(`${day2Ist}T08:00:00+05:30`));
        assertEquals(spillEarlyStarts[0], Date.parse(`${day2Ist}T00:30:00+05:30`));
        assertEquals(
          spillEarlyStarts[spillEarlyStarts.length - 1],
          Date.parse(`${day2Ist}T05:00:00+05:30`),
        );
        // 05:30 would end at 06:30 > 06:00, so it must NOT be present
        assertEquals(
          spillEarlyStarts.includes(Date.parse(`${day2Ist}T05:30:00+05:30`)),
          false,
        );

        // 14.2d: No free starts -> is_driver_v2_slot_eligible = false
        // Give driverB a short 2-hour weekly window on day1 only, and block all occurrences of day1Wd in the 30-day horizon
        await driverB.client.rpc("set_driver_schedule", {
          p_weekly_windows: [
            { weekday: day1Wd, start_minute: 480, end_minute: 600 },
          ],
          p_revision: 1,
        });
        await driverB.client.rpc("set_request_availability", {
          p_enabled: true,
        });
        let bRev = 2;
        for (let offset = 1; offset <= 29; offset += 7) {
          const targetD = addDaysIstDate(todayIst, offset);
          const { data: blkRes } = await driverB.client.rpc(
            "block_driver_availability",
            {
              p_start_at: `${targetD}T08:00:00+05:30`,
              p_end_at: `${targetD}T10:00:00+05:30`,
              p_revision: bRev,
              p_reason: "Full leave",
            },
          );
          bRev = blkRes.schedule_revision as number;
        }

        const { data: noFreeEligible } = await adminClient.rpc(
          "is_driver_v2_slot_eligible",
          {
            p_rider_id: drvB.riderId,
            p_distance_metres: 10000,
            p_reference_time: `${todayIst}T07:00:00+05:30`,
          },
        );
        assertEquals(noFreeEligible, false);

        // Privacy checks: preview_driver_available_slots denies other driver/user/anon and never exposes leave reasons
        assertEquals(
          JSON.stringify(day3Slots).includes("Private family appointment"),
          false,
        );
        const { error: crossPreviewErr } = await driverB.client.rpc(
          "preview_driver_available_slots",
          {
            p_distance_metres: 150000,
            p_rider_id: drvA.riderId,
          },
        );
        assertExists(crossPreviewErr);
        assertStringIncludes(crossPreviewErr.message, "[FORBIDDEN]");

        const { error: anonSlotErr } = await anonClient.rpc(
          "is_driver_v2_slot_eligible",
          {
            p_rider_id: drvA.riderId,
            p_distance_metres: 150000,
          },
        );
        assertExists(anonSlotErr);

        // Clean up temporary bookings from 14.2
        await adminClient
          .from("booking_schedule_blocks")
          .delete()
          .in("booking_id", [competingId, busyMorningId]);
        await adminClient
          .from("bookings")
          .delete()
          .in("id", [competingId, busyMorningId]);
      },
    );

    await t.step(
      "14.3 Conflict protection: concurrent rider race, concurrent vehicle race, user exclusion, adjacent pass & legacy live-ride compatibility",
      async () => {
        const raceDate = addDaysIstDate(todayIst, 5);

        // 14.3a: Race overlapping intervals on the SAME rider (distinct vehicles & distinct users)
        // Create a second ambulance for drvA (non-primary) so only rider_id overlaps
        const { data: ambA2Res, error: ambA2Err } = await driverA.client.rpc(
          "register_ambulance",
          {
            p_registration_number: `MH12X${regSuffix}`,
            p_model: "Maruti Eeco",
            p_category: "basic",
            p_facility_ids: [oxygenId],
            p_is_primary: false,
          },
        );
        assertEquals(ambA2Err, null);
        const ambA2Id = ambA2Res.ambulance.id as string;

        const rBooking1 = await insertTestBooking({
          userId: userA.id,
          riderId: drvA.riderId,
          status: "completed",
          codeSuffix: "rr1",
        });
        const rBooking2 = await insertTestBooking({
          userId: userB.id,
          riderId: drvA.riderId,
          status: "completed",
          codeSuffix: "rr2",
        });

        const [riderRace1, riderRace2] = await Promise.all([
          adminClient.from("booking_schedule_blocks").insert({
            booking_id: rBooking1,
            rider_id: drvA.riderId,
            ambulance_id: drvA.ambulanceId,
            user_id: userA.id,
            occupied_range:
              `[${raceDate}T10:00:00+05:30,${raceDate}T14:30:00+05:30)`,
          }),
          adminClient.from("booking_schedule_blocks").insert({
            booking_id: rBooking2,
            rider_id: drvA.riderId,
            ambulance_id: ambA2Id,
            user_id: userB.id,
            occupied_range:
              `[${raceDate}T12:00:00+05:30,${raceDate}T16:30:00+05:30)`,
          }),
        ]);

        const riderRaceWins = [riderRace1, riderRace2].filter((r) => !r.error);
        const riderRaceLosses = [riderRace1, riderRace2].filter((r) => r.error);
        assertEquals(riderRaceWins.length, 1);
        assertEquals(riderRaceLosses.length, 1);
        assertEquals(riderRaceLosses[0]!.error?.code, "23P01");

        // 14.3b: Race overlapping intervals on the SAME vehicle (distinct riders & distinct users)
        const vDate = addDaysIstDate(todayIst, 6);
        const vBooking1 = await insertTestBooking({
          userId: userA.id,
          riderId: drvB.riderId,
          status: "completed",
          codeSuffix: "vr1",
        });
        const vBooking2 = await insertTestBooking({
          userId: userB.id,
          riderId: drvC.riderId,
          status: "completed",
          codeSuffix: "vr2",
        });

        const [vehRace1, vehRace2] = await Promise.all([
          adminClient.from("booking_schedule_blocks").insert({
            booking_id: vBooking1,
            rider_id: drvB.riderId,
            ambulance_id: drvB.ambulanceId,
            user_id: userA.id,
            occupied_range:
              `[${vDate}T10:00:00+05:30,${vDate}T14:30:00+05:30)`,
          }),
          adminClient.from("booking_schedule_blocks").insert({
            booking_id: vBooking2,
            rider_id: drvC.riderId,
            ambulance_id: drvB.ambulanceId,
            user_id: userB.id,
            occupied_range:
              `[${vDate}T11:30:00+05:30,${vDate}T16:00:00+05:30)`,
          }),
        ]);

        const vehRaceWins = [vehRace1, vehRace2].filter((r) => !r.error);
        const vehRaceLosses = [vehRace1, vehRace2].filter((r) => r.error);
        assertEquals(vehRaceWins.length, 1);
        assertEquals(vehRaceLosses.length, 1);
        assertEquals(vehRaceLosses[0]!.error?.code, "23P01");

        // 14.3c: Adjacent [08:00, 12:30) and [12:30, 17:00) + non-overlapping [18:00, 20:00) all pass for same rider, vehicle, and user
        const adjDate = addDaysIstDate(todayIst, 7);
        const adj1 = await insertTestBooking({
          userId: userA.id,
          riderId: drvC.riderId,
          status: "completed",
          codeSuffix: "adj1",
        });
        const adj2 = await insertTestBooking({
          userId: userA.id,
          riderId: drvC.riderId,
          status: "completed",
          codeSuffix: "adj2",
        });
        const adj3 = await insertTestBooking({
          userId: userA.id,
          riderId: drvC.riderId,
          status: "completed",
          codeSuffix: "adj3",
        });

        const { error: adj1Err } = await adminClient
          .from("booking_schedule_blocks")
          .insert({
            booking_id: adj1,
            rider_id: drvC.riderId,
            ambulance_id: drvC.ambulanceId,
            user_id: userA.id,
            occupied_range:
              `[${adjDate}T08:00:00+05:30,${adjDate}T12:30:00+05:30)`,
          });
        assertEquals(adj1Err, null);

        const { error: adj2Err } = await adminClient
          .from("booking_schedule_blocks")
          .insert({
            booking_id: adj2,
            rider_id: drvC.riderId,
            ambulance_id: drvC.ambulanceId,
            user_id: userA.id,
            occupied_range:
              `[${adjDate}T12:30:00+05:30,${adjDate}T17:00:00+05:30)`,
          });
        assertEquals(adj2Err, null);

        const { error: adj3Err } = await adminClient
          .from("booking_schedule_blocks")
          .insert({
            booking_id: adj3,
            rider_id: drvC.riderId,
            ambulance_id: drvC.ambulanceId,
            user_id: userA.id,
            occupied_range:
              `[${adjDate}T18:00:00+05:30,${adjDate}T20:00:00+05:30)`,
          });
        assertEquals(adj3Err, null);

        // RLS checks on booking_schedule_blocks: userA & drvC read own, drvB cannot read, client write denied
        const { data: userASeeBlocks } = await userA.client
          .from("booking_schedule_blocks")
          .select("booking_id")
          .eq("booking_id", adj1);
        assertEquals(userASeeBlocks?.length, 1);

        const { data: drvCSeeBlocks } = await driverC.client
          .from("booking_schedule_blocks")
          .select("booking_id")
          .eq("booking_id", adj1);
        assertEquals(drvCSeeBlocks?.length, 1);

        const { data: drvBSeeBlocks } = await driverB.client
          .from("booking_schedule_blocks")
          .select("booking_id")
          .eq("booking_id", adj1);
        assertEquals(drvBSeeBlocks?.length ?? 0, 0);

        const { error: clientWriteBlockErr } = await userA.client
          .from("booking_schedule_blocks")
          .insert({
            booking_id: adj1,
            rider_id: drvC.riderId,
            ambulance_id: drvC.ambulanceId,
            user_id: userA.id,
            occupied_range:
              `[${adjDate}T21:00:00+05:30,${adjDate}T22:00:00+05:30)`,
          });
        assertExists(clientWriteBlockErr);

        // 14.3d: Legacy live-ride compatibility guard
        // When drvC has an unreleased schedule block overlapping now(), legacy assignment to drvC is rejected
        const nowMs = Date.now();
        const liveStart = new Date(nowMs - 5 * 60_000).toISOString();
        const liveEnd = new Date(nowMs + 90 * 60_000).toISOString();
        const liveSchedBooking = await insertTestBooking({
          userId: userB.id,
          riderId: drvC.riderId,
          status: "completed", // synthetic parent row for schedule block
          codeSuffix: "live1",
        });
        const { error: liveBlkErr } = await adminClient
          .from("booking_schedule_blocks")
          .insert({
            booking_id: liveSchedBooking,
            rider_id: drvC.riderId,
            ambulance_id: drvC.ambulanceId,
            user_id: userB.id,
            occupied_range: `[${liveStart},${liveEnd})`,
          });
        assertEquals(liveBlkErr, null);

        const { error: legacyConflictErr } = await adminClient
          .from("bookings")
          .insert({
            booking_code: `DF-P14-${runSuffix}-LEG1`.toUpperCase(),
            user_id: userA.id,
            assigned_rider_id: drvC.riderId,
            status: "accepted",
            dispatch_mode: "manual_admin",
            payment_method: "cash",
            pickup_location: "SRID=4326;POINT(73.8567 18.5204)",
            pickup_lat: 18.5204,
            pickup_lng: 73.8567,
            pickup_address: "Shivajinagar, Pune",
            destination_location: "SRID=4326;POINT(72.8777 19.0760)",
            destination_lat: 19.076,
            destination_lng: 72.8777,
            destination_address: "KEM Hospital, Mumbai",
            estimated_distance_meters: 10000,
            estimated_fare_paise: 20000,
            agreed_fare_paise: 20000,
          });
        assertExists(legacyConflictErr);
        assertStringIncludes(
          legacyConflictErr.message,
          "[RIDER_ALREADY_BUSY]",
        );

        // User exclusion race (same userId, distinct riders & vehicles -> 1 wins, 1 hits 23P01)
        const uDate = addDaysIstDate(todayIst, 8);
        const uBooking1 = await insertTestBooking({
          userId: userA.id,
          riderId: drvB.riderId,
          status: "completed",
          codeSuffix: "ur1",
        });
        const uBooking2 = await insertTestBooking({
          userId: userA.id,
          riderId: drvC.riderId,
          status: "completed",
          codeSuffix: "ur2",
        });
        const [userRace1, userRace2] = await Promise.all([
          adminClient.from("booking_schedule_blocks").insert({
            booking_id: uBooking1,
            rider_id: drvB.riderId,
            ambulance_id: drvB.ambulanceId,
            user_id: userA.id,
            occupied_range:
              `[${uDate}T09:00:00+05:30,${uDate}T13:30:00+05:30)`,
          }),
          adminClient.from("booking_schedule_blocks").insert({
            booking_id: uBooking2,
            rider_id: drvC.riderId,
            ambulance_id: drvC.ambulanceId,
            user_id: userA.id,
            occupied_range:
              `[${uDate}T11:00:00+05:30,${uDate}T15:30:00+05:30)`,
          }),
        ]);
        const userRaceWins = [userRace1, userRace2].filter((r) => !r.error);
        const userRaceLosses = [userRace1, userRace2].filter((r) => r.error);
        assertEquals(userRaceWins.length, 1);
        assertEquals(userRaceLosses.length, 1);
        assertEquals(userRaceLosses[0]!.error?.code, "23P01");

        // Releasing a block allows a new overlapping reservation on the same rider/vehicle/user
        const releasedBookingId = userRaceWins[0] === userRace1
          ? uBooking1
          : uBooking2;
        const retryBookingId = userRaceWins[0] === userRace1
          ? uBooking2
          : uBooking1;
        await adminClient
          .from("booking_schedule_blocks")
          .update({ released_at: new Date().toISOString() })
          .eq("booking_id", releasedBookingId);
        const { error: afterReleaseErr } = await adminClient
          .from("booking_schedule_blocks")
          .insert({
            booking_id: retryBookingId,
            rider_id: drvB.riderId,
            ambulance_id: drvB.ambulanceId,
            user_id: userA.id,
            occupied_range:
              `[${uDate}T09:00:00+05:30,${uDate}T13:30:00+05:30)`,
          });
        assertEquals(afterReleaseErr, null);

        // Reverse legacy live-ride check: active legacy ride on drvB blocks immediate schedule block,
        // while allowing a future scheduled block on drvB
        const activeLegacyBooking = await insertTestBooking({
          userId: userA.id,
          riderId: drvB.riderId,
          status: "in_progress",
          codeSuffix: "leg2",
        });
        const futureOnlyParent = await insertTestBooking({
          userId: userB.id,
          riderId: drvB.riderId,
          status: "completed",
          codeSuffix: "fut1",
        });
        const immediateConflictParent = await insertTestBooking({
          userId: userB.id,
          riderId: drvB.riderId,
          status: "completed",
          codeSuffix: "imm1",
        });
        const { error: immBlockErr } = await adminClient
          .from("booking_schedule_blocks")
          .insert({
            booking_id: immediateConflictParent,
            rider_id: drvB.riderId,
            ambulance_id: drvB.ambulanceId,
            user_id: userB.id,
            occupied_range: `[${liveStart},${liveEnd})`,
          });
        assertExists(immBlockErr);
        assertStringIncludes(immBlockErr.message, "[RIDER_ALREADY_BUSY]");

        const futDate = addDaysIstDate(todayIst, 10);
        const { error: futBlockErr } = await adminClient
          .from("booking_schedule_blocks")
          .insert({
            booking_id: futureOnlyParent,
            rider_id: drvB.riderId,
            ambulance_id: drvB.ambulanceId,
            user_id: userB.id,
            occupied_range:
              `[${futDate}T10:00:00+05:30,${futDate}T14:00:00+05:30)`,
          });
        assertEquals(futBlockErr, null);
        assertExists(activeLegacyBooking);
      },
    );
  } finally {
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

    if (createdRiderIds.length > 0) {
      await adminClient
        .from("riders")
        .update({ approved_portrait_id: null, application_id: null })
        .in("id", createdRiderIds);
      await adminClient
        .from("driver_availability_exceptions")
        .delete()
        .in("rider_id", createdRiderIds);
      await adminClient
        .from("driver_availability_rules")
        .delete()
        .in("rider_id", createdRiderIds);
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
      await adminClient.from("riders").delete().in("id", createdRiderIds);
    }

    for (const uid of createdUserIds) {
      await adminClient.auth.admin.deleteUser(uid);
    }
  }
});
