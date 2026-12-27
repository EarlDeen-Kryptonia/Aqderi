import type { FormEvent, ReactNode } from "react";

type Props = {
  title: string; busy: boolean; children: ReactNode;
  heading?: string; onSubmit: (data: FormData, form: HTMLFormElement) => void;
};

/** A titled form whose button carries the same name. */
export default function ActionForm({ title, heading = title, busy, onSubmit, children }: Props) {
  return (
    <form aria-label={title} onSubmit={(e: FormEvent<HTMLFormElement>) => {
      e.preventDefault();
      onSubmit(new FormData(e.currentTarget), e.currentTarget);
    }}>
      <h2>{heading}</h2>{children}<button disabled={busy}>{title}</button>
    </form>
  );
}
