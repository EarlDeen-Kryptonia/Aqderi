// Is a student roughly where the class is? Phone positions indoors are rough and can be faked,
// so a failed check only asks the lecturer to confirm. It never marks anyone absent.
import { z } from "zod";

export type Place = { lat: number; lng: number; accuracy: number };
export type PlaceProblem = "NO_LOCATION" | "IMPRECISE_LOCATION" | "FAR_FROM_CLASS";

/** Metres a student may be from the lecturer, before allowing for either phone's error. */
export const RADIUS = 100;
/** A position less certain than this many metres proves nothing. */
export const MAX_ACCURACY = 150;

const shape = z.object({
  lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180), accuracy: z.number().nonnegative(),
});
/** The position a browser sent, or null if it is missing or makes no sense. */
export const readPlace = (input: unknown): Place | null => shape.safeParse(input).data ?? null;

/** Metres between two points on the ground. */
export function distance(a: Place, b: Place): number {
  const rad = Math.PI / 180;
  const h = Math.sin(((b.lat - a.lat) * rad) / 2) ** 2
    + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(((b.lng - a.lng) * rad) / 2) ** 2;
  return 2 * 6_371_000 * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Null means the student passes. A class without a position is not checked. */
export function placeProblem(room: Place | null, student: Place | null): PlaceProblem | null {
  if (!room) return null;
  if (!student) return "NO_LOCATION";
  if (distance(room, student) > RADIUS + room.accuracy + Math.min(student.accuracy, MAX_ACCURACY)) return "FAR_FROM_CLASS";
  return student.accuracy > MAX_ACCURACY ? "IMPRECISE_LOCATION" : null;
}
