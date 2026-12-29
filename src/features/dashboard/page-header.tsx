import type { ReactNode } from 'react';

export const PageHeader = ({ title, text, children }: { title: string; text?: string; children?: ReactNode }) => (
  <header className="mb-6 flex flex-wrap items-center justify-between gap-3">
    <div>
      <h1 className="text-xl font-semibold">{title}</h1>
      {text && <p className="mt-0.5 text-muted">{text}</p>}
    </div>
    {children && <div className="flex items-center gap-2">{children}</div>}
  </header>
);
