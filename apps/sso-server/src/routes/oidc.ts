import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { config, ssoCookieName } from "../config.js";
import { prisma } from "../db.js";
import { assertRedirectUri, createClient, createClientSchema, findActiveClient, updateClient, updateClientSchema } from "../services/clientService.js";
import { addSeconds, createOpaqueToken, sha256Base64Url, sha256Hex } from "../services/crypto.js";
import { clearSessionCookie, createSession, getSessionUser, requireUser, revokeSession, setSessionCookie } from "../services/sessionService.js";
import { jwks, signAccessToken, signIdToken, verifyAccessToken } from "../services/tokenService.js";
import { publicUser, registerUser, verifyLogin } from "../services/userService.js";
import { writeAuditLog } from "../services/auditService.js";

const authorizeSchema = z.object({
  client_id: z.string(),
  redirect_uri: z.string().url(),
  response_type: z.literal("code"),
  scope: z.string().default("openid profile email"),
  state: z.string().min(1),
  code_challenge: z.string().min(32).optional(),
  code_challenge_method: z.literal("S256").optional(),
  prompt: z.string().optional()
});

const tokenSchema = z.object({
  grant_type: z.literal("authorization_code"),
  code: z.string().min(1),
  client_id: z.string().min(1),
  redirect_uri: z.string().url(),
  code_verifier: z.string().min(32).optional()
});

function webUrl(path: string, params?: Record<string, string>) {
  const url = new URL(path, config.SSO_WEB_ORIGIN);
  if (params) Object.entries(params).forEach(([key, value]) => url.searchParams.set(key, value));
  return url.toString();
}

function appendErrorRedirect(redirectUri: string, state: string | undefined, error: string) {
  const url = new URL(redirectUri);
  url.searchParams.set("error", error);
  if (state) url.searchParams.set("state", state);
  return url.toString();
}

export async function oidcRoutes(app: FastifyInstance) {
  app.get("/.well-known/openid-configuration", async () => ({
    issuer: config.SSO_ISSUER,
    authorization_endpoint: `${config.SSO_ISSUER}/authorize`,
    token_endpoint: `${config.SSO_ISSUER}/token`,
    userinfo_endpoint: `${config.SSO_ISSUER}/userinfo`,
    jwks_uri: `${config.SSO_ISSUER}/jwks.json`,
    end_session_endpoint: `${config.SSO_ISSUER}/logout`,
    response_types_supported: ["code"],
    grant_types_supported: ["authorization_code"],
    code_challenge_methods_supported: ["S256"],
    scopes_supported: ["openid", "profile", "email"],
    subject_types_supported: ["public"],
    id_token_signing_alg_values_supported: ["RS256"]
  }));

  app.get("/jwks.json", async () => jwks());

  app.get("/authorize", async (request, reply) => {
    const query = authorizeSchema.parse(request.query);
    const client = await findActiveClient(query.client_id);
    if (!client) throw Object.assign(new Error("Invalid client_id"), { statusCode: 400 });
    assertRedirectUri(client, query.redirect_uri);

    const user = await getSessionUser(request.cookies[ssoCookieName]);
    if (!user) {
      if (query.prompt === "none") {
        return reply.redirect(appendErrorRedirect(query.redirect_uri, query.state, "login_required"));
      }
      return reply.redirect(webUrl("/login", { returnTo: request.url }));
    }

    const code = createOpaqueToken(32);
    await prisma.authorizationCode.create({
      data: {
        codeHash: sha256Hex(code),
        clientId: client.clientId,
        userId: user.id,
        redirectUri: query.redirect_uri,
        codeChallenge: query.code_challenge ?? "",
        codeChallengeMethod: query.code_challenge_method ?? "",
        scope: query.scope,
        expiresAt: addSeconds(300)
      }
    });

    const redirect = new URL(query.redirect_uri);
    redirect.searchParams.set("code", code);
    redirect.searchParams.set("state", query.state);
    return reply.redirect(redirect.toString());
  });

  app.post("/token", async (request) => {
    const body = tokenSchema.parse(request.body);
    const client = await findActiveClient(body.client_id);
    if (!client) throw Object.assign(new Error("Invalid client_id"), { statusCode: 400 });
    assertRedirectUri(client, body.redirect_uri);

    const code = await prisma.authorizationCode.findUnique({
      where: { codeHash: sha256Hex(body.code) },
      include: { user: true }
    });
    if (!code || code.consumedAt || code.expiresAt < new Date()) {
      throw Object.assign(new Error("Invalid authorization code"), { statusCode: 400 });
    }
    if (code.clientId !== client.clientId || code.redirectUri !== body.redirect_uri) {
      throw Object.assign(new Error("Authorization code mismatch"), { statusCode: 400 });
    }
    if (code.codeChallenge && (!body.code_verifier || sha256Base64Url(body.code_verifier) !== code.codeChallenge)) {
      throw Object.assign(new Error("Invalid PKCE verifier"), { statusCode: 400 });
    }

    await prisma.authorizationCode.update({
      where: { id: code.id },
      data: { consumedAt: new Date() }
    });

    return {
      token_type: "Bearer",
      expires_in: 900,
      access_token: await signAccessToken({ subject: code.userId, audience: client.clientId, scope: code.scope }),
      id_token: await signIdToken({
        subject: code.userId,
        audience: client.clientId,
        username: code.user.username,
        displayName: code.user.displayName,
        email: code.user.email
      })
    };
  });

  app.get("/userinfo", async (request) => {
    const authorization = request.headers.authorization;
    const token = authorization?.startsWith("Bearer ") ? authorization.slice(7) : null;
    if (!token) throw Object.assign(new Error("Missing bearer token"), { statusCode: 401 });
    const verified = await verifyAccessToken(token);
    const user = await prisma.user.findUnique({ where: { id: verified.payload.sub } });
    if (!user || !user.isActive) throw Object.assign(new Error("Unauthorized"), { statusCode: 401 });
    return {
      sub: user.id,
      preferred_username: user.username,
      name: user.displayName,
      email: user.email
    };
  });
}

export async function authRoutes(app: FastifyInstance) {
  app.get("/session", async (request) => {
    const user = await getSessionUser(request.cookies[ssoCookieName]);
    return { user: user ? publicUser(user) : null };
  });

  app.post("/login", async (request, reply) => {
    const body = z.object({ username: z.string(), password: z.string(), returnTo: z.string().optional() }).parse(request.body);
    const user = await verifyLogin(body.username, body.password);
    if (!user) throw Object.assign(new Error("用户名或密码错误"), { statusCode: 401 });
    const { token } = await createSession(user.id);
    setSessionCookie(reply, token);
    await writeAuditLog({ actorUserId: user.id, action: "user.logged_in", targetType: "user", targetId: user.id });
    return { user: publicUser(user), redirectTo: body.returnTo ?? "/" };
  });

  app.post("/register", async (request, reply) => {
    if (!config.REGISTRATION_ENABLED) throw Object.assign(new Error("Registration disabled"), { statusCode: 403 });
    const body = z.object({
      username: z.string(),
      password: z.string(),
      displayName: z.string(),
      email: z.string(),
      returnTo: z.string().optional()
    }).parse(request.body);
    const user = await registerUser(body);
    const { token } = await createSession(user.id);
    setSessionCookie(reply, token);
    return { user: publicUser(user), redirectTo: body.returnTo ?? "/" };
  });

  app.route({
    method: ["GET", "POST"],
    url: "/logout",
    handler: async (request, reply) => {
      const query = z.object({ post_logout_redirect_uri: z.string().url().optional() }).parse(request.query);
      await revokeSession(request.cookies[ssoCookieName]);
      clearSessionCookie(reply);
      if (request.method === "GET" && query.post_logout_redirect_uri) return reply.redirect(query.post_logout_redirect_uri);
      return { ok: true };
    }
  });
}

export async function adminRoutes(app: FastifyInstance) {
  app.get("/api/admin/summary", async (request) => {
    const user = await requireUser(request);
    if (user.role !== "ADMIN") throw Object.assign(new Error("Forbidden"), { statusCode: 403 });
    const [users, clients, auditLogs] = await Promise.all([
      prisma.user.findMany({ orderBy: { createdAt: "desc" }, take: 50 }),
      prisma.client.findMany({ orderBy: { createdAt: "desc" }, take: 50 }),
      prisma.auditLog.findMany({ orderBy: { createdAt: "desc" }, take: 30 })
    ]);
    return {
      users: users.map(publicUser),
      clients,
      auditLogs
    };
  });

  app.post("/api/admin/clients", async (request) => {
    const user = await requireUser(request);
    if (user.role !== "ADMIN") throw Object.assign(new Error("Forbidden"), { statusCode: 403 });
    const client = await createClient(createClientSchema.parse(request.body));
    await writeAuditLog({ actorUserId: user.id, action: "client.created", targetType: "client", targetId: client.clientId });
    return client;
  });

  app.patch("/api/admin/clients/:clientId", async (request) => {
    const user = await requireUser(request);
    if (user.role !== "ADMIN") throw Object.assign(new Error("Forbidden"), { statusCode: 403 });
    const params = z.object({ clientId: z.string().min(1) }).parse(request.params);
    const client = await updateClient(params.clientId, updateClientSchema.parse(request.body));
    await writeAuditLog({ actorUserId: user.id, action: "client.updated", targetType: "client", targetId: client.clientId });
    return client;
  });

  app.patch("/api/admin/users/:id", async (request) => {
    const user = await requireUser(request);
    if (user.role !== "ADMIN") throw Object.assign(new Error("Forbidden"), { statusCode: 403 });
    const params = z.object({ id: z.string() }).parse(request.params);
    const body = z.object({ isActive: z.boolean() }).parse(request.body);
    const updated = await prisma.user.update({ where: { id: params.id }, data: { isActive: body.isActive } });
    await writeAuditLog({ actorUserId: user.id, action: body.isActive ? "user.enabled" : "user.disabled", targetType: "user", targetId: updated.id });
    return publicUser(updated);
  });
}
