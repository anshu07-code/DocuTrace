import type { RequestHandler } from "express";
import type { ZodType } from "zod";

/**
 * Request body ko Zod schema se validate karta hai.
 *
 * Valid data controller tak jaata hai.
 * Invalid data directly error middleware tak jaata hai.
 */
export const validateBody =
  (schema: ZodType): RequestHandler =>
  (req, res, next) => {
    const result = schema.safeParse(req.body);

    if (!result.success) {
      next(result.error);
      return;
    }

    // Ab req.body me clean, parsed data hai.
    req.body = result.data;

    next();
  };

/**
 * Query string ko Zod schema se validate karta hai.
 *
 * Parsed/clean query ko `res.locals.validatedQuery` me rakhte hain.
 * Controller wahi use karta hai, taaki raw string query se galti na ho.
 */
export const validateQuery =
  (schema: ZodType): RequestHandler =>
  (req, res, next) => {
    const result = schema.safeParse(req.query);

    if (!result.success) {
      next(result.error);
      return;
    }

    res.locals.validatedQuery = result.data;
    next();
  };
