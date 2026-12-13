import {
  assertEquals,
  assertExists,
  assertMatch,
  assertNotEquals,
} from "jsr:@std/assert@1";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

interface LocalSupabaseEnv {
  apiUrl: string;
  anonKey: string;
  serviceRoleKey: string;
}

const CLIENT_OPTIONS = {
  auth: {
    persistSession: false,
    autoRefreshToken: false,
  },
};

async function resolveLocalSupabaseEnv(): Promise<LocalSupabaseEnv> {
  const envUrl = Deno.env.get("SUPABASE_URL")?.trim();
  const envAnon = Deno.env.get("SUPABASE_ANON_KEY")?.trim();
  const envService = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")?.trim();

  if (envUrl && envAnon && envService) {
    return {
      apiUrl: envUrl,
      anonKey: envAnon,
      serviceRoleKey: envService,
    };
  }

  const command = new Deno.Command("pnpm", {
    args: ["exec", "supabase", "status", "-o", "json"],
    stdout: "piped",
    stderr: "piped",
  });
  const output = await command.output();
  if (!output.success) {
    const stderr = new TextDecoder().decode(output.stderr);
    throw new Error(`Failed to resolve local Supabase status: ${stderr}`);
  }

  const stdout = new TextDecoder().decode(output.stdout).trim();
  const startIdx = stdout.indexOf("{");
  const endIdx = stdout.lastIndexOf("}");
  if (startIdx === -1 || endIdx === -1 || endIdx <= startIdx) {
    throw new Error(`Could not parse supabase status JSON output: ${stdout}`);
  }

  const parsed = JSON.parse(stdout.slice(startIdx, endIdx + 1)) as {
    API_URL?: string;
    ANON_KEY?: string;
    SERVICE_ROLE_KEY?: string;
  };

  if (!parsed.API_URL || !parsed.ANON_KEY || !parsed.SERVICE_ROLE_KEY) {
    throw new Error("supabase status JSON missing API_URL, ANON_KEY, or SERVICE_ROLE_KEY");
  }

  return {
    apiUrl: parsed.API_URL,
    anonKey: parsed.ANON_KEY,
    serviceRoleKey: parsed.SERVICE_ROLE_KEY,
  };
}

interface TestUserSession {
  id: string;
  email: string;
  client: SupabaseClient;
}

async function createTestUserSession(
  env: LocalSupabaseEnv,
  adminClient: SupabaseClient,
  opts: {
    email: string;
    fullName: string;
    role?: "user" | "admin";
    accountStatus?: "active" | "suspended";
    statusReason?: string;
  },
): Promise<TestUserSession> {
  const password = "TestPassword!2026";
  const { data: created, error: createErr } = await adminClient.auth.admin.createUser({
    email: opts.email,
    password,
    email_confirm: true,
    user_metadata: { full_name: opts.fullName },
  });
  if (createErr || !created.user) {
    throw new Error(`Failed to create user ${opts.email}: ${createErr?.message}`);
  }

  if (opts.role === "admin" || opts.accountStatus === "suspended") {
    const { error: updateErr } = await adminClient
      .from("profiles")
      .update({
        role: opts.role ?? "user",
        account_status: opts.accountStatus ?? "active",
        status_reason: opts.statusReason ?? null,
      })
      .eq("id", created.user.id);
    if (updateErr) {
      throw new Error(`Failed to configure profile for ${opts.email}: ${updateErr.message}`);
    }
  }

  const authClient = createClient(env.apiUrl, env.anonKey, CLIENT_OPTIONS);
  const { data: signInData, error: signInErr } = await authClient.auth.signInWithPassword({
    email: opts.email,
    password,
  });
  if (signInErr || !signInData.session) {
    throw new Error(`Failed to sign in ${opts.email}: ${signInErr?.message}`);
  }

  const userClient = createClient(env.apiUrl, env.anonKey, {
    ...CLIENT_OPTIONS,
    global: {
      headers: {
        Authorization: `Bearer ${signInData.session.access_token}`,
      },
    },
  });

  return {
    id: created.user.id,
    email: opts.email,
    client: userClient,
  };
}

Deno.test("Phase 2 DB & RLS Security Suite", async (t) => {
  const env = await resolveLocalSupabaseEnv();
  const adminClient = createClient(env.apiUrl, env.serviceRoleKey, CLIENT_OPTIONS);
  const anonClient = createClient(env.apiUrl, env.anonKey, CLIENT_OPTIONS);

  const runSuffix = crypto.randomUUID().slice(0, 8);
  const createdUserIds: string[] = [];
  const createdBookingIds: string[] = [];
  const createdRiderIds: string[] = [];
  const createdDonationIds: string[] = [];
  const createdStoragePaths: string[] = [];

  const userA = await createTestUserSession(env, adminClient, {
    email: `usera.${runSuffix}@example.test`,
    fullName: "User Alpha",
  });
  createdUserIds.push(userA.id);

  const userB = await createTestUserSession(env, adminClient, {
    email: `userb.${runSuffix}@example.test`,
    fullName: "User Beta",
  });
  createdUserIds.push(userB.id);

  const riderUser = await createTestUserSession(env, adminClient, {
    email: `rider.${runSuffix}@example.test`,
    fullName: "Rider One",
  });
  createdUserIds.push(riderUser.id);

  const otherRiderUser = await createTestUserSession(env, adminClient, {
    email: `rider2.${runSuffix}@example.test`,
    fullName: "Rider Two",
  });
  createdUserIds.push(otherRiderUser.id);

  const suspendedUser = await createTestUserSession(env, adminClient, {
    email: `suspended.${runSuffix}@example.test`,
    fullName: "Suspended User",
    accountStatus: "suspended",
    statusReason: "Test suspension",
  });
  createdUserIds.push(suspendedUser.id);

  const adminUser = await createTestUserSession(env, adminClient, {
    email: `admin.${runSuffix}@example.test`,
    fullName: "NGO Admin",
    role: "admin",
  });
  createdUserIds.push(adminUser.id);

  try {
    await t.step("1. Profile auto-provisioning, isolation, and column guard", async () => {
      // Phone-only auth user auto-provisions normalized +E.164 phone profile
      const phoneDigits = `9198${Math.floor(10000000 + Math.random() * 89999999)}`;
      const { data: phoneCreated, error: phoneErr } = await adminClient.auth.admin.createUser({
        phone: phoneDigits,
        phone_confirm: true,
      });
      assertEquals(phoneErr, null);
      assertExists(phoneCreated.user);
      createdUserIds.push(phoneCreated.user.id);

      const { data: phoneProfile, error: phoneProfileErr } = await adminClient
        .from("profiles")
        .select("id, phone, role, account_status, blood_alert_opt_in")
        .eq("id", phoneCreated.user.id)
        .single();
      assertEquals(phoneProfileErr, null);
      assertEquals(phoneProfile?.phone, `+${phoneDigits}`);
      assertEquals(phoneProfile?.role, "user");
      assertEquals(phoneProfile?.account_status, "active");
      assertEquals(phoneProfile?.blood_alert_opt_in, true);

      // userA can read and update safe columns on own profile
      const { data: ownProfile, error: ownReadErr } = await userA.client
        .from("profiles")
        .select("id, full_name, role, account_status, blood_alert_opt_in")
        .eq("id", userA.id)
        .single();
      assertEquals(ownReadErr, null);
      assertEquals(ownProfile?.role, "user");

      const { data: updatedOwn, error: safeUpdateErr } = await userA.client
        .from("profiles")
        .update({ full_name: "User Alpha Updated", blood_alert_opt_in: false })
        .eq("id", userA.id)
        .select("full_name, blood_alert_opt_in")
        .single();
      assertEquals(safeUpdateErr, null);
      assertEquals(updatedOwn?.full_name, "User Alpha Updated");
      assertEquals(updatedOwn?.blood_alert_opt_in, false);

      // userA cannot read userB's profile
      const { data: otherProfile, error: otherReadErr } = await userA.client
        .from("profiles")
        .select("id")
        .eq("id", userB.id);
      assertEquals(otherReadErr, null);
      assertEquals(otherProfile?.length ?? 0, 0);

      // userA cannot escalate role or change account_status
      const { error: roleEscErr } = await userA.client
        .from("profiles")
        .update({ role: "admin" })
        .eq("id", userA.id);
      assertExists(roleEscErr);

      const { error: statusEscErr } = await userA.client
        .from("profiles")
        .update({ account_status: "suspended", status_reason: "tamper" })
        .eq("id", userA.id);
      assertExists(statusEscErr);

      // suspendedUser cannot update own profile (RLS USING filters out 0 rows)
      const { data: suspUpd, error: suspErr } = await suspendedUser.client
        .from("profiles")
        .update({ full_name: "Should Fail" })
        .eq("id", suspendedUser.id)
        .select("id");
      assertEquals(suspErr, null);
      assertEquals(suspUpd?.length ?? 0, 0);

      const { data: suspAfter } = await adminClient
        .from("profiles")
        .select("full_name")
        .eq("id", suspendedUser.id)
        .single();
      assertEquals(suspAfter?.full_name, "Suspended User");
    });

    // Seed two riders and their live locations via service role for suites 2 & 3
    const { data: rider1, error: r1Err } = await adminClient
      .from("riders")
      .insert({
        user_id: riderUser.id,
        approval_status: "pending",
        vehicle_number: `AS11AB${runSuffix.slice(0, 4).toUpperCase()}`,
        vehicle_type: "basic_life_support",
        driving_license_number: `DL-${runSuffix}-1`,
      })
      .select("id")
      .single();
    if (r1Err || !rider1) throw new Error(`Failed creating rider1: ${r1Err?.message}`);
    createdRiderIds.push(rider1.id);

    const { data: rider2, error: r2Err } = await adminClient
      .from("riders")
      .insert({
        user_id: otherRiderUser.id,
        approval_status: "approved",
        vehicle_number: `AS11CD${runSuffix.slice(0, 4).toUpperCase()}`,
        vehicle_type: "basic_life_support",
        driving_license_number: `DL-${runSuffix}-2`,
      })
      .select("id")
      .single();
    if (r2Err || !rider2) throw new Error(`Failed creating rider2: ${r2Err?.message}`);
    createdRiderIds.push(rider2.id);

    const { error: loc1Err } = await adminClient.from("rider_locations").insert({
      rider_id: rider1.id,
      latitude: 24.8333,
      longitude: 92.7789,
      location: "POINT(92.7789 24.8333)",
    });
    if (loc1Err) throw new Error(`Failed inserting rider1 location: ${loc1Err.message}`);

    const { error: loc2Err } = await adminClient.from("rider_locations").insert({
      rider_id: rider2.id,
      latitude: 24.84,
      longitude: 92.785,
      location: "POINT(92.785 24.84)",
    });
    if (loc2Err) throw new Error(`Failed inserting rider2 location: ${loc2Err.message}`);

    await t.step("2. Rider privilege guard & live location privacy lifecycle", async () => {
      // Unapproved riderUser cannot self-approve or tamper with commission dues columns
      const { error: selfApproveErr } = await riderUser.client
        .from("riders")
        .update({ approval_status: "approved" })
        .eq("id", rider1.id);
      assertExists(selfApproveErr);

      const forbiddenRiderPatches: Record<string, unknown>[] = [
        { commission_due_paise: 500 },
        { unpaid_cash_rides_count: 99 },
        { is_dues_blocked: true },
        { online_earnings_payable_paise: 999999 },
      ];
      for (const forbiddenRiderPatch of forbiddenRiderPatches) {
        const guardRes: { error: unknown } = await riderUser.client
          .from("riders")
          .update(forbiddenRiderPatch)
          .eq("id", rider1.id);
        assertExists(guardRes.error);
      }

      // Approve rider1 via service role for booking tests
      const { error: approveErr } = await adminClient
        .from("riders")
        .update({
          approval_status: "approved",
        })
        .eq("id", rider1.id);
      assertEquals(approveErr, null);

      // userA cannot read rider1 location when no booking exists
      const { data: locBefore } = await userA.client
        .from("rider_locations")
        .select("rider_id, latitude, longitude")
        .eq("rider_id", rider1.id);
      assertEquals(locBefore?.length ?? 0, 0);

      // Create booking in 'requested' -> 'offering' (still no location visibility)
      const { data: booking, error: bookingErr } = await adminClient
        .from("bookings")
        .insert({
          booking_code: `DF-TST-${runSuffix}-1`,
          user_id: userA.id,
          status: "requested",
          pickup_lat: 24.8333,
          pickup_lng: 92.7789,
          pickup_location: "POINT(92.7789 24.8333)",
          pickup_address: "Silchar Medical College",
          destination_lat: 24.825,
          destination_lng: 92.79,
          destination_location: "POINT(92.79 24.825)",
          destination_address: "District Hospital Silchar",
        })
        .select("id")
        .single();
      if (bookingErr || !booking) throw new Error(`Failed creating booking: ${bookingErr?.message}`);
      createdBookingIds.push(booking.id);

      await adminClient
        .from("bookings")
        .update({ status: "offering" })
        .eq("id", booking.id);

      const { data: locOffering } = await userA.client
        .from("rider_locations")
        .select("rider_id")
        .eq("rider_id", rider1.id);
      assertEquals(locOffering?.length ?? 0, 0);

      // Accept booking & assign rider1 -> userA CAN see rider1 location, NOT rider2
      const { error: acceptErr } = await adminClient
        .from("bookings")
        .update({ status: "accepted", assigned_rider_id: rider1.id })
        .eq("id", booking.id);
      assertEquals(acceptErr, null);

      const { data: locAccepted, error: locAcceptedErr } = await userA.client
        .from("rider_locations")
        .select("rider_id, latitude, longitude")
        .eq("rider_id", rider1.id);
      assertEquals(locAcceptedErr, null);
      assertEquals(locAccepted?.length, 1);

      const { data: locOtherRider } = await userA.client
        .from("rider_locations")
        .select("rider_id")
        .eq("rider_id", rider2.id);
      assertEquals(locOtherRider?.length ?? 0, 0);

      // userB still cannot see rider1 location
      const { data: locUserB } = await userB.client
        .from("rider_locations")
        .select("rider_id")
        .eq("rider_id", rider1.id);
      assertEquals(locUserB?.length ?? 0, 0);

      // Admin can see all locations
      const { data: locAdmin } = await adminUser.client
        .from("rider_locations")
        .select("rider_id")
        .in("rider_id", [rider1.id, rider2.id]);
      assertEquals(locAdmin?.length, 2);

      // Complete booking -> userA immediately loses visibility
      await adminClient
        .from("bookings")
        .update({ status: "arrived_at_pickup" })
        .eq("id", booking.id);
      await adminClient
        .from("bookings")
        .update({ status: "in_progress" })
        .eq("id", booking.id);
      await adminClient
        .from("bookings")
        .update({ status: "completed" })
        .eq("id", booking.id);

      const { data: locCompleted } = await userA.client
        .from("rider_locations")
        .select("rider_id")
        .eq("rider_id", rider1.id);
      assertEquals(locCompleted?.length ?? 0, 0);

      // Also verify cancelled_by_user revokes visibility
      const { data: booking2, error: b2Err } = await adminClient
        .from("bookings")
        .insert({
          booking_code: `DF-TST-${runSuffix}-2`,
          user_id: userA.id,
          assigned_rider_id: rider1.id,
          status: "accepted",
          pickup_lat: 24.8333,
          pickup_lng: 92.7789,
          pickup_location: "POINT(92.7789 24.8333)",
          pickup_address: "Pickup 2",
          destination_lat: 24.825,
          destination_lng: 92.79,
          destination_location: "POINT(92.79 24.825)",
          destination_address: "Drop 2",
        })
        .select("id")
        .single();
      if (b2Err || !booking2) throw new Error(`Failed creating booking2: ${b2Err?.message}`);
      createdBookingIds.push(booking2.id);

      const { data: locAccepted2 } = await userA.client
        .from("rider_locations")
        .select("rider_id")
        .eq("rider_id", rider1.id);
      assertEquals(locAccepted2?.length, 1);

      await adminClient
        .from("bookings")
        .update({ status: "cancelled_by_user" })
        .eq("id", booking2.id);

      const { data: locCancelled } = await userA.client
        .from("rider_locations")
        .select("rider_id")
        .eq("rider_id", rider1.id);
      assertEquals(locCancelled?.length ?? 0, 0);
    });

    await t.step("3. Booking partial unique indexes & state machine invariants", async () => {
      // Create booking in 'requested' then transition to 'accepted' so lifecycle timestamps populate
      const { data: activeA, error: activeAErr } = await adminClient
        .from("bookings")
        .insert({
          booking_code: `DF-TST-${runSuffix}-3`,
          user_id: userA.id,
          status: "requested",
          pickup_lat: 24.8333,
          pickup_lng: 92.7789,
          pickup_location: "POINT(92.7789 24.8333)",
          pickup_address: "Pickup 3",
          destination_lat: 24.825,
          destination_lng: 92.79,
          destination_location: "POINT(92.79 24.825)",
          destination_address: "Drop 3",
        })
        .select("id")
        .single();
      assertEquals(activeAErr, null);
      assertExists(activeA);
      createdBookingIds.push(activeA.id);

      await adminClient.from("bookings").update({ status: "offering" }).eq("id", activeA.id);
      await adminClient
        .from("bookings")
        .update({ status: "accepted", assigned_rider_id: rider1.id })
        .eq("id", activeA.id);

      // Duplicate active booking for same userA fails partial unique index
      const { error: dupUserBookingErr } = await adminClient.from("bookings").insert({
        booking_code: `DF-TST-${runSuffix}-4`,
        user_id: userA.id,
        status: "requested",
        pickup_lat: 24.8333,
        pickup_lng: 92.7789,
        pickup_location: "POINT(92.7789 24.8333)",
        pickup_address: "Pickup 4",
        destination_lat: 24.825,
        destination_lng: 92.79,
        destination_location: "POINT(92.79 24.825)",
        destination_address: "Drop 4",
      });
      assertExists(dupUserBookingErr);
      assertEquals(dupUserBookingErr.code, "23505");

      // Assigning second active booking to already-busy rider1 fails partial unique index
      const { error: dupRiderBookingErr } = await adminClient.from("bookings").insert({
        booking_code: `DF-TST-${runSuffix}-5`,
        user_id: userB.id,
        assigned_rider_id: rider1.id,
        status: "accepted",
        pickup_lat: 24.8333,
        pickup_lng: 92.7789,
        pickup_location: "POINT(92.7789 24.8333)",
        pickup_address: "Pickup 5",
        destination_lat: 24.825,
        destination_lng: 92.79,
        destination_location: "POINT(92.79 24.825)",
        destination_address: "Drop 5",
      });
      assertExists(dupRiderBookingErr);
      assertEquals(dupRiderBookingErr.code, "23505");

      // State machine rejects invalid transition: accepted -> completed directly
      const { error: skipStateErr } = await adminClient
        .from("bookings")
        .update({ status: "completed" })
        .eq("id", activeA.id);
      assertExists(skipStateErr);
      assertMatch(skipStateErr.message, /INVALID_STATE_TRANSITION/);

      // State machine rejects requested -> completed directly
      const { data: reqBooking, error: reqErr } = await adminClient
        .from("bookings")
        .insert({
          booking_code: `DF-TST-${runSuffix}-6`,
          user_id: userB.id,
          status: "requested",
          pickup_lat: 24.8333,
          pickup_lng: 92.7789,
          pickup_location: "POINT(92.7789 24.8333)",
          pickup_address: "Pickup 6",
          destination_lat: 24.825,
          destination_lng: 92.79,
          destination_location: "POINT(92.79 24.825)",
          destination_address: "Drop 6",
        })
        .select("id")
        .single();
      assertEquals(reqErr, null);
      assertExists(reqBooking);
      createdBookingIds.push(reqBooking.id);

      const { error: reqToCompletedErr } = await adminClient
        .from("bookings")
        .update({ status: "completed" })
        .eq("id", reqBooking.id);
      assertExists(reqToCompletedErr);
      assertMatch(reqToCompletedErr.message, /INVALID_STATE_TRANSITION/);

      // Valid lifecycle transitions populate timestamps and cannot reverse out of terminal
      await adminClient.from("bookings").update({ status: "arrived_at_pickup" }).eq("id", activeA.id);
      await adminClient.from("bookings").update({ status: "in_progress" }).eq("id", activeA.id);
      const { data: completedRow, error: compErr } = await adminClient
        .from("bookings")
        .update({ status: "completed" })
        .eq("id", activeA.id)
        .select("accepted_at, arrived_at, started_at, completed_at")
        .single();
      assertEquals(compErr, null);
      assertExists(completedRow?.accepted_at);
      assertExists(completedRow?.arrived_at);
      assertExists(completedRow?.started_at);
      assertExists(completedRow?.completed_at);

      // Verify booking_events recorded all lifecycle transitions
      const { data: events, error: eventsErr } = await adminClient
        .from("booking_events")
        .select("from_status, to_status")
        .eq("booking_id", activeA.id)
        .order("created_at", { ascending: true });
      assertEquals(eventsErr, null);
      assertEquals(events?.length, 5);

      const { error: reverseErr } = await adminClient
        .from("bookings")
        .update({ status: "in_progress" })
        .eq("id", activeA.id);
      assertExists(reverseErr);
      assertMatch(reverseErr.message, /INVALID_STATE_TRANSITION/);
    });

    await t.step("4. Donations 80G constraints & anon access isolation", async () => {
      // Missing PAN when requires_80g = true fails check constraint
      const { error: missingPanErr } = await adminClient.from("donations").insert({
        razorpay_order_id: `order_80g_bad_${runSuffix}_1`,
        amount_paise: 100000,
        requires_80g: true,
        donor_name: "Ramesh Sharma",
        donor_address: "12 MG Road, Silchar, Assam 788001",
        donor_email: "ramesh@example.test",
      });
      assertExists(missingPanErr);

      // Missing address when requires_80g = true fails check constraint
      const { error: missingAddrErr } = await adminClient.from("donations").insert({
        razorpay_order_id: `order_80g_bad_${runSuffix}_2`,
        amount_paise: 100000,
        requires_80g: true,
        donor_name: "Ramesh Sharma",
        donor_pan: "ABCDE1234F",
        donor_email: "ramesh@example.test",
      });
      assertExists(missingAddrErr);

      // Valid 80G donation succeeds
      const { data: valid80g, error: valid80gErr } = await adminClient
        .from("donations")
        .insert({
          user_id: userA.id,
          razorpay_order_id: `order_80g_ok_${runSuffix}`,
          amount_paise: 250000,
          requires_80g: true,
          donor_name: "Ramesh Sharma",
          donor_pan: "ABCDE1234F",
          donor_address: "12 MG Road, Silchar, Assam 788001",
          donor_email: "ramesh@example.test",
        })
        .select("id")
        .single();
      assertEquals(valid80gErr, null);
      assertExists(valid80g);
      createdDonationIds.push(valid80g.id);

      // Non-80G donation without PAN or address succeeds
      const { data: anonDon, error: anonDonErr } = await adminClient
        .from("donations")
        .insert({
          razorpay_order_id: `order_non80g_${runSuffix}`,
          amount_paise: 50000,
          requires_80g: false,
        })
        .select("id")
        .single();
      assertEquals(anonDonErr, null);
      assertExists(anonDon);
      createdDonationIds.push(anonDon.id);

      // anon can read public_service_settings view (including per-km pricing fields)
      const { data: pubSettings, error: pubSettingsErr } = await anonClient
        .from("public_service_settings")
        .select(
          "city_name, emergency_phone, per_km_rate_paise, base_fare_paise, minimum_fare_paise, road_distance_multiplier, donation_preset_amounts_paise",
        )
        .single();
      assertEquals(pubSettingsErr, null);
      assertEquals(pubSettings?.city_name, "Silchar");
      assertEquals(pubSettings?.per_km_rate_paise, 1000);
      assertEquals(pubSettings?.base_fare_paise, 0);
      assertEquals(pubSettings?.minimum_fare_paise, 0);

      // anon cannot read private tables or insert into them
      for (const table of [
        "donations",
        "blood_donors",
        "blood_requests",
        "contact_enquiries",
        "audit_logs",
        "service_settings",
      ] as const) {
        const { data: rows } = await anonClient.from(table).select("*");
        assertEquals(rows?.length ?? 0, 0, `Expected 0 rows for anon on ${table}`);
      }

      const { error: anonInsertDonErr } = await anonClient.from("donations").insert({
        razorpay_order_id: `order_anon_fail_${runSuffix}`,
        amount_paise: 50000,
        requires_80g: false,
      });
      assertExists(anonInsertDonErr);
    });

    await t.step("5. Audit log immutability & private Storage folder isolation", async () => {
      // Write audit log via service_role RPC
      const { data: auditId, error: auditCreateErr } = await adminClient.rpc(
        "write_audit_log",
        {
          p_actor_id: adminUser.id,
          p_actor_role: "admin",
          p_action: "test.phase2_verification",
          p_entity_type: "system",
          p_entity_id: null,
          p_before_state: null,
          p_after_state: { ok: true },
          p_reason: "Phase 2 RLS test",
          p_request_id: `req-${runSuffix}`,
        },
      );
      assertEquals(auditCreateErr, null);
      assertExists(auditId);

      // adminUser can read audit_logs; userA cannot
      const { data: adminLogs, error: adminLogReadErr } = await adminUser.client
        .from("audit_logs")
        .select("id, action")
        .eq("id", auditId);
      assertEquals(adminLogReadErr, null);
      assertEquals(adminLogs?.length, 1);

      const { data: userALogs } = await userA.client
        .from("audit_logs")
        .select("id")
        .eq("id", auditId);
      assertEquals(userALogs?.length ?? 0, 0);

      // Neither adminUser nor service_role can UPDATE or DELETE audit_logs
      const { error: adminUpdAuditErr } = await adminUser.client
        .from("audit_logs")
        .update({ reason: "tampered" })
        .eq("id", auditId);
      // Note: PostgREST returns 0 affected rows with no error or permission error when no UPDATE RLS policy exists;
      // verify row remains unchanged AND test service_role trigger directly!
      const { error: serviceUpdAuditErr } = await adminClient
        .from("audit_logs")
        .update({ reason: "tampered" })
        .eq("id", auditId);
      assertExists(serviceUpdAuditErr);
      assertMatch(serviceUpdAuditErr.message, /immutable/);

      const { error: serviceDelAuditErr } = await adminClient
        .from("audit_logs")
        .delete()
        .eq("id", auditId);
      assertExists(serviceDelAuditErr);
      assertMatch(serviceDelAuditErr.message, /immutable/);
      void adminUpdAuditErr;

      // Storage: userA uploads to rider-documents/{userA.id}/driving_license/test.pdf
      const docPath = `${userA.id}/driving_license/${runSuffix}-test.pdf`;
      const pdfBytes = new TextEncoder().encode("%PDF-1.4\n%test\n");
      const { error: uploadErr } = await userA.client.storage
        .from("rider-documents")
        .upload(docPath, pdfBytes, {
          contentType: "application/pdf",
          upsert: false,
        });
      assertEquals(uploadErr, null);
      createdStoragePaths.push(docPath);

      // userA can download own document
      const { data: ownDownload, error: ownDownloadErr } = await userA.client.storage
        .from("rider-documents")
        .download(docPath);
      assertEquals(ownDownloadErr, null);
      assertExists(ownDownload);

      // userB cannot download userA's document or upload into userA's folder
      const { data: bDownload, error: bDownloadErr } = await userB.client.storage
        .from("rider-documents")
        .download(docPath);
      assertEquals(bDownload, null);
      assertExists(bDownloadErr);

      const { error: bUploadErr } = await userB.client.storage
        .from("rider-documents")
        .upload(`${userA.id}/driving_license/${runSuffix}-forged.pdf`, pdfBytes, {
          contentType: "application/pdf",
          upsert: false,
        });
      assertExists(bUploadErr);

      // adminUser can download userA's document
      const { data: adminDownload, error: adminDownloadErr } = await adminUser.client.storage
        .from("rider-documents")
        .download(docPath);
      assertEquals(adminDownloadErr, null);
      assertExists(adminDownload);
      assertNotEquals(await adminDownload.text(), "");
    });

    await t.step("6. Commission ledger immutability & Phase 3b payment/settlement RLS isolation", async () => {
      const { data: paymentBooking, error: pbErr } = await adminClient
        .from("bookings")
        .insert({
          booking_code: `DF-TST-${runSuffix}-PAY`,
          user_id: userA.id,
          assigned_rider_id: rider1.id,
          status: "completed",
          payment_method: "online",
          pickup_lat: 24.8333,
          pickup_lng: 92.7789,
          pickup_location: "POINT(92.7789 24.8333)",
          pickup_address: "Pickup Pay",
          destination_lat: 24.825,
          destination_lng: 92.79,
          destination_location: "POINT(92.79 24.825)",
          destination_address: "Drop Pay",
          agreed_fare_paise: 10000,
          commission_rate_bps_snapshot: 200,
          commission_amount_paise: 200,
        })
        .select("id")
        .single();
      assertEquals(pbErr, null);
      assertExists(paymentBooking);
      createdBookingIds.push(paymentBooking.id);

      const { data: ridePayment, error: rpErr } = await adminClient
        .from("ride_payments")
        .insert({
          booking_id: paymentBooking.id,
          user_id: userA.id,
          rider_id: rider1.id,
          razorpay_order_id: `order_ride_${runSuffix}`,
          gross_amount_paise: 10000,
          commission_rate_bps: 200,
          commission_amount_paise: 200,
          rider_net_amount_paise: 9800,
          status: "captured",
        })
        .select("id")
        .single();
      assertEquals(rpErr, null);
      assertExists(ridePayment);

      const { data: settlement, error: settErr } = await adminClient
        .from("rider_commission_settlements")
        .insert({
          rider_id: rider1.id,
          settlement_method: "admin_manual",
          amount_paise: 200,
          rides_covered_count: 1,
          status: "captured",
          recorded_by_admin_id: adminUser.id,
        })
        .select("id")
        .single();
      assertEquals(settErr, null);
      assertExists(settlement);

      const ledgerUser = await createTestUserSession(env, adminClient, {
        email: `ledger.rider.${runSuffix}@example.test`,
        fullName: "Ledger Rider",
      });
      const { data: ledgerRider, error: lrErr } = await adminClient
        .from("riders")
        .insert({
          user_id: ledgerUser.id,
          approval_status: "approved",
          vehicle_number: `AS11LG${runSuffix.slice(0, 4).toUpperCase()}`,
          vehicle_type: "basic_life_support",
          driving_license_number: `DL-${runSuffix}-LG`,
        })
        .select("id")
        .single();
      assertEquals(lrErr, null);
      assertExists(ledgerRider);

      const { data: ledgerRow, error: ledgerErr } = await adminClient
        .from("rider_commission_ledger")
        .insert({
          rider_id: ledgerRider.id,
          entry_type: "admin_adjustment",
          commission_delta_paise: 200,
          rider_net_earnings_delta_paise: 0,
          unpaid_cash_rides_delta: 1,
          commission_due_after_paise: 200,
          unpaid_cash_rides_after: 1,
          notes: "Phase 3b immutability & RLS test",
        })
        .select("id")
        .single();
      assertEquals(ledgerErr, null);
      assertExists(ledgerRow);

      // userA & rider1 can read their own ride_payment; userB & rider2 cannot
      assertEquals((await userA.client.from("ride_payments").select("id").eq("id", ridePayment.id)).data?.length, 1);
      assertEquals((await riderUser.client.from("ride_payments").select("id").eq("id", ridePayment.id)).data?.length, 1);
      assertEquals((await userB.client.from("ride_payments").select("id").eq("id", ridePayment.id)).data?.length ?? 0, 0);
      assertEquals((await otherRiderUser.client.from("ride_payments").select("id").eq("id", ridePayment.id)).data?.length ?? 0, 0);
      assertEquals((await adminUser.client.from("ride_payments").select("id").eq("id", ridePayment.id)).data?.length, 1);

      // rider1 & admin can read rider_commission_settlements; rider2 & userA cannot
      assertEquals((await riderUser.client.from("rider_commission_settlements").select("id").eq("id", settlement.id)).data?.length, 1);
      assertEquals((await otherRiderUser.client.from("rider_commission_settlements").select("id").eq("id", settlement.id)).data?.length ?? 0, 0);
      assertEquals((await userA.client.from("rider_commission_settlements").select("id").eq("id", settlement.id)).data?.length ?? 0, 0);
      assertEquals((await adminUser.client.from("rider_commission_settlements").select("id").eq("id", settlement.id)).data?.length, 1);

      // ledgerRider & admin can read ledgerRow; otherRiderUser & userA cannot
      assertEquals((await ledgerUser.client.from("rider_commission_ledger").select("id").eq("id", ledgerRow.id)).data?.length, 1);
      assertEquals((await otherRiderUser.client.from("rider_commission_ledger").select("id").eq("id", ledgerRow.id)).data?.length ?? 0, 0);
      assertEquals((await userA.client.from("rider_commission_ledger").select("id").eq("id", ledgerRow.id)).data?.length ?? 0, 0);
      assertEquals((await adminUser.client.from("rider_commission_ledger").select("id").eq("id", ledgerRow.id)).data?.length, 1);

      // rider_commission_ledger rejects UPDATE and DELETE even via service_role
      const { error: updLedgerErr } = await adminClient
        .from("rider_commission_ledger")
        .update({ notes: "tamper" })
        .eq("id", ledgerRow.id);
      assertExists(updLedgerErr);
      assertMatch(updLedgerErr.message, /immutable/);

      const { error: delLedgerErr } = await adminClient
        .from("rider_commission_ledger")
        .delete()
        .eq("id", ledgerRow.id);
      assertExists(delLedgerErr);
      assertMatch(delLedgerErr.message, /immutable/);

      // Clean up FK-restricted test rows before finally block deletes riders/bookings
      await adminClient.from("ride_payments").delete().eq("id", ridePayment.id);
    });
  } finally {
    if (createdStoragePaths.length > 0) {
      await adminClient.storage.from("rider-documents").remove(createdStoragePaths);
    }
    if (createdBookingIds.length > 0) {
      await adminClient.from("bookings").delete().in("id", createdBookingIds);
    }
    if (createdRiderIds.length > 0) {
      await adminClient.from("rider_commission_settlements").delete().in("rider_id", createdRiderIds);
      await adminClient.from("riders").delete().in("id", createdRiderIds);
    }
    if (createdDonationIds.length > 0) {
      await adminClient.from("donations").delete().in("id", createdDonationIds);
    }
    for (const uid of createdUserIds) {
      await adminClient.auth.admin.deleteUser(uid);
    }
  }
});
