import { createServiceClient, requireAuthenticatedUser } from "./supabase.ts";
import { getRequiredEnv } from "./env.ts";
import { createEdgeHandler } from "./handler.ts";
import { jsonSuccess } from "./response.ts";
import { AppError, parsePgError } from "./errors.ts";
import { enforceRateLimit, extractClientIp } from "./rate-limit.ts";
import { verifyTurnstileToken } from "./turnstile.ts";
import {
  aidReplacementSchema,
  aidTrackingSchema,
  medicalAidApplicationSchema,
} from "./aid-schema.ts";

function invalid(): never {
  throw new AppError("VALIDATION_ERROR", "Invalid application or document.");
}
function missing(): never {
  throw new AppError("NOT_FOUND", "Application not found.");
}

export async function checkAidFile(file: File) {
  if (
    !file.size || file.size > 5 * 1024 * 1024 || file.name.length > 255 ||
    !file.name || /[\u0000-\u001f/\\]/.test(file.name)
  ) invalid();
  const bytes = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  const starts = (...s: number[]) => s.every((n, i) => bytes[i] === n);
  // RIFF length bytes can form multibyte UTF-8 sequences. Preserve byte offsets.
  const ascii = String.fromCharCode(...bytes);
  const matches: Record<string, boolean> = {
    "application/pdf": ascii.startsWith("%PDF-"),
    "image/png": starts(137, 80, 78, 71, 13, 10, 26, 10),
    "image/jpeg": starts(255, 216, 255),
    "image/webp": ascii.startsWith("RIFF") && ascii.slice(8) === "WEBP",
  };
  if (matches[file.type] !== true) invalid();
}

function decode(s: unknown): unknown {
  if (typeof s !== "string" || s.length > 32768) invalid();
  try {
    return JSON.parse(s);
  } catch {
    invalid();
  }
}

export function boundedAidBody(req: Request, maxBytes: number): Response {
  if (!req.body || Number(req.headers.get("Content-Length")) > maxBytes) {
    invalid();
  }
  let received = 0;
  const stream = req.body.pipeThrough(
    new TransformStream<Uint8Array, Uint8Array>({
      transform(chunk, controller) {
        received += chunk.byteLength;
        if (received > maxBytes) invalid();
        controller.enqueue(chunk);
      },
    }),
  );
  return new Response(stream, {
    headers: { "Content-Type": req.headers.get("Content-Type") ?? "" },
  });
}

export function aidEndpoint(mode: "apply" | "track" | "replace") {
  return createEdgeHandler({
    methods: ["POST"],
    handler: async ({ req, requestId, log }) => {
      const db = createServiceClient();
      const limit = (key: string, identifier: string, maxRequests: number) =>
        enforceRateLimit(db, {
          scope: "medical-aid:" + mode + ":" + key,
          identifier,
          maxRequests,
          windowSeconds: 900,
        });
      await limit("ip", extractClientIp(req), 20);
      await verifyTurnstileToken(req);
      const maxBytes = mode === "track"
        ? 4096
        : mode === "replace"
        ? 6 * 1024 * 1024
        : 56 * 1024 * 1024;
      const body = boundedAidBody(req, maxBytes);
      if (mode === "track") {
        const input = aidTrackingSchema.safeParse(decode(await body.text()));
        if (!input.success) missing();
        await limit("phone", input.data.phone, 10);
        const { data, error } = await db.from("medical_aid_applications")
          .select("reference,status,created_at,updated_at,paid_on")
          .eq("reference", input.data.reference).eq("phone", input.data.phone)
          .maybeSingle();
        if (error) throw parsePgError(error);
        if (!data) missing();
        return jsonSuccess(req, data, { requestId });
      }
      if (
        !req.headers.get("Content-Type")?.toLowerCase().startsWith(
          "multipart/form-data",
        )
      ) invalid();
      const form = await body.formData().catch(invalid);
      const payload = decode(form.get("payload"));
      const apply = mode === "apply"
        ? medicalAidApplicationSchema.safeParse(payload).data ?? invalid()
        : null;
      const replace = mode === "replace"
        ? aidReplacementSchema.safeParse(payload).data ?? invalid()
        : null;
      const phone = apply?.phone ?? replace?.phone ?? invalid();
      await limit("phone", phone, 5);
      const token = req.headers.get("Authorization");
      const userId = apply && token &&
          token !== "Bearer " + getRequiredEnv("SUPABASE_ANON_KEY")
        ? (await requireAuthenticatedUser(req)).user.id
        : null;
      const kinds: Record<string, number> = apply
        ? { cost_estimate: 1, medical_reports: 5, id_income_proof: 5 }
        : { document: 1 };
      const files: Array<{ file: File; kind: string }> = [];
      for (const [kind, max] of Object.entries(kinds)) {
        const group = form.getAll(kind);
        if (!group.length || group.length > max) invalid();
        for (const file of group) {
          if (!(file instanceof File)) invalid();
          await checkAidFile(file);
          files.push({ kind, file });
        }
      }
      if (Array.from(form.keys()).length !== files.length + 1) invalid();
      const bucket = db.storage.from("medical-aid-documents");
      const docs = [];
      const uploaded: string[] = [];
      let uncertain = false;
      try {
        for (const { kind, file } of files) {
          const path = crypto.randomUUID();
          const { error } = await bucket.upload(path, file, {
            contentType: file.type,
          });
          if (error) throw parsePgError(error);
          uploaded.push(path);
          docs.push({
            kind,
            storage_path: path,
            file_name: file.name,
            size_bytes: file.size,
            mime_type: file.type,
          });
        }
        // A timeout can follow a committed transaction. Never remove those objects blindly.
        uncertain = true;
        const { data, error } = replace
          ? await db.rpc("replace_medical_aid_document", {
            p_reference: replace.reference,
            p_phone: phone,
            p_token: replace.replacement_token,
            p_file: docs[0],
          })
          : await db.rpc("create_medical_aid_application", {
            p_form: apply,
            p_documents: docs,
            p_user_id: userId,
          });
        if (error) {
          uncertain = !/^[A-Z0-9]{5}$/.test(error.code);
          throw parsePgError(error);
        }
        return jsonSuccess(req, replace ? { status: "pending" } : data, {
          status: 201,
          requestId,
        });
      } catch (e) {
        if (!uncertain && uploaded.length) {
          const { error } = await bucket.remove(uploaded);
          if (error) log.warn("aid.cleanup_failed", { count: uploaded.length });
        }
        if (uncertain) log.warn("aid.check_orphans", { paths: uploaded });
        throw e;
      }
    },
  });
}
