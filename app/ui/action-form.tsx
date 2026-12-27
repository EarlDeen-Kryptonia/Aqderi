import type { ReactNode } from "react";

type Props = {
  title: string; busy: boolean; children: ReactNode;
  onSubmit: (data: FormData, form: HTMLFormElement) => void;
};

/** A form that stays folded away until its title is tapped, so phone screens stay short. */
export default function ActionForm({ title, busy, onSubmit, children }: Props) {
  return (
    <details>
      <summary>{title}</summary>
      <form aria-label={title} onSubmit={(e) => {
        e.preventDefault();
        onSubmit(new FormData(e.currentTarget), e.currentTarget);
      }}>
        {children}<button disabled={busy}>{title}</button>
      </form>
    </details>
  );
}
