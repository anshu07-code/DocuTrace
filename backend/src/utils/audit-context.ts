import type { Request, Response } from "express";

export type AuditRequestMeta = {
  requestId: string | null;
  ip: string | null;
  userAgent: string | null;
};

/**
 * Har controller me requestId/ip/userAgent repeat na ho,
 * isliye ek helper.
 */
export function getAuditRequestMeta(
  req: Request,
  res: Response
): AuditRequestMeta {
  const requestId = res.locals.requestId;

  return {
    requestId:
      typeof requestId === "string" ? requestId : null,
    ip: req.ip ?? null,
    userAgent: req.get("user-agent") ?? null,
  };
}
