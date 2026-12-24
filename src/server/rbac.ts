export type Grant = {
  permissions: string[];
  unitPath?: string;
  offeringId?: string;
};
export type Target = { unitPath?: string; offeringId?: string };

/** Deny by default. A scoped grant never covers an unscoped target. */
export function can(grants: Grant[], permission: string, target: Target = {}): boolean {
  return grants.some((g) => {
    if (!g.permissions.includes(permission)) return false;
    if (g.offeringId) return g.offeringId === target.offeringId;
    if (g.unitPath) return target.unitPath?.startsWith(g.unitPath) ?? false;
    return true;
  });
}
