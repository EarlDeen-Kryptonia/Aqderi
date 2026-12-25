"use client";
import { useEffect, useState } from "react";

export default function Mine({ api }: { api: (path: string) => Promise<any> }) {
  const [courses, setCourses] = useState<any[]>();
  const [error, setError] = useState("");
  useEffect(() => { api("/api/my-courses").then((r) => setCourses(r.courses)).catch((e) => setError(e.message)); }, []);
  if (!courses) return <p role="status">{error || "Loading your courses"}</p>;
  if (!courses.length) return <p>No courses yet. Ask your department to register or assign you.</p>;
  return (
    <ul className="tree">{courses.map((c) => <li key={c.code + c.term}>
      <strong>{c.code}</strong> {c.title}
      <small>{c.term}{c.students === null ? "" : `, ${c.students} students registered`}</small>
    </li>)}</ul>
  );
}
