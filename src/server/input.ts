// Shared building blocks for checking what clients send.
import { z } from "zod";
import { HttpError } from "./http.ts";

// PostgreSQL cannot store a NUL character in text.
const clean = z.string().refine((s) => !s.includes("\0"));

/** Trimmed, 1 to max characters. */
export const required = (max: number) => clean.trim().min(1).max(max);
/** Trimmed. Anything missing, too long or not text becomes "". */
export const optional = (max: number) => clean.trim().max(max).catch("");
/** A real calendar date, YYYY-MM-DD. */
export const date = z.iso.date();
export const email = required(200).toLowerCase().regex(/^\S+@\S+\.\S+$/);
export const password = clean.min(12).max(128);

/** Returns only the declared fields, or stops the request with a message for the user. */
export function parse<T extends z.ZodRawShape>(shape: T, input: unknown, message: string, status = 400) {
  const result = z.object(shape).safeParse(input);
  if (!result.success) throw new HttpError(status, message);
  return result.data;
}
