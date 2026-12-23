import type { Request } from "express";
import { describe, expect, it } from "vitest";

import { getRouteLabel } from "../../src/utils/http-route";

function fakeRequest(input: {
  baseUrl?: string;
  routePath?: string;
  originalUrl?: string;
}): Request {
  return {
    baseUrl: input.baseUrl ?? "",
    originalUrl: input.originalUrl,
    route: input.routePath
      ? { path: input.routePath }
      : undefined,
  } as unknown as Request;
}

describe("http route label normalization", () => {
  it("normalizes the matched full URL including UUID params", () => {
    const uuid = "5f1e5f3a-17e4-4f4e-9d63-f0c4e6d2e9a7";

    const label = getRouteLabel(
      fakeRequest({
        routePath: "/:orgId/collections/:collectionId",
        originalUrl: `/api/v1/organizations/${uuid}/collections/${uuid}`,
      })
    );

    expect(label).toBe(
      "/api/v1/organizations/:id/collections/:id"
    );
  });

  it("strips query strings and normalizes numeric and trailing slashes", () => {
    const label = getRouteLabel(
      fakeRequest({
        routePath: "/:documentId/versions/:versionNumber",
        originalUrl:
          "/api/v1/organizations/acme/documents/12345/versions/7/?next=1",
      })
    );

    expect(label).toBe(
      "/api/v1/organizations/acme/documents/:num/versions/:num"
    );
  });

  it("falls back to baseUrl + route path when originalUrl is unavailable", () => {
    const label = getRouteLabel(
      fakeRequest({
        baseUrl: "/api/v1/organizations",
        routePath: "/:orgId/collections",
      })
    );

    expect(label).toBe(
      "/api/v1/organizations/:orgId/collections"
    );
  });

  it("returns unmatched when no route was matched", () => {
    const label = getRouteLabel(
      fakeRequest({
        originalUrl: "/does-not-exist/",
      })
    );

    expect(label).toBe("unmatched");
  });
});
