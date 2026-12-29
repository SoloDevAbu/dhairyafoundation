import { assert, assertEquals, assertExists } from "jsr:@std/assert@1";
import { createClient } from "@supabase/supabase-js";

Deno.test("Community applications, restricted reads, decisions, receipts and camp publication", async () => {
  const url = Deno.env.get("SUPABASE_URL")!;
  const key = Deno.env.get("SUPABASE_ANON_KEY")!;
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const options = { auth: { persistSession: false, autoRefreshToken: false } };
  const service = createClient(url, serviceKey, options);
  const anon = createClient(url, key, options);
  const admin = createClient(url, key, options);
  const marker = crypto.randomUUID();
  const email = marker + "@example.org";
  const password = crypto.randomUUID() + "!a9";
  const phone = "+919" +
    Math.floor(Math.random() * 1e9).toString().padStart(9, "0");
  const { data: { user }, error } = await service.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
  });
  assertEquals(error, null);
  assertExists(user);
  async function submit(name: string, body: object, status = 201) {
    const response = await fetch(
      (Deno.env.get("SUPABASE_FUNCTIONS_URL") || url + "/functions/v1") + "/" +
        name,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          apikey: key,
          "X-Turnstile-Token": "XXXX.DUMMY.TOKEN.XXXX",
        },
        body: JSON.stringify({ ...body, phone, email }),
      },
    );
    const result = await response.json();
    assertEquals(response.status, status, result.error?.code);
    return result.data;
  }
  try {
    assertEquals(
      (await admin.auth.signInWithPassword({ email, password })).error,
      null,
    );
    const form = {
      full_name: "Integration test",
      date_of_birth: "1990-10-11",
      city: "Delhi",
      interests: ["awareness"],
      availability: "weekends",
      motivation: "Community integration test.",
      consent: true,
    };
    const vol = await submit("public-volunteer-application", form);
    assertEquals(vol.status, "pending");
    await submit("public-volunteer-application", form, 409);
    const csr = await submit("public-csr-request", {
      amount: 1500,
      company_name: "Test",
      contact_person: "Integration test",
    });
    assertEquals(csr.status, "new");
    assert((await anon.rpc("create_csr_request", { p_data: {} })).error);
    const decision = { p_id: vol.id, p_status: "approved" };
    assert(
      (await admin.rpc("admin_review_volunteer_application", decision)).error,
    );
    assertEquals(
      (await admin.from("volunteer_applications").select("id").eq("id", vol.id))
        .data,
      [],
    );
    assertEquals(
      (await admin.from("csr_requests").select("id").eq("id", csr.id)).data,
      [],
    );
    assertEquals(
      (await service.from("profiles").update({ role: "admin" }).eq(
        "id",
        user.id,
      )).error,
      null,
    );
    async function rpc(name: string, args: Record<string, unknown>) {
      const { data, error } = await admin.rpc(name, args);
      assertEquals(error, null);
      return data;
    }
    const approved = await rpc("admin_review_volunteer_application", decision);
    assertEquals(approved.status, "approved");
    assertExists(approved.consent_at);
    assert(
      (await admin.rpc("admin_review_volunteer_application", decision)).error,
    );
    const payment = {
      p_id: csr.id,
      p_received_amount_paise: 150000,
      p_received_on: new Date().toISOString().slice(0, 10),
      p_bank_reference: marker,
    };
    assert((await admin.rpc("admin_record_csr_payment", payment)).error);
    assertEquals(
      (await rpc("admin_update_csr_request", {
        p_id: csr.id,
        p_status: "in_discussion",
      })).amount_paise,
      150000,
    );
    assertEquals(
      (await rpc("admin_record_csr_payment", payment)).status,
      "received",
    );
    assert((await admin.rpc("admin_record_csr_payment", payment)).error);
    const camp = await rpc("admin_create_camp", {
      p_data: {
        name: marker,
        kind: "camp",
        date: "2030-01-01",
        start_time: "12:00",
        end_time: "13:00",
        venue: "Test",
        city: "Delhi",
        partner: "Test",
        slots_total: 2,
      },
    });
    const visible = async () =>
      (await anon.from("camps").select("id").eq("id", camp.id)).data;
    assertEquals(await visible(), []);
    await rpc("admin_set_camp_publication", {
      p_id: camp.id,
      p_published: true,
    });
    assertEquals(await visible(), [{ id: camp.id }]);
    await rpc("admin_delete_camp", { p_id: camp.id });
    assertEquals(await visible(), []);
    const audit = await service.from("audit_logs").select("id").eq(
      "entity_id",
      camp.id,
    );
    assertEquals(audit.data?.length, 3);
  } finally {
    const cleanup = await Promise.all([
      service.from("volunteer_applications").delete().eq("email", email),
      service.from("csr_requests").delete().eq("email", email),
      service.from("camps").delete().eq("name", marker),
    ]);
    // Audit actor IDs are immutable. Keep the FK valid while revoking all access.
    const demoted = await service.from("profiles").update({
      role: "user",
      account_status: "deactivated",
    }).eq("id", user.id);
    const deleted = await service.auth.admin.deleteUser(user.id, true);
    assertEquals(demoted.error, null);
    assertEquals(deleted.error, null);
    for (const result of cleanup) assertEquals(result.error, null);
  }
});
