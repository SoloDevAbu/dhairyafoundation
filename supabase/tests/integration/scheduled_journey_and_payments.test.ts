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

Deno.test("Phase 18 E2E: Reminders, Pickup, GPS Scoping, Late Overruns, Cash/Online Reconciliation & Feedback", async (t) => {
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
  const createdComplaintIds: string[] = [];
  const createdWebhookEventIds: string[] = [];
  const createdIdempotencyKeys: string[] = [];
  const createdDisplayStoragePaths: string[] = [];

  const { data: initialSettings, error: initSettingsErr } = await adminClient
    .from("service_settings")
    .select(
      "intake_mode, commission_rate_bps, max_unpaid_cash_rides, location_stale_seconds, earliest_pickup_departure_minutes, turnaround_minutes, request_expiry_seconds, request_rate_limit_max, request_rate_limit_window_seconds",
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

    const adminUser = await createUserSession(env, adminClient, {
      email: `p18.admin.${runSuffix.toLowerCase()}@example.test`,
      fullName: "Phase 18 Admin",
      role: "admin",
    });
    createdUserIds.push(adminUser.id);

    const ownerA = await createUserSession(env, adminClient, {
      email: `p18.ownera.${runSuffix.toLowerCase()}@example.test`,
      fullName: "Phase 18 Owner A",
    });
    createdUserIds.push(ownerA.id);

    const ownerB = await createUserSession(env, adminClient, {
      email: `p18.ownerb.${runSuffix.toLowerCase()}@example.test`,
      fullName: "Phase 18 Owner B",
    });
    createdUserIds.push(ownerB.id);

    const stranger = await createUserSession(env, adminClient, {
      email: `p18.stranger.${runSuffix.toLowerCase()}@example.test`,
      fullName: "Phase 18 Stranger",
    });
    createdUserIds.push(stranger.id);

    const driver1User = await createUserSession(env, adminClient, {
      email: `p18.driver1.${runSuffix.toLowerCase()}@example.test`,
      fullName: "Phase 18 Driver One",
    });
    createdUserIds.push(driver1User.id);

    const driver2User = await createUserSession(env, adminClient, {
      email: `p18.driver2.${runSuffix.toLowerCase()}@example.test`,
      fullName: "Phase 18 Driver Two",
    });
    createdUserIds.push(driver2User.id);

    const pickupPoint = {
      lat: 18.5204,
      lng: 73.8567,
      address: "101 Shivajinagar Main Rd, Pune 411005",
    };
    const destPoint = {
      lat: 18.5642,
      lng: 73.7769,
      address: "202 Baner Medical Center, Pune 411045",
    };

    const { data: puneCity, error: cityErr } = await adminClient
      .from("service_cities")
      .select("id")
      .eq("code", "pune")
      .single();
    if (cityErr || !puneCity) {
      throw new Error(`Failed to fetch Pune service city: ${cityErr?.message}`);
    }
    const puneCityId = puneCity.id as string;

    const { data: facilitiesData, error: facErr } = await adminClient
      .from("ambulance_facilities")
      .select("id, code")
      .in("code", ["oxygen", "stretcher"]);
    if (facErr || !facilitiesData || facilitiesData.length < 1) {
      throw new Error(`Failed to list facilities: ${facErr?.message}`);
    }
    const facilityIds = facilitiesData.map((f) => f.id as string);

    const driver1 = await onboardV2DriverWithMedia(env, driver1User, adminUser, {
      cityId: puneCityId,
      facilityIds,
      category: "basic",
      model: "Force Traveller",
      regNumber: `MH12P18A${runSuffix.slice(0, 4)}`,
      suffix: `d1-${runSuffix.toLowerCase()}`,
      fullName: "Phase 18 Driver One",
      ratePaisePerKm: 2000,
    });
    createdRiderIds.push(driver1.riderId);
    createdDisplayStoragePaths.push(
      driver1.portraitPath,
      driver1.ambulancePhotoPath,
    );

    // Seed driver1 initial location early so stale-threshold checks only need <=21s total elapsed
    await driver1User.client.rpc("upsert_rider_location", {
      p_lat: pickupPoint.lat,
      p_lng: pickupPoint.lng,
    });
    const d1LocationSeededAtMs = Date.now();

    const driver2 = await onboardV2DriverWithMedia(env, driver2User, adminUser, {
      cityId: puneCityId,
      facilityIds,
      category: "advanced",
      model: "Tata Winger ALS",
      regNumber: `MH12P18B${runSuffix.slice(0, 4)}`,
      suffix: `d2-${runSuffix.toLowerCase()}`,
      fullName: "Phase 18 Driver Two",
      ratePaisePerKm: 2500,
    });
    createdRiderIds.push(driver2.riderId);
    createdDisplayStoragePaths.push(
      driver2.portraitPath,
      driver2.ambulancePhotoPath,
    );

    // Helper to create & confirm a V2 booking for a chosen owner and driver
    async function createAndConfirmV2Booking(opts: {
      owner: UserSession;
      driver: OnboardedDriver;
      ratePaisePerKm: number;
      paymentMethod: "cash" | "online";
      slotIndexFromEnd?: number;
      slotIndex?: number;
    }): Promise<{ requestId: string; responseId: string; booking: Record<string, unknown> }> {
      const { data: reqData, error: reqErr } = await opts.owner.client.rpc(
        "create_ambulance_request",
        {
          p_pickup_lat: pickupPoint.lat,
          p_pickup_lng: pickupPoint.lng,
          p_pickup_address: pickupPoint.address,
          p_destination_lat: destPoint.lat,
          p_destination_lng: destPoint.lng,
          p_destination_address: destPoint.address,
          p_idempotency_key: crypto.randomUUID(),
        },
      );
      if (reqErr || !reqData?.request?.id) {
        throw new Error(`create_ambulance_request failed: ${reqErr?.message}`);
      }
      const requestId = reqData.request.id as string;
      createdRequestIds.push(requestId);

      const { data: inbox, error: inboxErr } = await opts.driver.user.client.rpc(
        "list_incoming_requests",
        { p_status: "pending", p_page: 1, p_page_size: 20 },
      );
      if (inboxErr) {
        throw new Error(`list_incoming_requests failed: ${inboxErr.message}`);
      }
      const item = (inbox.items as Array<Record<string, unknown>>).find(
        (row) => row.request_id === requestId,
      );
      if (!item) {
        throw new Error(`Recipient invitation not found for request ${requestId}`);
      }

      const { data: accData, error: accErr } = await opts.driver.user.client.rpc(
        "accept_request",
        {
          p_recipient_id: item.recipient_id,
          p_expected_rate_paise_per_km: opts.ratePaisePerKm,
          p_idempotency_key: crypto.randomUUID(),
        },
      );
      if (accErr || !accData?.response?.id) {
        throw new Error(`accept_request failed: ${accErr?.message}`);
      }
      const responseId = accData.response.id as string;

      const { data: slotsData, error: slotsErr } = await opts.owner.client.rpc(
        "get_available_slots",
        { p_response_id: responseId },
      );
      if (slotsErr || !Array.isArray(slotsData?.slots) || slotsData.slots.length < 3) {
        throw new Error(
          `get_available_slots failed: ${slotsErr?.message ?? "insufficient slots"}`,
        );
      }

      const slots = slotsData.slots as Array<{ start_at: string; expected_end_at: string }>;
      const chosenSlot = opts.slotIndexFromEnd !== undefined
        ? slots[slots.length - opts.slotIndexFromEnd]!
        : slots[opts.slotIndex ?? 1]!;

      const { data: confData, error: confErr } = await opts.owner.client.rpc(
        "confirm_selected_booking",
        {
          p_request_id: requestId,
          p_response_id: responseId,
          p_start_at: chosenSlot.start_at,
          p_payment_method: opts.paymentMethod,
          p_idempotency_key: crypto.randomUUID(),
        },
      );
      if (confErr || !confData?.booking?.id) {
        throw new Error(`confirm_selected_booking failed: ${confErr?.message}`);
      }
      createdBookingIds.push(confData.booking.id as string);

      return {
        requestId,
        responseId,
        booking: confData.booking as Record<string, unknown>,
      };
    }

    // ------------------------------------------------------------------------
    // 18.1: Reminders, start_pickup, V2 tracking, and late overrun overlap
    // ------------------------------------------------------------------------
    let b1Id = "";
    let b1AgreedFare = 0;
    let b2Id = "";

    await t.step("18.1a Reminder scheduling skips elapsed triggers and supersedes stale revisions & elapsed pickup reminders", async () => {
      // Confirm a booking far enough out (> 25 hours) so both 24h & 1h reminders exist
      const confirmed = await createAndConfirmV2Booking({
        owner: ownerA,
        driver: driver1,
        ratePaisePerKm: 2000,
        paymentMethod: "cash",
        slotIndexFromEnd: 4,
      });
      b1Id = confirmed.booking.id as string;
      b1AgreedFare = confirmed.booking.agreed_fare_paise as number;

      const { data: rev1Reminders } = await adminClient
        .from("notifications")
        .select("id, reminder_offset_minutes, schedule_revision, delivery_state, due_at")
        .eq("booking_id", b1Id)
        .eq("type", "v2_booking_reminder");
      assertEquals(rev1Reminders?.length, 4); // 24h & 1h for user and driver

      // Reschedule to another slot -> rev 1 reminders become superseded, rev 2 created
      const { data: slotsAfter } = await ownerA.client.rpc("get_available_slots", {
        p_response_id: confirmed.responseId,
        p_booking_id: b1Id,
      });
      const allSlots = slotsAfter.slots as Array<{ start_at: string }>;
      const newStart = allSlots[allSlots.length - 6]!.start_at;

      const { data: reschData, error: reschErr } = await ownerA.client.rpc(
        "reschedule_booking",
        {
          p_booking_id: b1Id,
          p_start_at: newStart,
          p_revision: 1,
          p_idempotency_key: crypto.randomUUID(),
        },
      );
      assertEquals(reschErr, null);
      assertEquals(reschData.schedule_revision, 2);

      const { data: oldReminders } = await adminClient
        .from("notifications")
        .select("delivery_state, fcm_status")
        .eq("booking_id", b1Id)
        .eq("type", "v2_booking_reminder")
        .eq("schedule_revision", 1);
      for (const r of oldReminders ?? []) {
        assertEquals(r.delivery_state, "superseded");
        assertEquals(r.fcm_status, "skipped");
      }

      // Force one rev 1 reminder back to due pending & test claim_due_notification_intents rejects stale revision
      const rev1Id = rev1Reminders![0]!.id as string;
      await adminClient
        .from("notifications")
        .update({
          delivery_state: "pending",
          fcm_status: "pending",
          due_at: new Date(Date.now() - 60_000).toISOString(),
        })
        .eq("id", rev1Id);

      const { data: claimedStale, error: claimStaleErr } = await adminClient.rpc(
        "claim_due_notification_intents",
        { p_batch_size: 10, p_notification_ids: [rev1Id] },
      );
      assertEquals(claimStaleErr, null);
      assertEquals(claimedStale[0].is_still_valid, false);
      assertEquals(claimedStale[0].invalid_reason, "stale_schedule_revision");

      // Finalize back to superseded
      await adminClient.rpc("finalize_notification_intent_delivery", {
        p_notification_id: rev1Id,
        p_delivery_state: "superseded",
        p_fcm_status: "skipped",
        p_fcm_error: "stale_schedule_revision",
        p_invalid_tokens: [],
        p_device_results: [],
        p_retry_count: 0,
        p_next_retry_at: null,
      });

      // Test elapsed pickup reminder: confirm a near-term booking (< 2h out) -> 24h offset skipped,
      // and when scheduled_start_at has elapsed, claim_due_notification_intents marks 1h reminder invalid
      const nearConfirmed = await createAndConfirmV2Booking({
        owner: ownerB,
        driver: driver2,
        ratePaisePerKm: 2500,
        paymentMethod: "cash",
        slotIndex: 1,
      });
      const nearBookingId = nearConfirmed.booking.id as string;

      // Move nearBooking scheduled_start_at to 5 minutes ago and make a due reminder
      const pastStart = new Date(Date.now() - 5 * 60_000).toISOString();
      const pastEnd = new Date(Date.now() + 25 * 60_000).toISOString();
      await adminClient
        .from("bookings")
        .update({ scheduled_start_at: pastStart, expected_end_at: pastEnd })
        .eq("id", nearBookingId);

      const { data: elapsedNotif, error: elInsErr } = await adminClient
        .from("notifications")
        .insert({
          user_id: ownerB.id,
          type: "v2_booking_reminder",
          title: "Elapsed Reminder",
          body: "Should be skipped",
          data: { type: "v2_booking_reminder", booking_id: nearBookingId },
          fcm_status: "pending",
          sms_status: "not_applicable",
          request_id: nearConfirmed.requestId,
          booking_id: nearBookingId,
          channel: "fcm",
          schedule_revision: 1,
          reminder_offset_minutes: 30,
          due_at: new Date(Date.now() - 35 * 60_000).toISOString(),
          delivery_state: "pending",
        })
        .select("id")
        .single();
      assertEquals(elInsErr, null);

      const { data: claimedElapsed } = await adminClient.rpc(
        "claim_due_notification_intents",
        { p_batch_size: 10, p_notification_ids: [elapsedNotif!.id] },
      );
      assertEquals(claimedElapsed[0].is_still_valid, false);
      assertEquals(claimedElapsed[0].invalid_reason, "reminder_pickup_elapsed");

      // Cancel nearConfirmed cleanly so driver2 is free for later steps
      await ownerB.client.rpc("cancel_booking", {
        p_booking_id: nearBookingId,
        p_reason: "Cleanup after reminder check",
      });
    });

    await t.step("18.1b start_pickup enforces departure window, fresh GPS, single live journey, and survives requests_enabled=false / dues block", async () => {
      // Unauthorized user/driver rejected
      const { error: ownerStartErr } = await ownerA.client.rpc("start_pickup", {
        p_booking_id: b1Id,
      });
      assertExists(ownerStartErr);
      assertStringIncludes(ownerStartErr.message, "FORBIDDEN");

      const { error: otherDriverErr } = await driver2User.client.rpc(
        "start_pickup",
        { p_booking_id: b1Id },
      );
      assertExists(otherDriverErr);
      assertStringIncludes(otherDriverErr.message, "FORBIDDEN");

      // Early departure (> earliest_pickup_departure_minutes before scheduled_start_at) rejected
      const { error: earlyErr } = await driver1User.client.rpc("start_pickup", {
        p_booking_id: b1Id,
      });
      assertExists(earlyErr);
      assertStringIncludes(earlyErr.message, "INVALID_STATE_TRANSITION");

      // Before driver_en_route (status = confirmed), ownerA gets tracking_active = false & 0 direct rows
      const { data: preLiveLoc, error: preLiveErr } = await ownerA.client.rpc(
        "get_live_location",
        { p_booking_id: b1Id },
      );
      assertEquals(preLiveErr, null);
      assertEquals(preLiveLoc.tracking_active, false);
      assertEquals(preLiveLoc.latitude, null);

      const { data: preDirectLoc } = await ownerA.client
        .from("rider_locations")
        .select("rider_id")
        .eq("rider_id", driver1.riderId);
      assertEquals(preDirectLoc?.length ?? 0, 0);

      // Move B1 into departure window and make an adjacent later booking B2 that will be overlapped on late finish
      const nowMs = Date.now();
      const b1Start = new Date(nowMs - 45 * 60_000);
      const b1ExpectedEnd = new Date(nowMs - 10 * 60_000);
      const b1BlockEnd = new Date(
        b1ExpectedEnd.getTime() + initialSettings.turnaround_minutes * 60_000,
      );

      await adminClient
        .from("booking_schedule_blocks")
        .update({
          occupied_range: `[${b1Start.toISOString()},${b1BlockEnd.toISOString()})`,
        })
        .eq("booking_id", b1Id);
      await adminClient
        .from("bookings")
        .update({
          scheduled_start_at: b1Start.toISOString(),
          expected_end_at: b1ExpectedEnd.toISOString(),
        })
        .eq("id", b1Id);

      // Confirm B2 for ownerB with driver1 starting right at b1BlockEnd (valid adjacent slot)
      const b2Confirmed = await createAndConfirmV2Booking({
        owner: ownerB,
        driver: driver1,
        ratePaisePerKm: 2000,
        paymentMethod: "cash",
        slotIndexFromEnd: 2,
      });
      b2Id = b2Confirmed.booking.id as string;
      const b2Start = new Date(b1BlockEnd.getTime());
      const b2ExpectedEnd = new Date(b2Start.getTime() + 30 * 60_000);
      const b2BlockEnd = new Date(
        b2ExpectedEnd.getTime() + initialSettings.turnaround_minutes * 60_000,
      );
      await adminClient
        .from("booking_schedule_blocks")
        .update({
          occupied_range: `[${b2Start.toISOString()},${b2BlockEnd.toISOString()})`,
        })
        .eq("booking_id", b2Id);
      await adminClient
        .from("bookings")
        .update({
          scheduled_start_at: b2Start.toISOString(),
          expected_end_at: b2ExpectedEnd.toISOString(),
        })
        .eq("id", b2Id);

      // Remove driver1 location first -> start_pickup fails with RIDER_LOCATION_STALE (missing GPS)
      await adminClient
        .from("rider_locations")
        .delete()
        .eq("rider_id", driver1.riderId);
      const { error: noGpsErr } = await driver1User.client.rpc("start_pickup", {
        p_booking_id: b1Id,
      });
      assertExists(noGpsErr);
      assertStringIncludes(noGpsErr.message, "RIDER_LOCATION_STALE");

      // Re-seed location, wait until >=21s has passed since d1LocationSeededAtMs, or test stale via location_stale_seconds=20
      const waitRemainingMs = Math.max(0, 21_500 - (Date.now() - d1LocationSeededAtMs));
      if (waitRemainingMs > 0) {
        await new Promise((r) => setTimeout(r, waitRemainingMs));
      }
      await adminClient.from("rider_locations").upsert({
        rider_id: driver1.riderId,
        latitude: pickupPoint.lat,
        longitude: pickupPoint.lng,
        location: `SRID=4326;POINT(${pickupPoint.lng} ${pickupPoint.lat})`,
      });
      await adminClient
        .from("service_settings")
        .update({ location_stale_seconds: 20 })
        .eq("id", 1);
      await new Promise((r) => setTimeout(r, 21_500));
      const { error: staleGpsErr } = await driver1User.client.rpc(
        "start_pickup",
        { p_booking_id: b1Id },
      );
      assertExists(staleGpsErr);
      assertStringIncludes(staleGpsErr.message, "RIDER_LOCATION_STALE");

      // Publish fresh GPS via upsert_rider_location
      const { error: freshGpsErr } = await driver1User.client.rpc(
        "upsert_rider_location",
        {
          p_lat: pickupPoint.lat,
          p_lng: pickupPoint.lng,
          p_heading: 90,
          p_speed_mps: 6.5,
          p_accuracy_meters: 5,
        },
      );
      assertEquals(freshGpsErr, null);

      // Simulate driver1 opting out (requests_enabled = false) AND becoming dues-blocked post-confirmation
      await driver1User.client.rpc("set_request_availability", {
        p_enabled: false,
      });
      await adminClient
        .from("riders")
        .update({ is_dues_blocked: true })
        .eq("id", driver1.riderId);

      // Confirmed commitment MUST still succeed!
      const startIdemKey = crypto.randomUUID();
      const { data: startData, error: startErr } = await driver1User.client.rpc(
        "start_pickup",
        {
          p_booking_id: b1Id,
          p_idempotency_key: startIdemKey,
        },
      );
      assertEquals(startErr, null);
      assertEquals(startData.booking.status, "driver_en_route");
      assertExists(startData.notification_intent_ids);
      assertEquals(startData.notification_intent_ids.length, 1);

      // Idempotent replay succeeds
      const { data: startReplay, error: startReplayErr } = await driver1User
        .client.rpc("start_pickup", {
          p_booking_id: b1Id,
          p_idempotency_key: startIdemKey,
        });
      assertEquals(startReplayErr, null);
      assertEquals(startReplay.booking.id, b1Id);

      // Concurrent live journey on B2 is rejected with RIDER_ALREADY_BUSY
      const { error: busyErr } = await driver1User.client.rpc("start_pickup", {
        p_booking_id: b2Id,
      });
      assertExists(busyErr);
      assertStringIncludes(busyErr.message, "RIDER_ALREADY_BUSY");

      // OwnerA sees live location (is_stale: false), Stranger gets FORBIDDEN, OwnerB sees 0 direct rows
      const { data: liveLocA, error: liveLocAErr } = await ownerA.client.rpc(
        "get_live_location",
        { p_booking_id: b1Id },
      );
      assertEquals(liveLocAErr, null);
      assertEquals(liveLocA.tracking_active, true);
      assertEquals(liveLocA.latitude, pickupPoint.lat);
      assertEquals(liveLocA.is_stale, false);

      const { error: liveLocStrangerErr } = await stranger.client.rpc(
        "get_live_location",
        { p_booking_id: b1Id },
      );
      assertExists(liveLocStrangerErr);
      assertStringIncludes(liveLocStrangerErr.message, "FORBIDDEN");

      const { data: directA } = await ownerA.client
        .from("rider_locations")
        .select("rider_id, latitude")
        .eq("rider_id", driver1.riderId);
      assertEquals(directA?.length, 1);

      const { data: directB } = await ownerB.client
        .from("rider_locations")
        .select("rider_id")
        .eq("rider_id", driver1.riderId);
      assertEquals(directB?.length ?? 0, 0);

      // Wait >20s with location_stale_seconds=20 so get_live_location reports is_stale: true without faking movement
      await new Promise((r) => setTimeout(r, 21_500));

      const { data: staleLiveLoc } = await ownerA.client.rpc(
        "get_live_location",
        { p_booking_id: b1Id },
      );
      assertEquals(staleLiveLoc.tracking_active, true);
      assertEquals(staleLiveLoc.is_stale, true);
      assertEquals(staleLiveLoc.latitude, pickupPoint.lat);

      // Restore location_stale_seconds, fresh GPS, and clear temporary dues block on driver1
      await adminClient
        .from("service_settings")
        .update({ location_stale_seconds: initialSettings.location_stale_seconds })
        .eq("id", 1);
      await driver1User.client.rpc("upsert_rider_location", {
        p_lat: pickupPoint.lat,
        p_lng: pickupPoint.lng,
      });
      await adminClient
        .from("riders")
        .update({ is_dues_blocked: false })
        .eq("id", driver1.riderId);
    });

    await t.step("18.1c V2 ride lifecycle completion flags late overrun overlap, preserves both bookings, and revokes GPS on termination", async () => {
      // Progress driver_en_route -> arrived_at_pickup -> in_progress via update-ride-status
      for (const nextStatus of ["arrived_at_pickup", "in_progress"]) {
        const stepRes = await fetch(`${env.functionsUrl}/update-ride-status`, {
          method: "POST",
          headers: {
            Apikey: env.anonKey,
            Authorization: `Bearer ${driver1User.accessToken}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            booking_id: b1Id,
            next_status: nextStatus,
          }),
        });
        const stepJson = await stepRes.json();
        assertEquals(stepRes.status, 200, JSON.stringify(stepJson));
        assertEquals(stepJson.data.booking.status, nextStatus);

        const { data: liveMid } = await ownerA.client.rpc("get_live_location", {
          p_booking_id: b1Id,
        });
        assertEquals(liveMid.tracking_active, true);
      }

      // Complete B1 late -> completed_at + turnaround overlaps B2's occupied_range
      const compRes = await fetch(`${env.functionsUrl}/update-ride-status`, {
        method: "POST",
        headers: {
          Apikey: env.anonKey,
          Authorization: `Bearer ${driver1User.accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          booking_id: b1Id,
          next_status: "completed",
          rider_reported_fare_paise: b1AgreedFare,
        }),
      });
      const compJson = await compRes.json();
      assertEquals(compRes.status, 200, JSON.stringify(compJson));
      assertEquals(compJson.data.booking.status, "completed");
      assertEquals(compJson.data.overrun_overlap_booking_ids, [b2Id]);

      // Verify both B1 (completed) and B2 (confirmed) are preserved, schedule block unreleased on B1
      const { data: b2Row } = await adminClient
        .from("bookings")
        .select("status")
        .eq("id", b2Id)
        .single();
      assertEquals(b2Row?.status, "confirmed");

      const { data: b1Block } = await adminClient
        .from("booking_schedule_blocks")
        .select("released_at")
        .eq("booking_id", b1Id)
        .single();
      assertEquals(b1Block?.released_at, null);

      const { data: overlapEvents } = await adminClient
        .from("booking_events")
        .select("booking_id, event_type")
        .eq("event_type", "late_completion_overlap")
        .in("booking_id", [b1Id, b2Id]);
      assertEquals(overlapEvents?.length, 2);

      const { data: adminAlertNotif } = await adminClient
        .from("notifications")
        .select("id, type")
        .eq("booking_id", b2Id)
        .eq("type", "v2_late_completion_overlap")
        .eq("user_id", adminUser.id);
      assertEquals(adminAlertNotif?.length, 1);

      // Immediately upon completion, ownerA loses live GPS access
      const { data: postCompLive } = await ownerA.client.rpc(
        "get_live_location",
        { p_booking_id: b1Id },
      );
      assertEquals(postCompLive.tracking_active, false);
      assertEquals(postCompLive.latitude, null);

      const { data: postCompDirect } = await ownerA.client
        .from("rider_locations")
        .select("rider_id")
        .eq("rider_id", driver1.riderId);
      assertEquals(postCompDirect?.length ?? 0, 0);

      // Verify GPS revocation on cancelled V2 booking (via update-ride-status driver_en_route -> cancel-booking)
      await driver1User.client.rpc("upsert_rider_location", {
        p_lat: pickupPoint.lat,
        p_lng: pickupPoint.lng,
      });
      const b2StartRes = await fetch(`${env.functionsUrl}/update-ride-status`, {
        method: "POST",
        headers: {
          Apikey: env.anonKey,
          Authorization: `Bearer ${driver1User.accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          booking_id: b2Id,
          next_status: "driver_en_route",
        }),
      });
      assertEquals(b2StartRes.status, 200);

      const { data: b2Live } = await ownerB.client.rpc("get_live_location", {
        p_booking_id: b2Id,
      });
      assertEquals(b2Live.tracking_active, true);

      const b2CancelRes = await fetch(`${env.functionsUrl}/cancel-booking`, {
        method: "POST",
        headers: {
          Apikey: env.anonKey,
          Authorization: `Bearer ${ownerB.accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          booking_id: b2Id,
          reason: "Cancelled after late overlap alert",
        }),
      });
      assertEquals(b2CancelRes.status, 200);

      const { data: b2PostCancelLive } = await ownerB.client.rpc(
        "get_live_location",
        { p_booking_id: b2Id },
      );
      assertEquals(b2PostCancelLive.tracking_active, false);
      assertEquals(b2PostCancelLive.latitude, null);

      const { data: b2PostCancelDirect } = await ownerB.client
        .from("rider_locations")
        .select("rider_id")
        .eq("rider_id", driver1.riderId);
      assertEquals(b2PostCancelDirect?.length ?? 0, 0);

      // Verify GPS revocation & pending fare-change expiry on `no_show`
      await driver1User.client.rpc("set_request_availability", {
        p_enabled: true,
      });
      const noShowConf = await createAndConfirmV2Booking({
        owner: ownerB,
        driver: driver1,
        ratePaisePerKm: 2000,
        paymentMethod: "online",
        slotIndexFromEnd: 2,
      });
      const noShowBookingId = noShowConf.booking.id as string;
      const nsStart = new Date(Date.now() - 20 * 60_000);
      const nsEnd = new Date(Date.now() + 10 * 60_000);
      const nsBlockEnd = new Date(
        nsEnd.getTime() + initialSettings.turnaround_minutes * 60_000,
      );
      await adminClient
        .from("booking_schedule_blocks")
        .update({
          occupied_range: `[${nsStart.toISOString()},${nsBlockEnd.toISOString()})`,
        })
        .eq("booking_id", noShowBookingId);
      await adminClient
        .from("bookings")
        .update({
          scheduled_start_at: nsStart.toISOString(),
          expected_end_at: nsEnd.toISOString(),
        })
        .eq("id", noShowBookingId);

      await driver1User.client.rpc("upsert_rider_location", {
        p_lat: pickupPoint.lat,
        p_lng: pickupPoint.lng,
      });
      await driver1User.client.rpc("start_pickup", {
        p_booking_id: noShowBookingId,
      });
      await driver1User.client.rpc("transition_ride_status", {
        p_booking_id: noShowBookingId,
        p_next_status: "arrived_at_pickup",
      });

      const nsFcKey = `p18-ns-fc-${runSuffix}`;
      createdIdempotencyKeys.push(nsFcKey);
      const nsFcRes = await fetch(`${env.functionsUrl}/request-fare-change`, {
        method: "POST",
        headers: {
          Apikey: env.anonKey,
          Authorization: `Bearer ${driver1User.accessToken}`,
          "Content-Type": "application/json",
          "Idempotency-Key": nsFcKey,
        },
        body: JSON.stringify({
          booking_id: noShowBookingId,
          proposed_fare_paise: (noShowConf.booking.agreed_fare_paise as number) + 1500,
          reason: "Waiting charge before no_show",
        }),
      });
      const nsFcJson = await nsFcRes.json();
      assertEquals(nsFcRes.status, 201);

      const { data: nsPreLive } = await ownerB.client.rpc("get_live_location", {
        p_booking_id: noShowBookingId,
      });
      assertEquals(nsPreLive.tracking_active, true);

      await adminClient
        .from("bookings")
        .update({ status: "no_show" })
        .eq("id", noShowBookingId);

      const { data: nsPostLive } = await ownerB.client.rpc(
        "get_live_location",
        { p_booking_id: noShowBookingId },
      );
      assertEquals(nsPostLive.tracking_active, false);
      assertEquals(nsPostLive.latitude, null);

      const { data: nsPostDirect } = await ownerB.client
        .from("rider_locations")
        .select("rider_id")
        .eq("rider_id", driver1.riderId);
      assertEquals(nsPostDirect?.length ?? 0, 0);

      const { data: nsFcAfter } = await adminClient
        .from("fare_change_requests")
        .select("status")
        .eq("id", nsFcJson.data.fare_change_request.id)
        .single();
      assertEquals(nsFcAfter?.status, "expired");
    });

    // ------------------------------------------------------------------------
    // 18.2: Cash & Online Reconciliation, Fare Changes, Dues Cap & Webhooks
    // ------------------------------------------------------------------------
    let cashJourneyId = "";
    let cashOriginalFare = 0;
    let cashApprovedFare = 0;

    await t.step("18.2a V2 fare changes (approved, rejected, expired), cash dues cap block (keeping future commitments) & mismatch dispute", async () => {
      // Re-enable driver1 & driver2 requests and reset dues cleanly
      await adminClient
        .from("riders")
        .update({
          unpaid_cash_rides_count: 0,
          commission_due_paise: 0,
          is_dues_blocked: false,
          online_earnings_payable_paise: 0,
        })
        .in("id", [driver1.riderId, driver2.riderId]);

      await driver1User.client.rpc("set_request_availability", { p_enabled: true });
      await driver2User.client.rpc("set_request_availability", { p_enabled: true });

      // Seed driver2 just below cash dues cap
      const ridesBeforeCap = initialSettings.max_unpaid_cash_rides - 1;
      const preExistingDuePaise = ridesBeforeCap * 500;
      await adminClient
        .from("riders")
        .update({
          unpaid_cash_rides_count: ridesBeforeCap,
          commission_due_paise: preExistingDuePaise,
          is_dues_blocked: false,
        })
        .eq("id", driver2.riderId);

      // Confirm Cash Journey for ownerA + driver2, plus a future confirmed booking for ownerB + driver2
      const cashConf = await createAndConfirmV2Booking({
        owner: ownerA,
        driver: driver2,
        ratePaisePerKm: 2500,
        paymentMethod: "cash",
        slotIndex: 1,
      });
      cashJourneyId = cashConf.booking.id as string;
      cashOriginalFare = cashConf.booking.agreed_fare_paise as number;

      const futureConf = await createAndConfirmV2Booking({
        owner: ownerB,
        driver: driver2,
        ratePaisePerKm: 2500,
        paymentMethod: "cash",
        slotIndex: 3,
      });
      const futureBookingId = futureConf.booking.id as string;

      // Move cashJourney into departure window
      const cjStart = new Date(Date.now() - 10 * 60_000);
      const cjEnd = new Date(Date.now() + 20 * 60_000);
      const cjBlockEnd = new Date(
        cjEnd.getTime() + initialSettings.turnaround_minutes * 60_000,
      );
      await adminClient
        .from("booking_schedule_blocks")
        .update({
          occupied_range: `[${cjStart.toISOString()},${cjBlockEnd.toISOString()})`,
        })
        .eq("booking_id", cashJourneyId);
      await adminClient
        .from("bookings")
        .update({
          scheduled_start_at: cjStart.toISOString(),
          expected_end_at: cjEnd.toISOString(),
        })
        .eq("id", cashJourneyId);

      // 1) Fare change while confirmed -> rejected leaves fare intact
      const rejKey = `p18-fc-rej-${runSuffix}`;
      createdIdempotencyKeys.push(rejKey);
      const rejReqRes = await fetch(`${env.functionsUrl}/request-fare-change`, {
        method: "POST",
        headers: {
          Apikey: env.anonKey,
          Authorization: `Bearer ${driver2User.accessToken}`,
          "Content-Type": "application/json",
          "Idempotency-Key": rejKey,
        },
        body: JSON.stringify({
          booking_id: cashJourneyId,
          proposed_fare_paise: cashOriginalFare + 5000,
          reason: "Waiting charge rejected test",
        }),
      });
      const rejReqJson = await rejReqRes.json();
      assertEquals(rejReqRes.status, 201, JSON.stringify(rejReqJson));

      const rejRespRes = await fetch(`${env.functionsUrl}/respond-fare-change`, {
        method: "POST",
        headers: {
          Apikey: env.anonKey,
          Authorization: `Bearer ${ownerA.accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          request_id: rejReqJson.data.fare_change_request.id,
          decision: "rejected",
        }),
      });
      const rejRespJson = await rejRespRes.json();
      assertEquals(rejRespRes.status, 200);
      assertEquals(rejRespJson.data.booking.agreed_fare_paise, cashOriginalFare);

      // 2) Driver2 starts pickup -> approved fare change updates agreed_fare_paise & commission
      await driver2User.client.rpc("upsert_rider_location", {
        p_lat: pickupPoint.lat,
        p_lng: pickupPoint.lng,
      });
      const { error: d2StartErr } = await driver2User.client.rpc("start_pickup", {
        p_booking_id: cashJourneyId,
      });
      assertEquals(d2StartErr, null);

      cashApprovedFare = cashOriginalFare + 4000;
      const appKey = `p18-fc-app-${runSuffix}`;
      createdIdempotencyKeys.push(appKey);
      const appReqRes = await fetch(`${env.functionsUrl}/request-fare-change`, {
        method: "POST",
        headers: {
          Apikey: env.anonKey,
          Authorization: `Bearer ${driver2User.accessToken}`,
          "Content-Type": "application/json",
          "Idempotency-Key": appKey,
        },
        body: JSON.stringify({
          booking_id: cashJourneyId,
          proposed_fare_paise: cashApprovedFare,
          reason: "Oxygen & highway toll approved",
        }),
      });
      const appReqJson = await appReqRes.json();
      assertEquals(appReqRes.status, 201);

      const expectedCommission = Math.round(
        (cashApprovedFare * initialSettings.commission_rate_bps) / 10000,
      );
      const appRespRes = await fetch(`${env.functionsUrl}/respond-fare-change`, {
        method: "POST",
        headers: {
          Apikey: env.anonKey,
          Authorization: `Bearer ${ownerA.accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          request_id: appReqJson.data.fare_change_request.id,
          decision: "approved",
        }),
      });
      const appRespJson = await appRespRes.json();
      assertEquals(appRespRes.status, 200);
      assertEquals(appRespJson.data.booking.agreed_fare_paise, cashApprovedFare);
      assertEquals(
        appRespJson.data.booking.commission_amount_paise,
        expectedCommission,
      );

      // 3) Pending fare change auto-expires on completion, leaving cashApprovedFare intact
      const expKey = `p18-fc-exp-${runSuffix}`;
      createdIdempotencyKeys.push(expKey);
      const expReqRes = await fetch(`${env.functionsUrl}/request-fare-change`, {
        method: "POST",
        headers: {
          Apikey: env.anonKey,
          Authorization: `Bearer ${driver2User.accessToken}`,
          "Content-Type": "application/json",
          "Idempotency-Key": expKey,
        },
        body: JSON.stringify({
          booking_id: cashJourneyId,
          proposed_fare_paise: cashApprovedFare + 9000,
          reason: "Pending request that expires on completion",
        }),
      });
      const expReqJson = await expReqRes.json();
      assertEquals(expReqRes.status, 201);
      const pendingExpReqId = expReqJson.data.fare_change_request.id as string;

      // Progress to in_progress and complete with mismatched rider_reported_fare_paise
      for (const nextStatus of ["arrived_at_pickup", "in_progress"]) {
        const res = await fetch(`${env.functionsUrl}/update-ride-status`, {
          method: "POST",
          headers: {
            Apikey: env.anonKey,
            Authorization: `Bearer ${driver2User.accessToken}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            booking_id: cashJourneyId,
            next_status: nextStatus,
          }),
        });
        assertEquals(res.status, 200);
      }

      const mismatchReportedFare = cashApprovedFare + 2500;
      const compCashRes = await fetch(
        `${env.functionsUrl}/update-ride-status`,
        {
          method: "POST",
          headers: {
            Apikey: env.anonKey,
            Authorization: `Bearer ${driver2User.accessToken}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            booking_id: cashJourneyId,
            next_status: "completed",
            rider_reported_fare_paise: mismatchReportedFare,
          }),
        },
      );
      const compCashJson = await compCashRes.json();
      assertEquals(compCashRes.status, 200, JSON.stringify(compCashJson));
      assertEquals(compCashJson.data.booking.status, "completed");
      assertEquals(compCashJson.data.booking.agreed_fare_paise, cashApprovedFare);
      assertEquals(compCashJson.data.booking.fare_mismatch, true);
      assertEquals(compCashJson.data.booking.fare_dispute_status, "flagged");
      assertEquals(
        compCashJson.data.commission_posted.commission_amount_paise,
        expectedCommission,
      );
      assertEquals(compCashJson.data.commission_posted.is_dues_blocked, true);

      // Pending fare change expired automatically
      const { data: expRow } = await adminClient
        .from("fare_change_requests")
        .select("status")
        .eq("id", pendingExpReqId)
        .single();
      assertEquals(expRow?.status, "expired");

      // Driver2 is dues-blocked AND requests_enabled=false, yet futureBookingId stays confirmed
      const { data: d2Blocked } = await adminClient
        .from("riders")
        .select("is_dues_blocked, requests_enabled, commission_due_paise, unpaid_cash_rides_count")
        .eq("id", driver2.riderId)
        .single();
      assertEquals(d2Blocked?.is_dues_blocked, true);
      assertEquals(d2Blocked?.requests_enabled, false);
      assertEquals(
        Number(d2Blocked?.commission_due_paise),
        preExistingDuePaise + expectedCommission,
      );
      assertEquals(
        d2Blocked?.unpaid_cash_rides_count,
        initialSettings.max_unpaid_cash_rides,
      );

      const { data: futureRow } = await adminClient
        .from("bookings")
        .select("status")
        .eq("id", futureBookingId)
        .single();
      assertEquals(futureRow?.status, "confirmed");

      // Ledger posted cash_ride_commission once
      const { data: d2CashLedger } = await adminClient
        .from("rider_commission_ledger")
        .select("entry_type, commission_delta_paise")
        .eq("rider_id", driver2.riderId)
        .eq("booking_id", cashJourneyId);
      assertEquals(d2CashLedger?.length, 1);
      assertEquals(d2CashLedger?.[0]?.entry_type, "cash_ride_commission");
      assertEquals(
        Number(d2CashLedger?.[0]?.commission_delta_paise),
        expectedCommission,
      );

      // User confirms agreed fare -> confirms mismatch stays flagged
      const { data: ufcData, error: ufcErr } = await ownerA.client.rpc(
        "submit_user_fare_confirmation",
        {
          p_booking_id: cashJourneyId,
          p_confirmed_fare_paise: cashApprovedFare,
        },
      );
      assertEquals(ufcErr, null);
      assertEquals(ufcData.fare_mismatch, true);

      // Driver2 settles dues via create-commission-settlement-order + signed razorpay-webhook
      const settleKey = `p18-comm-settle-${runSuffix}`;
      createdIdempotencyKeys.push(settleKey);
      const settleRes = await fetch(
        `${env.functionsUrl}/create-commission-settlement-order`,
        {
          method: "POST",
          headers: {
            Apikey: env.anonKey,
            Authorization: `Bearer ${driver2User.accessToken}`,
            "Content-Type": "application/json",
            "Idempotency-Key": settleKey,
          },
          body: JSON.stringify({}),
        },
      );
      const settleJson = await settleRes.json();
      assertEquals(settleRes.status, 201, JSON.stringify(settleJson));
      const totalDue = preExistingDuePaise + expectedCommission;
      assertEquals(settleJson.data.amount_paise, totalDue);

      const settleEvtId = `evt_p18_comm_${runSuffix}`;
      createdWebhookEventIds.push(settleEvtId);
      const settleWhRaw = JSON.stringify({
        event: "payment.captured",
        payload: {
          payment: {
            entity: {
              id: `pay_p18_comm_${runSuffix}`,
              order_id: settleJson.data.razorpay_order_id,
              amount: totalDue,
              currency: "INR",
              status: "captured",
            },
          },
        },
      });
      const settleWhSig = await signRazorpayPayload(
        settleWhRaw,
        env.webhookSecret,
      );
      const settleWhRes = await fetch(`${env.functionsUrl}/razorpay-webhook`, {
        method: "POST",
        headers: {
          Apikey: env.anonKey,
          "Content-Type": "application/json",
          "X-Razorpay-Signature": settleWhSig,
          "x-razorpay-event-id": settleEvtId,
        },
        body: settleWhRaw,
      });
      assertEquals(settleWhRes.status, 200);

      const { data: d2Unblocked } = await adminClient
        .from("riders")
        .select("is_dues_blocked, commission_due_paise, unpaid_cash_rides_count")
        .eq("id", driver2.riderId)
        .single();
      assertEquals(d2Unblocked?.is_dues_blocked, false);
      assertEquals(Number(d2Unblocked?.commission_due_paise), 0);
      assertEquals(d2Unblocked?.unpaid_cash_rides_count, 0);

      // Cancel futureBookingId so driver2 is clean for later tests
      await ownerB.client.rpc("cancel_booking", {
        p_booking_id: futureBookingId,
        p_reason: "Cleanup future booking after dues-block survival check",
      });
    });

    await t.step("18.2b V2 online order blocked before completion, allowed after completion, idempotent webhook capture, invalid HMAC & anomalous capture", async () => {
      await driver1User.client.rpc("set_request_availability", { p_enabled: true });

      const onlineConf = await createAndConfirmV2Booking({
        owner: ownerB,
        driver: driver1,
        ratePaisePerKm: 2000,
        paymentMethod: "online",
        slotIndexFromEnd: 1,
      });
      const onlineBookingId = onlineConf.booking.id as string;
      const onlineFare = onlineConf.booking.agreed_fare_paise as number;

      // Attempting create-ride-payment-order while confirmed -> 409 INVALID_STATE_TRANSITION
      const prePayKey1 = `p18-onl-pre1-${runSuffix}`;
      createdIdempotencyKeys.push(prePayKey1);
      const prePay1 = await fetch(
        `${env.functionsUrl}/create-ride-payment-order`,
        {
          method: "POST",
          headers: {
            Apikey: env.anonKey,
            Authorization: `Bearer ${ownerB.accessToken}`,
            "Content-Type": "application/json",
            "Idempotency-Key": prePayKey1,
          },
          body: JSON.stringify({ booking_id: onlineBookingId }),
        },
      );
      assertEquals(prePay1.status, 409);
      assertEquals((await prePay1.json()).error.code, "INVALID_STATE_TRANSITION");

      // Move into departure window & progress through driver_en_route -> arrived_at_pickup -> in_progress
      const oStart = new Date(Date.now() - 15 * 60_000);
      const oEnd = new Date(Date.now() + 15 * 60_000);
      const oBlockEnd = new Date(
        oEnd.getTime() + initialSettings.turnaround_minutes * 60_000,
      );
      await adminClient
        .from("booking_schedule_blocks")
        .update({
          occupied_range: `[${oStart.toISOString()},${oBlockEnd.toISOString()})`,
        })
        .eq("booking_id", onlineBookingId);
      await adminClient
        .from("bookings")
        .update({
          scheduled_start_at: oStart.toISOString(),
          expected_end_at: oEnd.toISOString(),
        })
        .eq("id", onlineBookingId);

      await driver1User.client.rpc("upsert_rider_location", {
        p_lat: pickupPoint.lat,
        p_lng: pickupPoint.lng,
      });

      const startOnline = await fetch(`${env.functionsUrl}/update-ride-status`, {
        method: "POST",
        headers: {
          Apikey: env.anonKey,
          Authorization: `Bearer ${driver1User.accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          booking_id: onlineBookingId,
          next_status: "driver_en_route",
        }),
      });
      assertEquals(startOnline.status, 200);

      for (const midStatus of ["arrived_at_pickup", "in_progress"]) {
        const midRes = await fetch(`${env.functionsUrl}/update-ride-status`, {
          method: "POST",
          headers: {
            Apikey: env.anonKey,
            Authorization: `Bearer ${driver1User.accessToken}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            booking_id: onlineBookingId,
            next_status: midStatus,
          }),
        });
        assertEquals(midRes.status, 200);

        // Still blocked before completion!
        const prePayMidKey = `p18-onl-${midStatus}-${runSuffix}`;
        createdIdempotencyKeys.push(prePayMidKey);
        const prePayMid = await fetch(
          `${env.functionsUrl}/create-ride-payment-order`,
          {
            method: "POST",
            headers: {
              Apikey: env.anonKey,
              Authorization: `Bearer ${ownerB.accessToken}`,
              "Content-Type": "application/json",
              "Idempotency-Key": prePayMidKey,
            },
            body: JSON.stringify({ booking_id: onlineBookingId }),
          },
        );
        assertEquals(prePayMid.status, 409);
        assertEquals(
          (await prePayMid.json()).error.code,
          "INVALID_STATE_TRANSITION",
        );
      }

      // Complete online V2 booking
      const compOnline = await fetch(`${env.functionsUrl}/update-ride-status`, {
        method: "POST",
        headers: {
          Apikey: env.anonKey,
          Authorization: `Bearer ${driver1User.accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          booking_id: onlineBookingId,
          next_status: "completed",
        }),
      });
      assertEquals(compOnline.status, 200);

      // Now create-ride-payment-order SUCCEEDS (201)
      const payKey = `p18-onl-pay-${runSuffix}`;
      createdIdempotencyKeys.push(payKey);
      const payRes = await fetch(
        `${env.functionsUrl}/create-ride-payment-order`,
        {
          method: "POST",
          headers: {
            Apikey: env.anonKey,
            Authorization: `Bearer ${ownerB.accessToken}`,
            "Content-Type": "application/json",
            "Idempotency-Key": payKey,
          },
          body: JSON.stringify({ booking_id: onlineBookingId }),
        },
      );
      const payJson = await payRes.json();
      assertEquals(payRes.status, 201, JSON.stringify(payJson));
      const orderId = payJson.data.razorpay_order_id as string;
      const expectedNet = payJson.data.rider_net_amount_paise as number;

      // Invalid HMAC rejected -> 401 WEBHOOK_SIGNATURE_INVALID
      const badWhRes = await fetch(`${env.functionsUrl}/razorpay-webhook`, {
        method: "POST",
        headers: {
          Apikey: env.anonKey,
          "Content-Type": "application/json",
          "X-Razorpay-Signature": "0".repeat(64),
          "x-razorpay-event-id": `evt_p18_bad_${runSuffix}`,
        },
        body: JSON.stringify({ event: "payment.captured" }),
      });
      assertEquals(badWhRes.status, 401);
      assertEquals(
        (await badWhRes.json()).error.code,
        "WEBHOOK_SIGNATURE_INVALID",
      );

      // Valid signed capture webhook -> credits driver1 once
      const evt1Id = `evt_p18_onl1_${runSuffix}`;
      createdWebhookEventIds.push(evt1Id);
      const capRaw = JSON.stringify({
        event: "payment.captured",
        payload: {
          payment: {
            entity: {
              id: `pay_p18_onl_${runSuffix}`,
              order_id: orderId,
              amount: onlineFare,
              currency: "INR",
              status: "captured",
            },
          },
        },
      });
      const capSig = await signRazorpayPayload(capRaw, env.webhookSecret);
      const capRes = await fetch(`${env.functionsUrl}/razorpay-webhook`, {
        method: "POST",
        headers: {
          Apikey: env.anonKey,
          "Content-Type": "application/json",
          "X-Razorpay-Signature": capSig,
          "x-razorpay-event-id": evt1Id,
        },
        body: capRaw,
      });
      const capJson = await capRes.json();
      assertEquals(capRes.status, 200, JSON.stringify(capJson));
      assertEquals(capJson.data.outcome, "captured");

      // Replay with SAME event_id AND with DIFFERENT event_id -> still only 1 ledger entry & single net credit
      const replaySame = await fetch(`${env.functionsUrl}/razorpay-webhook`, {
        method: "POST",
        headers: {
          Apikey: env.anonKey,
          "Content-Type": "application/json",
          "X-Razorpay-Signature": capSig,
          "x-razorpay-event-id": evt1Id,
        },
        body: capRaw,
      });
      const replaySameJson = await replaySame.json();
      assertEquals(replaySame.status, 200);
      assertEquals(replaySameJson.data.duplicate, true);

      const evt2Id = `evt_p18_onl2_${runSuffix}`;
      createdWebhookEventIds.push(evt2Id);
      const replayDiff = await fetch(`${env.functionsUrl}/razorpay-webhook`, {
        method: "POST",
        headers: {
          Apikey: env.anonKey,
          "Content-Type": "application/json",
          "X-Razorpay-Signature": capSig,
          "x-razorpay-event-id": evt2Id,
        },
        body: capRaw,
      });
      const replayDiffJson = await replayDiff.json();
      assertEquals(replayDiff.status, 200);
      assertEquals(replayDiffJson.data.result.already_processed, true);

      const { data: d1AfterCap } = await adminClient
        .from("riders")
        .select("online_earnings_payable_paise")
        .eq("id", driver1.riderId)
        .single();
      assertEquals(Number(d1AfterCap?.online_earnings_payable_paise), expectedNet);

      const { data: d1OnlineLedger } = await adminClient
        .from("rider_commission_ledger")
        .select("entry_type, rider_net_earnings_delta_paise")
        .eq("rider_id", driver1.riderId)
        .eq("booking_id", onlineBookingId);
      assertEquals(d1OnlineLedger?.length, 1);
      assertEquals(d1OnlineLedger?.[0]?.entry_type, "online_ride_commission");

      // Anomalous capture on a cancelled V2 booking routes to reconciliation without corrupting state or ledger
      const anomConf = await createAndConfirmV2Booking({
        owner: ownerA,
        driver: driver1,
        ratePaisePerKm: 2000,
        paymentMethod: "online",
        slotIndexFromEnd: 1,
      });
      const anomBookingId = anomConf.booking.id as string;
      const anomFare = anomConf.booking.agreed_fare_paise as number;

      await ownerA.client.rpc("cancel_booking", {
        p_booking_id: anomBookingId,
        p_reason: "Cancelled before anomalous capture",
      });

      const anomOrderId = `order_anom_${runSuffix}`;
      await adminClient.from("ride_payments").insert({
        booking_id: anomBookingId,
        user_id: ownerA.id,
        rider_id: driver1.riderId,
        razorpay_order_id: anomOrderId,
        gross_amount_paise: anomFare,
        commission_rate_bps: initialSettings.commission_rate_bps,
        commission_amount_paise: Math.round(
          (anomFare * initialSettings.commission_rate_bps) / 10000,
        ),
        rider_net_amount_paise: anomFare -
          Math.round((anomFare * initialSettings.commission_rate_bps) / 10000),
        currency: "INR",
        status: "created",
      });

      const anomEvtId = `evt_p18_anom_${runSuffix}`;
      createdWebhookEventIds.push(anomEvtId);
      const anomRaw = JSON.stringify({
        event: "payment.captured",
        payload: {
          payment: {
            entity: {
              id: `pay_p18_anom_${runSuffix}`,
              order_id: anomOrderId,
              amount: anomFare,
              currency: "INR",
              status: "captured",
            },
          },
        },
      });
      const anomSig = await signRazorpayPayload(anomRaw, env.webhookSecret);
      const anomWhRes = await fetch(`${env.functionsUrl}/razorpay-webhook`, {
        method: "POST",
        headers: {
          Apikey: env.anonKey,
          "Content-Type": "application/json",
          "X-Razorpay-Signature": anomSig,
          "x-razorpay-event-id": anomEvtId,
        },
        body: anomRaw,
      });
      const anomWhJson = await anomWhRes.json();
      assertEquals(anomWhRes.status, 200, JSON.stringify(anomWhJson));
      assertEquals(anomWhJson.data.result.anomalous_capture, true);
      assertEquals(anomWhJson.data.result.reconciliation_required, true);

      const { data: anomBookingRow } = await adminClient
        .from("bookings")
        .select("status, commission_settled")
        .eq("id", anomBookingId)
        .single();
      assertEquals(anomBookingRow?.status, "cancelled");
      assertEquals(anomBookingRow?.commission_settled, false);

      const { data: d1AfterAnom } = await adminClient
        .from("riders")
        .select("online_earnings_payable_paise")
        .eq("id", driver1.riderId)
        .single();
      assertEquals(Number(d1AfterAnom?.online_earnings_payable_paise), expectedNet);

      const { data: anomLedger } = await adminClient
        .from("rider_commission_ledger")
        .select("id")
        .eq("booking_id", anomBookingId);
      assertEquals(anomLedger?.length ?? 0, 0);

      const { data: anomEvents } = await adminClient
        .from("booking_events")
        .select("event_type")
        .eq("booking_id", anomBookingId)
        .eq("event_type", "anomalous_payment_capture");
      assertEquals(anomEvents?.length, 1);
    });

    // ------------------------------------------------------------------------
    // 18.3: Feedback, Rating Projection (`New` -> rating + count), Complaints
    //       & Dispute Resolution Preserving Histories
    // ------------------------------------------------------------------------
    await t.step("18.3 Ownership & single-review enforcement, New -> rating projection update, and complaint/dispute resolution preserving history", async () => {
      // Enable driver2 requests and create an open collecting request where driver2 accepts (starts at New: average_rating=null, review_count=0)
      await driver2User.client.rpc("set_request_availability", { p_enabled: true });

      const { data: compReqData, error: compReqErr } = await ownerB.client.rpc(
        "create_ambulance_request",
        {
          p_pickup_lat: pickupPoint.lat,
          p_pickup_lng: pickupPoint.lng,
          p_pickup_address: pickupPoint.address,
          p_destination_lat: destPoint.lat,
          p_destination_lng: destPoint.lng,
          p_destination_address: destPoint.address,
          p_idempotency_key: crypto.randomUUID(),
        },
      );
      assertEquals(compReqErr, null);
      const compReqId = compReqData.request.id as string;
      createdRequestIds.push(compReqId);

      const { data: d2Inbox } = await driver2User.client.rpc(
        "list_incoming_requests",
        { p_status: "pending", p_page: 1, p_page_size: 20 },
      );
      const d2Inv = (d2Inbox.items as Array<Record<string, unknown>>).find(
        (r) => r.request_id === compReqId,
      );
      assertExists(d2Inv);

      const { data: d2Acc, error: d2AccErr } = await driver2User.client.rpc(
        "accept_request",
        {
          p_recipient_id: d2Inv.recipient_id,
          p_expected_rate_paise_per_km: 2500,
          p_idempotency_key: crypto.randomUUID(),
        },
      );
      assertEquals(d2AccErr, null);
      const d2RespId = d2Acc.response.id as string;

      // Before feedback: driver2 card shows null average_rating & 0 review_count ("New")
      const { data: cardsBefore } = await ownerB.client.rpc(
        "get_request_responses",
        { p_request_id: compReqId },
      );
      const cardBefore = (cardsBefore.items as Array<Record<string, unknown>>)
        .find((c) => c.response_id === d2RespId);
      assertExists(cardBefore);
      assertEquals(cardBefore.average_rating, null);
      assertEquals(cardBefore.review_count, 0);

      // Unauthorized user (ownerB) cannot rate ownerA's completed V2 booking
      const { error: unauthFbErr } = await ownerB.client.rpc(
        "submit_ride_feedback",
        {
          p_booking_id: cashJourneyId,
          p_rating: 5,
          p_comment: "Unauthorized feedback",
        },
      );
      assertExists(unauthFbErr);
      assertStringIncludes(unauthFbErr.message, "FORBIDDEN");

      // Owner cannot rate cancelled V2 booking
      const { error: cxlFbErr } = await ownerB.client.rpc(
        "submit_ride_feedback",
        {
          p_booking_id: b2Id,
          p_rating: 4,
        },
      );
      assertExists(cxlFbErr);
      assertStringIncludes(cxlFbErr.message, "INVALID_STATE_TRANSITION");

      // OwnerA submits first feedback on completed V2 cash booking with driver2
      const { data: fbData, error: fbErr } = await ownerA.client.rpc(
        "submit_ride_feedback",
        {
          p_booking_id: cashJourneyId,
          p_rating: 5,
          p_comment: "Punctual scheduled V2 pickup and smooth transfer",
        },
      );
      assertEquals(fbErr, null);
      assertEquals(fbData.rating, 5);
      assertEquals(fbData.rider_id, driver2.riderId);

      // Duplicate rating rejected -> CONFLICT
      const { error: dupFbErr } = await ownerA.client.rpc(
        "submit_ride_feedback",
        {
          p_booking_id: cashJourneyId,
          p_rating: 3,
        },
      );
      assertExists(dupFbErr);
      assertStringIncludes(dupFbErr.message, "CONFLICT");

      // Immediately updates Phase 16 comparison & profile projections (replaces New!)
      const { data: cardsAfter } = await ownerB.client.rpc(
        "get_request_responses",
        { p_request_id: compReqId },
      );
      const cardAfter = (cardsAfter.items as Array<Record<string, unknown>>)
        .find((c) => c.response_id === d2RespId);
      assertExists(cardAfter);
      assertEquals(cardAfter.average_rating, 5);
      assertEquals(cardAfter.review_count, 1);

      const { data: profAfter } = await ownerB.client.rpc(
        "get_ambulance_profile",
        { p_response_id: d2RespId },
      );
      assertEquals(profAfter.average_rating, 5);
      assertEquals(profAfter.review_count, 1);

      // Snapshot pre-resolution event & ledger counts for cashJourneyId
      const { count: preEventsCount } = await adminClient
        .from("booking_events")
        .select("id", { count: "exact", head: true })
        .eq("booking_id", cashJourneyId);
      const { count: preLedgerCount } = await adminClient
        .from("rider_commission_ledger")
        .select("id", { count: "exact", head: true })
        .eq("booking_id", cashJourneyId);

      // OwnerA files complaint on V2 cashJourneyId
      const { data: compData, error: compErr } = await ownerA.client.rpc(
        "submit_complaint",
        {
          p_booking_id: cashJourneyId,
          p_category: "overcharging",
          p_description: "Driver reported higher cash fare than agreed amount.",
        },
      );
      assertEquals(compErr, null);
      assertEquals(compData.booking_id, cashJourneyId);
      assertEquals(compData.against_rider_id, driver2.riderId);
      createdComplaintIds.push(compData.id as string);

      // Admin resolves fare dispute and complaint cleanly without erasing events or ledger
      const { data: dispRes, error: dispErr } = await adminUser.client.rpc(
        "admin_resolve_fare_dispute",
        {
          p_booking_id: cashJourneyId,
          p_status: "resolved",
          p_notes: "Reviewed mismatch and confirmed agreed fare receipt.",
        },
      );
      assertEquals(dispErr, null);
      assertEquals(dispRes.booking.fare_dispute_status, "resolved");

      const { data: compRes, error: compResErr } = await adminUser.client.rpc(
        "admin_update_complaint",
        {
          p_complaint_id: compData.id,
          p_status: "resolved",
          p_resolution_notes: "Confirmed agreed fare and counseled driver.",
        },
      );
      assertEquals(compResErr, null);
      assertEquals(compRes.complaint.status, "resolved");

      // Verify booking_events & payment/ledger history preserved (events only appended, never deleted)
      const { count: postEventsCount } = await adminClient
        .from("booking_events")
        .select("id", { count: "exact", head: true })
        .eq("booking_id", cashJourneyId);
      const { count: postLedgerCount } = await adminClient
        .from("rider_commission_ledger")
        .select("id", { count: "exact", head: true })
        .eq("booking_id", cashJourneyId);

      assertEquals(postEventsCount! >= preEventsCount!, true);
      assertEquals(postLedgerCount, preLedgerCount);
      assertNotEquals(postLedgerCount, 0);

      await ownerB.client.rpc("cancel_ambulance_request", {
        p_request_id: compReqId,
        p_reason: "Cleanup comparison request",
      });
    });
  } finally {
    await adminClient
      .from("service_settings")
      .update({
        intake_mode: initialSettings.intake_mode,
        location_stale_seconds: initialSettings.location_stale_seconds,
        request_rate_limit_max: initialSettings.request_rate_limit_max,
      })
      .eq("id", 1);

    if (createdComplaintIds.length > 0) {
      await adminClient
        .from("complaints")
        .delete()
        .in("id", createdComplaintIds);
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
        .from("rider_locations")
        .delete()
        .in("rider_id", createdRiderIds);
      await adminClient
        .from("rider_commission_ledger")
        .delete()
        .in("rider_id", createdRiderIds);
      await adminClient
        .from("rider_commission_settlements")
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
        .from("riders")
        .delete()
        .in("id", createdRiderIds);
    }
    if (createdUserIds.length > 0) {
      await adminClient
        .from("rider_applications")
        .delete()
        .in("user_id", createdUserIds);
      await adminClient
        .from("audit_logs")
        .delete()
        .in("actor_id", createdUserIds);
    }
    if (createdDisplayStoragePaths.length > 0) {
      await adminClient.storage
        .from("driver-display-media")
        .remove(createdDisplayStoragePaths)
        .catch(() => {});
    }
    for (const userId of createdUserIds) {
      await adminClient.auth.admin.deleteUser(userId).catch(() => {});
    }
  }
});
