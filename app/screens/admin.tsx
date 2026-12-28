import { useState } from "react";
import { signInLink } from "../lib/links";
import Structure from "./structure";
import Academics from "./academics";
import People from "./people";

const TABS = { structure: "Structure", academics: "Courses", students: "Students", lecturers: "Lecturers" };
type Tab = keyof typeof TABS;

export default function Admin({ school }: { school: string }) {
  const [tab, setTab] = useState<Tab>("structure");
  return <>
    <p className="share">Sign-in link for your staff and students: <a href={signInLink(school)}>{signInLink(school)}</a></p>
    <nav>{(Object.keys(TABS) as Tab[]).map((t) =>
      <button key={t} type="button" aria-pressed={tab === t} onClick={() => setTab(t)}>{TABS[t]}</button>)}</nav>
    {tab === "structure" ? <Structure /> : tab === "academics" ? <Academics />
      : <People key={tab} view={tab} school={school} />}
  </>;
}
