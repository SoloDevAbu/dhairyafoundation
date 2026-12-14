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
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")?.trim() ?? "";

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
  opts: {
    email: string;
    fullName: string;
    phone?: string;
    role?: "user" | "admin";
  },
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

  const profilePatch: Record<string, unknown> = {};
  if (opts.role) profilePatch.role = opts.role;
  if (opts.phone !== undefined) profilePatch.phone = opts.phone;

  if (Object.keys(profilePatch).length > 0) {
    const { error: updateErr } = await adminClient
      .from("profiles")
      .update(profilePatch)
      .eq("id", created.user.id);
    if (updateErr) {
      throw new Error(`Failed to update profile ${opts.email}: ${updateErr.message}`);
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

function randomIndianPhone(prefix = "91"): string {
  const randomDigits = Math.floor(10000000 + Math.random() * 89999999);
  return `+91${prefix}${randomDigits}`;
}

async function sha256Hex(value: string): Promise<string> {
  const bytes = new TextEncoder().encode(value.trim().toLowerCase());
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

Deno.test("Phase 10 Admin Analytics, Settings, Paginated Queries, Housekeeping & Security Hardening", async (t) => {
  const env = resolveTestEnv();
  const adminClient = createClient(env.apiUrl, env.serviceRoleKey, CLIENT_OPTIONS);
  const anonClient = createClient(env.apiUrl, env.anonKey, CLIENT_OPTIONS);
  const runSuffix = `${Date.now()}_${Math.floor(Math.random() * 10000)}`;

  const createdUserIds: string[] = [];
  const createdRiderAppIds: string[] = [];
  const createdRiderIds: string[] = [];
  const createdBookingIds: string[] = [];
  const createdRidePaymentIds: string[] = [];
  const createdSettlementIds: string[] = [];
  const createdDonationIds: string[] = [];
  const createdDonorIds: string[] = [];
  const createdBloodRequestIds: string[] = [];
  const createdComplaintIds: string[] = [];
  const createdEnquiryIds: string[] = [];
  const createdFeedbackIds: string[] = [];
  const createdIdempotencyIds: string[] = [];
  const createdRateLimitKeys: string[] = [];

  const { data: initialSettings, error: settingsReadErr } = await adminClient
    .from("service_settings")
    .select("*")
    .eq("id", 1)
    .single();
  if (settingsReadErr || !initialSettings) {
    throw new Error(`Failed to read initial service_settings: ${settingsReadErr?.message}`);
  }

  try {
    const adminUser = await createUserSession(env, adminClient, {
      email: `p10.admin.${runSuffix}@dhairya.test`,
      fullName: "Phase 10 Admin",
      phone: randomIndianPhone("99"),
      role: "admin",
    });
    createdUserIds.push(adminUser.id);

    const passengerUser = await createUserSession(env, adminClient, {
      email: `p10.user.${runSuffix}@dhairya.test`,
      fullName: `Phase10 Passenger ${runSuffix}`,
      phone: randomIndianPhone("98"),
      role: "user",
    });
    createdUserIds.push(passengerUser.id);

    const riderUser = await createUserSession(env, adminClient, {
      email: `p10.rider.${runSuffix}@dhairya.test`,
      fullName: `Phase10 Rider ${runSuffix}`,
      phone: randomIndianPhone("97"),
      role: "user",
    });
    createdUserIds.push(riderUser.id);

    await t.step("1. Non-admin & anon denied on all Phase 10 RPCs; 100% RLS audit passes", async () => {
      const adminOnlyCalls: Array<{ name: string; params: Record<string, unknown> }> = [
        { name: "admin_get_dashboard_stats", params: {} },
        { name: "admin_update_service_settings", params: { p_payload: { per_km_rate_paise: 1200 } } },
        { name: "admin_list_riders", params: {} },
        { name: "admin_list_bookings", params: {} },
        { name: "admin_list_financial_records", params: { p_record_type: "donations" } },
        { name: "admin_list_operations_queue", params: { p_queue_type: "complaints" } },
      ];

      for (const call of adminOnlyCalls) {
        const { error: userErr } = await passengerUser.client.rpc(call.name, call.params);
        assertExists(userErr, `Expected FORBIDDEN for non-admin calling ${call.name}`);
        assertStringIncludes(userErr.message, "FORBIDDEN");

        const { error: anonErr } = await anonClient.rpc(call.name, call.params);
        assertExists(anonErr, `Expected denial for anon calling ${call.name}`);
      }

      for (const svcOnlyRpc of [
        "cleanup_expired_backend_state",
        "backend_security_audit_snapshot",
      ]) {
        const { error: anonSvcErr } = await anonClient.rpc(svcOnlyRpc);
        assertExists(anonSvcErr, `Expected denial for anon calling ${svcOnlyRpc}`);

        const { error: userSvcErr } = await passengerUser.client.rpc(svcOnlyRpc);
        assertExists(userSvcErr, `Expected denial for user calling ${svcOnlyRpc}`);

        const { error: adminSvcErr } = await adminUser.client.rpc(svcOnlyRpc);
        assertExists(adminSvcErr, `Expected denial for admin calling ${svcOnlyRpc}`);
      }

      const { data: rlsSnapshot, error: rlsErr } = await adminClient.rpc(
        "backend_security_audit_snapshot",
      );
      assertEquals(rlsErr, null);
      assertEquals(rlsSnapshot.all_rls_enabled, true);
      assertEquals(rlsSnapshot.tables_without_rls, []);
      assertEquals((rlsSnapshot.total_public_tables as number) >= 20, true);
    });

    // Snapshot baseline before seeding Phase 10 test records
    const { data: beforeSnap, error: beforeSnapErr } = await adminUser.client.rpc(
      "admin_get_dashboard_stats",
      {
        p_from_date: "2025-05-01T00:00:00Z",
        p_to_date: "2025-05-03T23:59:59Z",
      },
    );
    assertEquals(beforeSnapErr, null);

    // Seed operational entities used across analytics, settings, and paginated list tests
    const { data: appRow, error: appErr } = await adminClient
      .from("rider_applications")
      .insert({
        user_id: riderUser.id,
        full_name: `Phase10 Rider ${runSuffix}`,
        phone: randomIndianPhone("96"),
        city_area: "Tarapur, Silchar",
        vehicle_number: `AS11P10${runSuffix.slice(-4)}`,
        vehicle_type: "basic_life_support",
        driving_license_number: `DL10-${runSuffix}`,
        status: "pending",
        source: "mobile_app",
      })
      .select("id")
      .single();
    if (appErr || !appRow) {
      throw new Error(`Failed to seed rider application: ${appErr?.message}`);
    }
    createdRiderAppIds.push(appRow.id as string);

    const { data: riderRow, error: riderErr } = await adminClient
      .from("riders")
      .insert({
        user_id: riderUser.id,
        application_id: appRow.id,
        approval_status: "approved",
        vehicle_number: `AS11P10${runSuffix.slice(-4)}`,
        vehicle_type: "basic_life_support",
        driving_license_number: `DL10-${runSuffix}`,
        is_online: true,
        last_online_at: new Date().toISOString(),
        unpaid_cash_rides_count: 3,
        commission_due_paise: 1500,
        is_dues_blocked: false,
      })
      .select("*")
      .single();
    if (riderErr || !riderRow) {
      throw new Error(`Failed to seed rider: ${riderErr?.message}`);
    }
    createdRiderIds.push(riderRow.id as string);

    const { error: locErr } = await adminClient.from("rider_locations").upsert({
      rider_id: riderRow.id,
      latitude: 24.8333,
      longitude: 92.7789,
      location: "SRID=4326;POINT(92.7789 24.8333)",
      updated_at: new Date().toISOString(),
    });
    if (locErr) {
      throw new Error(`Failed to seed rider location: ${locErr.message}`);
    }

    await t.step("2. admin_get_dashboard_stats validates range & computes exact metrics + IST series", async () => {
      const { error: invErr } = await adminUser.client.rpc(
        "admin_get_dashboard_stats",
        {
          p_from_date: "2026-12-10T00:00:00Z",
          p_to_date: "2026-12-01T00:00:00Z",
        },
      );
      assertExists(invErr);
      assertStringIncludes(invErr.message, "VALIDATION_ERROR");

      const { error: overErr } = await adminUser.client.rpc(
        "admin_get_dashboard_stats",
        {
          p_from_date: "2025-01-01T00:00:00Z",
          p_to_date: "2026-12-01T00:00:00Z",
        },
      );
      assertExists(overErr);
      assertStringIncludes(overErr.message, "VALIDATION_ERROR");

      // Seed isolated historical window: 2025-05-01 to 2025-05-02 (IST)
      const { data: b1, error: b1Err } = await adminClient
        .from("bookings")
        .insert({
          booking_code: `DF-P10-1-${runSuffix}`,
          user_id: passengerUser.id,
          assigned_rider_id: riderRow.id,
          status: "completed",
          payment_method: "cash",
          pickup_lat: 24.8333,
          pickup_lng: 92.7789,
          pickup_location: "SRID=4326;POINT(92.7789 24.8333)",
          pickup_address: "SMCH Silchar",
          destination_lat: 24.8200,
          destination_lng: 92.7900,
          destination_location: "SRID=4326;POINT(92.79 24.82)",
          destination_address: "Tarapur",
          estimated_fare_paise: 20000,
          agreed_fare_paise: 20000,
          commission_rate_bps_snapshot: 200,
          commission_amount_paise: 400,
          fare_mismatch: true,
          fare_dispute_status: "flagged",
          completed_at: "2025-05-01T05:00:00Z",
          created_at: "2025-05-01T04:30:00Z", // 2025-05-01 10:00 IST
        })
        .select("id")
        .single();
      if (b1Err || !b1) throw new Error(`Seed b1 failed: ${b1Err?.message}`);
      createdBookingIds.push(b1.id as string);

      const { data: b2, error: b2Err } = await adminClient
        .from("bookings")
        .insert({
          booking_code: `DF-P10-2-${runSuffix}`,
          user_id: passengerUser.id,
          assigned_rider_id: riderRow.id,
          status: "completed",
          payment_method: "online",
          ride_payment_status: "captured",
          pickup_lat: 24.8333,
          pickup_lng: 92.7789,
          pickup_location: "SRID=4326;POINT(92.7789 24.8333)",
          pickup_address: "Park Road Silchar",
          destination_lat: 24.8250,
          destination_lng: 92.7950,
          destination_location: "SRID=4326;POINT(92.795 24.825)",
          destination_address: "Rangirkhari",
          estimated_fare_paise: 30000,
          agreed_fare_paise: 30000,
          commission_rate_bps_snapshot: 200,
          commission_amount_paise: 600,
          commission_settled: true,
          completed_at: "2025-05-01T09:00:00Z",
          created_at: "2025-05-01T08:30:00Z", // 2025-05-01 14:00 IST
        })
        .select("id")
        .single();
      if (b2Err || !b2) throw new Error(`Seed b2 failed: ${b2Err?.message}`);
      createdBookingIds.push(b2.id as string);

      const { data: b3, error: b3Err } = await adminClient
        .from("bookings")
        .insert({
          booking_code: `DF-P10-3-${runSuffix}`,
          user_id: passengerUser.id,
          status: "cancelled_by_user",
          payment_method: "cash",
          pickup_lat: 24.8333,
          pickup_lng: 92.7789,
          pickup_location: "SRID=4326;POINT(92.7789 24.8333)",
          pickup_address: "Malugram",
          destination_lat: 24.8250,
          destination_lng: 92.7950,
          destination_location: "SRID=4326;POINT(92.795 24.825)",
          destination_address: "Hospital Road",
          created_at: "2025-05-02T05:30:00Z", // 2025-05-02 11:00 IST
        })
        .select("id")
        .single();
      if (b3Err || !b3) throw new Error(`Seed b3 failed: ${b3Err?.message}`);
      createdBookingIds.push(b3.id as string);

      // Ride payment captured in window
      const { data: rpRow, error: rpErr } = await adminClient
        .from("ride_payments")
        .insert({
          booking_id: b2.id,
          user_id: passengerUser.id,
          rider_id: riderRow.id,
          razorpay_order_id: `order_rp_p10_${runSuffix}`,
          razorpay_payment_id: `pay_rp_p10_${runSuffix}`,
          gross_amount_paise: 30000,
          commission_rate_bps: 200,
          commission_amount_paise: 600,
          rider_net_amount_paise: 29400,
          status: "captured",
          paid_at: "2025-05-01T09:15:00Z",
          created_at: "2025-05-01T09:10:00Z",
        })
        .select("id")
        .single();
      if (rpErr || !rpRow) throw new Error(`Seed rp failed: ${rpErr?.message}`);
      createdRidePaymentIds.push(rpRow.id as string);

      // Commission settlement captured in window
      const { data: settRow, error: settErr } = await adminClient
        .from("rider_commission_settlements")
        .insert({
          rider_id: riderRow.id,
          settlement_method: "admin_manual",
          amount_paise: 400,
          rides_covered_count: 1,
          status: "captured",
          paid_at: "2025-05-01T10:00:00Z",
          recorded_by_admin_id: adminUser.id,
          notes: "Phase 10 test settlement",
          created_at: "2025-05-01T10:00:00Z",
        })
        .select("id")
        .single();
      if (settErr || !settRow) throw new Error(`Seed settlement failed: ${settErr?.message}`);
      createdSettlementIds.push(settRow.id as string);

      // Append 1 ledger entry for commission_ledger query test (leave booking_id/settlement_id null so test bookings delete cleanly)
      const { error: ledgerErr } = await adminClient
        .from("rider_commission_ledger")
        .insert({
          rider_id: riderRow.id,
          booking_id: null,
          settlement_id: null,
          entry_type: "admin_adjustment",
          commission_delta_paise: 400,
          rider_net_earnings_delta_paise: 0,
          unpaid_cash_rides_delta: 1,
          commission_due_after_paise: 1500,
          unpaid_cash_rides_after: 3,
          notes: "Phase 10 test ledger entry",
          created_at: "2025-05-01T05:00:00Z",
        });
      if (ledgerErr) throw new Error(`Seed ledger failed: ${ledgerErr.message}`);

      // Donations: 1 x 80G + 1 x non-80G
      const { data: don80g, error: d1Err } = await adminClient
        .from("donations")
        .insert({
          razorpay_order_id: `order_d80_p10_${runSuffix}`,
          razorpay_payment_id: `pay_d80_p10_${runSuffix}`,
          amount_paise: 50000,
          status: "captured",
          requires_80g: true,
          donor_name: "80G Test Donor",
          donor_email: `donor80g.${runSuffix}@dhairya.test`,
          donor_pan: "ABCDE1234F",
          donor_address: "12 Park Road, Silchar",
          receipt_number: `DF-80G-2025-${runSuffix.slice(-6)}`,
          captured_at: "2025-05-01T07:00:00Z",
          created_at: "2025-05-01T06:55:00Z",
        })
        .select("id")
        .single();
      if (d1Err || !don80g) throw new Error(`Seed don80g failed: ${d1Err?.message}`);
      createdDonationIds.push(don80g.id as string);

      const { data: donNon80g, error: d2Err } = await adminClient
        .from("donations")
        .insert({
          razorpay_order_id: `order_dnon_p10_${runSuffix}`,
          razorpay_payment_id: `pay_dnon_p10_${runSuffix}`,
          amount_paise: 25000,
          status: "captured",
          requires_80g: false,
          donor_name: "Anonymous Well-Wisher",
          receipt_number: `DF-DON-2025-${runSuffix.slice(-6)}`,
          captured_at: "2025-05-02T07:00:00Z",
          created_at: "2025-05-02T06:55:00Z",
        })
        .select("id")
        .single();
      if (d2Err || !donNon80g) throw new Error(`Seed donNon80g failed: ${d2Err?.message}`);
      createdDonationIds.push(donNon80g.id as string);

      // Blood donor + blood requests
      const { data: bdRow, error: bdErr } = await adminClient
        .from("blood_donors")
        .insert({
          full_name: `Donor P10 ${runSuffix}`,
          phone: randomIndianPhone("95"),
          blood_group: "O+",
          city_area: "Silchar",
          is_available: true,
          is_verified: true,
        })
        .select("id")
        .single();
      if (bdErr || !bdRow) throw new Error(`Seed donor failed: ${bdErr?.message}`);
      createdDonorIds.push(bdRow.id as string);

      const { data: br1, error: br1Err } = await adminClient
        .from("blood_requests")
        .insert({
          requester_name: "Req 1",
          requester_phone: randomIndianPhone("94"),
          patient_name: "Patient 1",
          blood_group: "O+",
          units_required: 2,
          urgency: "critical",
          hospital_name: "SMCH",
          hospital_address: "Silchar",
          status: "open",
          broadcast_sent_at: "2025-05-01T08:00:00Z",
          created_at: "2025-05-01T08:00:00Z",
        })
        .select("id")
        .single();
      if (br1Err || !br1) throw new Error(`Seed br1 failed: ${br1Err?.message}`);
      createdBloodRequestIds.push(br1.id as string);

      const { data: br2, error: br2Err } = await adminClient
        .from("blood_requests")
        .insert({
          requester_name: "Req 2",
          requester_phone: randomIndianPhone("93"),
          patient_name: "Patient 2",
          blood_group: "A+",
          units_required: 1,
          urgency: "normal",
          hospital_name: "Civil Hospital",
          hospital_address: "Silchar",
          status: "fulfilled",
          created_at: "2025-05-02T08:00:00Z",
        })
        .select("id")
        .single();
      if (br2Err || !br2) throw new Error(`Seed br2 failed: ${br2Err?.message}`);
      createdBloodRequestIds.push(br2.id as string);

      // Complaints, contact enquiries, feedback
      const { data: compRow, error: compErr } = await adminClient
        .from("complaints")
        .insert({
          booking_id: b1.id,
          reporter_user_id: passengerUser.id,
          against_rider_id: riderRow.id,
          category: "overcharging",
          description: "Phase 10 test complaint description",
          status: "open",
        })
        .select("id")
        .single();
      if (compErr || !compRow) throw new Error(`Seed complaint failed: ${compErr?.message}`);
      createdComplaintIds.push(compRow.id as string);

      const { data: enqRow, error: enqErr } = await adminClient
        .from("contact_enquiries")
        .insert({
          full_name: `Enquiry P10 ${runSuffix}`,
          phone: randomIndianPhone("92"),
          subject: "Phase 10 Enquiry",
          message: "Need details about ambulance service",
          status: "open",
        })
        .select("id")
        .single();
      if (enqErr || !enqRow) throw new Error(`Seed enquiry failed: ${enqErr?.message}`);
      createdEnquiryIds.push(enqRow.id as string);

      const { data: fb1, error: fb1Err } = await adminClient
        .from("ride_feedback")
        .insert({
          booking_id: b1.id,
          user_id: passengerUser.id,
          rider_id: riderRow.id,
          rating: 5,
          comment: "Fast arrival",
          created_at: "2025-05-01T06:00:00Z",
        })
        .select("id")
        .single();
      if (fb1Err || !fb1) throw new Error(`Seed fb1 failed: ${fb1Err?.message}`);
      createdFeedbackIds.push(fb1.id as string);

      const { data: fb2, error: fb2Err } = await adminClient
        .from("ride_feedback")
        .insert({
          booking_id: b2.id,
          user_id: passengerUser.id,
          rider_id: riderRow.id,
          rating: 4,
          comment: "Good ride",
          created_at: "2025-05-01T10:00:00Z",
        })
        .select("id")
        .single();
      if (fb2Err || !fb2) throw new Error(`Seed fb2 failed: ${fb2Err?.message}`);
      createdFeedbackIds.push(fb2.id as string);

      const { data: stats, error: statsErr } = await adminUser.client.rpc(
        "admin_get_dashboard_stats",
        {
          p_from_date: "2025-05-01T00:00:00Z",
          p_to_date: "2025-05-03T23:59:59Z",
        },
      );
      assertEquals(statsErr, null);

      // Range-scoped deltas (immune to any historical rows from prior runs)
      assertEquals(stats.bookings.total - beforeSnap.bookings.total, 3);
      assertEquals(stats.bookings.completed - beforeSnap.bookings.completed, 2);
      assertEquals(
        stats.bookings.cancelled_by_user - beforeSnap.bookings.cancelled_by_user,
        1,
      );
      assertEquals(
        stats.bookings.cash_completed - beforeSnap.bookings.cash_completed,
        1,
      );
      assertEquals(
        stats.bookings.online_completed - beforeSnap.bookings.online_completed,
        1,
      );
      assertEquals(
        stats.bookings.flagged_fare_mismatches - beforeSnap.bookings.flagged_fare_mismatches,
        1,
      );

      type DailyBucket = { date: string; total: number; completed: number; cancelled: number };
      const getBucket = (series: DailyBucket[], date: string): DailyBucket =>
        series.find((item) => item.date === date) ?? { date, total: 0, completed: 0, cancelled: 0 };
      const bDay1Before = getBucket(beforeSnap.bookings.daily_series as DailyBucket[], "2025-05-01");
      const bDay1After = getBucket(stats.bookings.daily_series as DailyBucket[], "2025-05-01");
      assertEquals(bDay1After.total - bDay1Before.total, 2);
      assertEquals(bDay1After.completed - bDay1Before.completed, 2);
      assertEquals(bDay1After.cancelled - bDay1Before.cancelled, 0);

      const bDay2Before = getBucket(beforeSnap.bookings.daily_series as DailyBucket[], "2025-05-02");
      const bDay2After = getBucket(stats.bookings.daily_series as DailyBucket[], "2025-05-02");
      assertEquals(bDay2After.total - bDay2Before.total, 1);
      assertEquals(bDay2After.completed - bDay2Before.completed, 0);
      assertEquals(bDay2After.cancelled - bDay2Before.cancelled, 1);

      assertEquals(
        stats.finance.online_rides_captured_count - beforeSnap.finance.online_rides_captured_count,
        1,
      );
      assertEquals(
        stats.finance.online_rides_gross_paise - beforeSnap.finance.online_rides_gross_paise,
        30000,
      );
      assertEquals(
        stats.finance.online_rides_commission_paise - beforeSnap.finance.online_rides_commission_paise,
        600,
      );
      assertEquals(
        stats.finance.cash_rides_commission_accrued_paise - beforeSnap.finance.cash_rides_commission_accrued_paise,
        400,
      );
      assertEquals(
        stats.finance.commission_settlements_captured_count - beforeSnap.finance.commission_settlements_captured_count,
        1,
      );
      assertEquals(
        stats.finance.commission_settlements_captured_paise - beforeSnap.finance.commission_settlements_captured_paise,
        400,
      );
      assertEquals(
        stats.finance.donations_captured_count - beforeSnap.finance.donations_captured_count,
        2,
      );
      assertEquals(
        stats.finance.donations_80g_count - beforeSnap.finance.donations_80g_count,
        1,
      );
      assertEquals(
        stats.finance.donations_non_80g_count - beforeSnap.finance.donations_non_80g_count,
        1,
      );
      assertEquals(
        stats.finance.donations_total_paise - beforeSnap.finance.donations_total_paise,
        75000,
      );

      assertEquals(
        stats.blood.requests_total - beforeSnap.blood.requests_total,
        2,
      );
      assertEquals(
        stats.blood.requests_open - beforeSnap.blood.requests_open,
        1,
      );
      assertEquals(
        stats.blood.requests_fulfilled - beforeSnap.blood.requests_fulfilled,
        1,
      );
      assertEquals(
        stats.blood.requests_emergency_broadcasted - beforeSnap.blood.requests_emergency_broadcasted,
        1,
      );

      assertEquals(
        stats.support.total_feedback_count - beforeSnap.support.total_feedback_count,
        2,
      );
      assertEquals(Number(stats.support.average_ride_rating), 4.5);

      // Live snapshot deltas
      assertEquals(
        stats.bookings.unresolved_fare_disputes - beforeSnap.bookings.unresolved_fare_disputes,
        1,
      );
      assertEquals(stats.riders.total - beforeSnap.riders.total, 1);
      assertEquals(
        stats.riders.pending_applications - beforeSnap.riders.pending_applications,
        1,
      );
      assertEquals(
        stats.riders.online_with_fresh_location - beforeSnap.riders.online_with_fresh_location,
        1,
      );
      assertEquals(stats.blood.total_donors - beforeSnap.blood.total_donors, 1);
      assertEquals(
        stats.support.complaints_open - beforeSnap.support.complaints_open,
        1,
      );
      assertEquals(
        stats.support.contact_enquiries_open - beforeSnap.support.contact_enquiries_open,
        1,
      );
    });

    await t.step("3. admin_update_service_settings validation, audit, live dues sync & fare estimate reflection", async () => {
      // Unknown key rejected
      const { error: unkErr } = await adminUser.client.rpc(
        "admin_update_service_settings",
        { p_payload: { bogus_field: 123 } },
      );
      assertExists(unkErr);
      assertStringIncludes(unkErr.message, "VALIDATION_ERROR");

      // Empty object rejected
      const { error: emptyErr } = await adminUser.client.rpc(
        "admin_update_service_settings",
        { p_payload: {} },
      );
      assertExists(emptyErr);
      assertStringIncludes(emptyErr.message, "VALIDATION_ERROR");

      // Cross-field radius invariant rejected
      const { error: radErr } = await adminUser.client.rpc(
        "admin_update_service_settings",
        {
          p_payload: {
            initial_matching_radius_meters: 20000,
            max_matching_radius_meters: 10000,
          },
        },
      );
      assertExists(radErr);
      assertStringIncludes(radErr.message, "VALIDATION_ERROR");

      // No-op check
      const { data: noopRes, error: noopErr } = await adminUser.client.rpc(
        "admin_update_service_settings",
        {
          p_payload: { per_km_rate_paise: initialSettings.per_km_rate_paise },
        },
      );
      assertEquals(noopErr, null);
      assertEquals(noopRes.updated, false);

      // Update per_km_rate_paise + commission_rate_bps + max_unpaid_cash_rides=3 (reblocks our seeded rider!) + ngo_pan + presets
      const { data: updRes, error: updErr } = await adminUser.client.rpc(
        "admin_update_service_settings",
        {
          p_payload: {
            per_km_rate_paise: 2500,
            commission_rate_bps: 350,
            max_unpaid_cash_rides: 3,
            ngo_pan: "aaatd1234f",
            donation_preset_amounts_paise: [50000, 200000],
          },
        },
      );
      assertEquals(updErr, null);
      assertEquals(updRes.updated, true);
      assertEquals(updRes.settings.per_km_rate_paise, 2500);
      assertEquals(updRes.settings.commission_rate_bps, 350);
      assertEquals(updRes.settings.ngo_pan, "AAATD1234F");
      assertEquals(updRes.riders_reblocked_count >= 1, true);

      // Verify rider was dynamically blocked and forced offline
      const { data: blockedRider } = await adminClient
        .from("riders")
        .select("is_dues_blocked, is_online")
        .eq("id", riderRow.id)
        .single();
      assertEquals(blockedRider?.is_dues_blocked, true);
      assertEquals(blockedRider?.is_online, false);

      // Verify estimate_ambulance_fare immediately uses new per_km_rate_paise
      const { data: fareEst, error: fareErr } = await passengerUser.client.rpc(
        "estimate_ambulance_fare",
        {
          p_pickup_lat: 24.8333,
          p_pickup_lng: 92.7789,
          p_destination_lat: 24.8533,
          p_destination_lng: 92.7789,
        },
      );
      assertEquals(fareErr, null);
      assertEquals(fareEst.per_km_rate_paise, 2500);

      // Verify audit_logs recorded service_settings.updated
      const { data: auditRows } = await adminClient
        .from("audit_logs")
        .select("action, entity_type, after_state")
        .eq("action", "service_settings.updated")
        .order("created_at", { ascending: false })
        .limit(1);
      assertEquals(auditRows?.length, 1);
      assertEquals(auditRows?.[0]?.entity_type, "service_settings");

      // Raise max_unpaid_cash_rides back to 10 -> unblocks rider dynamically
      const { data: unblockRes, error: unblockErr } = await adminUser.client.rpc(
        "admin_update_service_settings",
        {
          p_payload: {
            max_unpaid_cash_rides: 10,
          },
        },
      );
      assertEquals(unblockErr, null);
      assertEquals(unblockRes.riders_unblocked_count >= 1, true);

      const { data: unblockedRider } = await adminClient
        .from("riders")
        .select("is_dues_blocked")
        .eq("id", riderRow.id)
        .single();
      assertEquals(unblockedRider?.is_dues_blocked, false);
    });

    await t.step("4. Paginated admin RPCs filter, sort safely & reject SQL injection / invalid types", async () => {
      // SQL injection in sort_by rejected deterministically
      for (const [rpcName, extraParams] of [
        ["admin_list_riders", { p_sort_by: "created_at; DROP TABLE bookings;--" }],
        ["admin_list_bookings", { p_sort_by: "created_at DESC, (SELECT 1)" }],
        ["admin_list_riders", { p_sort_dir: "asc; --" }],
        ["admin_list_financial_records", { p_record_type: "invalid_type" }],
        ["admin_list_operations_queue", { p_queue_type: "invalid_queue" }],
      ] as Array<[string, Record<string, unknown>]>) {
        const { error } = await adminUser.client.rpc(rpcName, extraParams);
        assertExists(error, `Expected VALIDATION_ERROR on ${rpcName}`);
        assertStringIncludes(error.message, "VALIDATION_ERROR");
      }

      // admin_list_riders with search + sort
      const { data: ridersList, error: ridersListErr } = await adminUser.client.rpc(
        "admin_list_riders",
        {
          p_search: `AS11P10${runSuffix.slice(-4)}`,
          p_sort_by: "commission_due_paise",
          p_sort_dir: "desc",
          p_page: 1,
          p_page_size: 10,
        },
      );
      assertEquals(ridersListErr, null);
      assertEquals(ridersList.pagination.total, 1);
      assertEquals(ridersList.items[0].id, riderRow.id);
      assertEquals(ridersList.items[0].profile.id, riderUser.id);
      assertEquals(ridersList.items[0].location.is_fresh, true);

      // admin_list_bookings with fare mismatch filter + search
      const { data: bookingsList, error: bookingsListErr } = await adminUser.client.rpc(
        "admin_list_bookings",
        {
          p_only_fare_mismatch: true,
          p_search: `DF-P10-1-${runSuffix}`,
          p_sort_by: "agreed_fare_paise",
          p_sort_dir: "desc",
        },
      );
      assertEquals(bookingsListErr, null);
      assertEquals(bookingsList.pagination.total, 1);
      assertEquals(bookingsList.items[0].booking_code, `DF-P10-1-${runSuffix}`);
      assertEquals(bookingsList.items[0].passenger.id, passengerUser.id);
      assertEquals(bookingsList.items[0].assigned_rider.id, riderRow.id);

      // admin_list_financial_records across all 4 types
      for (const recType of [
        "ride_payments",
        "commission_settlements",
        "commission_ledger",
        "donations",
      ]) {
        const { data: finRes, error: finErr } = await adminUser.client.rpc(
          "admin_list_financial_records",
          {
            p_record_type: recType,
            p_from_date: "2025-05-01T00:00:00Z",
            p_to_date: "2025-05-03T23:59:59Z",
            ...(recType === "donations" ? { p_requires_80g: true } : { p_rider_id: riderRow.id }),
          },
        );
        assertEquals(finErr, null, `Failed ${recType}: ${finErr?.message}`);
        assertEquals(finRes.pagination.total >= 1, true);
      }

      // admin_list_operations_queue across all 5 types
      for (const qType of [
        "rider_applications",
        "blood_requests",
        "complaints",
        "contact_enquiries",
        "audit_logs",
      ]) {
        const { data: qRes, error: qErr } = await adminUser.client.rpc(
          "admin_list_operations_queue",
          {
            p_queue_type: qType,
            ...(qType === "blood_requests" ? { p_blood_group: "O+" } : {}),
            p_page: 1,
            p_page_size: 10,
          },
        );
        assertEquals(qErr, null, `Failed ${qType}: ${qErr?.message}`);
        assertEquals(qRes.pagination.total >= 1, true);
      }
    });

    await t.step("5. cleanup_expired_backend_state deletes only expired/old rows", async () => {
      const expiredKey = `p10-exp-${runSuffix}`;
      const activeKey = `p10-act-${runSuffix}`;
      const { data: insIdem, error: idemErr } = await adminClient
        .from("idempotency_keys")
        .insert([
          {
            actor_id: passengerUser.id,
            scope: "p10_test",
            idempotency_key: expiredKey,
            request_hash: "hash_exp",
            expires_at: new Date(Date.now() - 3_600_000).toISOString(),
          },
          {
            actor_id: passengerUser.id,
            scope: "p10_test",
            idempotency_key: activeKey,
            request_hash: "hash_act",
            expires_at: new Date(Date.now() + 3_600_000).toISOString(),
          },
        ])
        .select("id");
      if (idemErr || !insIdem) throw new Error(`Seed idempotency failed: ${idemErr?.message}`);
      for (const row of insIdem) createdIdempotencyIds.push(row.id as string);

      const oldBucket = `p10:old:${runSuffix}`;
      const freshBucket = `p10:fresh:${runSuffix}`;
      createdRateLimitKeys.push(oldBucket, freshBucket);
      const { error: rlSeedErr } = await adminClient.from("rate_limits").insert([
        {
          bucket_key: oldBucket,
          window_start: new Date(Date.now() - 48 * 3_600_000).toISOString(),
          request_count: 5,
        },
        {
          bucket_key: freshBucket,
          window_start: new Date().toISOString(),
          request_count: 2,
        },
      ]);
      if (rlSeedErr) throw new Error(`Seed rate_limits failed: ${rlSeedErr.message}`);

      const { data: cleanRes, error: cleanErr } = await adminClient.rpc(
        "cleanup_expired_backend_state",
      );
      assertEquals(cleanErr, null);
      assertEquals((cleanRes.deleted_idempotency_keys as number) >= 1, true);
      assertEquals((cleanRes.deleted_rate_limits as number) >= 1, true);

      const { data: remIdem } = await adminClient
        .from("idempotency_keys")
        .select("idempotency_key")
        .in("idempotency_key", [expiredKey, activeKey]);
      assertEquals(remIdem?.map((r) => r.idempotency_key), [activeKey]);

      const { data: remRl } = await adminClient
        .from("rate_limits")
        .select("bucket_key")
        .in("bucket_key", [oldBucket, freshBucket]);
      assertEquals(remRl?.map((r) => r.bucket_key), [freshBucket]);
    });

    await t.step("6. Authenticated mutation rate limit enforces 429 RATE_LIMIT_EXCEEDED on create-booking", async () => {
      const userHash = await sha256Hex(passengerUser.id);
      const bucketKey = `create_booking:user:${userHash}`;
      createdRateLimitKeys.push(bucketKey);

      const { error: seedRlErr } = await adminClient.rpc(
        "check_and_increment_rate_limit",
        {
          p_bucket_key: bucketKey,
          p_window_seconds: 600,
          p_max_requests: 30,
        },
      );
      if (seedRlErr) throw new Error(`Failed to seed user rate limit bucket: ${seedRlErr.message}`);

      const { error: bumpErr } = await adminClient
        .from("rate_limits")
        .update({ request_count: 1000 })
        .eq("bucket_key", bucketKey);
      if (bumpErr) throw new Error(`Failed to bump user rate limit count: ${bumpErr.message}`);

      const res = await fetch(`${env.functionsUrl}/create-booking`, {
        method: "POST",
        headers: {
          Apikey: env.anonKey,
          Authorization: `Bearer ${passengerUser.accessToken}`,
          "Content-Type": "application/json",
          "Idempotency-Key": crypto.randomUUID(),
        },
        body: JSON.stringify({
          pickup: { lat: 24.8333, lng: 92.7789 },
          pickup_address: "SMCH Silchar",
          destination: { lat: 24.8200, lng: 92.7900 },
          destination_address: "Tarapur Silchar",
          payment_method: "cash",
        }),
      });
      const body = await res.json();
      assertEquals(res.status, 429, JSON.stringify(body));
      assertEquals(body.ok, false);
      assertEquals(body.error.code, "RATE_LIMIT_EXCEEDED");
      assertEquals(typeof body.error.details?.retry_after_seconds, "number");
    });

    await t.step("7. Concurrent load sanity check across analytics, paginated queries & fare estimate", async () => {
      const results = await Promise.all([
        adminUser.client.rpc("admin_get_dashboard_stats", {}),
        adminUser.client.rpc("admin_list_bookings", { p_page: 1, p_page_size: 10 }),
        adminUser.client.rpc("admin_list_riders", { p_page: 1, p_page_size: 10 }),
        adminUser.client.rpc("admin_list_financial_records", { p_record_type: "donations" }),
        adminUser.client.rpc("admin_list_operations_queue", { p_queue_type: "audit_logs" }),
        passengerUser.client.rpc("estimate_ambulance_fare", {
          p_pickup_lat: 24.8333,
          p_pickup_lng: 92.7789,
          p_destination_lat: 24.8250,
          p_destination_lng: 92.7950,
        }),
      ]);

      for (const r of results) {
        assertEquals(r.error, null);
        assertExists(r.data);
      }
    });
  } finally {
    // Restore original service_settings
    await adminClient
      .from("service_settings")
      .update({
        city_name: initialSettings.city_name,
        service_radius_meters: initialSettings.service_radius_meters,
        initial_matching_radius_meters: initialSettings.initial_matching_radius_meters,
        max_matching_radius_meters: initialSettings.max_matching_radius_meters,
        offer_batch_size: initialSettings.offer_batch_size,
        max_offer_waves: initialSettings.max_offer_waves,
        offer_timeout_seconds: initialSettings.offer_timeout_seconds,
        location_stale_seconds: initialSettings.location_stale_seconds,
        idle_location_interval_seconds: initialSettings.idle_location_interval_seconds,
        active_ride_location_interval_seconds: initialSettings.active_ride_location_interval_seconds,
        emergency_phone: initialSettings.emergency_phone,
        commission_rate_bps: initialSettings.commission_rate_bps,
        max_unpaid_cash_rides: initialSettings.max_unpaid_cash_rides,
        per_km_rate_paise: initialSettings.per_km_rate_paise,
        base_fare_paise: initialSettings.base_fare_paise,
        minimum_fare_paise: initialSettings.minimum_fare_paise,
        road_distance_multiplier: initialSettings.road_distance_multiplier,
        donation_preset_amounts_paise: initialSettings.donation_preset_amounts_paise,
        ngo_80g_registration_number: initialSettings.ngo_80g_registration_number,
        ngo_pan: initialSettings.ngo_pan,
        auto_broadcast_blood_requests: initialSettings.auto_broadcast_blood_requests,
      })
      .eq("id", 1);

    if (createdRateLimitKeys.length > 0) {
      await adminClient
        .from("rate_limits")
        .delete()
        .in("bucket_key", createdRateLimitKeys);
    }
    if (createdIdempotencyIds.length > 0) {
      await adminClient
        .from("idempotency_keys")
        .delete()
        .in("id", createdIdempotencyIds);
    }
    if (createdFeedbackIds.length > 0) {
      await adminClient.from("ride_feedback").delete().in("id", createdFeedbackIds);
    }
    if (createdComplaintIds.length > 0) {
      await adminClient.from("complaints").delete().in("id", createdComplaintIds);
    }
    if (createdRidePaymentIds.length > 0) {
      await adminClient.from("ride_payments").delete().in("id", createdRidePaymentIds);
    }
    if (createdBookingIds.length > 0) {
      await adminClient.from("booking_events").delete().in("booking_id", createdBookingIds);
      await adminClient.from("bookings").delete().in("id", createdBookingIds);
    }
    if (createdSettlementIds.length > 0) {
      await adminClient
        .from("rider_commission_settlements")
        .delete()
        .in("id", createdSettlementIds);
    }
    if (createdDonationIds.length > 0) {
      await adminClient.from("donations").delete().in("id", createdDonationIds);
    }
    if (createdBloodRequestIds.length > 0) {
      await adminClient.from("blood_requests").delete().in("id", createdBloodRequestIds);
    }
    if (createdDonorIds.length > 0) {
      await adminClient.from("blood_donors").delete().in("id", createdDonorIds);
    }
    if (createdEnquiryIds.length > 0) {
      await adminClient.from("contact_enquiries").delete().in("id", createdEnquiryIds);
    }
    if (createdRiderIds.length > 0) {
      await adminClient.from("rider_locations").delete().in("rider_id", createdRiderIds);
      await adminClient.from("riders").delete().in("id", createdRiderIds).then(() => {}, () => {});
    }
    if (createdRiderAppIds.length > 0) {
      await adminClient
        .from("rider_applications")
        .delete()
        .in("id", createdRiderAppIds);
    }
    for (const userId of createdUserIds) {
      await adminClient.auth.admin.deleteUser(userId).catch(() => {});
    }
  }
});
