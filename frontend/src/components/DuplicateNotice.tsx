import { TriangleAlert } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link } from 'react-router';

export interface DuplicateItem {
  id: string;
  href: string;
  label: string;
  sub?: string;
  reason: string;
}

/**
 * Soft "this may already exist" warning (BL-R1-01). Informational only: it never blocks saving,
 * and links open in a new tab so the half-filled form is not lost.
 */
export function DuplicateNotice({
  title,
  items,
  footer,
}: {
  title: string;
  items: DuplicateItem[];
  footer?: ReactNode;
}) {
  if (!items.length && !footer) return null;
  return (
    <div role="status" className="rounded-md border border-warning/50 bg-warning/10 px-3 py-2.5 text-sm">
      <p className="flex items-center gap-2 font-medium">
        <TriangleAlert className="size-4 shrink-0 text-warning" aria-hidden />
        {title}
      </p>
      {items.length ? (
        <ul className="mt-1.5 space-y-1 pl-6">
          {items.map((d) => (
            <li key={d.id} className="min-w-0">
              <Link
                to={d.href}
                target="_blank"
                rel="noopener"
                className="font-medium underline-offset-2 hover:underline"
              >
                {d.label}
              </Link>
              {d.sub ? <span className="text-muted-foreground"> · {d.sub}</span> : null}
              <span className="block text-xs text-muted-foreground">{d.reason}</span>
            </li>
          ))}
        </ul>
      ) : null}
      {footer ? <p className="mt-1.5 pl-6 text-xs text-muted-foreground">{footer}</p> : null}
      <p className="mt-1.5 pl-6 text-xs text-muted-foreground">You can still save: this is only a warning.</p>
    </div>
  );
}
