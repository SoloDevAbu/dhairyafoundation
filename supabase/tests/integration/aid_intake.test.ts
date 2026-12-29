import { assertEquals, assertMatch } from "jsr:@std/assert@1";
import { createClient } from "@supabase/supabase-js";
import { aidFixture } from "../aid-fixture.ts";

Deno.test("Guest aid intake stores private files and tracking requires both factors", async () => {
  const url = Deno.env.get("SUPABASE_URL")!;
  const anon = Deno.env.get("SUPABASE_ANON_KEY")!;
  const service = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const headers = {
    apikey: anon,
    "X-Turnstile-Token": "XXXX.DUMMY.TOKEN.XXXX",
  };
  const phone = "+919" +
    crypto.getRandomValues(new Uint32Array(1))[0]!.toString().padStart(10, "0")
      .slice(-9);
  const multipart = new FormData();
  multipart.set("payload", JSON.stringify({ ...aidFixture, phone }));
  for (const kind of ["cost_estimate", "medical_reports", "id_income_proof"]) {
    multipart.set(
      kind,
      new Blob(["%PDF-1.4\n%%EOF"], { type: "application/pdf" }),
      "sample.pdf",
    );
  }
  const base = Deno.env.get("SUPABASE_FUNCTIONS_URL") || url + "/functions/v1";
  const res = await fetch(base + "/public-aid-application", {
    method: "POST",
    headers,
    body: multipart,
  });
  const result = await res.json();
  assertEquals(res.status, 201, result.error?.code);
  const reference = result.data.reference;
  assertMatch(reference, /^AID-\d{4}-\d{4,}$/);
  const { data: app, error } = await service.from("medical_aid_applications")
    .select("id,medical_aid_documents(storage_path)").eq("reference", reference)
    .single();
  assertEquals(error, null);
  const paths = app!.medical_aid_documents.map((
    doc: { storage_path: string },
  ) => doc.storage_path);
  try {
    assertEquals(paths.length, 3);
    const guest = createClient(url, anon);
    const download = await guest.storage.from("medical-aid-documents").download(
      paths[0]!,
    );
    assertEquals(download.data, null);
    async function track(id: string, mobile: string) {
      const r = await fetch(base + "/public-track-aid-application", {
        method: "POST",
        headers: { ...headers, "Content-Type": "application/json" },
        body: JSON.stringify({ reference: id, phone: mobile }),
      });
      const json = await r.json();
      return [r.status, json.data ?? json.error.code] as const;
    }
    const [status, data] = await track(reference, phone);
    assertEquals(status, 200);
    assertEquals(Object.keys(data).sort(), [
      "created_at",
      "paid_on",
      "reference",
      "status",
      "updated_at",
    ]);
    assertEquals(data.status, "new");
    const mismatch = await track(reference, phone.replace("+919", "+918"));
    assertEquals(mismatch, [404, "NOT_FOUND"]);
    assertEquals(await track("AID-1900-0001", phone), mismatch);
  } finally {
    const removed = await service.storage.from("medical-aid-documents").remove(
      paths,
    );
    const deleted = await service.from("medical_aid_applications").delete().eq(
      "id",
      app!.id,
    );
    assertEquals(removed.error, null);
    assertEquals(deleted.error, null);
  }
});
