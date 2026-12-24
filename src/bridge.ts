import { PrismaClient } from '@prisma/client';
import { randomUUID } from 'node:crypto';
export class Bridge {
  constructor(readonly db = new PrismaClient()) {}
  async provision(uid: string, role: string) {
    // Called only by a trusted operator, never through an agent or public endpoint.
    return this.db.$transaction(async tx => {
      await tx.user.upsert({ where: { id: uid }, create: { id: uid }, update: {} });
      await tx.role.upsert({ where: { id: role }, create: { id: role }, update: {} });
      return tx.userRole.upsert({ where: { userId_roleId: { userId: uid, roleId: role } }, create: { userId: uid, roleId: role }, update: {} });
    });
  }
  async moderate(uid: string, targetId: string, action: 'flag' | 'verify') {
    return this.db.$transaction(async tx => {
      const membership = await tx.userRole.findUnique({ where: { userId_roleId: { userId: uid, roleId: 'moderator' } } });
      if (!membership) throw Error('Moderator role required');
      const id = randomUUID();
      // Prisma tagged SQL parameterizes all values, including adversarial target IDs.
      await tx.$executeRaw`INSERT INTO moderation_audit (id, actor_id, target_id, action) VALUES (${id}, ${uid}, ${targetId}, ${action})`;
      return { id, targetId, action };
    });
  }
}
