import { getOptionalEnv } from "../_shared/env.ts";
import { ERROR_CODES } from "../_shared/error-codes.ts";
import { AppError, parsePgError } from "../_shared/errors.ts";
import { createEdgeHandler } from "../_shared/handler.ts";
import { enforceRateLimit, extractClientIp } from "../_shared/rate-limit.ts";
import { jsonSuccess } from "../_shared/response.ts";
import { createServiceClient, createUserClient } from "../_shared/supabase.ts";
import { verifyTurnstileToken } from "../_shared/turnstile.ts";
import {
  parseJsonBody,
  publicBloodDonorRegisterSchema,
} from "../_shared/validation.ts";

interface OptionalActor {
  id: string;
  phone: string | null;
}

interface ExistingDonorRow {
  id: string;
  user_id: string | null;
  is_verified: boolean;
  full_name: string;
  phone: string;
  blood_group: string;
  age: number | null;
}

async function resolveOptionalActor(
  req: Request,
): Promise<OptionalActor | null> {
  const authHeader = req.headers.get("Authorization")?.trim();
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return null;
  }

  const token = authHeader.slice("Bearer ".length).trim();
  const anonKey = getOptionalEnv("SUPABASE_ANON_KEY", "");
  if (!token || (anonKey && token === anonKey)) {
    return null;
  }

  const userClient = createUserClient(req);
  const { data, error } = await userClient.auth.getUser(token);
  if (error || !data.user) {
    return null;
  }

  const rawPhone = data.user.phone?.trim() ?? "";
  const normalizedAuthPhone = rawPhone
    ? (rawPhone.startsWith("+") ? rawPhone : `+${rawPhone}`)
    : null;

  return {
    id: data.user.id,
    phone: normalizedAuthPhone,
  };
}

Deno.serve(
  createEdgeHandler({
    methods: ["POST"],
    handler: async ({ req, requestId, log }) => {
      await verifyTurnstileToken(req);

      const serviceClient = createServiceClient();
      const clientIp = extractClientIp(req);
      const parsedIpLimit = Number(
        getOptionalEnv(
          "PUBLIC_BLOOD_DONOR_IP_RATE_LIMIT_MAX",
          getOptionalEnv("PUBLIC_FORM_RATE_LIMIT_MAX", "10"),
        ),
      );
      const ipMaxRequests = Number.isFinite(parsedIpLimit) && parsedIpLimit > 0
        ? Math.floor(parsedIpLimit)
        : 10;

      await enforceRateLimit(serviceClient, {
        scope: "public-blood-donor-register:ip",
        identifier: clientIp,
        maxRequests: ipMaxRequests,
        windowSeconds: 900,
      });

      const input = await parseJsonBody(req, publicBloodDonorRegisterSchema);

      await enforceRateLimit(serviceClient, {
        scope: "public-blood-donor-register:phone",
        identifier: input.phone,
        maxRequests: 5,
        windowSeconds: 3600,
      });

      const actor = await resolveOptionalActor(req);
      const actorId = actor?.id ?? null;

      let existingDonor: ExistingDonorRow | null = null;

      if (actorId) {
        const { data: byUser, error: byUserErr } = await serviceClient
          .from("blood_donors")
          .select("id, user_id, is_verified, full_name, phone, blood_group, age")
          .eq("user_id", actorId)
          .order("updated_at", { ascending: false })
          .limit(1)
          .maybeSingle();

        if (byUserErr) {
          throw parsePgError(byUserErr);
        }
        if (byUser) {
          existingDonor = byUser as ExistingDonorRow;
        }
      }

      if (!existingDonor) {
        const { data: byPhone, error: byPhoneErr } = await serviceClient
          .from("blood_donors")
          .select("id, user_id, is_verified, full_name, phone, blood_group, age")
          .eq("phone", input.phone)
          .is("user_id", null)
          .order("updated_at", { ascending: false })
          .limit(1)
          .maybeSingle();

        if (byPhoneErr) {
          throw parsePgError(byPhoneErr);
        }

        if (byPhone) {
          const phoneMatch = byPhone as ExistingDonorRow;
          // Only link an existing anonymous donor row to an authenticated account
          // when the authenticated user's verified auth phone matches input.phone.
          if (actorId && actor?.phone !== input.phone) {
            throw new AppError(
              ERROR_CODES.CONFLICT,
              "A donor registration already exists for this phone number.",
              409,
            );
          }

          // Unauthenticated callers cannot overwrite admin-verified donor profiles.
          if (!actorId && phoneMatch.is_verified) {
            throw new AppError(
              ERROR_CODES.FORBIDDEN,
              "Verified donor profiles require authentication to update.",
              403,
            );
          }

          existingDonor = phoneMatch;
        }
      }

      if (existingDonor) {
        const identityChanged =
          existingDonor.full_name !== input.full_name ||
          existingDonor.phone !== input.phone ||
          existingDonor.blood_group !== input.blood_group ||
          (existingDonor.age ?? null) !== (input.age ?? null);

        const nextVerified = identityChanged ? false : existingDonor.is_verified;

        const { data: updated, error: updateErr } = await serviceClient
          .from("blood_donors")
          .update({
            user_id: existingDonor.user_id ?? actorId,
            full_name: input.full_name,
            phone: input.phone,
            email: input.email ?? null,
            blood_group: input.blood_group,
            age: input.age ?? null,
            city_area: input.city_area,
            last_donated_on: input.last_donated_on ?? null,
            is_available: input.is_available,
            is_verified: nextVerified,
            notes: input.notes ?? null,
          })
          .eq("id", existingDonor.id)
          .select("id, blood_group, is_available")
          .single();

        if (updateErr || !updated) {
          throw parsePgError(
            updateErr ?? new Error("Failed to update blood donor record."),
          );
        }

        log.info("blood_donor.updated_registration", {
          donor_id: updated.id,
          blood_group: updated.blood_group,
          linked_user: Boolean(existingDonor.user_id ?? actorId),
          verification_reset: existingDonor.is_verified && !nextVerified,
        });

        return jsonSuccess(
          req,
          {
            donor_id: updated.id,
            blood_group: updated.blood_group,
            is_available: updated.is_available,
            created: false,
          },
          { status: 200, requestId },
        );
      }

      const { data: inserted, error: insertErr } = await serviceClient
        .from("blood_donors")
        .insert({
          user_id: actorId,
          full_name: input.full_name,
          phone: input.phone,
          email: input.email ?? null,
          blood_group: input.blood_group,
          age: input.age ?? null,
          city_area: input.city_area,
          last_donated_on: input.last_donated_on ?? null,
          is_available: input.is_available,
          notes: input.notes ?? null,
        })
        .select("id, blood_group, is_available")
        .single();

      if (insertErr || !inserted) {
        throw parsePgError(
          insertErr ?? new Error("Failed to register blood donor."),
        );
      }

      log.info("blood_donor.registered", {
        donor_id: inserted.id,
        blood_group: inserted.blood_group,
        linked_user: Boolean(actorId),
      });

      return jsonSuccess(
        req,
        {
          donor_id: inserted.id,
          blood_group: inserted.blood_group,
          is_available: inserted.is_available,
          created: true,
        },
        { status: 201, requestId },
      );
    },
  }),
);
