import { assertEquals, assertExists, assertMatch } from "jsr:@std/assert@1";
import { createClient } from "@supabase/supabase-js";
import { aidFixture } from "../aid-fixture.ts";

Deno.test("Aid admin transitions, private files, replacement replay, hospital-only settlement", async () => {
  const url = Deno.env.get("SUPABASE_URL")!;
  const options = { auth: { persistSession: false, autoRefreshToken: false } };
  const db = createClient(
    url,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    options,
  );
  const caller = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!, options);
  const email = crypto.randomUUID() + "@example.com",
    password = crypto.randomUUID() + "Ab!";
  const user = await db.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { full_name: "Aid test" },
  });
  assertExists(user.data.user);
  const uid = user.data.user.id;
  let ref: string | undefined;
  try {
    const file = () => ({
      storage_path: crypto.randomUUID(),
      file_name: "test.pdf",
      mime_type: "application/pdf",
      size_bytes: 17,
    });
    const payload = {
      p_form: aidFixture,
      p_documents: ["cost_estimate", "medical_reports", "id_income_proof"].map(
        (kind) => ({ ...file(), kind }),
      ),
      p_user_id: uid,
    };
    assertExists(
      (await caller.rpc("create_medical_aid_application", payload)).error,
    );
    assertExists(
      (await db.rpc("create_medical_aid_application", {
        ...payload,
        p_documents: [],
      })).error,
    );
    const created = await db.rpc("create_medical_aid_application", payload);
    assertEquals(created.error, null);
    ref = created.data.reference as string;
    assertMatch(ref, /^AID-\d{4}-\d{4,}$/);
    assertEquals(
      (await caller.auth.signInWithPassword({ email, password })).error,
      null,
    );
    const cases = () =>
      caller.from("medical_aid_applications").select(
        "id,status,amount_requested_paise",
      ).eq("reference", ref!);
    assertEquals((await cases()).data, []);
    const id = (await db.from("medical_aid_applications").select("id").eq(
      "reference",
      ref,
    ).single()).data!.id;
    const review = (p_action: string, p_data: Record<string, unknown> = {}) =>
      caller.rpc("admin_review_medical_aid", { p_id: id, p_action, p_data });
    assertExists((await review("verify")).error);
    assertEquals(
      (await db.from("profiles").update({ role: "admin" }).eq("id", uid)).error,
      null,
    );
    assertEquals((await cases()).data?.[0]?.amount_requested_paise, 200000);
    assertEquals((await review("verify")).error, null);
    assertExists((await review("committee_review")).error);
    const docs = () =>
      caller.from("medical_aid_documents").select("id").eq("application_id", id)
        .eq("status", "pending");
    const rejected = await review("reject_file", {
      document_id: (await docs()).data![0]!.id,
    });
    assertEquals(rejected.error, null);
    const replace = () =>
      db.rpc("replace_medical_aid_document", {
        p_reference: ref,
        p_phone: aidFixture.phone,
        p_token: rejected.data.replacement_token,
        p_file: file(),
      });
    assertEquals((await replace()).error, null);
    assertExists((await replace()).error);
    for (const doc of (await docs()).data!) {
      assertEquals(
        (await review("verify_file", { document_id: doc.id })).error,
        null,
      );
    }
    assertEquals(
      (await review("checklist", {
        hospital: true,
        income: true,
        identity: true,
      })).error,
      null,
    );
    assertEquals((await review("committee_review")).error, null);
    assertExists((await review("approved", { amount_paise: 300000 })).error);
    assertEquals(
      (await review("partially_approved", { amount_paise: 100000 })).error,
      null,
    );
    assertExists((await review("close")).error);
    const payment = {
      amount_paise: 100000,
      bank_reference: crypto.randomUUID(),
      paid_on: new Date(Date.now() + 19800000).toISOString().slice(0, 10),
    };
    assertEquals(
      (await review("record_hospital_payment", payment)).error,
      null,
    );
    assertExists((await review("record_hospital_payment", payment)).error);
    assertEquals((await review("close")).data.status, "closed");
  } finally {
    // Immutable audit records retain the actor ID. Demote before soft deletion.
    assertEquals(
      (await db.from("profiles").update({ role: "user" }).eq("id", uid)).error,
      null,
    );
    assertEquals((await db.auth.admin.deleteUser(uid, true)).error, null);
    if (ref) {
      assertEquals(
        (await db.from("medical_aid_applications").delete().eq(
          "reference",
          ref,
        )).error,
        null,
      );
    }
  }
});
