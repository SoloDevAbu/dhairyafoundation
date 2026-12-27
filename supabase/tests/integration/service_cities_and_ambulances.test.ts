import {
  assertEquals,
  assertExists,
  assertStringIncludes,
} from "jsr:@std/assert@1";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

interface TestEnv {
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

function resolveTestEnv(): TestEnv {
  const apiUrl = Deno.env.get("SUPABASE_URL")?.trim() ?? "";
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY")?.trim() ?? "";
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")?.trim() ??
    "";

  if (!apiUrl || !anonKey || !serviceRoleKey) {
    throw new Error(
      "Missing SUPABASE_URL, SUPABASE_ANON_KEY, or SUPABASE_SERVICE_ROLE_KEY in test environment.",
    );
  }

  return { apiUrl, anonKey, serviceRoleKey };
}

interface UserSession {
  id: string;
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
    client,
  };
}

Deno.test("Phase 12 E2E: Service Cities, Ambulance Profiles & Driver Rates (12.1–12.3)", async (t) => {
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
  const createdCityCodes: string[] = [];

  try {
    const userA = await createUserSession(env, adminClient, {
      email: `p12-usera-${runSuffix}@example.test`,
      fullName: "Phase12 User A",
    });
    createdUserIds.push(userA.id);

    const driverA = await createUserSession(env, adminClient, {
      email: `p12-drivera-${runSuffix}@example.test`,
      fullName: "Phase12 Driver A",
    });
    createdUserIds.push(driverA.id);

    const adminUser = await createUserSession(env, adminClient, {
      email: `p12-admin-${runSuffix}@example.test`,
      fullName: "Phase12 Admin",
      role: "admin",
    });
    createdUserIds.push(adminUser.id);

    await t.step(
      "12.1a list_service_cities and resolve_service_city resolve Pune even when Mumbai has no driver coverage",
      async () => {
        // Anonymous callers are rejected
        const { error: anonListErr } = await anonClient.rpc(
          "list_service_cities",
        );
        assertExists(anonListErr);

        const { error: anonResolveErr } = await anonClient.rpc(
          "resolve_service_city",
          {
            p_pickup_lat: 18.5204,
            p_pickup_lng: 73.8567,
          },
        );
        assertExists(anonResolveErr);

        // Signed-in user can list active cities
        const { data: citiesRes, error: citiesErr } = await userA.client.rpc(
          "list_service_cities",
        );
        assertEquals(citiesErr, null);
        const codes = (citiesRes.items as Array<{ code: string }>).map((c) =>
          c.code
        );
        assertEquals(codes.includes("pune"), true);
        assertEquals(codes.includes("mumbai"), true);

        // Pune pickup resolves to pune even though Mumbai has 0 driver memberships
        const { data: puneCity, error: puneErr } = await userA.client.rpc(
          "resolve_service_city",
          {
            p_pickup_lat: 18.5204,
            p_pickup_lng: 73.8567,
          },
        );
        assertEquals(puneErr, null);
        assertEquals(puneCity.code, "pune");
        assertEquals(puneCity.label, "Pune");
        assertExists(puneCity.id);

        // Invalid coordinates return VALIDATION_ERROR
        const { error: badCoordErr } = await userA.client.rpc(
          "resolve_service_city",
          {
            p_pickup_lat: 91.5,
            p_pickup_lng: 73.8567,
          },
        );
        assertExists(badCoordErr);
        assertStringIncludes(badCoordErr.message, "[VALIDATION_ERROR]");

        // Outside all active cities (Nagpur) returns UNSUPPORTED_PICKUP
        const { error: outsideErr } = await userA.client.rpc(
          "resolve_service_city",
          {
            p_pickup_lat: 21.1458,
            p_pickup_lng: 79.0882,
          },
        );
        assertExists(outsideErr);
        assertStringIncludes(outsideErr.message, "[UNSUPPORTED_PICKUP]");
      },
    );

    await t.step(
      "12.1b Overlapping active boundaries return AMBIGUOUS_CITY while inactive overlaps are ignored",
      async () => {
        const code1 = `ov1-${runSuffix}`;
        const code2 = `ov2-${runSuffix}`;
        createdCityCodes.push(code1, code2);

        // Two synthetic overlapping test polygons around (16.50, 75.50)
        const { data: insertedCities, error: insErr } = await adminClient
          .from("service_cities")
          .insert([
            {
              code: code1,
              label: `Overlap Test 1 ${runSuffix}`,
              is_active: true,
              boundary: "SRID=4326;POLYGON((75.40 16.40, 75.60 16.40, 75.60 16.60, 75.40 16.60, 75.40 16.40))",
            },
            {
              code: code2,
              label: `Overlap Test 2 ${runSuffix}`,
              is_active: true,
              boundary: "SRID=4326;POLYGON((75.45 16.45, 75.65 16.45, 75.65 16.65, 75.45 16.65, 75.45 16.45))",
            },
          ])
          .select("id, code");
        assertEquals(insErr, null);
        assertEquals(insertedCities?.length, 2);

        // Overlapping pin returns AMBIGUOUS_CITY
        const { error: ambigErr } = await userA.client.rpc(
          "resolve_service_city",
          {
            p_pickup_lat: 16.50,
            p_pickup_lng: 75.50,
          },
        );
        assertExists(ambigErr);
        assertStringIncludes(ambigErr.message, "[AMBIGUOUS_CITY]");

        // Deactivate code2 -> non-admin cannot read inactive city via RLS, admin can, and pin resolves uniquely to code1
        const { error: deactErr } = await adminClient
          .from("service_cities")
          .update({ is_active: false })
          .eq("code", code2);
        assertEquals(deactErr, null);

        const { data: userVisibleInactive } = await userA.client
          .from("service_cities")
          .select("code")
          .eq("code", code2);
        assertEquals(userVisibleInactive?.length ?? 0, 0);

        const { data: adminVisibleInactive } = await adminUser.client
          .from("service_cities")
          .select("code")
          .eq("code", code2);
        assertEquals(adminVisibleInactive?.length, 1);

        const { data: resolvedSingle, error: singleErr } = await userA.client
          .rpc(
            "resolve_service_city",
            {
              p_pickup_lat: 16.50,
              p_pickup_lng: 75.50,
            },
          );
        assertEquals(singleErr, null);
        assertEquals(resolvedSingle.code, code1);
      },
    );

    await t.step(
      "12.1c driver_service_locations enforces unique (rider_id, city_id) and scoped RLS without client writes",
      async () => {
        const { data: puneCity } = await adminClient
          .from("service_cities")
          .select("id")
          .eq("code", "pune")
          .single();
        assertExists(puneCity);

        const { data: riderRow, error: riderErr } = await adminClient
          .from("riders")
          .insert({
            user_id: driverA.id,
            approval_status: "pending",
            vehicle_number: `MH12P12${runSuffix.slice(0, 4).toUpperCase()}`,
            vehicle_type: "basic_life_support",
            driving_license_number: `DL-P12-${runSuffix.toUpperCase()}`,
          })
          .select("id")
          .single();
        assertEquals(riderErr, null);
        assertExists(riderRow);
        createdRiderIds.push(riderRow.id);

        const { error: locInsErr } = await adminClient
          .from("driver_service_locations")
          .insert({
            rider_id: riderRow.id,
            city_id: puneCity.id,
            approval_status: "approved",
            is_active: true,
          });
        assertEquals(locInsErr, null);

        // Duplicate membership for same (rider_id, city_id) is blocked
        const { error: dupLocErr } = await adminClient
          .from("driver_service_locations")
          .insert({
            rider_id: riderRow.id,
            city_id: puneCity.id,
            approval_status: "approved",
            is_active: true,
          });
        assertExists(dupLocErr);
        assertEquals(dupLocErr.code, "23505");

        // Driver reads own membership; other user cannot; admin reads all; client insert fails
        const { data: ownLocs } = await driverA.client
          .from("driver_service_locations")
          .select("id")
          .eq("rider_id", riderRow.id);
        assertEquals(ownLocs?.length, 1);

        const { data: otherLocs } = await userA.client
          .from("driver_service_locations")
          .select("id")
          .eq("rider_id", riderRow.id);
        assertEquals(otherLocs?.length ?? 0, 0);

        const { data: adminLocs } = await adminUser.client
          .from("driver_service_locations")
          .select("id")
          .eq("rider_id", riderRow.id);
        assertEquals(adminLocs?.length, 1);

        const { error: clientWriteCityErr } = await userA.client
          .from("service_cities")
          .insert({
            code: `hack-${runSuffix}`,
            label: "Hack City",
            boundary: "SRID=4326;POLYGON((70 10, 71 10, 71 11, 70 11, 70 10))",
          });
        assertExists(clientWriteCityErr);

        const { error: clientWriteMemErr } = await driverA.client
          .from("driver_service_locations")
          .insert({
            rider_id: riderRow.id,
            city_id: puneCity.id,
          });
        assertExists(clientWriteMemErr);
      },
    );

    await t.step(
      "12.2a ensure_pending_rider_identity allocates owned pending identity without granting active privileges",
      async () => {
        const applicant = await createUserSession(env, adminClient, {
          email: `p12-app-${runSuffix}@example.test`,
          fullName: "Phase12 Applicant",
        });
        createdUserIds.push(applicant.id);

        // Anon caller is rejected
        const { error: anonErr } = await anonClient.rpc(
          "ensure_pending_rider_identity",
        );
        assertExists(anonErr);

        // First call creates pending identity with requests_enabled=false, is_online=false
        const { data: firstCall, error: firstErr } = await applicant.client.rpc(
          "ensure_pending_rider_identity",
        );
        assertEquals(firstErr, null);
        assertEquals(firstCall.created, true);
        assertEquals(firstCall.approval_status, "pending");
        assertEquals(firstCall.requests_enabled, false);
        assertEquals(firstCall.is_online, false);
        assertExists(firstCall.rider_id);
        createdRiderIds.push(firstCall.rider_id as string);

        // Second call is idempotent
        const { data: secondCall, error: secondErr } = await applicant.client
          .rpc("ensure_pending_rider_identity");
        assertEquals(secondErr, null);
        assertEquals(secondCall.created, false);
        assertEquals(secondCall.rider_id, firstCall.rider_id);

        // No active driver privileges granted
        const { data: eligible } = await adminClient.rpc(
          "is_rider_dispatch_eligible",
          { p_rider_id: firstCall.rider_id },
        );
        assertEquals(eligible, false);

        const { error: onlineErr } = await applicant.client.rpc(
          "set_rider_online_status",
          { p_is_online: true },
        );
        assertExists(onlineErr);
        assertStringIncludes(onlineErr.message, "[RIDER_NOT_APPROVED]");

        // Direct update of protected governance columns fails
        const { error: tamperErr } = await applicant.client
          .from("riders")
          .update({ requests_enabled: true })
          .eq("id", firstCall.rider_id);
        assertExists(tamperErr);
      },
    );

    await t.step(
      "12.2b list_facilities and register_ambulance support basic, medium, and advanced with separate facility sets",
      async () => {
        const applicantA = await createUserSession(env, adminClient, {
          email: `p12-appa-${runSuffix}@example.test`,
          fullName: "Phase12 Fleet Owner A",
        });
        createdUserIds.push(applicantA.id);

        const { data: facRes, error: facErr } = await applicantA.client.rpc(
          "list_facilities",
        );
        assertEquals(facErr, null);
        const facilities = facRes.items as Array<{
          id: string;
          code: string;
          label: string;
        }>;
        const facByCode = new Map(facilities.map((f) => [f.code, f.id]));
        const stretcherId = facByCode.get("stretcher");
        const firstAidId = facByCode.get("first_aid");
        const oxygenId = facByCode.get("oxygen");
        const suctionId = facByCode.get("suction");
        const ecgId = facByCode.get("ecg_monitor");
        const ventilatorId = facByCode.get("ventilator");
        assertExists(stretcherId);
        assertExists(firstAidId);
        assertExists(oxygenId);
        assertExists(suctionId);
        assertExists(ecgId);
        assertExists(ventilatorId);

        // Register Basic ambulance (first vehicle -> auto primary, allocates pending rider identity)
        const basicRegRaw = `mh-12 b1 ${runSuffix.slice(0, 4)}`;
        const { data: basicRes, error: basicErr } = await applicantA.client.rpc(
          "register_ambulance",
          {
            p_registration_number: basicRegRaw,
            p_model: "Maruti Eeco",
            p_category: "basic",
            p_facility_ids: [stretcherId, firstAidId],
          },
        );
        assertEquals(basicErr, null);
        assertEquals(
          basicRes.ambulance.registration_number,
          `MH12B1${runSuffix.slice(0, 4).toUpperCase()}`,
        );
        assertEquals(basicRes.ambulance.category, "basic");
        assertEquals(basicRes.ambulance.review_status, "pending");
        assertEquals(basicRes.ambulance.is_primary, true);
        assertEquals(basicRes.facilities.length, 2);
        createdRiderIds.push(basicRes.ambulance.rider_id as string);

        // Register Medium ambulance with distinct facilities (auto non-primary)
        const { data: mediumRes, error: mediumErr } = await applicantA.client
          .rpc("register_ambulance", {
            p_registration_number: `MH12M2${runSuffix.slice(0, 4).toUpperCase()}`,
            p_model: "Tata Winger",
            p_category: "medium",
            p_facility_ids: [oxygenId, suctionId],
          });
        assertEquals(mediumErr, null);
        assertEquals(mediumRes.ambulance.category, "medium");
        assertEquals(mediumRes.ambulance.is_primary, false);
        assertEquals(mediumRes.facilities.length, 2);
        assertEquals(
          (mediumRes.facilities as Array<{ code: string }>).map((f) => f.code)
            .sort(),
          ["oxygen", "suction"],
        );

        // Register Advanced ambulance with distinct facilities
        const { data: advRes, error: advErr } = await applicantA.client.rpc(
          "register_ambulance",
          {
            p_registration_number: `MH12A3${runSuffix.slice(0, 4).toUpperCase()}`,
            p_model: "Force Traveller ICU",
            p_category: "advanced",
            p_facility_ids: [oxygenId, ecgId, ventilatorId],
          },
        );
        assertEquals(advErr, null);
        assertEquals(advRes.ambulance.category, "advanced");
        assertEquals(advRes.ambulance.is_primary, false);
        assertEquals(advRes.facilities.length, 3);

        // Reject duplicate registration (even with spaces/lowercase) by same owner
        const { error: sameOwnerDupErr } = await applicantA.client.rpc(
          "register_ambulance",
          {
            p_registration_number: `mh 12-b1 ${runSuffix.slice(0, 4)}`,
            p_model: "Duplicate Basic",
            p_category: "basic",
            p_facility_ids: [stretcherId],
          },
        );
        assertExists(sameOwnerDupErr);
        assertStringIncludes(sameOwnerDupErr.message, "[CONFLICT]");

        // Reject duplicate active/pending primary via p_is_primary = true
        const { error: dupPrimaryErr } = await applicantA.client.rpc(
          "register_ambulance",
          {
            p_registration_number: `MH12P9${runSuffix.slice(0, 4).toUpperCase()}`,
            p_model: "Second Primary Attempt",
            p_category: "medium",
            p_facility_ids: [oxygenId],
            p_is_primary: true,
          },
        );
        assertExists(dupPrimaryErr);
        assertStringIncludes(dupPrimaryErr.message, "[CONFLICT]");

        // Another driver cannot claim the same normalized registration or edit owner A's ambulance
        const applicantB = await createUserSession(env, adminClient, {
          email: `p12-appb-${runSuffix}@example.test`,
          fullName: "Phase12 Fleet Owner B",
        });
        createdUserIds.push(applicantB.id);

        const { error: crossClaimErr } = await applicantB.client.rpc(
          "register_ambulance",
          {
            p_registration_number: `mh12-b1-${runSuffix.slice(0, 4)}`,
            p_model: "Hijack Attempt",
            p_category: "basic",
            p_facility_ids: [stretcherId],
          },
        );
        assertExists(crossClaimErr);
        assertStringIncludes(crossClaimErr.message, "[CONFLICT]");

        const { data: appBIdentity } = await applicantB.client.rpc(
          "ensure_pending_rider_identity",
        );
        createdRiderIds.push(appBIdentity.rider_id as string);

        const { error: crossEditErr } = await applicantB.client.rpc(
          "register_ambulance",
          {
            p_registration_number: `MH12B9${runSuffix.slice(0, 4).toUpperCase()}`,
            p_model: "Cross Edit Attempt",
            p_category: "basic",
            p_facility_ids: [stretcherId],
            p_ambulance_id: basicRes.ambulance.id,
          },
        );
        assertExists(crossEditErr);
        assertStringIncludes(crossEditErr.message, "[FORBIDDEN]");

        // DB partial unique index rejects two approved primary ambulances for the same rider
        const { error: approveFirstErr } = await adminClient
          .from("ambulances")
          .update({ review_status: "approved" })
          .eq("id", basicRes.ambulance.id);
        assertEquals(approveFirstErr, null);

        const { error: dbDupApprovedPrimaryErr } = await adminClient
          .from("ambulances")
          .update({ review_status: "approved", is_primary: true })
          .eq("id", mediumRes.ambulance.id);
        assertExists(dbDupApprovedPrimaryErr);
        assertEquals(dbDupApprovedPrimaryErr.code, "23505");

        // Owner editing an approved ambulance via p_ambulance_id resets review_status to pending
        const { data: revalRes, error: revalErr } = await applicantA.client.rpc(
          "register_ambulance",
          {
            p_registration_number: basicRes.ambulance.registration_number,
            p_model: "Maruti Eeco Updated",
            p_category: "basic",
            p_facility_ids: [stretcherId],
            p_ambulance_id: basicRes.ambulance.id,
          },
        );
        assertEquals(revalErr, null);
        assertEquals(revalRes.ambulance.review_status, "pending");
        assertEquals(revalRes.ambulance.model, "Maruti Eeco Updated");
        assertEquals(revalRes.facilities.length, 1);
      },
    );

    await t.step(
      "12.2c Legacy vehicle identifiers queue for pending review without category inference and preserve historical vehicle_type",
      async () => {
        const legacyDriver = await createUserSession(env, adminClient, {
          email: `p12-legacy-${runSuffix}@example.test`,
          fullName: "Phase12 Legacy Driver",
        });
        createdUserIds.push(legacyDriver.id);

        const legacyVehicleNum = `AS-11-LG-${runSuffix.slice(0, 4).toUpperCase()}`;
        const { data: legacyRider, error: lrErr } = await adminClient
          .from("riders")
          .insert({
            user_id: legacyDriver.id,
            approval_status: "approved",
            vehicle_number: legacyVehicleNum,
            vehicle_type: "basic_life_support",
            vehicle_model: "Legacy Bolero",
            driving_license_number: `DL-LG-${runSuffix.toUpperCase()}`,
          })
          .select("id, vehicle_type")
          .single();
        assertEquals(lrErr, null);
        assertExists(legacyRider);
        createdRiderIds.push(legacyRider.id);

        const { data: enqueueRes, error: enqueueErr } = await adminUser.client
          .rpc("enqueue_legacy_vehicles_for_review");
        assertEquals(enqueueErr, null);
        assertEquals(enqueueRes.enqueued_riders_count >= 1, true);

        const { data: reviewRow, error: revErr } = await legacyDriver.client
          .from("legacy_vehicle_reviews")
          .select("*")
          .eq("rider_id", legacyRider.id)
          .single();
        assertEquals(revErr, null);
        assertEquals(reviewRow.legacy_vehicle_number, legacyVehicleNum);
        assertEquals(reviewRow.legacy_vehicle_type, "basic_life_support");
        assertEquals(reviewRow.review_status, "pending");
        assertEquals(reviewRow.assigned_category, null);
        assertEquals(reviewRow.mapped_ambulance_id, null);

        // Historical vehicle_type on riders remains untouched
        const { data: riderCheck } = await adminClient
          .from("riders")
          .select("vehicle_type")
          .eq("id", legacyRider.id)
          .single();
        assertEquals(riderCheck?.vehicle_type, "basic_life_support");

        // Non-admin cannot invoke enqueue_legacy_vehicles_for_review
        const { error: nonAdminEnqueueErr } = await userA.client.rpc(
          "enqueue_legacy_vehicles_for_review",
        );
        assertExists(nonAdminEnqueueErr);
        assertStringIncludes(nonAdminEnqueueErr.message, "[FORBIDDEN]");
      },
    );

    await t.step(
      "12.3a update_driver_rate validates positive integers, blocks zero/negative/suspended/direct PATCH, and allows pending applicants",
      async () => {
        const rateApplicant = await createUserSession(env, adminClient, {
          email: `p12-rate1-${runSuffix}@example.test`,
          fullName: "Phase12 Rate Applicant 1",
        });
        createdUserIds.push(rateApplicant.id);

        // Anon caller is rejected
        const { error: anonRateErr } = await anonClient.rpc(
          "update_driver_rate",
          { p_rate_paise_per_km: 2000 },
        );
        assertExists(anonRateErr);

        // Zero and negative rates are rejected with INVALID_RATE
        for (const badRate of [0, -1, -2500]) {
          const { error: badErr } = await rateApplicant.client.rpc(
            "update_driver_rate",
            { p_rate_paise_per_km: badRate },
          );
          assertExists(badErr);
          assertStringIncludes(badErr.message, "[INVALID_RATE]");
        }

        // Pending applicant can save positive rate without gaining active driver privileges
        const { data: savedRate, error: saveErr } = await rateApplicant.client
          .rpc("update_driver_rate", { p_rate_paise_per_km: 1850 });
        assertEquals(saveErr, null);
        assertEquals(savedRate.rate_paise_per_km, 1850);
        assertEquals(savedRate.approval_status, "pending");
        assertEquals(savedRate.requests_enabled, false);
        assertExists(savedRate.rider_id);
        createdRiderIds.push(savedRate.rider_id as string);

        // Idempotent replay with same key succeeds; mismatched key raises IDEMPOTENCY_CONFLICT
        const idemKey = crypto.randomUUID();
        const { data: idem1, error: idemErr1 } = await rateApplicant.client.rpc(
          "update_driver_rate",
          { p_rate_paise_per_km: 2000, p_idempotency_key: idemKey },
        );
        assertEquals(idemErr1, null);
        assertEquals(idem1.rate_paise_per_km, 2000);

        const { data: idem2, error: idemErr2 } = await rateApplicant.client.rpc(
          "update_driver_rate",
          { p_rate_paise_per_km: 2000, p_idempotency_key: idemKey },
        );
        assertEquals(idemErr2, null);
        assertEquals(idem2.rate_paise_per_km, 2000);

        const { error: idemConflictErr } = await rateApplicant.client.rpc(
          "update_driver_rate",
          { p_rate_paise_per_km: 2100, p_idempotency_key: idemKey },
        );
        assertExists(idemConflictErr);
        assertStringIncludes(idemConflictErr.message, "[IDEMPOTENCY_CONFLICT]");

        // Direct PostgREST update of rate_paise_per_km is blocked by column guard
        const { error: directPatchErr } = await rateApplicant.client
          .from("riders")
          .update({ rate_paise_per_km: 9999 })
          .eq("id", savedRate.rider_id);
        assertExists(directPatchErr);

        // Suspended driver cannot update rate
        const { error: suspErr } = await adminUser.client.rpc(
          "admin_set_rider_status",
          {
            p_rider_id: savedRate.rider_id,
            p_approval_status: "suspended",
            p_reason: "Rate edit suspension test",
          },
        );
        assertEquals(suspErr, null);

        const { error: suspRateErr } = await rateApplicant.client.rpc(
          "update_driver_rate",
          { p_rate_paise_per_km: 2200 },
        );
        assertExists(suspRateErr);
        assertStringIncludes(suspRateErr.message, "[FORBIDDEN]");
      },
    );

    await t.step(
      "12.3b Two drivers save independent rates for the same route, cross-driver edits are blocked, and legacy service_settings pricing stays intact",
      async () => {
        const driverOne = await createUserSession(env, adminClient, {
          email: `p12-rate-d1-${runSuffix}@example.test`,
          fullName: "Phase12 Rate Driver 1",
        });
        createdUserIds.push(driverOne.id);

        const driverTwo = await createUserSession(env, adminClient, {
          email: `p12-rate-d2-${runSuffix}@example.test`,
          fullName: "Phase12 Rate Driver 2",
        });
        createdUserIds.push(driverTwo.id);

        const { data: settingsBefore } = await adminClient
          .from("service_settings")
          .select("per_km_rate_paise, base_fare_paise, minimum_fare_paise")
          .eq("id", 1)
          .single();

        const { data: d1Res, error: d1Err } = await driverOne.client.rpc(
          "update_driver_rate",
          { p_rate_paise_per_km: 1800 },
        );
        assertEquals(d1Err, null);
        createdRiderIds.push(d1Res.rider_id as string);

        const { data: d2Res, error: d2Err } = await driverTwo.client.rpc(
          "update_driver_rate",
          { p_rate_paise_per_km: 2450 },
        );
        assertEquals(d2Err, null);
        createdRiderIds.push(d2Res.rider_id as string);

        // Driver 1 cannot read or overwrite Driver 2's rider row via PostgREST
        const { data: crossRead } = await driverOne.client
          .from("riders")
          .select("id, rate_paise_per_km")
          .eq("id", d2Res.rider_id);
        assertEquals(crossRead?.length ?? 0, 0);

        const { data: crossPatchRows } = await driverOne.client
          .from("riders")
          .update({ vehicle_model: "Cross Tamper" })
          .eq("id", d2Res.rider_id)
          .select("id");
        assertEquals(crossPatchRows?.length ?? 0, 0);

        // Verify both drivers retained their distinct rates
        const { data: d1Check } = await driverOne.client.rpc(
          "get_my_session_context",
        );
        const { data: d2Check } = await driverTwo.client.rpc(
          "get_my_session_context",
        );
        assertEquals(d1Check.rider.rate_paise_per_km, 1800);
        assertEquals(d2Check.rider.rate_paise_per_km, 2450);

        // Global service_settings pricing fields remain untouched for legacy rides
        const { data: settingsAfter } = await adminClient
          .from("service_settings")
          .select("per_km_rate_paise, base_fare_paise, minimum_fare_paise")
          .eq("id", 1)
          .single();
        assertEquals(settingsAfter, settingsBefore);
      },
    );
  } finally {
    if (createdRiderIds.length > 0) {
      await adminClient
        .from("legacy_vehicle_reviews")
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
      await adminClient.from("riders").delete().in("id", createdRiderIds);
    }
    if (createdCityCodes.length > 0) {
      await adminClient
        .from("service_cities")
        .delete()
        .in("code", createdCityCodes);
    }
    for (const uid of createdUserIds) {
      await adminClient.auth.admin.deleteUser(uid);
    }
  }
});
