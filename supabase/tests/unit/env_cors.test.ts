import { assertEquals } from "jsr:@std/assert@1";
import { buildCorsHeaders, handleCorsPreflight } from "../../functions/_shared/cors.ts";
import { isTurnstileBypassEnabled } from "../../functions/_shared/env.ts";

function withEnv(
  vars: Record<string, string | undefined>,
  fn: () => void,
): void {
  const previous: Record<string, string | undefined> = {};
  for (const [key, value] of Object.entries(vars)) {
    previous[key] = Deno.env.get(key);
    if (value === undefined) {
      Deno.env.delete(key);
    } else {
      Deno.env.set(key, value);
    }
  }
  try {
    fn();
  } finally {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) {
        Deno.env.delete(key);
      } else {
        Deno.env.set(key, value);
      }
    }
  }
}

Deno.test("isTurnstileBypassEnabled allows bypass ONLY in APP_ENV=local", () => {
  withEnv({ APP_ENV: "local", TURNSTILE_BYPASS: "true" }, () => {
    assertEquals(isTurnstileBypassEnabled(), true);
  });

  withEnv({ APP_ENV: "local", TURNSTILE_BYPASS: "false" }, () => {
    assertEquals(isTurnstileBypassEnabled(), false);
  });

  withEnv({ APP_ENV: "staging", TURNSTILE_BYPASS: "true" }, () => {
    assertEquals(isTurnstileBypassEnabled(), false);
  });

  withEnv({ APP_ENV: "production", TURNSTILE_BYPASS: "true" }, () => {
    assertEquals(isTurnstileBypassEnabled(), false);
  });
});

Deno.test("CORS preflight returns 204 for allowed origins and omits header for disallowed origins", () => {
  withEnv(
    {
      APP_ENV: "local",
      ALLOWED_ORIGINS: "http://localhost:3000,https://dhairyafoundation.org",
    },
    () => {
      const allowedReq = new Request("http://localhost/functions/v1/health", {
        method: "OPTIONS",
        headers: { Origin: "http://localhost:3000" },
      });
      const allowedRes = handleCorsPreflight(allowedReq);
      assertEquals(allowedRes?.status, 204);
      assertEquals(
        allowedRes?.headers.get("Access-Control-Allow-Origin"),
        "http://localhost:3000",
      );

      const disallowedReq = new Request("http://localhost/functions/v1/health", {
        method: "OPTIONS",
        headers: { Origin: "https://malicious.example.com" },
      });
      const disallowedRes = handleCorsPreflight(disallowedReq);
      assertEquals(disallowedRes?.status, 204);
      assertEquals(
        disallowedRes?.headers.get("Access-Control-Allow-Origin"),
        null,
      );

      const getReq = new Request("http://localhost/functions/v1/health", {
        method: "GET",
        headers: { Origin: "https://dhairyafoundation.org" },
      });
      assertEquals(handleCorsPreflight(getReq), null);
      assertEquals(
        buildCorsHeaders(getReq)["Access-Control-Allow-Origin"],
        "https://dhairyafoundation.org",
      );
    },
  );
});
