import { useState } from "react";
import Structure from "./structure";
import Academics from "./academics";
import People from "./people";

const TABS = { structure: ["Structure", Structure], academics: ["Courses", Academics], people: ["People", People] } as const;

export default function Admin() {
  const [tab, setTab] = useState<keyof typeof TABS>("structure");
  const Screen = TABS[tab][1];
  return <>
    <nav>{(Object.keys(TABS) as (keyof typeof TABS)[]).map((t) =>
      <button key={t} type="button" aria-pressed={tab === t} onClick={() => setTab(t)}>{TABS[t][0]}</button>)}</nav>
    <Screen />
  </>;
}
