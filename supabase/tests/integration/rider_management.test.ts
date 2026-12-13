import {
  assertEquals,
  assertExists,
  assertStringIncludes,
} from "jsr:@std/assert@1";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

interface LocalSupabaseEnv {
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

async function resolveSupabaseEnv(): Promise<LocalSupabaseEnv> {
  const envUrl = Deno.env.get("SUPABASE_URL")?.trim();
  const envFunctions = Deno.env.get("SUPABASE_FUNCTIONS_URL")?.trim();
  const envAnon = Deno.env.get("SUPABASE_ANON_KEY")?.trim();
  const envService = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")?.trim();

  if (envUrl && envAnon && envService) {
    return {
      apiUrl: envUrl,
      functionsUrl: envFunctions || `${envUrl}/functions/v1`,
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
    throw new Error(`Failed to resolve Supabase status: ${stderr}`);
  }

  const stdout = new TextDecoder().decode(output.stdout).trim();
  const startIdx = stdout.indexOf("{");
  const endIdx = stdout.lastIndexOf("}");
  const parsed = JSON.parse(stdout.slice(startIdx, endIdx + 1)) as {
    API_URL?: string;
    FUNCTIONS_URL?: string;
    ANON_KEY?: string;
    SERVICE_ROLE_KEY?: string;
  };

  if (!parsed.API_URL || !parsed.ANON_KEY || !parsed.SERVICE_ROLE_KEY) {
    throw new Error("supabase status JSON missing API_URL, ANON_KEY, or SERVICE_ROLE_KEY");
  }

  return {
    apiUrl: parsed.API_URL,
    functionsUrl: parsed.FUNCTIONS_URL ?? `${parsed.API_URL}/functions/v1`,
    anonKey: parsed.ANON_KEY,
    serviceRoleKey: parsed.SERVICE_ROLE_KEY,
  };
}

interface TestUserSession {
  id: string;
  accessToken: string;
  client: SupabaseClient;
}

async function createUserSession(
  env: LocalSupabaseEnv,
  adminClient: SupabaseClient,
  opts: {
    email: string;
    fullName: string;
    role?: "user" | "admin";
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

  if (opts.role === "admin") {
    const { error: updateErr } = await adminClient
      .from("profiles")
      .update({ role: "admin" })
      .eq("id", created.user.id);
    if (updateErr) {
      throw new Error(`Failed to promote admin ${opts.email}: ${updateErr.message}`);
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

  const authedClient = createClient(env.apiUrl, env.anonKey, {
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
    client: authedClient,
  };
}

function randomIndianPhone(): string {
  const suffix = Math.floor(10000000 + Math.random() * 89999999);
  return `+9198${suffix}`;
}

Deno.test("Phase 4: Rider Applications, Documents, Eligibility, Dues Cap & Admin Controls", async (t) => {
  const env = await resolveSupabaseEnv();
  const adminClient = createClient(env.apiUrl, env.serviceRoleKey, CLIENT_OPTIONS);
  const anonClient = createClient(env.apiUrl, env.anonKey, CLIENT_OPTIONS);

  const runSuffix = crypto.randomUUID().slice(0, 8);
  const createdUserIds: string[] = [];
  const createdRiderIds: string[] = [];
  const createdApplicationIds: string[] = [];
  const turnstileTestToken = "XXXX.DUMMY.TOKEN.XXXX";
  let riderAId = "";
  let riderASecondAppId = "";

  try {
    const riderUserA = await createUserSession(env, adminClient, {
      email: `phase4-ridera-${runSuffix}@example.test`,
      fullName: "Phase4 Rider A",
    });
    createdUserIds.push(riderUserA.id);

    const riderUserB = await createUserSession(env, adminClient, {
      email: `phase4-riderb-${runSuffix}@example.test`,
      fullName: "Phase4 Rider B",
    });
    createdUserIds.push(riderUserB.id);

    const regularUser = await createUserSession(env, adminClient, {
      email: `phase4-user-${runSuffix}@example.test`,
      fullName: "Phase4 Regular User",
    });
    createdUserIds.push(regularUser.id);

    const adminUser = await createUserSession(env, adminClient, {
      email: `phase4-admin-${runSuffix}@example.test`,
      fullName: "Phase4 Admin",
      role: "admin",
    });
    createdUserIds.push(adminUser.id);

    await t.step("1. Public website rider application: 201, duplicate pending 409, and 429 rate limit", async () => {
      // Clear any prior rate-limit state before testing fixed-window quotas.
      await adminClient
        .from("rate_limits")
        .delete()
        .like("bucket_key", "public-rider-application:%");

      const publicPhone = randomIndianPhone();

      const appPayload = {
        full_name: "Public Applicant",
        phone: publicPhone,
        email: `pub.${runSuffix}@example.test`,
        city_area: "Tarapur, Silchar",
        vehicle_number: `AS11P4${runSuffix.slice(0, 4).toUpperCase()}`,
        vehicle_type: "basic_life_support",
        driving_license_number: `DL-PUB-${runSuffix.toUpperCase()}`,
        experience_years: 3,
      };

      // Missing X-Turnstile-Token returns 403 TURNSTILE_FAILED in non-bypass environments
      const resNoTurnstile = await fetch(`${env.functionsUrl}/public-rider-application`, {
        method: "POST",
        headers: {
          Apikey: env.anonKey,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          ...appPayload,
          phone: randomIndianPhone(),
        }),
      });
      const bodyNoTurnstile = await resNoTurnstile.json();
      if (resNoTurnstile.status === 403) {
        assertEquals(bodyNoTurnstile.ok, false);
        assertEquals(bodyNoTurnstile.error.code, "TURNSTILE_FAILED");
      } else {
        assertEquals(resNoTurnstile.status, 201);
        if (bodyNoTurnstile?.data?.application_id) {
          createdApplicationIds.push(bodyNoTurnstile.data.application_id as string);
        }
      }

      const res201 = await fetch(`${env.functionsUrl}/public-rider-application`, {
        method: "POST",
        headers: {
          Apikey: env.anonKey,
          "Content-Type": "application/json",
          "X-Turnstile-Token": turnstileTestToken,
        },
        body: JSON.stringify(appPayload),
      });
      assertEquals(res201.status, 201);
      const body201 = await res201.json();
      assertEquals(body201.ok, true);
      assertEquals(body201.data.status, "pending");
      assertExists(body201.data.application_id);
      const publicAppId = body201.data.application_id as string;
      createdApplicationIds.push(publicAppId);

      // Duplicate pending phone returns 409 CONFLICT
      const res409 = await fetch(`${env.functionsUrl}/public-rider-application`, {
        method: "POST",
        headers: {
          Apikey: env.anonKey,
          "Content-Type": "application/json",
          "X-Turnstile-Token": turnstileTestToken,
        },
        body: JSON.stringify(appPayload),
      });
      assertEquals(res409.status, 409);
      const body409 = await res409.json();
      assertEquals(body409.ok, false);
      assertEquals(body409.error.code, "CONFLICT");

      // Rate limit: exceeding 5 requests per window returns 429 RATE_LIMIT_EXCEEDED
      let got429 = false;
      for (let i = 0; i < 6; i++) {
        const res = await fetch(`${env.functionsUrl}/public-rider-application`, {
          method: "POST",
          headers: {
            Apikey: env.anonKey,
            "Content-Type": "application/json",
            "X-Turnstile-Token": turnstileTestToken,
          },
          body: JSON.stringify({
            ...appPayload,
            phone: randomIndianPhone(),
            vehicle_number: `AS11RL${i}${runSuffix.slice(0, 3).toUpperCase()}`,
          }),
        });
        const body = await res.json();
        if (res.status === 201 && body?.data?.application_id) {
          createdApplicationIds.push(body.data.application_id as string);
        }
        if (res.status === 429) {
          got429 = true;
          assertEquals(body.ok, false);
          assertEquals(body.error.code, "RATE_LIMIT_EXCEEDED");
          assertExists(body.error.details?.retry_after_seconds);
          break;
        }
      }
      assertEquals(got429, true);

      // Admin cannot approve unlinked public application without p_linked_user_id
      const { error: missingLinkErr } = await adminUser.client.rpc(
        "admin_review_rider_application",
        {
          p_application_id: publicAppId,
          p_decision: "approved",
        },
      );
      assertExists(missingLinkErr);
      assertStringIncludes(missingLinkErr.message, "[VALIDATION_ERROR]");

      // Admin approves public application WITH p_linked_user_id -> links & creates approved rider + audit log
      const { data: linkRes, error: linkErr } = await adminUser.client.rpc(
        "admin_review_rider_application",
        {
          p_application_id: publicAppId,
          p_decision: "approved",
          p_linked_user_id: riderUserB.id,
        },
      );
      assertEquals(linkErr, null);
      assertEquals(linkRes.application.status, "approved");
      assertEquals(linkRes.application.user_id, riderUserB.id);
      assertEquals(linkRes.rider.approval_status, "approved");
      assertExists(linkRes.audit_log_id);
      createdRiderIds.push(linkRes.rider.id as string);
    });

    await t.step("2. Authenticated rider-apply EF, rejection, re-application, and admin_review RBAC", async () => {
      const inAppPayload = {
        full_name: "Phase4 Rider A",
        phone: randomIndianPhone(),
        city_area: "Ambicapatty, Silchar",
        vehicle_number: `AS11IA${runSuffix.slice(0, 4).toUpperCase()}`,
        vehicle_type: "advanced_life_support",
        vehicle_model: "Force Traveller",
        driving_license_number: `DL-IA-${runSuffix.toUpperCase()}`,
        emergency_contact_phone: randomIndianPhone(),
        experience_years: 5,
      };

      // Unauthenticated rider-apply returns 401 AUTH_REQUIRED
      const res401 = await fetch(`${env.functionsUrl}/rider-apply`, {
        method: "POST",
        headers: {
          Apikey: env.anonKey,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(inAppPayload),
      });
      assertEquals(res401.status, 401);
      const body401 = await res401.json();
      assertEquals(body401.ok, false);
      assertEquals(body401.error.code, "AUTH_REQUIRED");

      // Authenticated rider-apply returns 201
      const res201 = await fetch(`${env.functionsUrl}/rider-apply`, {
        method: "POST",
        headers: {
          Apikey: env.anonKey,
          Authorization: `Bearer ${riderUserA.accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(inAppPayload),
      });
      assertEquals(res201.status, 201);
      const body201 = await res201.json();
      assertEquals(body201.ok, true);
      assertEquals(body201.data.application.status, "pending");
      assertEquals(body201.data.rider.approval_status, "pending");
      const firstAppId = body201.data.application.id as string;
      riderAId = body201.data.rider.id as string;
      createdApplicationIds.push(firstAppId);
      createdRiderIds.push(riderAId);

      // Duplicate pending application returns 409 CONFLICT
      const resDup = await fetch(`${env.functionsUrl}/rider-apply`, {
        method: "POST",
        headers: {
          Apikey: env.anonKey,
          Authorization: `Bearer ${riderUserA.accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(inAppPayload),
      });
      assertEquals(resDup.status, 409);
      const bodyDup = await resDup.json();
      assertEquals(bodyDup.error.code, "CONFLICT");

      // Regular user cannot call admin_review_rider_application
      const { error: nonAdminReviewErr } = await regularUser.client.rpc(
        "admin_review_rider_application",
        {
          p_application_id: firstAppId,
          p_decision: "approved",
        },
      );
      assertExists(nonAdminReviewErr);
      assertStringIncludes(nonAdminReviewErr.message, "[FORBIDDEN]");

      // Rejecting without reason fails
      const { error: noReasonErr } = await adminUser.client.rpc(
        "admin_review_rider_application",
        {
          p_application_id: firstAppId,
          p_decision: "rejected",
          p_reason: " ",
        },
      );
      assertExists(noReasonErr);
      assertStringIncludes(noReasonErr.message, "[VALIDATION_ERROR]");

      // Admin rejects first application -> rider becomes rejected
      const { data: rejRes, error: rejErr } = await adminUser.client.rpc(
        "admin_review_rider_application",
        {
          p_application_id: firstAppId,
          p_decision: "rejected",
          p_reason: "Blurry RC document submitted",
        },
      );
      assertEquals(rejErr, null);
      assertEquals(rejRes.application.status, "rejected");
      assertEquals(rejRes.rider.approval_status, "rejected");
      assertExists(rejRes.audit_log_id);

      // Re-applying after rejection is allowed -> resets rider to pending
      const resReapply = await fetch(`${env.functionsUrl}/rider-apply`, {
        method: "POST",
        headers: {
          Apikey: env.anonKey,
          Authorization: `Bearer ${riderUserA.accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(inAppPayload),
      });
      assertEquals(resReapply.status, 201);
      const bodyReapply = await resReapply.json();
      assertEquals(bodyReapply.data.application.status, "pending");
      assertEquals(bodyReapply.data.rider.approval_status, "pending");
      riderASecondAppId = bodyReapply.data.application.id as string;
      createdApplicationIds.push(riderASecondAppId);
    });

    await t.step("3. register_rider_document, update_my_rider_profile & admin_verify_rider_document", async () => {
      // Wrong UID prefix -> FORBIDDEN
      const { error: wrongUidErr } = await riderUserA.client.rpc(
        "register_rider_document",
        {
          p_document_type: "driving_license",
          p_storage_path: `${riderUserB.id}/driving_license/forged.pdf`,
          p_mime_type: "application/pdf",
          p_file_size_bytes: 1024,
        },
      );
      assertExists(wrongUidErr);
      assertStringIncludes(wrongUidErr.message, "[FORBIDDEN]");

      // Path traversal -> FORBIDDEN
      const { error: traversalErr } = await riderUserA.client.rpc(
        "register_rider_document",
        {
          p_document_type: "driving_license",
          p_storage_path: `${riderUserA.id}/driving_license/../evil.pdf`,
          p_mime_type: "application/pdf",
          p_file_size_bytes: 1024,
        },
      );
      assertExists(traversalErr);
      assertStringIncludes(traversalErr.message, "[FORBIDDEN]");

      // Bad MIME / oversized -> VALIDATION_ERROR
      const { error: badMimeErr } = await riderUserA.client.rpc(
        "register_rider_document",
        {
          p_document_type: "driving_license",
          p_storage_path: `${riderUserA.id}/driving_license/doc-${runSuffix}.txt`,
          p_mime_type: "text/plain",
          p_file_size_bytes: 1024,
        },
      );
      assertExists(badMimeErr);
      assertStringIncludes(badMimeErr.message, "[VALIDATION_ERROR]");

      const { error: tooBigErr } = await riderUserA.client.rpc(
        "register_rider_document",
        {
          p_document_type: "driving_license",
          p_storage_path: `${riderUserA.id}/driving_license/big-${runSuffix}.pdf`,
          p_mime_type: "application/pdf",
          p_file_size_bytes: 5242881,
        },
      );
      assertExists(tooBigErr);
      assertStringIncludes(tooBigErr.message, "[VALIDATION_ERROR]");

      // Valid document registration succeeds
      const validPath = `${riderUserA.id}/driving_license/${runSuffix}.pdf`;
      const { data: docRes, error: docErr } = await riderUserA.client.rpc(
        "register_rider_document",
        {
          p_document_type: "driving_license",
          p_storage_path: validPath,
          p_mime_type: "application/pdf",
          p_file_size_bytes: 2048,
        },
      );
      assertEquals(docErr, null);
      assertEquals(docRes.verification_status, "pending");
      const docId = docRes.id as string;

      // Non-admin cannot verify document
      const { error: nonAdminVerifyErr } = await regularUser.client.rpc(
        "admin_verify_rider_document",
        {
          p_document_id: docId,
          p_status: "verified",
        },
      );
      assertExists(nonAdminVerifyErr);
      assertStringIncludes(nonAdminVerifyErr.message, "[FORBIDDEN]");

      // Admin verifies document & idempotent repeat returns updated: false
      const { data: verifyRes, error: verifyErr } = await adminUser.client.rpc(
        "admin_verify_rider_document",
        {
          p_document_id: docId,
          p_status: "verified",
        },
      );
      assertEquals(verifyErr, null);
      assertEquals(verifyRes.updated, true);
      assertEquals(verifyRes.document.verification_status, "verified");
      assertExists(verifyRes.audit_log_id);

      const { data: verifyIdem } = await adminUser.client.rpc(
        "admin_verify_rider_document",
        {
          p_document_id: docId,
          p_status: "verified",
        },
      );
      assertEquals(verifyIdem.updated, false);
      assertEquals(verifyIdem.audit_log_id, null);

      // Non-suspended rider can update safe profile fields
      const { data: updProf, error: updProfErr } = await riderUserA.client.rpc(
        "update_my_rider_profile",
        {
          p_vehicle_model: "Tata Winger Ambulance",
        },
      );
      assertEquals(updProfErr, null);
      assertEquals(updProf.vehicle_model, "Tata Winger Ambulance");
    });

    await t.step("4. Ordered eligibility gates, cash-ride dues cap, location freshness & admin suspension", async () => {
      // Pending riderA cannot go online -> RIDER_NOT_APPROVED
      const { error: unapprovedErr } = await riderUserA.client.rpc(
        "set_rider_online_status",
        { p_is_online: true },
      );
      assertExists(unapprovedErr);
      assertStringIncludes(unapprovedErr.message, "[RIDER_NOT_APPROVED]");

      // Approve riderA's second application
      const { error: appApproveErr } = await adminUser.client.rpc(
        "admin_review_rider_application",
        {
          p_application_id: riderASecondAppId,
          p_decision: "approved",
        },
      );
      assertEquals(appApproveErr, null);

      // Dues cap gate 1: is_dues_blocked = true -> COMMISSION_DUES_LIMIT_REACHED
      const { error: seedBlockedErr } = await adminClient
        .from("riders")
        .update({
          is_dues_blocked: true,
          unpaid_cash_rides_count: 5,
          commission_due_paise: 1500,
        })
        .eq("id", riderAId);
      assertEquals(seedBlockedErr, null);

      const { error: duesBlockedErr } = await riderUserA.client.rpc(
        "set_rider_online_status",
        { p_is_online: true },
      );
      assertExists(duesBlockedErr);
      assertStringIncludes(duesBlockedErr.message, "[COMMISSION_DUES_LIMIT_REACHED]");

      // Dues cap gate 2: is_dues_blocked = false BUT unpaid_cash_rides_count >= max_unpaid_cash_rides -> COMMISSION_DUES_LIMIT_REACHED
      const { error: seedCapErr } = await adminClient
        .from("riders")
        .update({
          is_dues_blocked: false,
          unpaid_cash_rides_count: 5,
          commission_due_paise: 1500,
        })
        .eq("id", riderAId);
      assertEquals(seedCapErr, null);

      const { error: countCapErr } = await riderUserA.client.rpc(
        "set_rider_online_status",
        { p_is_online: true },
      );
      assertExists(countCapErr);
      assertStringIncludes(countCapErr.message, "[COMMISSION_DUES_LIMIT_REACHED]");

      // Under dues cap (4 of 5 unpaid cash rides), missing location -> RIDER_LOCATION_STALE
      const { error: seedUnderCapErr } = await adminClient
        .from("riders")
        .update({
          is_dues_blocked: false,
          unpaid_cash_rides_count: 4,
          commission_due_paise: 1200,
        })
        .eq("id", riderAId);
      assertEquals(seedUnderCapErr, null);

      const { error: noLocErr } = await riderUserA.client.rpc(
        "set_rider_online_status",
        { p_is_online: true },
      );
      assertExists(noLocErr);
      assertStringIncludes(noLocErr.message, "[RIDER_LOCATION_STALE]");

      // Seed fresh GPS OUTSIDE Silchar service radius (Guwahati ~190km away) -> OUT_OF_SERVICE_AREA
      await adminClient.from("rider_locations").upsert({
        rider_id: riderAId,
        latitude: 26.1445,
        longitude: 91.7362,
        location: "POINT(91.7362 26.1445)",
      });

      const { error: outsideErr } = await riderUserA.client.rpc(
        "set_rider_online_status",
        { p_is_online: true },
      );
      assertExists(outsideErr);
      assertStringIncludes(outsideErr.message, "[OUT_OF_SERVICE_AREA]");

      // Seed fresh GPS INSIDE Silchar service radius -> set_rider_online_status(true) succeeds!
      await adminClient.from("rider_locations").upsert({
        rider_id: riderAId,
        latitude: 24.8333,
        longitude: 92.7789,
        location: "POINT(92.7789 24.8333)",
      });

      const { data: onlineRes, error: onlineErr } = await riderUserA.client.rpc(
        "set_rider_online_status",
        { p_is_online: true },
      );
      assertEquals(onlineErr, null);
      assertEquals(onlineRes.is_online, true);
      assertExists(onlineRes.last_online_at);

      // Eligibility breakdown & helper return eligible = true
      const { data: eligStatus, error: eligErr } = await riderUserA.client.rpc(
        "get_rider_eligibility_status",
      );
      assertEquals(eligErr, null);
      assertEquals(eligStatus.is_eligible, true);
      assertEquals(eligStatus.checks.within_cash_dues_limit, true);
      assertEquals(eligStatus.dues_summary.unpaid_cash_rides_count, 4);
      assertEquals(eligStatus.dues_summary.max_unpaid_cash_rides, 5);
      assertEquals(eligStatus.dues_summary.commission_due_paise, 1200);
      assertEquals(eligStatus.blocking_reasons, []);

      const { data: boolEligible, error: boolErr } = await adminUser.client.rpc(
        "is_rider_dispatch_eligible",
        { p_rider_id: riderAId },
      );
      assertEquals(boolErr, null);
      assertEquals(boolEligible, true);

      // Regular user cannot query riderA's eligibility
      const { error: otherEligErr } = await regularUser.client.rpc(
        "get_rider_eligibility_status",
        { p_rider_id: riderAId },
      );
      assertExists(otherEligErr);
      assertStringIncludes(otherEligErr.message, "[FORBIDDEN]");

      // Admin suspends online riderA -> forces is_online = false + writes audit log
      const { data: suspRes, error: suspErr } = await adminUser.client.rpc(
        "admin_set_rider_status",
        {
          p_rider_id: riderAId,
          p_approval_status: "suspended",
          p_reason: "Safety compliance audit",
        },
      );
      assertEquals(suspErr, null);
      assertEquals(suspRes.updated, true);
      assertEquals(suspRes.rider.approval_status, "suspended");
      assertEquals(suspRes.rider.is_online, false);
      assertExists(suspRes.audit_log_id);
    });

    await t.step("5. check_and_increment_rate_limit is denied for anon and authenticated", async () => {
      const { error: anonRlErr } = await anonClient.rpc(
        "check_and_increment_rate_limit",
        {
          p_bucket_key: `test:${runSuffix}`,
          p_window_seconds: 60,
          p_max_requests: 5,
        },
      );
      assertExists(anonRlErr);

      const { error: authRlErr } = await regularUser.client.rpc(
        "check_and_increment_rate_limit",
        {
          p_bucket_key: `test:${runSuffix}`,
          p_window_seconds: 60,
          p_max_requests: 5,
        },
      );
      assertExists(authRlErr);
    });
  } finally {
    await adminClient
      .from("rate_limits")
      .delete()
      .like("bucket_key", "public-rider-application:%");
    if (createdRiderIds.length > 0) {
      await adminClient.from("riders").delete().in("id", createdRiderIds);
    }
    if (createdApplicationIds.length > 0) {
      await adminClient.from("rider_applications").delete().in("id", createdApplicationIds);
    }
    for (const uid of createdUserIds) {
      await adminClient.auth.admin.deleteUser(uid);
    }
  }
});
