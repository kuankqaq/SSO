import "dotenv/config";
import { z } from "zod";

const configSchema = z.object({
  DATABASE_URL: z.string().min(1),
  SSO_ISSUER: z.string().url().default("http://0.0.0.0:6001"),
  SSO_WEB_ORIGIN: z.string().url().default("http://0.0.0.0:6001"),
  SSO_COOKIE_DOMAIN: z.string().optional(),
  SSO_COOKIE_SECURE: z.coerce.boolean().default(false),
  SSO_SESSION_DAYS: z.coerce.number().int().positive().default(7),
  SSO_JWT_PRIVATE_KEY_PATH: z.string().default("./storage/jwt-private-key.pem"),
  SSO_JWT_PUBLIC_KEY_PATH: z.string().default("./storage/jwt-public-key.pem"),
  REGISTRATION_ENABLED: z.coerce.boolean().default(true),
  PORT: z.coerce.number().int().positive().default(6001)
});

export const config = configSchema.parse(process.env);

export const ssoCookieName = "internal_sso_session";
