import { PrismaClient, UserRole } from "@prisma/client";
import argon2 from "argon2";

const prisma = new PrismaClient();

async function main() {
  const adminUsername = process.env.ADMIN_USERNAME;
  const adminPassword = process.env.ADMIN_PASSWORD;

  if (adminUsername && adminPassword && adminPassword !== "change-me-in-env") {
    await prisma.user.upsert({
      where: { username: adminUsername },
      update: {},
      create: {
        username: adminUsername,
        email: process.env.ADMIN_EMAIL ?? `${adminUsername}@internal.local`,
        displayName: process.env.ADMIN_DISPLAY_NAME ?? "Administrator",
        passwordHash: await argon2.hash(adminPassword),
        role: UserRole.ADMIN
      }
    });
  }

  await prisma.client.upsert({
    where: { clientId: "demo-client" },
    update: {},
    create: {
      clientId: "demo-client",
      name: "Demo Client",
      redirectUris: ["http://0.0.0.0:5174/callback"],
      allowedOrigins: ["http://0.0.0.0:5174"],
      postLogoutRedirectUris: ["http://0.0.0.0:5174/"]
    }
  });
}

main()
  .finally(async () => {
    await prisma.$disconnect();
  });
