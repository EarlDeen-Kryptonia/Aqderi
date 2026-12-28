import type { Academic } from "../lib/types";
import { options } from "../ui/fields";

export const termOptions = (a: Academic) =>
  options(a.terms.map((t) => [t.id, `${a.sessions.find((s) => s.id === t.sessionId)?.name} ${t.name}`]));
export const courseOptions = (a: Academic) => options(a.courses.map((c) => [c.id, `${c.code} ${c.title}`]));
