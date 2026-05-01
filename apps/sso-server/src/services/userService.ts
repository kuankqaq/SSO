import { UserRole } from "@prisma/client";
import argon2 from "argon2";
import { z } from "zod";
import { prisma } from "../db.js";
import { writeAuditLog } from "./auditService.js";

export const registerSchema = z.object({
  username: z.string().trim().min(3).max(40).regex(/^[a-zA-Z0-9_.-]+$/),
  password: z.string().min(8).max(128),
  displayName: z.string().trim().min(1).max(80),
  email: z.string().trim().email()
});

export async function registerUser(input: z.infer<typeof registerSchema>) {
  const parsed = registerSchema.parse(input);
  const existing = await prisma.user.findFirst({
    where: {
      OR: [
        { username: parsed.username },
        { email: parsed.email }
      ]
    }
  });
  if (existing) throw Object.assign(new Error("用户名或邮箱已存在"), { statusCode: 409 });

  const userCount = await prisma.user.count();
  const user = await prisma.user.create({
    data: {
      username: parsed.username,
      displayName: parsed.displayName,
      email: parsed.email,
      passwordHash: await argon2.hash(parsed.password),
      role: userCount === 0 ? UserRole.ADMIN : UserRole.USER
    }
  });

  await writeAuditLog({ actorUserId: user.id, action: "user.registered", targetType: "user", targetId: user.id });
  return user;
}

export async function verifyLogin(username: string, password: string) {
  const user = await prisma.user.findUnique({ where: { username } });
  if (!user || !user.isActive) return null;
  const verified = await argon2.verify(user.passwordHash, password);
  return verified ? user : null;
}

export function publicUser(user: {
  id: string;
  username: string;
  email: string;
  displayName: string;
  role: UserRole;
  isActive?: boolean;
}) {
  return {
    id: user.id,
    username: user.username,
    email: user.email,
    displayName: user.displayName,
    role: user.role,
    isActive: user.isActive
  };
}
