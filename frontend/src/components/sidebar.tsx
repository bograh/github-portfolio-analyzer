'use client';

import type { User } from '@/lib/api';

export type PanelId = 'repos' | 'analysis' | 'results' | 'portfolio';

export interface SidebarProps {
  activePanel: PanelId;
  onPanelChange: (panel: PanelId) => void;
  user: User;
}

const NAV_ITEMS: { id: PanelId; label: string; icon: string }[] = [
  { id: 'repos', label: 'Repositories', icon: 'R' },
  { id: 'analysis', label: 'Analysis', icon: 'A' },
  { id: 'results', label: 'Results', icon: 'Rs' },
  { id: 'portfolio', label: 'Portfolio', icon: 'Pf' },
];

export function Sidebar({ activePanel, onPanelChange, user }: SidebarProps) {
  return (
    <>
      {/* Desktop sidebar */}
      <aside className="hidden w-56 shrink-0 border-r border-border bg-surface lg:flex lg:flex-col">
        <div className="flex h-14 items-center gap-2 border-b border-border px-4">
          <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-accent/20 text-sm font-bold text-accent">
            G
          </div>
          <span className="font-semibold text-sm">Portfolio</span>
        </div>

        <nav className="flex-1 space-y-0.5 p-2">
          {NAV_ITEMS.map((item) => (
            <button
              key={item.id}
              onClick={() => onPanelChange(item.id)}
              className={`flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm transition-colors ${
                activePanel === item.id
                  ? 'bg-accent/10 text-accent font-medium'
                  : 'text-muted hover:bg-border hover:text-fg'
              }`}
            >
              <span className="flex h-5 w-5 items-center justify-center rounded text-[10px] font-bold">
                {item.icon}
              </span>
              {item.label}
            </button>
          ))}
        </nav>

        <div className="border-t border-border p-3">
          <div className="flex items-center gap-2 text-sm">
            <div className="flex h-7 w-7 items-center justify-center rounded-full bg-accent/20 text-xs font-bold text-accent">
              {user.username.charAt(0).toUpperCase()}
            </div>
            <span className="text-muted truncate">{user.username}</span>
          </div>
        </div>
      </aside>

      {/* Mobile bottom bar */}
      <nav className="fixed bottom-0 left-0 right-0 z-50 flex border-t border-border bg-surface lg:hidden">
        {NAV_ITEMS.map((item) => (
          <button
            key={item.id}
            onClick={() => onPanelChange(item.id)}
            className={`flex flex-1 flex-col items-center gap-0.5 py-2 text-[10px] transition-colors ${
              activePanel === item.id
                ? 'text-accent'
                : 'text-muted'
            }`}
          >
            <span className="text-sm font-bold">{item.icon}</span>
            {item.label}
          </button>
        ))}
      </nav>
    </>
  );
}
