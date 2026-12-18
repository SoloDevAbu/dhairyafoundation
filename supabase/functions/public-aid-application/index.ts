import { getOptionalEnv } from "../_shared/env.ts";
import { ERROR_CODES } from "../_shared/error-codes.ts";
import { AppError, parsePgError } from "../_shared/errors.ts";
import { createEdgeHandler } from "../_shared/handler.ts";
import { enforceRateLimit, extractClientIp } from "../_shared/rate-limit.ts";
import { jsonSuccess, zodErrorToAppError } from "../_shared/response.ts";
import { createServiceClient, createUserClient } from "../_shared/supabase.ts";
import { verifyTurnstileToken } from "../_shared/turnstile.ts";
import {
  MEDICAL_AID_FILE_FIELDS,
  MEDICAL_AID_FILE_TYPES,
  MEDICAL_AID_MAX_FILE_BYTES,
  publicMedicalAidApplicationSchema,
} from "../_shared/validation.ts";

const BUCKET = "medical-aid-documents";

/** Phase 09c (ADR-015): public medical aid application with documents. */

async function resolveOptionalActorId(req: Request): Promise<string | null> {
  const authHeader = req.headers.get("Authorization")?.trim();
  if (!authHeader?.startsWith("Bearer ")) return null;
  const token = authHeader.slice("Bearer ".length).trim();
  const anonKey = getOptionalEnv("SUPABASE_ANON_KEY", "");
  if (!token || (anonKey && token === anonKey)) return null;
  const { data, error } = await createUserClient(req).auth.getUser(token);
  return error || !data.user ? null : data.user.id;
}

function validationError(fieldErrors: Record<string, string[]>): AppError {
  return new AppError(
    ERROR_CODES.VALIDATION_ERROR,
    "Request validation failed.",
    400,
    { field_errors: fieldErrors },
  );
}

/** Keeps letters, digits, dot, dash and underscore; never trusts the name. */
function safeFileName(name: string): string {
  const cleaned = name.normalize("NFKD").replace(/[^A-Za-z0-9._-]+/g, "-")
    .replace(/-+/g, "-").replace(/^[-.]+/, "").slice(-80);
  return cleaned || "document";
}

const toPaise = (rupees: number) => rupees * 100;

Deno.serve(
  createEdgeHandler({
    methods: ["POST"],
    handler: async ({ req, requestId, log }) => {
      await verifyTurnstileToken(req);

      const serviceClient = createServiceClient();
      await enforceRateLimit(serviceClient, {
        scope: "public-aid-application:ip",
        identifier: extractClientIp(req),
        maxRequests: 3,
        windowSeconds: 3600,
      });

      if (!req.headers.get("Content-Type")?.includes("multipart/form-data")) {
        throw validationError({ _root: ["Send the application as multipart/form-data."] });
      }

      let form: FormData;
      try {
        form = await req.formData();
      } catch (err) {
        throw new AppError(ERROR_CODES.VALIDATION_ERROR, "Could not read the form.", 400, undefined, err);
      }

      let rawPayload: unknown;
      try {
        rawPayload = JSON.parse(String(form.get("payload") ?? ""));
      } catch {
        throw validationError({ payload: ["Application details are missing."] });
      }
      const parsed = publicMedicalAidApplicationSchema.safeParse(rawPayload);
      if (!parsed.success) throw zodErrorToAppError(parsed.error);
      const input = parsed.data;

      // Files: count, size and type per field.
      const fileErrors: Record<string, string[]> = {};
      const files: { kind: string; file: File }[] = [];
      for (const [field, rule] of Object.entries(MEDICAL_AID_FILE_FIELDS)) {
        const list = form.getAll(field).filter((v): v is File => v instanceof File && v.size > 0);
        if (list.length < rule.min) fileErrors[field] = ["Please attach this document."];
        else if (list.length > rule.max) fileErrors[field] = [`Attach at most ${rule.max} file(s).`];
        else if (list.some((f) => f.size > MEDICAL_AID_MAX_FILE_BYTES)) {
          fileErrors[field] = ["Each file must be 5 MB or smaller."];
        } else if (list.some((f) => !(MEDICAL_AID_FILE_TYPES as readonly string[]).includes(f.type))) {
          fileErrors[field] = ["Use PDF, JPG, PNG or WebP files."];
        } else {
          for (const file of list) files.push({ kind: rule.kind, file });
        }
      }
      if (Object.keys(fileErrors).length > 0) throw validationError(fileErrors);

      await enforceRateLimit(serviceClient, {
        scope: "public-aid-application:phone",
        identifier: input.phone,
        maxRequests: 2,
        windowSeconds: 86400,
      });

      const applicationId = crypto.randomUUID();
      const uploaded: string[] = [];
      const documents: Record<string, unknown>[] = [];

      try {
        for (const [index, { kind, file }] of files.entries()) {
          const path = `${applicationId}/${kind}/${index + 1}-${safeFileName(file.name)}`;
          const { error } = await serviceClient.storage.from(BUCKET).upload(path, file, {
            contentType: file.type,
            upsert: false,
          });
          if (error) {
            throw new AppError(ERROR_CODES.INTERNAL_ERROR, "Could not store a document.", 500, undefined, error);
          }
          uploaded.push(path);
          documents.push({
            kind,
            storage_path: path,
            file_name: file.name.slice(0, 200) || "document",
            mime_type: file.type,
            size_bytes: file.size,
          });
        }

        const { data, error } = await serviceClient.rpc("create_medical_aid_application", {
          p_application: {
            id: applicationId,
            user_id: await resolveOptionalActorId(req),
            applicant_name: input.applicant_name,
            relation: input.relation,
            phone: input.phone,
            alt_phone: input.alt_phone,
            email: input.email,
            city: input.city,
            address: input.address,
            patient_name: input.patient_name,
            patient_age: input.patient_age,
            patient_gender: input.patient_gender,
            diagnosis: input.diagnosis,
            admission_status: input.admission_status,
            hospital_name: input.hospital_name,
            hospital_city: input.hospital_city,
            treating_doctor: input.treating_doctor,
            estimated_cost_paise: toPaise(input.estimated_cost),
            monthly_income_paise: toPaise(input.monthly_income),
            family_members: input.family_members,
            amount_requested_paise: toPaise(input.amount_requested),
            other_support: input.other_support,
          },
          p_documents: documents,
        });
        if (error) throw parsePgError(error);

        const created = data as { id: string; reference: string; status: string };
        log.info("medical_aid.created", {
          application_id: created.id,
          documents: documents.length,
        });

        return jsonSuccess(
          req,
          { application_id: created.id, reference: created.reference, status: created.status },
          { status: 201, requestId },
        );
      } catch (err) {
        if (uploaded.length > 0) {
          const { error: cleanupErr } = await serviceClient.storage.from(BUCKET).remove(uploaded);
          if (cleanupErr) log.warn("medical_aid.cleanup_failed", { files: uploaded.length });
        }
        throw err;
      }
    },
  }),
);
