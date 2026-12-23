import type { Request } from "express";

const UUID_PATTERN =
  /[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}/gi;

function normalizePath(pathValue: string): string {
  const normalized = pathValue
    .replace(UUID_PATTERN, ":id")
    .replace(/\/\d+/g, "/:num")
    .replace(/\/+/g, "/")
    .replace(/\/+$/, "");

  return normalized.length > 0 ? normalized : "/";
}

/**
 * Request ko low-cardinality route label me convert karta hai.
 *
 * `res.on("finish")` ke time Express nested router ka `req.baseUrl` reset
 * kar deta hai, isliye matched route ke liye full originalUrl (query ke
 * bina) normalize karte hain. UUID/number params ko `:id`/`:num` bana dete
 * hain taaki Prometheus labels explode na hon.
 *
 * Unmatched (404) requests ko `unmatched` bucket me daalte hain taaki
 * random scanner paths se metric cardinality na badhe.
 */
export function getRouteLabel(req: Request): string {
  if (!req.route) {
    return "unmatched";
  }

  if (
    typeof req.originalUrl === "string" &&
    req.originalUrl.length > 0
  ) {
    const pathOnly = req.originalUrl.split("?")[0] ?? "/";
    return normalizePath(pathOnly);
  }

  const routePath = req.route.path;

  if (typeof routePath !== "string") {
    return "unmatched";
  }

  const base = req.baseUrl ?? "";
  const combined =
    routePath === "/" && base
      ? base
      : `${base}${routePath}`;

  return normalizePath(combined);
}
