import {
  assertEquals,
  assertExists,
  assertStringIncludes,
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

  const client = createClient(env.apiUrl, env.anonKey, CLIENT_OPTIONS);
  const { data: signInData, error: signInErr } = await client.auth.signInWithPassword({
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
    client: authedClient,
  };
}

Deno.test("Phase 3: Auth provisioning, sync, session context, profile PATCH, avatars RLS & admin_update_account_status", async (t) => {
  const env = await resolveLocalSupabaseEnv();
  const adminClient = createClient(env.apiUrl, env.serviceRoleKey, CLIENT_OPTIONS);
  const anonClient = createClient(env.apiUrl, env.anonKey, CLIENT_OPTIONS);

  const runSuffix = crypto.randomUUID().slice(0, 8);
  const createdUserIds: string[] = [];
  const createdRiderIds: string[] = [];
  const createdAvatarPaths: string[] = [];

  try {
    const userA = await createUserSession(env, adminClient, {
      email: `phase3-usera-${runSuffix}@example.com`,
      fullName: "Phase3 User A",
    });
    createdUserIds.push(userA.id);

    const userB = await createUserSession(env, adminClient, {
      email: `phase3-userb-${runSuffix}@example.com`,
      fullName: "Phase3 User B",
    });
    createdUserIds.push(userB.id);

    const adminUser = await createUserSession(env, adminClient, {
      email: `phase3-admin-${runSuffix}@example.com`,
      fullName: "Phase3 Admin",
      role: "admin",
    });
    createdUserIds.push(adminUser.id);

    await t.step("Phone + OTP signup auto-provisions normalized profile", async () => {
      // Uses test_otp configured in supabase/config.toml ("919999999999" = "123456") when running locally.
      // On hosted projects where Phone SMS provider is not yet enabled, falls back to admin phone user creation
      // so phone normalization in handle_new_user() is still verified without masking unexpected errors.
      const otpClient = createClient(env.apiUrl, env.anonKey, CLIENT_OPTIONS);
      const { error: otpSendErr } = await otpClient.auth.signInWithOtp({
        phone: "+919999999999",
      });

      const isHosted = !env.apiUrl.includes("127.0.0.1") && !env.apiUrl.includes("localhost");
      let provisionedUserId: string;
      let expectedPhone: string;

      if (isHosted && otpSendErr?.code === "phone_provider_disabled") {
        console.log(
          "  [info] Hosted Phone provider disabled; verifying E.164 phone provisioning via admin.createUser.",
        );
        const randomDigits = `9198${Math.floor(10000000 + Math.random() * 89999999)}`;
        const { data: createdPhoneUser, error: createPhoneErr } =
          await adminClient.auth.admin.createUser({
            phone: randomDigits,
            phone_confirm: true,
          });
        assertEquals(createPhoneErr, null);
        assertExists(createdPhoneUser.user);
        provisionedUserId = createdPhoneUser.user.id;
        expectedPhone = `+${randomDigits}`;
      } else {
        assertEquals(otpSendErr, null);
        const { data: verifyData, error: verifyErr } = await otpClient.auth.verifyOtp({
          phone: "+919999999999",
          token: "123456",
          type: "sms",
        });
        assertEquals(verifyErr, null);
        assertExists(verifyData.user);
        provisionedUserId = verifyData.user.id;
        expectedPhone = "+919999999999";
      }

      createdUserIds.push(provisionedUserId);

      const { data: profile, error: profErr } = await adminClient
        .from("profiles")
        .select("id, phone, role, account_status")
        .eq("id", provisionedUserId)
        .single();

      assertEquals(profErr, null);
      assertEquals(profile?.phone, expectedPhone);
      assertEquals(profile?.role, "user");
      assertEquals(profile?.account_status, "active");
    });

    await t.step("auth.users email/phone update syncs to public.profiles", async () => {
      const updatedEmail = `phase3-updated-${runSuffix}@example.com`;
      const { error: updErr } = await adminClient.auth.admin.updateUserById(userB.id, {
        email: updatedEmail,
      });
      assertEquals(updErr, null);

      const { data: syncedProfile, error: selErr } = await adminClient
        .from("profiles")
        .select("email")
        .eq("id", userB.id)
        .single();

      assertEquals(selErr, null);
      assertEquals(syncedProfile?.email, updatedEmail);
    });

    await t.step("get_my_session_context() returns profile, role, and optional rider summary", async () => {
      const { data: anonCtx, error: anonErr } = await anonClient.rpc("get_my_session_context");
      assertEquals(anonCtx, null);
      assertExists(anonErr);

      const { data: ctxA, error: errA } = await userA.client.rpc("get_my_session_context");
      assertEquals(errA, null);
      assertEquals(ctxA.role, "user");
      assertEquals(ctxA.account_status, "active");
      assertEquals(ctxA.profile.id, userA.id);
      assertEquals(ctxA.rider, null);

      // Attach a rider record to userA and verify rider summary is returned
      const { data: riderRow, error: riderInsErr } = await adminClient
        .from("riders")
        .insert({
          user_id: userA.id,
          approval_status: "approved",
          is_online: true,
          unpaid_cash_rides_count: 2,
          commission_due_paise: 450,
          online_earnings_payable_paise: 9800,
          is_dues_blocked: false,
          vehicle_number: `AS11P3${runSuffix.slice(0, 4).toUpperCase()}`,
          vehicle_type: "basic_life_support",
          driving_license_number: `DL-${runSuffix}`,
        })
        .select("id")
        .single();
      assertEquals(riderInsErr, null);
      assertExists(riderRow);
      createdRiderIds.push(riderRow.id);

      const { data: ctxWithRider, error: errRiderCtx } = await userA.client.rpc(
        "get_my_session_context",
      );
      assertEquals(errRiderCtx, null);
      assertEquals(ctxWithRider.rider?.id, riderRow.id);
      assertEquals(ctxWithRider.rider?.approval_status, "approved");
      assertEquals(ctxWithRider.rider?.is_online, true);
      assertEquals(ctxWithRider.rider?.unpaid_cash_rides_count, 2);
      assertEquals(ctxWithRider.rider?.commission_due_paise, 450);
      assertEquals(ctxWithRider.rider?.online_earnings_payable_paise, 9800);
      assertEquals(ctxWithRider.rider?.is_dues_blocked, false);
      assertEquals(ctxWithRider.rider?.last_commission_settled_at, null);
    });

    await t.step("B02 preferences and revision-safe driver unblock", async () => {
      const { error } = await userB.client.rpc("update_my_profile", {
        p_city: "Silchar", p_emergency_contact_phone: "+919000000003",
        p_ride_updates_enabled: false,
      });
      assertEquals(error, null);
      const { data: blocked, error: blockError } = await userB.client.rpc(
        "block_driver_availability", {
          p_start_at: new Date(Date.now() + 86400000).toISOString(),
          p_end_at: new Date(Date.now() + 172800000).toISOString(),
          p_revision: 1,
        },
      );
      assertEquals(blockError, null);
      createdRiderIds.push(blocked.rider_id);
      const { data: ctx } = await userB.client.rpc("get_my_session_context");
      assertEquals(ctx.profile.city, "Silchar");
      assertEquals(ctx.profile.ride_updates_enabled, false);
      assertEquals(ctx.rider.vehicle_number, null);
      assertEquals(ctx.rider.vehicle_type, null);
      const args = { p_exception_id: blocked.exception.id, p_revision: 1 };
      const rpc = "unblock_driver_availability";
      assertExists((await userA.client.rpc(rpc, args)).error);
      const stale = await userB.client.rpc(rpc, args);
      assertStringIncludes(stale.error?.message ?? "", "STALE_REVISION");
      const undone = await userB.client.rpc(rpc, { ...args, p_revision: 2 });
      assertEquals(undone.error, null);
      assertEquals(undone.data.schedule_revision, 3);
      assertExists((await userB.client.rpc(rpc, { ...args, p_revision: 3 })).error);
    });

    await t.step("Self-service profiles PATCH updates safe columns and blocks protected columns", async () => {
      const { error: safeErr } = await userA.client
        .from("profiles")
        .update({
          full_name: "Updated User A",
          blood_alert_opt_in: false,
        })
        .eq("id", userA.id);
      assertEquals(safeErr, null);

      for (const forbiddenPatch of [
        { role: "admin" },
        { account_status: "suspended" },
        { status_reason: "tampered" },
        { email: "spoofed@example.com" },
        { phone: "+919000000000" },
      ]) {
        const { error: blockedErr } = await userA.client
          .from("profiles")
          .update(forbiddenPatch)
          .eq("id", userA.id);
        assertExists(blockedErr);
        assertStringIncludes(blockedErr.message, "[FORBIDDEN]");
      }
    });

    await t.step("avatars Storage bucket enforces {uid}/... ownership and active status", async () => {
      const avatarPath = `${userA.id}/avatar-${runSuffix}.png`;
      const pngBytes = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);

      const { error: upErr } = await userA.client.storage
        .from("avatars")
        .upload(avatarPath, pngBytes, { contentType: "image/png", upsert: true });
      assertEquals(upErr, null);
      createdAvatarPaths.push(avatarPath);

      const { data: bRead, error: bReadErr } = await userB.client.storage
        .from("avatars")
        .download(avatarPath);
      assertEquals(bRead, null);
      assertExists(bReadErr);
    });

    await t.step("admin_update_account_status() enforces RBAC, reason, rider offline side effect, audit log, and idempotency", async () => {
      // Non-admin rejected
      const { error: nonAdminErr } = await userB.client.rpc("admin_update_account_status", {
        p_target_user_id: userA.id,
        p_status: "suspended",
        p_reason: "Unauthorized attempt",
      });
      assertExists(nonAdminErr);
      assertStringIncludes(nonAdminErr.message, "[FORBIDDEN]");

      // Missing reason rejected
      const { error: noReasonErr } = await adminUser.client.rpc("admin_update_account_status", {
        p_target_user_id: userA.id,
        p_status: "suspended",
        p_reason: "   ",
      });
      assertExists(noReasonErr);
      assertStringIncludes(noReasonErr.message, "[VALIDATION_ERROR]");

      // Self-suspension rejected
      const { error: selfSuspendErr } = await adminUser.client.rpc(
        "admin_update_account_status",
        {
          p_target_user_id: adminUser.id,
          p_status: "suspended",
          p_reason: "Self lockout test",
        },
      );
      assertExists(selfSuspendErr);
      assertStringIncludes(selfSuspendErr.message, "[VALIDATION_ERROR]");

      // Admin suspends userA -> rider forced offline + audit log written
      const { data: suspendRes, error: suspendErr } = await adminUser.client.rpc(
        "admin_update_account_status",
        {
          p_target_user_id: userA.id,
          p_status: "suspended",
          p_reason: "Policy violation review",
        },
      );
      assertEquals(suspendErr, null);
      assertEquals(suspendRes.updated, true);
      assertEquals(suspendRes.account_status, "suspended");
      assertEquals(suspendRes.status_reason, "Policy violation review");
      assertExists(suspendRes.audit_log_id);

      // Suspended user can still read get_my_session_context() to see suspension reason,
      // and rider is_online was forced false
      const { data: suspendedCtx, error: suspendedCtxErr } = await userA.client.rpc(
        "get_my_session_context",
      );
      assertEquals(suspendedCtxErr, null);
      assertEquals(suspendedCtx.account_status, "suspended");
      assertEquals(suspendedCtx.profile.status_reason, "Policy violation review");
      assertEquals(suspendedCtx.rider?.is_online, false);

      // Suspended user cannot PATCH profiles (RLS USING filters out 0 rows)
      const { data: suspendedPatchRows, error: suspendedPatchErr } = await userA.client
        .from("profiles")
        .update({ full_name: "Blocked Edit" })
        .eq("id", userA.id)
        .select("id");
      assertEquals(suspendedPatchErr, null);
      assertEquals(suspendedPatchRows?.length ?? 0, 0);

      const { data: profileAfterBlockedPatch } = await adminClient
        .from("profiles")
        .select("full_name")
        .eq("id", userA.id)
        .single();
      assertEquals(profileAfterBlockedPatch?.full_name, "Updated User A");

      // Idempotent re-suspension returns updated: false without error
      const { data: idemRes, error: idemErr } = await adminUser.client.rpc(
        "admin_update_account_status",
        {
          p_target_user_id: userA.id,
          p_status: "suspended",
          p_reason: "Policy violation review",
        },
      );
      assertEquals(idemErr, null);
      assertEquals(idemRes.updated, false);
      assertEquals(idemRes.audit_log_id, null);

      // Admin reactivates userA -> status_reason cleared + audit log written
      const { data: reactivateRes, error: reactivateErr } = await adminUser.client.rpc(
        "admin_update_account_status",
        {
          p_target_user_id: userA.id,
          p_status: "active",
          p_reason: "Review completed",
        },
      );
      assertEquals(reactivateErr, null);
      assertEquals(reactivateRes.updated, true);
      assertEquals(reactivateRes.account_status, "active");
      assertEquals(reactivateRes.status_reason, null);
      assertExists(reactivateRes.audit_log_id);

      // Verify audit_logs row exists
      const { data: auditRows, error: auditErr } = await adminClient
        .from("audit_logs")
        .select("id, actor_id, action, entity_type, entity_id")
        .eq("id", reactivateRes.audit_log_id);
      assertEquals(auditErr, null);
      assertEquals(auditRows?.length, 1);
      assertEquals(auditRows?.[0]?.actor_id, adminUser.id);
      assertEquals(auditRows?.[0]?.action, "account_status_updated");
      assertEquals(auditRows?.[0]?.entity_type, "profile");
      assertEquals(auditRows?.[0]?.entity_id, userA.id);
    });
  } finally {
    if (createdAvatarPaths.length > 0) {
      await adminClient.storage.from("avatars").remove(createdAvatarPaths);
    }
    if (createdRiderIds.length > 0) {
      await adminClient.from("riders").delete().in("id", createdRiderIds);
    }
    for (const uid of createdUserIds) {
      await adminClient.auth.admin.deleteUser(uid);
    }
  }
});
