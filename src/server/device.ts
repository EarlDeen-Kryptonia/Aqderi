// Telling one student's phone from another. The id lives in a long-lived cookie set by the server,
// because some phones clear a page's own storage after a week without a visit.
const NAME = "__Host-device";
const valid = /^[\w-]{1,100}$/;

export const readDevice = (req: Request) =>
  new RegExp(`(?:^|; )${NAME}=([\\w-]{1,100})(?:;|$)`).exec(req.headers.get("Cookie") ?? "")?.[1] ?? "";

export const deviceCookie = (id: string): Record<string, string> => valid.test(id)
  ? { "Set-Cookie": `${NAME}=${id}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${400 * 24 * 3600}` }
  : {};

export type PhoneProblem = "NO_DEVICE" | "OTHERS_PHONE" | "OTHER_PHONE" | "SHARED_DEVICE";

/** Null means the student may be approved from this phone without a check. */
export function phoneProblem(p: { device: string | null; registered: string | null; owner: boolean; used: boolean }): PhoneProblem | null {
  if (!p.device) return "NO_DEVICE";
  if (p.device === p.registered) return null;
  if (p.owner) return "OTHERS_PHONE";
  if (p.registered) return "OTHER_PHONE";
  return p.used ? "SHARED_DEVICE" : null;
}
