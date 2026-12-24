import { Prisma, PrismaClient } from "@prisma/client";

const db = new PrismaClient();

/** institutionId must come from the verified session, never from request input. */
export function withTenant<T>(
  institutionId: string,
  work: (tx: Prisma.TransactionClient) => Promise<T>,
): Promise<T> {
  return db.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT set_config('app.institution_id', ${institutionId}, true)`;
    return work(tx);
  });
}
