import type { InputHTMLAttributes, ReactNode } from "react";

/** A labelled input, required unless told otherwise. */
export function Field({ label, hint, ...props }: { label: string; hint?: string } & InputHTMLAttributes<HTMLInputElement>) {
  return <label>{label}<input required autoCapitalize="none" {...props} />{hint && <small>{hint}</small>}</label>;
}
export const Input = ({ label, ...props }: { label: string } & InputHTMLAttributes<HTMLInputElement>) =>
  <label>{label}<input required {...props} /></label>;
export const Pick = ({ label, name, children }: { label: string; name: string; children: ReactNode }) =>
  <label>{label}<select name={name} required>{children}</select></label>;
export const options = (items: [string, string][]) => items.map(([value, text]) => <option key={value} value={value}>{text}</option>);
export const word = (w: string) => w[0] + w.slice(1).toLowerCase();
