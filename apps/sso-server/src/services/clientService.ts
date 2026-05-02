import { z } from "zod";
import { prisma } from "../db.js";
import { createOpaqueToken } from "./crypto.js";

export const createClientSchema = z.object({
  name: z.string().trim().min(1).max(80),
  redirectUris: z.array(z.string().url()).min(1),
  allowedOrigins: z.array(z.string().url()).min(1),
  postLogoutRedirectUris: z.array(z.string().url()).default([]),
  isActive: z.boolean().default(true)
});

export const updateClientSchema = createClientSchema.partial().refine((value) => Object.keys(value).length > 0, {
  message: "At least one field is required"
});

export async function findActiveClient(clientId: string) {
  const client = await prisma.client.findUnique({ where: { clientId } });
  return client?.isActive ? client : null;
}

export function assertRedirectUri(client: { redirectUris: string[] }, redirectUri: string) {
  if (!client.redirectUris.includes(redirectUri)) {
    throw Object.assign(new Error("Invalid redirect_uri"), { statusCode: 400 });
  }
}

export async function createClient(input: z.infer<typeof createClientSchema>) {
  const parsed = createClientSchema.parse(input);
  return prisma.client.create({
    data: {
      ...parsed,
      clientId: `client_${createOpaqueToken(12)}`
    }
  });
}

export async function updateClient(clientId: string, input: z.infer<typeof updateClientSchema>) {
  const parsed = updateClientSchema.parse(input);
  return prisma.client.update({
    where: { clientId },
    data: parsed
  });
}
