import pino from "pino";
import { config } from "../config";

const redactPaths = [
  "password",
  "*.password",
  "passwordHash",
  "*.passwordHash",
  "token",
  "*.token",
  "accessToken",
  "*.accessToken",
  "refreshToken",
  "*.refreshToken",
  "tokenHash",
  "*.tokenHash",
  "secret",
  "*.secret",
  "apiKey",
  "*.apiKey",
  "serviceRoleKey",
  "*.serviceRoleKey",
  "jwtSecret",
  "*.jwtSecret",
  "tokenPepper",
  "*.tokenPepper",
  "authorization",
  "*.authorization",
  "cookie",
  "*.cookie",
  "newPassword",
  "*.newPassword",
  "currentPassword",
  "*.currentPassword",
  "req.headers.authorization",
  "req.headers.cookie",
  "req.headers['x-ai-service-token']",
  "headers.authorization",
  "headers.cookie",
  "headers['x-ai-service-token']",
  "res.headers['set-cookie']",
];

export const logger = pino({
  level: config.isProduction ? "info" : "debug",
  base: {
    service: "docutrace-backend",
  },

  // Sensitive fields logs me hide ho jayenge.
  // Nested objects ke liye wildcard paths bhi cover karte hain.
  redact: {
    paths: redactPaths,
    censor: "[REDACTED]",
  },
});
