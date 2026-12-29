import { assertEquals, assertRejects } from "jsr:@std/assert@1";
import { aidFixture } from "../aid-fixture.ts";
import {
  aidTrackingSchema,
  medicalAidApplicationSchema,
} from "../../functions/_shared/aid-schema.ts";
import {
  boundedAidBody,
  checkAidFile,
} from "../../functions/_shared/medical-aid.ts";
Deno.test("Aid submission validates costs, ages, consent and rejects injected admin fields", () => {
  assertEquals(
    medicalAidApplicationSchema.parse({ ...aidFixture, phone: "9999999999" }),
    aidFixture,
  );
  for (
    const patch of [
      { amount_requested: 3001 },
      { amount_requested: 999 },
      { patient_age: 121 },
      { status: "approved" },
      { hospital_accepts_transfer: false },
      { information_true: false },
      { verification_consent: false },
    ]
  ) {
    assertEquals(
      medicalAidApplicationSchema.safeParse({ ...aidFixture, ...patch })
        .success,
      false,
    );
  }
  assertEquals(
    aidTrackingSchema.safeParse({
      reference: "AID-2027-10000",
      phone: aidFixture.phone,
    }).success,
    true,
  );
});
Deno.test("Aid file signatures must match declared types", async () => {
  await checkAidFile(
    new File(["%PDF-1.7"], "ok.pdf", { type: "application/pdf" }),
  );
  await assertRejects(() =>
    checkAidFile(new File(["fake"], "bad.pdf", { type: "application/pdf" }))
  );
  await assertRejects(() =>
    checkAidFile(
      new File([new Uint8Array(5242881)], "huge.png", { type: "image/png" }),
    )
  );
});
Deno.test("WebP signature uses binary offsets for RIFF length", async () => {
  const valid = new Uint8Array([
    82,
    73,
    70,
    70,
    194,
    162,
    0,
    0,
    87,
    69,
    66,
    80,
  ]);
  await checkAidFile(new File([valid], "test.webp", { type: "image/webp" }));
  valid[8] = 0;
  await assertRejects(() =>
    checkAidFile(new File([valid], "test.webp", { type: "image/webp" }))
  );
});
Deno.test("Chunked aid requests respect actual byte count even with spoofed lengths", async () => {
  function body(length?: string) {
    const stream = new ReadableStream<Uint8Array>({
      start(c) {
        c.enqueue(new Uint8Array(3));
        c.enqueue(new Uint8Array(2));
        c.close();
      },
    });
    return new Request("https://example.org/", {
      method: "POST",
      headers: length ? { "Content-Length": length } : {},
      body: stream,
    });
  }
  assertEquals((await boundedAidBody(body(), 5).arrayBuffer()).byteLength, 5);
  for (const length of [undefined, "1"]) {
    await assertRejects(
      () => boundedAidBody(body(length), 4).text(),
      Error,
      "Invalid application",
    );
  }
});
