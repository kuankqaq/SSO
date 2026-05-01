import { prisma } from "../db.js";

export async function writeAuditLog(input: {
  actorUserId?: string;
  action: string;
  targetType: string;
  targetId?: string;
}) {
  await prisma.auditLog.create({
    data: {
      actorUserId: input.actorUserId,
      action: input.action,
      targetType: input.targetType,
      targetId: input.targetId
    }
  });
}
