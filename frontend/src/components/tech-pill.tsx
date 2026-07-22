export interface TechPillProps {
  name: string;
}

export function TechPill({ name }: TechPillProps) {
  return (
    <span className="inline-block rounded-full border border-border bg-surface px-2.5 py-0.5 text-xs text-muted">
      {name}
    </span>
  );
}
