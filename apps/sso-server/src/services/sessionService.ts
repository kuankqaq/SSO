import type { FastifyReply, FastifyRequest } from "fastify";
import { config, ssoCookieName } from "../config.js";
import { prisma } from "../db.js";
import { addDays, createOpaqueToken, sha256Hex } from "./crypto.js";

export async function createSession(userId: string) {
  const token = createOpaqueToken();
  const session = await prisma.session.create({
    data: {
      userId,
      sessionTokenHash: sha256Hex(token),
      expiresAt: addDays(config.SSO_SESSION_DAYS)
    }
  });
  return { token, session };
}

export async function getSessionUser(token?: string) {
  if (!token) return null;
  const session = await prisma.session.findUnique({
    where: { sessionTokenHash: sha256Hex(token) },
    include: { user: true }
  });
  if (!session || session.revokedAt || session.expiresAt < new Date() || !session.user.isActive) return null;
  return session.user;
}

export async function revokeSession(token?: string) {
  if (!token) return;
  await prisma.session.updateMany({
    where: { sessionTokenHash: sha256Hex(token), revokedAt: null },
    data: { revokedAt: new Date() }
  });
}

export function setSessionCookie(reply: FastifyReply, token: string) {
  reply.setCookie(ssoCookieName, token, {
    httpOnly: true,
    secure: config.SSO_COOKIE_SECURE,
    sameSite: "lax",
    path: "/",
    domain: config.SSO_COOKIE_DOMAIN === "0.0.0.0" ? undefined : config.SSO_COOKIE_DOMAIN,
    maxAge: config.SSO_SESSION_DAYS * 24 * 60 * 60
  });
}

export function clearSessionCookie(reply: FastifyReply) {
  reply.clearCookie(ssoCookieName, {
    path: "/",
    domain: config.SSO_COOKIE_DOMAIN === "0.0.0.0" ? undefined : config.SSO_COOKIE_DOMAIN
  });
}

export async function requireUser(request: FastifyRequest) {
  const user = await getSessionUser(request.cookies[ssoCookieName]);
  if (!user) throw Object.assign(new Error("Unauthorized"), { statusCode: 401 });
  return user;
}
