import {
  assertEquals,
  assertExists,
  assertNotEquals,
  assertStringIncludes,
} from "jsr:@std/assert@1";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

interface TestEnv {
  appEnv: string;
  apiUrl: string;
  functionsUrl: string;
  anonKey: string;
  serviceRoleKey: string;
  isLocalMock: boolean;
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
  const appEnv = (Deno.env.get("APP_ENV")?.trim() || "local").toLowerCase();
  const fcmMock = appEnv === "local" &&
    (Deno.env.get("FCM_MOCK_MODE")?.trim() || "false").toLowerCase() === "true";
  const smsMock = appEnv === "local" &&
    (Deno.env.get("SMS_MOCK_MODE")?.trim() || "false").toLowerCase() === "true";

  if (!apiUrl || !anonKey || !serviceRoleKey) {
    throw new Error(
      "Missing SUPABASE_URL, SUPABASE_ANON_KEY, or SUPABASE_SERVICE_ROLE_KEY in test environment.",
    );
  }

  return {
    appEnv,
    apiUrl,
    functionsUrl,
    anonKey,
    serviceRoleKey,
    isLocalMock: fcmMock && smsMock,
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
    bloodAlertOptIn?: boolean;
    accountStatus?: "active" | "suspended";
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
  if (opts.bloodAlertOptIn !== undefined) {
    profilePatch.blood_alert_opt_in = opts.bloodAlertOptIn;
  }
  if (opts.accountStatus) profilePatch.account_status = opts.accountStatus;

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

function isoDateDaysAgo(days: number): string {
  return new Date(Date.now() - days * 86_400_000).toISOString().slice(0, 10);
}

function isoDateDaysFromNow(days: number): string {
  return new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);
}

function randomIndianPhone(prefix = "95"): string {
  const suffix = Math.floor(10000000 + Math.random() * 89999999);
  return `+91${prefix}${suffix}`;
}

Deno.test("Phase 9 E2E: Blood Donation, Public Enquiries, Emergency SMS + Push Broadcasts & Non-Blocking Notifications", async (t) => {
  const env = resolveTestEnv();
  const adminClient = createClient(env.apiUrl, env.serviceRoleKey, CLIENT_OPTIONS);
  const anonClient = createClient(env.apiUrl, env.anonKey, CLIENT_OPTIONS);
  const runSuffix = crypto.randomUUID().slice(0, 8);
  const turnstileTestToken = "XXXX.DUMMY.TOKEN.XXXX";

  const createdUserIds: string[] = [];
  const createdDonorIds: string[] = [];
  const createdBloodRequestIds: string[] = [];
  const createdEnquiryIds: string[] = [];
  const createdBookingIds: string[] = [];
  const createdRiderIds: string[] = [];
  const createdRiderAppIds: string[] = [];
  let originalAutoBroadcast = true;

  try {
    const { data: settingsInitial } = await adminClient
      .from("service_settings")
      .select("auto_broadcast_blood_requests")
      .eq("id", 1)
      .single();
    originalAutoBroadcast = settingsInitial?.auto_broadcast_blood_requests ?? true;
    await adminClient
      .from("service_settings")
      .update({ auto_broadcast_blood_requests: true })
      .eq("id", 1);

    await adminClient
      .from("rate_limits")
      .delete()
      .or(
        "bucket_key.like.public-blood-donor-register:%,bucket_key.like.public-blood-request:%,bucket_key.like.public-contact-enquiry:%",
      );

    await t.step("1. public-blood-donor-register: validation, 201 create, same-phone upsert & public-contact-enquiry", async () => {
      const donorPhone = randomIndianPhone("94");

      // Age < 18 -> 400 VALIDATION_ERROR
      const youngRes = await fetch(
        `${env.functionsUrl}/public-blood-donor-register`,
        {
          method: "POST",
          headers: {
            Apikey: env.anonKey,
            "Content-Type": "application/json",
            "X-Turnstile-Token": turnstileTestToken,
          },
          body: JSON.stringify({
            full_name: "Underage Donor",
            phone: donorPhone,
            blood_group: "O+",
            age: 17,
            city_area: "Silchar",
          }),
        },
      );
      const youngBody = await youngRes.json();
      assertEquals(youngRes.status, 400);
      assertEquals(youngBody.error.code, "VALIDATION_ERROR");

      // Age > 65 -> 400 VALIDATION_ERROR
      const seniorRes = await fetch(
        `${env.functionsUrl}/public-blood-donor-register`,
        {
          method: "POST",
          headers: {
            Apikey: env.anonKey,
            "Content-Type": "application/json",
            "X-Turnstile-Token": turnstileTestToken,
          },
          body: JSON.stringify({
            full_name: "Senior Donor",
            phone: donorPhone,
            blood_group: "O+",
            age: 66,
            city_area: "Silchar",
          }),
        },
      );
      await seniorRes.body?.cancel();
      assertEquals(seniorRes.status, 400);

      // Future last_donated_on -> 400 VALIDATION_ERROR
      const futureRes = await fetch(
        `${env.functionsUrl}/public-blood-donor-register`,
        {
          method: "POST",
          headers: {
            Apikey: env.anonKey,
            "Content-Type": "application/json",
            "X-Turnstile-Token": turnstileTestToken,
          },
          body: JSON.stringify({
            full_name: "Future Donor",
            phone: donorPhone,
            blood_group: "O+",
            age: 26,
            city_area: "Silchar",
            last_donated_on: isoDateDaysFromNow(5),
          }),
        },
      );
      await futureRes.body?.cancel();
      assertEquals(futureRes.status, 400);

      // Valid public registration -> 201
      const createRes = await fetch(
        `${env.functionsUrl}/public-blood-donor-register`,
        {
          method: "POST",
          headers: {
            Apikey: env.anonKey,
            "Content-Type": "application/json",
            "X-Turnstile-Token": turnstileTestToken,
          },
          body: JSON.stringify({
            full_name: "Public Donor One",
            phone: donorPhone.slice(3), // 10-digit Indian format normalized to +91
            email: "donor.one@example.test",
            blood_group: "AB+",
            age: 29,
            city_area: "Tarapur, Silchar",
            last_donated_on: isoDateDaysAgo(120),
            is_available: true,
          }),
        },
      );
      const createBody = await createRes.json();
      assertEquals(createRes.status, 201, JSON.stringify(createBody));
      assertEquals(createBody.ok, true);
      assertEquals(createBody.data.created, true);
      assertEquals(createBody.data.blood_group, "AB+");
      const donorId = createBody.data.donor_id as string;
      createdDonorIds.push(donorId);

      // Repeat registration with same phone -> 200 update without duplicate row
      const repeatRes = await fetch(
        `${env.functionsUrl}/public-blood-donor-register`,
        {
          method: "POST",
          headers: {
            Apikey: env.anonKey,
            "Content-Type": "application/json",
            "X-Turnstile-Token": turnstileTestToken,
          },
          body: JSON.stringify({
            full_name: "Public Donor Updated",
            phone: donorPhone,
            blood_group: "AB+",
            age: 30,
            city_area: "Rangirkhari, Silchar",
            is_available: false,
          }),
        },
      );
      const repeatBody = await repeatRes.json();
      assertEquals(repeatRes.status, 200, JSON.stringify(repeatBody));
      assertEquals(repeatBody.data.donor_id, donorId);
      assertEquals(repeatBody.data.created, false);
      assertEquals(repeatBody.data.is_available, false);

      const { count: donorCount } = await adminClient
        .from("blood_donors")
        .select("id", { count: "exact", head: true })
        .eq("phone", donorPhone);
      assertEquals(donorCount, 1);

      // public-contact-enquiry: neither phone nor email -> 400 VALIDATION_ERROR
      const badEnquiryRes = await fetch(
        `${env.functionsUrl}/public-contact-enquiry`,
        {
          method: "POST",
          headers: {
            Apikey: env.anonKey,
            "Content-Type": "application/json",
            "X-Turnstile-Token": turnstileTestToken,
          },
          body: JSON.stringify({
            full_name: "Citizen",
            subject: "General Question",
            message: "Where is your ambulance dispatch office located?",
          }),
        },
      );
      const badEnquiryBody = await badEnquiryRes.json();
      assertEquals(badEnquiryRes.status, 400);
      assertEquals(badEnquiryBody.error.code, "VALIDATION_ERROR");

      // Valid public contact enquiry -> 201
      const okEnquiryRes = await fetch(
        `${env.functionsUrl}/public-contact-enquiry`,
        {
          method: "POST",
          headers: {
            Apikey: env.anonKey,
            "Content-Type": "application/json",
            "X-Turnstile-Token": turnstileTestToken,
          },
          body: JSON.stringify({
            full_name: "Citizen Helper",
            email: `citizen.${runSuffix}@example.test`,
            subject: "Blood Camp Volunteering",
            message: "We would like to organize a voluntary blood camp next month.",
          }),
        },
      );
      const okEnquiryBody = await okEnquiryRes.json();
      assertEquals(okEnquiryRes.status, 201, JSON.stringify(okEnquiryBody));
      assertEquals(okEnquiryBody.data.status, "open");
      createdEnquiryIds.push(okEnquiryBody.data.enquiry_id as string);
    });

    // Create 8 actors for emergency blood targeting & admin tests
    const matchingDonorUser = await createUserSession(env, adminClient, {
      email: `p9.match.${runSuffix}@example.test`,
      fullName: "Matching O+ Donor",
      phone: randomIndianPhone("91"),
      bloodAlertOptIn: true,
    });
    createdUserIds.push(matchingDonorUser.id);

    const generalAppUser = await createUserSession(env, adminClient, {
      email: `p9.general.${runSuffix}@example.test`,
      fullName: "Opted-in App User",
      phone: randomIndianPhone("92"),
      bloodAlertOptIn: true,
    });
    createdUserIds.push(generalAppUser.id);

    const wrongGroupUser = await createUserSession(env, adminClient, {
      email: `p9.wrongbg.${runSuffix}@example.test`,
      fullName: "Wrong Blood Group A+",
      phone: randomIndianPhone("93"),
      bloodAlertOptIn: true,
    });
    createdUserIds.push(wrongGroupUser.id);

    const cooldownUser = await createUserSession(env, adminClient, {
      email: `p9.cooldown.${runSuffix}@example.test`,
      fullName: "Cooldown O+ Donor",
      phone: randomIndianPhone("94"),
      bloodAlertOptIn: true,
    });
    createdUserIds.push(cooldownUser.id);

    const unavailableUser = await createUserSession(env, adminClient, {
      email: `p9.unavail.${runSuffix}@example.test`,
      fullName: "Unavailable O+ Donor",
      phone: randomIndianPhone("95"),
      bloodAlertOptIn: true,
    });
    createdUserIds.push(unavailableUser.id);

    const optedOutUser = await createUserSession(env, adminClient, {
      email: `p9.optout.${runSuffix}@example.test`,
      fullName: "Opted Out O+ Donor",
      phone: randomIndianPhone("96"),
      bloodAlertOptIn: false,
    });
    createdUserIds.push(optedOutUser.id);

    const suspendedUser = await createUserSession(env, adminClient, {
      email: `p9.susp.${runSuffix}@example.test`,
      fullName: "Suspended O+ Donor",
      phone: randomIndianPhone("97"),
      bloodAlertOptIn: true,
      accountStatus: "suspended",
    });
    createdUserIds.push(suspendedUser.id);

    const requesterUser = await createUserSession(env, adminClient, {
      email: `p9.req.${runSuffix}@example.test`,
      fullName: "Requester O+ User",
      phone: randomIndianPhone("98"),
      bloodAlertOptIn: true,
    });
    createdUserIds.push(requesterUser.id);

    const adminUser = await createUserSession(env, adminClient, {
      email: `p9.admin.${runSuffix}@example.test`,
      fullName: "Phase 9 Admin",
      role: "admin",
      bloodAlertOptIn: false,
    });
    createdUserIds.push(adminUser.id);

    // Seed donor profiles & device tokens
    const { data: seededDonors, error: donorSeedErr } = await adminClient
      .from("blood_donors")
      .insert([
        {
          user_id: matchingDonorUser.id,
          full_name: "Matching O+ Donor",
          phone: randomIndianPhone("81"),
          blood_group: "O+",
          age: 27,
          city_area: `SilcharCentral-${runSuffix}`,
          last_donated_on: isoDateDaysAgo(120),
          is_available: true,
          is_verified: true,
        },
        {
          user_id: wrongGroupUser.id,
          full_name: "Wrong Blood Group A+",
          phone: randomIndianPhone("82"),
          blood_group: "A+",
          age: 28,
          city_area: `SilcharCentral-${runSuffix}`,
          last_donated_on: isoDateDaysAgo(150),
          is_available: true,
          is_verified: false,
        },
        {
          user_id: cooldownUser.id,
          full_name: "Cooldown O+ Donor",
          phone: randomIndianPhone("83"),
          blood_group: "O+",
          age: 30,
          city_area: `SilcharCentral-${runSuffix}`,
          last_donated_on: isoDateDaysAgo(30),
          is_available: true,
          is_verified: false,
        },
        {
          user_id: unavailableUser.id,
          full_name: "Unavailable O+ Donor",
          phone: randomIndianPhone("84"),
          blood_group: "O+",
          age: 31,
          city_area: `SilcharCentral-${runSuffix}`,
          last_donated_on: null,
          is_available: false,
          is_verified: false,
        },
        {
          user_id: optedOutUser.id,
          full_name: "Opted Out O+ Donor",
          phone: randomIndianPhone("85"),
          blood_group: "O+",
          age: 25,
          city_area: `SilcharCentral-${runSuffix}`,
          last_donated_on: null,
          is_available: true,
          is_verified: false,
        },
        {
          user_id: suspendedUser.id,
          full_name: "Suspended O+ Donor",
          phone: randomIndianPhone("86"),
          blood_group: "O+",
          age: 34,
          city_area: `SilcharCentral-${runSuffix}`,
          last_donated_on: null,
          is_available: true,
          is_verified: false,
        },
        {
          user_id: requesterUser.id,
          full_name: "Requester O+ User",
          phone: randomIndianPhone("87"),
          blood_group: "O+",
          age: 29,
          city_area: `SilcharCentral-${runSuffix}`,
          last_donated_on: null,
          is_available: true,
          is_verified: false,
        },
      ])
      .select("id, user_id");

    if (donorSeedErr || !seededDonors) {
      throw new Error(`Failed to seed blood donors: ${donorSeedErr?.message}`);
    }
    for (const d of seededDonors) {
      createdDonorIds.push(d.id as string);
    }
    const matchingDonorId = seededDonors.find(
      (d) => d.user_id === matchingDonorUser.id,
    )?.id as string;
    const wrongGroupDonorId = seededDonors.find(
      (d) => d.user_id === wrongGroupUser.id,
    )?.id as string;

    // Register device tokens for users
    const { error: dtSeedErr } = await adminClient.from("device_tokens").insert([
      {
        user_id: matchingDonorUser.id,
        fcm_token: `p9_valid_match_${runSuffix}`,
        platform: "android",
        is_active: true,
      },
      {
        user_id: generalAppUser.id,
        fcm_token: `p9_valid_general_${runSuffix}`,
        platform: "ios",
        is_active: true,
      },
      {
        user_id: wrongGroupUser.id,
        fcm_token: `p9_valid_wrongbg_${runSuffix}`,
        platform: "android",
        is_active: true,
      },
      {
        user_id: cooldownUser.id,
        fcm_token: `p9_valid_cooldown_${runSuffix}`,
        platform: "android",
        is_active: true,
      },
      {
        user_id: optedOutUser.id,
        fcm_token: `p9_valid_optout_${runSuffix}`,
        platform: "android",
        is_active: true,
      },
      {
        user_id: requesterUser.id,
        fcm_token: `p9_valid_req_${runSuffix}`,
        platform: "android",
        is_active: true,
      },
    ]);
    if (dtSeedErr) {
      throw new Error(`Failed to seed device tokens: ${dtSeedErr.message}`);
    }

    await t.step("2. Emergency blood requests (critical & normal <=24h) target exact recipients & record delivery", async () => {
      // Critical request submitted by authenticated requesterUser
      const criticalRes = await fetch(
        `${env.functionsUrl}/public-blood-request`,
        {
          method: "POST",
          headers: {
            Apikey: env.anonKey,
            Authorization: `Bearer ${requesterUser.accessToken}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            requester_name: "Requester O+",
            requester_phone: randomIndianPhone("71"),
            patient_name: "Critical Patient",
            blood_group: "O+",
            units_required: 2,
            urgency: "critical",
            hospital_name: "Silchar Medical College",
            hospital_address: "Ghungoor, Silchar, Assam",
          }),
        },
      );
      const criticalBody = await criticalRes.json();
      assertEquals(criticalRes.status, 201, JSON.stringify(criticalBody));
      assertEquals(criticalBody.data.emergency_broadcast.broadcasted, true);
      const criticalReqId = criticalBody.data.blood_request_id as string;
      createdBloodRequestIds.push(criticalReqId);

      // Verify resolve_blood_request_alert_recipients RPC cannot be called by anon/user
      const { error: anonResolveErr } = await anonClient.rpc(
        "resolve_blood_request_alert_recipients",
        { p_request_id: criticalReqId },
      );
      assertExists(anonResolveErr);

      const { data: resolvedList, error: resolveErr } = await adminClient.rpc(
        "resolve_blood_request_alert_recipients",
        { p_request_id: criticalReqId, p_include_general_app_users: true },
      );
      assertEquals(resolveErr, null);
      const resolvedIds = (resolvedList as Array<{ user_id: string; is_matching_donor: boolean }>).map(
        (r) => r.user_id,
      );
      assertEquals(resolvedIds.includes(matchingDonorUser.id), true);
      assertEquals(resolvedIds.includes(generalAppUser.id), true);
      assertEquals(resolvedIds.includes(wrongGroupUser.id), false);
      assertEquals(resolvedIds.includes(cooldownUser.id), false);
      assertEquals(resolvedIds.includes(unavailableUser.id), false);
      assertEquals(resolvedIds.includes(optedOutUser.id), false);
      assertEquals(resolvedIds.includes(suspendedUser.id), false);
      assertEquals(resolvedIds.includes(requesterUser.id), false);

      // Check persisted notifications for criticalReqId
      const { data: notifRows } = await adminClient
        .from("notifications")
        .select("user_id, fcm_status, sms_status, data")
        .eq("type", "blood_request_emergency")
        .contains("data", { blood_request_id: criticalReqId });

      const notifiedUserIds = new Set((notifRows ?? []).map((n) => n.user_id));
      assertEquals(notifiedUserIds.has(matchingDonorUser.id), true);
      assertEquals(notifiedUserIds.has(generalAppUser.id), true);
      assertEquals(notifiedUserIds.has(wrongGroupUser.id), false);
      assertEquals(notifiedUserIds.has(cooldownUser.id), false);
      assertEquals(notifiedUserIds.has(unavailableUser.id), false);
      assertEquals(notifiedUserIds.has(optedOutUser.id), false);
      assertEquals(notifiedUserIds.has(suspendedUser.id), false);
      assertEquals(notifiedUserIds.has(requesterUser.id), false);

      const matchNotif = (notifRows ?? []).find(
        (n) => n.user_id === matchingDonorUser.id,
      );
      assertExists(matchNotif);
      if (env.isLocalMock) {
        assertEquals(matchNotif.fcm_status, "sent");
        assertEquals(matchNotif.sms_status, "sent");
      } else {
        assertEquals(
          ["sent", "failed"].includes(matchNotif.fcm_status),
          true,
        );
        assertEquals(
          ["sent", "failed"].includes(matchNotif.sms_status),
          true,
        );
      }

      const { data: stampedReq } = await adminClient
        .from("blood_requests")
        .select("broadcast_sent_at, notified_users_count")
        .eq("id", criticalReqId)
        .single();
      assertExists(stampedReq?.broadcast_sent_at);
      assertEquals((stampedReq?.notified_users_count ?? 0) >= 2, true);

      const args = { p_request_id: criticalReqId };
      const read = "get_blood_request_responses";
      const accept = "respond_to_blood_request";
      assertExists((await wrongGroupUser.client.rpc(accept, args)).error);
      assertExists((await requesterUser.client.rpc(accept, args)).error);
      const donor = matchingDonorUser.client;
      const result = await donor.rpc(accept, args);
      assertEquals(result.error, null);
      assertEquals((await donor.rpc(accept, args)).data.id, result.data.id);
      assertExists((await generalAppUser.client.rpc(read, args)).error);
      const listed = await requesterUser.client.rpc(read, args);
      assertEquals(listed.error, null);
      assertEquals(listed.data.length, 1);
      assertEquals(Object.keys(listed.data[0]).sort(), ["donor_name", "responded_at", "response_id"]);
      const { count } = await adminClient.from("notifications")
        .select("id", { count: "exact", head: true }).eq("user_id", requesterUser.id)
        .eq("type", "blood_donor_response").contains("data", { blood_request_id: criticalReqId });
      assertEquals(count, 1);
      assertEquals((await donor.rpc("withdraw_blood_donor_response", args)).error, null);
      assertEquals((await requesterUser.client.rpc(read, args)).data, []);

      // Normal urgency with needed_by within 12 hours -> also auto-broadcasts
      const within12hIso = new Date(Date.now() + 12 * 3600 * 1000).toISOString();
      const soonRes = await fetch(`${env.functionsUrl}/public-blood-request`, {
        method: "POST",
        headers: {
          Apikey: env.anonKey,
          "Content-Type": "application/json",
          "X-Turnstile-Token": turnstileTestToken,
        },
        body: JSON.stringify({
          requester_name: "Soon Requester",
          requester_phone: randomIndianPhone("72"),
          patient_name: "Soon Patient",
          blood_group: "O+",
          units_required: 1,
          urgency: "normal",
          hospital_name: "Valley Hospital",
          hospital_address: "Meherpur, Silchar, Assam",
          needed_by: within12hIso,
        }),
      });
      const soonBody = await soonRes.json();
      assertEquals(soonRes.status, 201, JSON.stringify(soonBody));
      assertEquals(soonBody.data.emergency_broadcast.broadcasted, true);
      createdBloodRequestIds.push(soonBody.data.blood_request_id as string);
    });

    await t.step("3. Non-emergency & auto_broadcast_blood_requests=false + admin-broadcast-blood-request RBAC, duplicate 409 & force_rebroadcast", async () => {
      const laterIso = new Date(Date.now() + 72 * 3600 * 1000).toISOString();

      // ADR-014: an active signed-in caller may submit without Turnstile;
      // anonymous callers need the Turnstile token and suspended ones are refused.
      const plannedPayload = (phonePrefix: string) =>
        JSON.stringify({
          requester_name: "App Requester",
          requester_phone: randomIndianPhone(phonePrefix),
          patient_name: "App Planned Patient",
          blood_group: "O+",
          units_required: 1,
          urgency: "normal",
          hospital_name: "SMCH",
          hospital_address: "Ghungoor, Silchar, Assam",
          needed_by: laterIso,
        });

      const signedInNoTokenRes = await fetch(
        `${env.functionsUrl}/public-blood-request`,
        {
          method: "POST",
          headers: {
            Apikey: env.anonKey,
            Authorization: `Bearer ${requesterUser.accessToken}`,
            "Content-Type": "application/json",
          },
          body: plannedPayload("62"),
        },
      );
      const signedInNoTokenBody = await signedInNoTokenRes.json();
      assertEquals(
        signedInNoTokenRes.status,
        201,
        JSON.stringify(signedInNoTokenBody),
      );
      assertEquals(
        signedInNoTokenBody.data.emergency_broadcast.broadcasted,
        false,
      );
      const signedInReqId = signedInNoTokenBody.data.blood_request_id as string;
      createdBloodRequestIds.push(signedInReqId);
      const { data: signedInRow } = await adminClient
        .from("blood_requests")
        .select("user_id")
        .eq("id", signedInReqId)
        .single();
      assertEquals(signedInRow?.user_id, requesterUser.id);

      const anonNoTokenRes = await fetch(
        `${env.functionsUrl}/public-blood-request`,
        {
          method: "POST",
          headers: { Apikey: env.anonKey, "Content-Type": "application/json" },
          body: plannedPayload("63"),
        },
      );
      const anonNoTokenBody = await anonNoTokenRes.json();
      assertEquals(anonNoTokenRes.status, 403);
      assertEquals(anonNoTokenBody.error.code, "TURNSTILE_FAILED");

      const suspendedNoTokenRes = await fetch(
        `${env.functionsUrl}/public-blood-request`,
        {
          method: "POST",
          headers: {
            Apikey: env.anonKey,
            Authorization: `Bearer ${suspendedUser.accessToken}`,
            "Content-Type": "application/json",
          },
          body: plannedPayload("64"),
        },
      );
      const suspendedNoTokenBody = await suspendedNoTokenRes.json();
      assertEquals(suspendedNoTokenRes.status, 403);
      assertEquals(suspendedNoTokenBody.error.code, "FORBIDDEN");
      const nonEmergRes = await fetch(
        `${env.functionsUrl}/public-blood-request`,
        {
          method: "POST",
          headers: {
            Apikey: env.anonKey,
            "Content-Type": "application/json",
            "X-Turnstile-Token": turnstileTestToken,
          },
          body: JSON.stringify({
            requester_name: "Planned Requester",
            requester_phone: randomIndianPhone("73"),
            patient_name: "Planned Surgery Patient",
            blood_group: "O+",
            units_required: 1,
            urgency: "normal",
            hospital_name: "SMCH",
            hospital_address: "Ghungoor, Silchar, Assam",
            needed_by: laterIso,
          }),
        },
      );
      const nonEmergBody = await nonEmergRes.json();
      assertEquals(nonEmergRes.status, 201, JSON.stringify(nonEmergBody));
      assertEquals(nonEmergBody.data.emergency_broadcast.broadcasted, false);
      const plannedReqId = nonEmergBody.data.blood_request_id as string;
      createdBloodRequestIds.push(plannedReqId);

      // Toggle auto_broadcast_blood_requests = false and verify critical request waits for admin
      await adminClient
        .from("service_settings")
        .update({ auto_broadcast_blood_requests: false })
        .eq("id", 1);

      const moderatedRes = await fetch(
        `${env.functionsUrl}/public-blood-request`,
        {
          method: "POST",
          headers: {
            Apikey: env.anonKey,
            "Content-Type": "application/json",
            "X-Turnstile-Token": turnstileTestToken,
          },
          body: JSON.stringify({
            requester_name: "Moderated Requester",
            requester_phone: randomIndianPhone("74"),
            patient_name: "Moderated Patient",
            blood_group: "O+",
            units_required: 1,
            urgency: "critical",
            hospital_name: "SMCH",
            hospital_address: "Ghungoor, Silchar, Assam",
          }),
        },
      );
      const moderatedBody = await moderatedRes.json();
      assertEquals(moderatedRes.status, 201, JSON.stringify(moderatedBody));
      assertEquals(moderatedBody.data.emergency_broadcast.broadcasted, false);
      assertEquals(
        moderatedBody.data.emergency_broadcast.reason,
        "auto_broadcast_disabled",
      );
      createdBloodRequestIds.push(moderatedBody.data.blood_request_id as string);

      // Restore auto_broadcast_blood_requests = true
      await adminClient
        .from("service_settings")
        .update({ auto_broadcast_blood_requests: true })
        .eq("id", 1);

      // Non-admin calling admin-broadcast-blood-request -> 403 FORBIDDEN
      const nonAdminBroadcastRes = await fetch(
        `${env.functionsUrl}/admin-broadcast-blood-request`,
        {
          method: "POST",
          headers: {
            Apikey: env.anonKey,
            Authorization: `Bearer ${matchingDonorUser.accessToken}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ request_id: plannedReqId }),
        },
      );
      const nonAdminBroadcastBody = await nonAdminBroadcastRes.json();
      assertEquals(nonAdminBroadcastRes.status, 403);
      assertEquals(nonAdminBroadcastBody.error.code, "FORBIDDEN");

      // Admin triggers first broadcast -> 200 + audit log
      const adminBroadcast1 = await fetch(
        `${env.functionsUrl}/admin-broadcast-blood-request`,
        {
          method: "POST",
          headers: {
            Apikey: env.anonKey,
            Authorization: `Bearer ${adminUser.accessToken}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ request_id: plannedReqId }),
        },
      );
      const adminBody1 = await adminBroadcast1.json();
      assertEquals(adminBroadcast1.status, 200, JSON.stringify(adminBody1));
      assertEquals(adminBody1.data.broadcasted, true);

      // Second call without force_rebroadcast -> 409 CONFLICT
      const adminBroadcastDup = await fetch(
        `${env.functionsUrl}/admin-broadcast-blood-request`,
        {
          method: "POST",
          headers: {
            Apikey: env.anonKey,
            Authorization: `Bearer ${adminUser.accessToken}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ request_id: plannedReqId }),
        },
      );
      const adminBodyDup = await adminBroadcastDup.json();
      assertEquals(adminBroadcastDup.status, 409);
      assertEquals(adminBodyDup.error.code, "CONFLICT");

      // force_rebroadcast without reason -> 400 VALIDATION_ERROR
      const adminRebroadcastBad = await fetch(
        `${env.functionsUrl}/admin-broadcast-blood-request`,
        {
          method: "POST",
          headers: {
            Apikey: env.anonKey,
            Authorization: `Bearer ${adminUser.accessToken}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            request_id: plannedReqId,
            force_rebroadcast: true,
          }),
        },
      );
      await adminRebroadcastBad.body?.cancel();
      assertEquals(adminRebroadcastBad.status, 400);

      // force_rebroadcast with valid reason -> 200
      const adminRebroadcastOk = await fetch(
        `${env.functionsUrl}/admin-broadcast-blood-request`,
        {
          method: "POST",
          headers: {
            Apikey: env.anonKey,
            Authorization: `Bearer ${adminUser.accessToken}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            request_id: plannedReqId,
            force_rebroadcast: true,
            reason: "Hospital urgently escalated requirement",
          }),
        },
      );
      const adminRebroadcastBody = await adminRebroadcastOk.json();
      assertEquals(adminRebroadcastOk.status, 200, JSON.stringify(adminRebroadcastBody));
      assertEquals(adminRebroadcastBody.data.broadcasted, true);

      const { count: broadcastAuditCount } = await adminClient
        .from("audit_logs")
        .select("id", { count: "exact", head: true })
        .eq("action", "blood_request.broadcast_triggered")
        .eq("entity_id", plannedReqId);
      assertEquals(broadcastAuditCount, 2);
    });

    await t.step("4. Device token lifecycle, mark_notifications_read, dispatch-notification RBAC & failure resilience", async () => {
      const sharedToken = `shared_device_tok_${runSuffix}_123456`;

      // userA registers token
      const { data: regA, error: regAErr } = await matchingDonorUser.client.rpc(
        "register_device_token",
        {
          p_fcm_token: sharedToken,
          p_platform: "android",
          p_device_id: "device-a",
        },
      );
      assertEquals(regAErr, null);
      assertEquals(regA.user_id, matchingDonorUser.id);
      assertEquals(regA.is_active, true);

      // userB logs in on same device and registers same token -> clean reassignment
      const { data: regB, error: regBErr } = await generalAppUser.client.rpc(
        "register_device_token",
        {
          p_fcm_token: sharedToken,
          p_platform: "android",
          p_device_id: "device-a",
        },
      );
      assertEquals(regBErr, null);
      assertEquals(regB.user_id, generalAppUser.id);
      assertEquals(regB.is_active, true);

      // userB deactivates token
      const { data: deactB, error: deactBErr } = await generalAppUser.client.rpc(
        "deactivate_device_token",
        { p_fcm_token: sharedToken },
      );
      assertEquals(deactBErr, null);
      assertEquals(deactB.deactivated, true);

      // Repeat deactivation is idempotent
      const { data: deactAgain } = await generalAppUser.client.rpc(
        "deactivate_device_token",
        { p_fcm_token: sharedToken },
      );
      assertEquals(deactAgain.deactivated, false);

      // dispatch-notification denies anon (401/403) and regular users (403)
      const anonNoAuthRes = await fetch(
        `${env.functionsUrl}/dispatch-notification`,
        {
          method: "POST",
          headers: {
            Apikey: env.anonKey,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            user_id: matchingDonorUser.id,
            type: "test",
            title: "Blocked",
            body: "Should fail",
          }),
        },
      );
      await anonNoAuthRes.body?.cancel();
      assertEquals(anonNoAuthRes.status, 401);

      const anonBearerRes = await fetch(
        `${env.functionsUrl}/dispatch-notification`,
        {
          method: "POST",
          headers: {
            Apikey: env.anonKey,
            Authorization: `Bearer ${env.anonKey}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            user_id: matchingDonorUser.id,
            type: "test",
            title: "Blocked",
            body: "Should fail",
          }),
        },
      );
      const anonBearerBody = await anonBearerRes.json();
      assertEquals(anonBearerRes.status, 403);
      assertEquals(anonBearerBody.error.code, "FORBIDDEN");

      const regularUserRes = await fetch(
        `${env.functionsUrl}/dispatch-notification`,
        {
          method: "POST",
          headers: {
            Apikey: env.anonKey,
            Authorization: `Bearer ${matchingDonorUser.accessToken}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            user_id: matchingDonorUser.id,
            type: "test",
            title: "Blocked",
            body: "Should fail",
          }),
        },
      );
      const regularUserBody = await regularUserRes.json();
      assertEquals(regularUserRes.status, 403);
      assertEquals(regularUserBody.error.code, "FORBIDDEN");

      // Register invalid_mock_ and fail_mock_ tokens + failing phone ending 0000 on generalAppUser
      const invalidMockToken = `invalid_mock_${runSuffix}_12345`;
      const failMockToken = `fail_mock_${runSuffix}_12345`;
      await adminClient.from("device_tokens").insert([
        {
          user_id: generalAppUser.id,
          fcm_token: invalidMockToken,
          platform: "android",
          is_active: true,
        },
        {
          user_id: generalAppUser.id,
          fcm_token: failMockToken,
          platform: "android",
          is_active: true,
        },
      ]);
      await adminClient
        .from("profiles")
        .update({ phone: "+919876540000" })
        .eq("id", generalAppUser.id);

      // service_role Bearer succeeds (200) even when FCM/SMS fail or deactivate tokens
      const serviceRes = await fetch(
        `${env.functionsUrl}/dispatch-notification`,
        {
          method: "POST",
          headers: {
            Apikey: env.anonKey,
            Authorization: `Bearer ${env.serviceRoleKey}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            user_id: generalAppUser.id,
            type: "system_alert",
            title: "Resilience Check",
            body: "Testing non-blocking delivery and token deactivation",
            send_sms: true,
          }),
        },
      );
      const serviceBody = await serviceRes.json();
      assertEquals(serviceRes.status, 200, JSON.stringify(serviceBody));
      assertExists(serviceBody.data.notification_id);

      if (env.isLocalMock) {
        assertEquals(serviceBody.data.fcm_status, "partial");
        assertEquals(serviceBody.data.sms_status, "failed");
        assertEquals(serviceBody.data.deactivated_tokens_count, 1);

        const { data: invalidRow } = await adminClient
          .from("device_tokens")
          .select("is_active")
          .eq("fcm_token", invalidMockToken)
          .single();
        assertEquals(invalidRow?.is_active, false);
      } else {
        assertEquals(
          ["sent", "partial", "failed"].includes(serviceBody.data.fcm_status),
          true,
        );
        assertEquals(
          ["sent", "failed"].includes(serviceBody.data.sms_status),
          true,
        );
      }

      // mark_notifications_read by specific ID and null (mark all)
      const { data: markOneRes, error: markOneErr } =
        await generalAppUser.client.rpc("mark_notifications_read", {
          p_notification_ids: [serviceBody.data.notification_id],
        });
      assertEquals(markOneErr, null);
      assertEquals(markOneRes.marked_count, 1);

      const { data: markAllRes, error: markAllErr } =
        await matchingDonorUser.client.rpc("mark_notifications_read", {
          p_notification_ids: null,
        });
      assertEquals(markAllErr, null);
      assertEquals(markAllRes.marked_count >= 1, true);
    });

    await t.step("5. Admin blood & enquiry RPCs (filtering, terminal guards, idempotency, audit logs)", async () => {
      // Non-admin denied
      const { error: nonAdminSearchErr } = await matchingDonorUser.client.rpc(
        "admin_search_blood_donors",
        { p_blood_group: "O+" },
      );
      assertExists(nonAdminSearchErr);
      assertStringIncludes(nonAdminSearchErr.message, "FORBIDDEN");

      // Admin searches O+ eligible cooldown donors in SilcharCentral-<runSuffix>
      const { data: searchRes, error: searchErr } = await adminUser.client.rpc(
        "admin_search_blood_donors",
        {
          p_blood_group: "O+",
          p_city_area: `SilcharCentral-${runSuffix}`,
          p_only_available: true,
          p_only_eligible_cooldown: true,
          p_page: 1,
          p_page_size: 20,
        },
      );
      assertEquals(searchErr, null);
      const searchIds = (searchRes.items as Array<{ id: string }>).map(
        (d) => d.id,
      );
      assertEquals(searchIds.includes(matchingDonorId), true);
      // Cooldown donor (30d ago) & unavailable donor excluded
      const cooldownDonorId = seededDonors.find(
        (d) => d.user_id === cooldownUser.id,
      )?.id;
      const unavailableDonorId = seededDonors.find(
        (d) => d.user_id === unavailableUser.id,
      )?.id;
      assertEquals(searchIds.includes(cooldownDonorId!), false);
      assertEquals(searchIds.includes(unavailableDonorId!), false);

      // admin_update_blood_donor: rejects future date, updates & is idempotent
      const { error: badDonorDateErr } = await adminUser.client.rpc(
        "admin_update_blood_donor",
        {
          p_donor_id: matchingDonorId,
          p_last_donated_on: isoDateDaysFromNow(1),
        },
      );
      assertExists(badDonorDateErr);
      assertStringIncludes(badDonorDateErr.message, "VALIDATION_ERROR");

      const { data: updDonor1, error: updDonor1Err } = await adminUser.client.rpc(
        "admin_update_blood_donor",
        {
          p_donor_id: matchingDonorId,
          p_is_verified: true,
          p_notes: "Verified blood group card",
        },
      );
      assertEquals(updDonor1Err, null);
      assertEquals(updDonor1.updated, true);

      const { data: updDonor2 } = await adminUser.client.rpc(
        "admin_update_blood_donor",
        {
          p_donor_id: matchingDonorId,
          p_is_verified: true,
          p_notes: "Verified blood group card",
        },
      );
      assertEquals(updDonor2.updated, false);

      // admin_update_blood_request: open -> fulfilled -> terminal guard
      const targetReqId = createdBloodRequestIds[0]!;
      const { data: updReq1, error: updReq1Err } = await adminUser.client.rpc(
        "admin_update_blood_request",
        {
          p_request_id: targetReqId,
          p_status: "fulfilled",
          p_admin_notes: "2 units arranged via Silchar blood bank",
        },
      );
      assertEquals(updReq1Err, null);
      assertEquals(updReq1.updated, true);

      const { data: updReqDup } = await adminUser.client.rpc(
        "admin_update_blood_request",
        {
          p_request_id: targetReqId,
          p_status: "fulfilled",
          p_admin_notes: "2 units arranged via Silchar blood bank",
        },
      );
      assertEquals(updReqDup.updated, false);

      const { error: terminalReqErr } = await adminUser.client.rpc(
        "admin_update_blood_request",
        {
          p_request_id: targetReqId,
          p_status: "open",
        },
      );
      assertExists(terminalReqErr);
      assertStringIncludes(terminalReqErr.message, "INVALID_STATE_TRANSITION");

      // admin_update_contact_enquiry: open -> responded -> closed -> terminal guard
      const targetEnquiryId = createdEnquiryIds[0]!;
      const { data: updEnq1, error: updEnq1Err } = await adminUser.client.rpc(
        "admin_update_contact_enquiry",
        {
          p_enquiry_id: targetEnquiryId,
          p_status: "responded",
        },
      );
      assertEquals(updEnq1Err, null);
      assertEquals(updEnq1.updated, true);

      const { data: updEnq2 } = await adminUser.client.rpc(
        "admin_update_contact_enquiry",
        {
          p_enquiry_id: targetEnquiryId,
          p_status: "closed",
        },
      );
      assertEquals(updEnq2.updated, true);

      const { data: updEnqDup } = await adminUser.client.rpc(
        "admin_update_contact_enquiry",
        {
          p_enquiry_id: targetEnquiryId,
          p_status: "closed",
        },
      );
      assertEquals(updEnqDup.updated, false);

      const { error: reopenEnqErr } = await adminUser.client.rpc(
        "admin_update_contact_enquiry",
        {
          p_enquiry_id: targetEnquiryId,
          p_status: "open",
        },
      );
      assertExists(reopenEnqErr);
      assertStringIncludes(reopenEnqErr.message, "INVALID_STATE_TRANSITION");
    });

    await t.step("6. Phase 6-8 Edge Function non-blocking notification persistence (request-fare-change)", async () => {
      const riderUser = await createUserSession(env, adminClient, {
        email: `p9.rider.${runSuffix}@example.test`,
        fullName: "Phase 9 Test Rider",
      });
      createdUserIds.push(riderUser.id);

      const { data: appRow } = await adminClient
        .from("rider_applications")
        .insert({
          user_id: riderUser.id,
          full_name: "Phase 9 Test Rider",
          phone: randomIndianPhone("79"),
          city_area: "Silchar",
          vehicle_number: `AS11P9${runSuffix.slice(0, 4).toUpperCase()}`,
          vehicle_type: "basic_life_support",
          driving_license_number: `DL-P9-${runSuffix.toUpperCase()}`,
          status: "approved",
          source: "mobile_app",
        })
        .select("id")
        .single();
      createdRiderAppIds.push(appRow!.id);

      const { data: riderRow } = await adminClient
        .from("riders")
        .insert({
          user_id: riderUser.id,
          application_id: appRow!.id,
          approval_status: "approved",
          vehicle_number: `AS11P9${runSuffix.slice(0, 4).toUpperCase()}`,
          vehicle_type: "basic_life_support",
          driving_license_number: `DL-P9-${runSuffix.toUpperCase()}`,
        })
        .select("id")
        .single();
      createdRiderIds.push(riderRow!.id);

      const { data: bookingRow } = await adminClient
        .from("bookings")
        .insert({
          booking_code: `DF-P9-${runSuffix.toUpperCase()}`,
          user_id: matchingDonorUser.id,
          assigned_rider_id: riderRow!.id,
          status: "in_progress",
          payment_method: "cash",
          pickup_lat: 24.8333,
          pickup_lng: 92.7789,
          pickup_location: "SRID=4326;POINT(92.7789 24.8333)",
          pickup_address: "SMCH Silchar",
          destination_lat: 24.82,
          destination_lng: 92.79,
          destination_location: "SRID=4326;POINT(92.79 24.82)",
          destination_address: "Tarapur Silchar",
          estimated_distance_meters: 3000,
          per_km_rate_paise_snapshot: 1000,
          base_fare_paise_snapshot: 0,
          estimated_fare_paise: 10000,
          agreed_fare_paise: 10000,
          commission_rate_bps_snapshot: 200,
        })
        .select("id")
        .single();
      createdBookingIds.push(bookingRow!.id);

      const fareRes = await fetch(`${env.functionsUrl}/request-fare-change`, {
        method: "POST",
        headers: {
          Apikey: env.anonKey,
          Authorization: `Bearer ${riderUser.accessToken}`,
          "Content-Type": "application/json",
          "Idempotency-Key": `p9-fare-${runSuffix}`,
        },
        body: JSON.stringify({
          booking_id: bookingRow!.id,
          proposed_fare_paise: 12000,
          reason: "Waiting charge at emergency gate",
        }),
      });
      const fareBody = await fareRes.json();
      assertEquals(fareRes.status, 201, JSON.stringify(fareBody));

      const { data: fareNotifs } = await adminClient
        .from("notifications")
        .select("id, user_id, type")
        .eq("user_id", matchingDonorUser.id)
        .eq("type", "fare_change_requested")
        .contains("data", { booking_id: bookingRow!.id });

      assertNotEquals(fareNotifs?.length ?? 0, 0);
    });

    await t.step("7. Security Hardening: protected donor columns, hijack/overwrite prevention, smishing rejection & concurrent broadcast lock", async () => {
      await adminClient
        .from("rate_limits")
        .delete()
        .or(
          "bucket_key.like.public-blood-donor-register:%,bucket_key.like.public-blood-request:%",
        );

      // Finding 4: Authenticated donor cannot self-verify or reassign user_id directly via PostgREST
      const { error: selfVerifyErr } = await wrongGroupUser.client
        .from("blood_donors")
        .update({ is_verified: true })
        .eq("id", wrongGroupDonorId);
      assertExists(selfVerifyErr);

      const { error: selfReassignErr } = await matchingDonorUser.client
        .from("blood_donors")
        .update({ user_id: generalAppUser.id })
        .eq("id", matchingDonorId);
      assertExists(selfReassignErr);

      // Finding 1: Authenticated user without matching verified phone cannot claim an anonymous donor row,
      // and unauthenticated caller cannot overwrite a verified anonymous donor row.
      const protectedAnonPhone = randomIndianPhone("69");
      const anonRegRes = await fetch(
        `${env.functionsUrl}/public-blood-donor-register`,
        {
          method: "POST",
          headers: {
            Apikey: env.anonKey,
            "Content-Type": "application/json",
            "X-Turnstile-Token": turnstileTestToken,
          },
          body: JSON.stringify({
            full_name: "Verified Anon Donor",
            phone: protectedAnonPhone,
            blood_group: "B+",
            age: 30,
            city_area: "Silchar",
          }),
        },
      );
      const anonRegBody = await anonRegRes.json();
      assertEquals(anonRegRes.status, 201, JSON.stringify(anonRegBody));
      const verifiedAnonDonorId = anonRegBody.data.donor_id as string;
      createdDonorIds.push(verifiedAnonDonorId);

      // Authenticated user (generalAppUser) with different phone cannot hijack anonymous row
      const hijackRes = await fetch(
        `${env.functionsUrl}/public-blood-donor-register`,
        {
          method: "POST",
          headers: {
            Apikey: env.anonKey,
            Authorization: `Bearer ${generalAppUser.accessToken}`,
            "Content-Type": "application/json",
            "X-Turnstile-Token": turnstileTestToken,
          },
          body: JSON.stringify({
            full_name: "Hijacker",
            phone: protectedAnonPhone,
            blood_group: "AB-",
            age: 25,
            city_area: "Silchar",
          }),
        },
      );
      const hijackBody = await hijackRes.json();
      assertEquals(hijackRes.status, 409);
      assertEquals(hijackBody.error.code, "CONFLICT");

      // Admin verifies the anonymous donor; unauthenticated caller is now blocked from overwriting it
      await adminUser.client.rpc("admin_update_blood_donor", {
        p_donor_id: verifiedAnonDonorId,
        p_is_verified: true,
      });

      const overwriteVerifiedRes = await fetch(
        `${env.functionsUrl}/public-blood-donor-register`,
        {
          method: "POST",
          headers: {
            Apikey: env.anonKey,
            "Content-Type": "application/json",
            "X-Turnstile-Token": turnstileTestToken,
          },
          body: JSON.stringify({
            full_name: "Tampered Name",
            phone: protectedAnonPhone,
            blood_group: "O-",
            age: 22,
            city_area: "Silchar",
          }),
        },
      );
      const overwriteVerifiedBody = await overwriteVerifiedRes.json();
      assertEquals(overwriteVerifiedRes.status, 403);
      assertEquals(overwriteVerifiedBody.error.code, "FORBIDDEN");

      // Finding 3: public-blood-request rejects URLs and control characters in hospital_name / patient_name
      const smishRes = await fetch(`${env.functionsUrl}/public-blood-request`, {
        method: "POST",
        headers: {
          Apikey: env.anonKey,
          "Content-Type": "application/json",
          "X-Turnstile-Token": turnstileTestToken,
        },
        body: JSON.stringify({
          requester_name: "Attacker",
          requester_phone: randomIndianPhone("68"),
          patient_name: "Patient",
          blood_group: "O+",
          urgency: "critical",
          hospital_name: "SMCH https://phishing.example.com/verify",
          hospital_address: "Ghungoor, Silchar, Assam",
        }),
      });
      const smishBody = await smishRes.json();
      assertEquals(smishRes.status, 400);
      assertEquals(smishBody.error.code, "VALIDATION_ERROR");

      // Finding 2: Concurrent Promise.all admin-broadcast-blood-request without force_rebroadcast -> strictly 1 winner (200) & 1 loser (409)
      const { data: raceReq, error: raceSeedErr } = await adminClient
        .from("blood_requests")
        .insert({
          requester_name: "Race Tester",
          requester_phone: randomIndianPhone("67"),
          patient_name: "Race Patient",
          blood_group: "O+",
          units_required: 1,
          urgency: "normal",
          hospital_name: "SMCH",
          hospital_address: "Ghungoor, Silchar, Assam",
          status: "open",
        })
        .select("id")
        .single();
      if (raceSeedErr || !raceReq) {
        throw new Error(`Failed to seed race blood request: ${raceSeedErr?.message}`);
      }
      createdBloodRequestIds.push(raceReq.id as string);

      const [raceRes1, raceRes2] = await Promise.all([
        fetch(`${env.functionsUrl}/admin-broadcast-blood-request`, {
          method: "POST",
          headers: {
            Apikey: env.anonKey,
            Authorization: `Bearer ${adminUser.accessToken}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ request_id: raceReq.id }),
        }),
        fetch(`${env.functionsUrl}/admin-broadcast-blood-request`, {
          method: "POST",
          headers: {
            Apikey: env.anonKey,
            Authorization: `Bearer ${adminUser.accessToken}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ request_id: raceReq.id }),
        }),
      ]);
      await raceRes1.body?.cancel();
      await raceRes2.body?.cancel();
      const statuses = [raceRes1.status, raceRes2.status].sort((a, b) => a - b);
      assertEquals(statuses, [200, 409]);
    });
  } finally {
    await adminClient
      .from("service_settings")
      .update({ auto_broadcast_blood_requests: originalAutoBroadcast })
      .eq("id", 1);

    if (createdBookingIds.length > 0) {
      await adminClient
        .from("fare_change_requests")
        .delete()
        .in("booking_id", createdBookingIds);
      await adminClient
        .from("booking_events")
        .delete()
        .in("booking_id", createdBookingIds);
      await adminClient.from("bookings").delete().in("id", createdBookingIds);
    }
    if (createdRiderIds.length > 0) {
      await adminClient.from("riders").delete().in("id", createdRiderIds);
    }
    if (createdRiderAppIds.length > 0) {
      await adminClient
        .from("rider_applications")
        .delete()
        .in("id", createdRiderAppIds);
    }
    if (createdBloodRequestIds.length > 0) {
      await adminClient
        .from("blood_requests")
        .delete()
        .in("id", createdBloodRequestIds);
    }
    if (createdDonorIds.length > 0) {
      await adminClient.from("blood_donors").delete().in("id", createdDonorIds);
    }
    if (createdEnquiryIds.length > 0) {
      await adminClient
        .from("contact_enquiries")
        .delete()
        .in("id", createdEnquiryIds);
    }
    for (const userId of createdUserIds) {
      await adminClient.auth.admin.deleteUser(userId);
    }
  }
});
