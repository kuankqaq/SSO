import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import Fastify from "fastify";
import cookie from "@fastify/cookie";
import cors from "@fastify/cors";
import formbody from "@fastify/formbody";
import fastifyStatic from "@fastify/static";
import { ZodError } from "zod";
import { config } from "./config.js";
import { adminRoutes, authRoutes, oidcRoutes } from "./routes/oidc.js";

const app = Fastify({ logger: true });
const recentRequests = new Map<string, number[]>();
const serverDir = path.dirname(fileURLToPath(import.meta.url));
const ssoWebDist = path.resolve(serverDir, "../../sso-web/dist");

function rateLimit(key: string, maxRequests: number, windowMs: number) {
  const now = Date.now();
  const hits = (recentRequests.get(key) ?? []).filter((hit) => now - hit < windowMs);
  if (hits.length >= maxRequests) return false;
  hits.push(now);
  recentRequests.set(key, hits);
  return true;
}

await app.register(cookie);
await app.register(formbody);
await app.register(cors, {
  origin: true,
  credentials: true
});

app.addHook("preHandler", async (request) => {
  if (!["/login", "/register"].includes(request.url.split("?")[0])) return;
  const ip = request.ip;
  if (!rateLimit(`${request.url}:${ip}`, 12, 60_000)) {
    throw Object.assign(new Error("操作太频繁，请稍后再试"), { statusCode: 429 });
  }
});

app.setErrorHandler((error, _request, reply) => {
  if (error instanceof ZodError) {
    reply.status(400).send({
      error: "Invalid request",
      issues: error.issues.map((issue) => ({
        path: issue.path.join("."),
        message: issue.message
      }))
    });
    return;
  }

  const statusCode = "statusCode" in error && typeof error.statusCode === "number" ? error.statusCode : 500;
  reply.status(statusCode).send({
    error: statusCode >= 500 ? "Internal server error" : error.message
  });
});

app.get("/health", async () => ({ ok: true }));
await app.register(oidcRoutes);
await app.register(authRoutes);
await app.register(adminRoutes);

if (existsSync(ssoWebDist)) {
  await app.register(fastifyStatic, {
    root: ssoWebDist,
    prefix: "/"
  });

  app.setNotFoundHandler((request, reply) => {
    const pathName = request.url.split("?")[0];
    if (request.method !== "GET" || pathName.startsWith("/api/")) {
      reply.status(404).send({ error: "Not found" });
      return;
    }

    reply.sendFile("index.html");
  });
} else {
  app.setNotFoundHandler((_request, reply) => {
    reply.status(404).send({ error: "SSO Web build not found. Run npm run build:sso-web first." });
  });
}

await app.listen({ port: config.PORT, host: "0.0.0.0" });
