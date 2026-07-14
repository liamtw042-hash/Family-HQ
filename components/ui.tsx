import Link from "next/link";

export function PageHeader({
  title,
  subtitle,
  action,
}: {
  title: string;
  subtitle?: string;
  action?: React.ReactNode;
}) {
  return (
    <header className="flex items-start justify-between gap-3 px-5 pb-2 pt-6">
      <div>
        <h1 className="text-[26px] font-semibold tracking-tight">{title}</h1>
        {subtitle && <p className="mt-0.5 text-ink-soft">{subtitle}</p>}
      </div>
      {action}
    </header>
  );
}

export function SectionLabel({ children }: { children: React.ReactNode }) {
  return (
    <h2 className="px-5 pb-2 pt-5 text-xs font-semibold uppercase tracking-wide text-ink-faint">
      {children}
    </h2>
  );
}

export function EmptyState({
  title,
  body,
  action,
}: {
  title: string;
  body: string;
  action?: { href?: string; label: string; onClick?: () => void };
}) {
  return (
    <div className="mx-5 mt-6 rounded-2xl border border-dashed border-line bg-white/60 px-6 py-10 text-center">
      <p className="text-lg font-semibold">{title}</p>
      <p className="mx-auto mt-1.5 max-w-xs text-ink-soft">{body}</p>
      {action &&
        (action.href ? (
          <Link
            href={action.href}
            className="mt-5 inline-block rounded-xl bg-accent px-5 py-2.5 font-semibold text-white"
          >
            {action.label}
          </Link>
        ) : (
          <button
            onClick={action.onClick}
            className="mt-5 inline-block rounded-xl bg-accent px-5 py-2.5 font-semibold text-white"
          >
            {action.label}
          </button>
        ))}
    </div>
  );
}

export function Card({
  children,
  className = "",
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={`rounded-2xl border border-line bg-white shadow-card ${className}`}>
      {children}
    </div>
  );
}
