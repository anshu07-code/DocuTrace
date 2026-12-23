import { describe, expect, it } from "vitest";

import {
  authorizeMetricsRequest,
  type MetricsAuthConfig,
} from "../../src/utils/metrics-auth";

const baseConfig: MetricsAuthConfig = {
  token: "metrics-token-0123456789abcdef",
  allowedIps: [],
  isProduction: false,
};

describe("metrics endpoint authorization", () => {
  it("hides metrics in production when no token is configured", () => {
    const decision = authorizeMetricsRequest(
      { ip: "10.0.0.5" },
      {
        ...baseConfig,
        token: "",
        isProduction: true,
      }
    );

    expect(decision).toMatchObject({
      allowed: false,
      status: 404,
      code: "NOT_FOUND",
    });
  });

  it("requires a bearer token when configured", () => {
    expect(
      authorizeMetricsRequest({ ip: "10.0.0.5" }, baseConfig)
    ).toMatchObject({
      allowed: false,
      status: 401,
      code: "METRICS_AUTH_REQUIRED",
      challenge: 'Bearer realm="metrics"',
    });

    expect(
      authorizeMetricsRequest(
        {
          ip: "10.0.0.5",
          authorization: "Bearer wrong-token-0123456789",
        },
        baseConfig
      )
    ).toMatchObject({
      allowed: false,
      status: 401,
      code: "METRICS_AUTH_INVALID",
    });

    expect(
      authorizeMetricsRequest(
        {
          ip: "10.0.0.5",
          authorization: `Bearer ${baseConfig.token}`,
        },
        baseConfig
      )
    ).toEqual({ allowed: true });
  });

  it("allows only listed IPs and normalizes IPv4-mapped IPv6", () => {
    const ipRestricted: MetricsAuthConfig = {
      ...baseConfig,
      allowedIps: ["127.0.0.1", "10.0.0.5"],
    };

    expect(
      authorizeMetricsRequest(
        {
          ip: "::ffff:127.0.0.1",
          authorization: `Bearer ${baseConfig.token}`,
        },
        ipRestricted
      )
    ).toEqual({ allowed: true });

    expect(
      authorizeMetricsRequest(
        {
          ip: "192.168.1.50",
          authorization: `Bearer ${baseConfig.token}`,
        },
        ipRestricted
      )
    ).toMatchObject({
      allowed: false,
      status: 403,
      code: "METRICS_IP_FORBIDDEN",
    });
  });
});
