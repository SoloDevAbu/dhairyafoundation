import { handleCorsPreflight } from "./cors.ts";
import { ERROR_CODES } from "./error-codes.ts";
import { AppError } from "./errors.ts";
import { createLogger, type EdgeLogger } from "./logger.ts";
import { getOrCreateRequestId, jsonError } from "./response.ts";

export type HttpMethod = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

export interface EdgeHandlerContext {
  req: Request;
  requestId: string;
  log: EdgeLogger;
}

export interface CreateEdgeHandlerOptions {
  methods: HttpMethod[];
  handler: (ctx: EdgeHandlerContext) => Promise<Response>;
}

/**
 * Standardized wrapper for all Supabase Edge Functions handling CORS preflight,
 * HTTP method enforcement, request ID correlation, structured logging, and
 * canonical error serialization.
 */
export function createEdgeHandler(
  options: CreateEdgeHandlerOptions,
): (req: Request) => Promise<Response> {
  const allowedMethods = new Set<string>(options.methods);

  return async (req: Request): Promise<Response> => {
    const preflight = handleCorsPreflight(req);
    if (preflight) {
      return preflight;
    }

    const requestId = getOrCreateRequestId(req);
    const log = createLogger(requestId);
    const startedAt = Date.now();
    const url = new URL(req.url);

    if (!allowedMethods.has(req.method)) {
      log.warn("request.method_not_allowed", {
        method: req.method,
        path: url.pathname,
      });
      return jsonError(
        req,
        new AppError(
          ERROR_CODES.VALIDATION_ERROR,
          `Method ${req.method} is not allowed.`,
          405,
          { allowed_methods: options.methods },
        ),
        requestId,
      );
    }

    log.info("request.started", {
      method: req.method,
      path: url.pathname,
    });

    try {
      const response = await options.handler({ req, requestId, log });
      log.info("request.completed", {
        method: req.method,
        path: url.pathname,
        status: response.status,
        duration_ms: Date.now() - startedAt,
      });
      return response;
    } catch (err) {
      const response = jsonError(req, err, requestId);
      log.error("request.failed", {
        method: req.method,
        path: url.pathname,
        status: response.status,
        duration_ms: Date.now() - startedAt,
        error: err instanceof Error ? { name: err.name, message: err.message } : String(err),
      });
      return response;
    }
  };
}
