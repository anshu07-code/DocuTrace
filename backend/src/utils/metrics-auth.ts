import { createHash, timingSafeEqual } from "node:crypto";

export type MetricsAuthConfig = {
  token: string;
  allowedIps: string[];
  isProduction: boolean;
};

export type MetricsAuthInput = {
  authorization?: string | null;
  ip?: string | null;
};

export type MetricsAuthDecision =
  | { allowed: true }
  | {
      allowed: false;
      status: 401 | 403 | 404;
      code: string;
      message: string;
      challenge?: string;
    };

function normalizeIp(ip: string): string {
  const trimmed = ip.trim();

  // Express often reports IPv4 loopback as ::ffff:127.0.0.1 when running
  // behind a dual-stack listener.
  if (trimmed.toLowerCase().startsWith("::ffff:")) {
    return trimmed.slice("::ffff:".length);
  }

  return trimmed;
}

function secureEquals(left: string, right: string): boolean {
  const leftDigest = createHash("sha256")
    .update(left)
    .digest();
  const rightDigest = createHash("sha256")
    .update(right)
    .digest();

  return timingSafeEqual(leftDigest, rightDigest);
}

/**
 * /metrics access policy:
 * - production without METRICS_TOKEN is hidden (404) so an accidental
 *   public deployment never exposes operational metrics;
 * - optional METRICS_ALLOWED_IPS restricts by client IP (exact match);
 * - optional METRICS_TOKEN requires Authorization: Bearer <token>.
 */
export function authorizeMetricsRequest(
  input: MetricsAuthInput,
  config: MetricsAuthConfig
): MetricsAuthDecision {
  if (config.isProduction && config.token.length === 0) {
    return {
      allowed: false,
      status: 404,
      code: "NOT_FOUND",
      message: "Route not found",
    };
  }

  if (config.allowedIps.length > 0) {
    const clientIp = input.ip
      ? normalizeIp(input.ip)
      : "";
    const allowed = config.allowedIps.some(
      (ip) => normalizeIp(ip) === clientIp
    );

    if (!allowed) {
      return {
        allowed: false,
        status: 403,
        code: "METRICS_IP_FORBIDDEN",
        message:
          "Metrics access is not allowed from this address",
      };
    }
  }

  if (config.token.length > 0) {
    const header = input.authorization?.trim() ?? "";
    const prefix = "Bearer ";

    if (!header.startsWith(prefix)) {
      return {
        allowed: false,
        status: 401,
        code: "METRICS_AUTH_REQUIRED",
        message: "Metrics authentication required",
        challenge: 'Bearer realm="metrics"',
      };
    }

    const provided = header.slice(prefix.length).trim();

    if (
      provided.length === 0 ||
      !secureEquals(provided, config.token)
    ) {
      return {
        allowed: false,
        status: 401,
        code: "METRICS_AUTH_INVALID",
        message: "Invalid metrics credentials",
        challenge: 'Bearer realm="metrics"',
      };
    }
  }

  return { allowed: true };
}
