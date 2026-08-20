import { ScoreRing } from './score-ring';

export interface PhaseIndicatorProps {
  phase: string;
  progress: number;
  label: string;
}

export function PhaseIndicator({ phase, progress, label }: PhaseIndicatorProps) {
  return (
    <div className="flex flex-col items-center gap-4">
      <ScoreRing score={progress} size="lg" />
      <div className="text-center">
        <p className="font-medium text-fg">{phase}</p>
        <p className="text-sm text-muted">{label}</p>
      </div>
    </div>
  );
}
