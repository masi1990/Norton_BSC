import { PrismaClient } from "@prisma/client";

export const writeAudit = async (params: {
  prisma: PrismaClient;
  actorId?: string;
  actorRole?: string;
  action: string;
  entityType: string;
  entityId?: string;
  before?: unknown;
  after?: unknown;
  source: string;
}) => {
  await params.prisma.auditLog.create({
    data: {
      actorId: params.actorId,
      actorRole: params.actorRole,
      action: params.action,
      entityType: params.entityType,
      entityId: params.entityId,
      beforeJson: params.before ? JSON.stringify(params.before) : undefined,
      afterJson: params.after ? JSON.stringify(params.after) : undefined,
      source: params.source
    }
  });
};
