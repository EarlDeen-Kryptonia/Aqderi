export type Academic = {
  units: { id: string; name: string; type: string }[];
  sessions: { id: string; name: string; startsOn: string; endsOn: string }[];
  terms: { id: string; sessionId: string; name: string; startsOn: string; endsOn: string }[];
  courses: { id: string; code: string; title: string; units: number; level: string; category: string; kind: string }[];
};
export type People = {
  total: number;
  programmes: { id: string; name: string }[];
  students: { matricNo: string; fullName: string; programme: string; level: string; status: string }[];
  lecturers: { id: string; staffNo: string; fullName: string }[];
  allocations: { code: string; term: string; fullName: string }[];
};
export type Me = { name: string; kind: "student" | "lecturer" | "admin"; school: { name: string; slug: string } };
