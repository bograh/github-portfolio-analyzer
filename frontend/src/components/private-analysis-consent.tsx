'use client';

import { useEffect, useState } from 'react';
import {
  getPrivateAnalysisConsent,
  grantPrivateAnalysisConsent,
  revokePrivateAnalysisConsent,
  type PrivateAnalysisConsentState,
} from '@/lib/api';

export interface PrivateAnalysisConsentProps {
  onChange: (enabled: boolean) => void;
  excludedCount?: number;
}

const INITIAL_STATE: PrivateAnalysisConsentState = {
  enabled: false,
  acceptedAt: null,
  policyVersion: 'private-analysis-v1',
};

export function PrivateAnalysisConsent({
  onChange,
  excludedCount = 0,
}: PrivateAnalysisConsentProps) {
  const [consent, setConsent] = useState<PrivateAnalysisConsentState | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void getPrivateAnalysisConsent()
      .then((state) => {
        if (cancelled) return;
        setConsent(state);
        onChange(state.enabled);
      })
      .catch(() => {
        if (cancelled) return;
        setConsent(INITIAL_STATE);
        onChange(false);
      });
    return () => {
      cancelled = true;
    };
  }, [onChange]);

  async function update(next: 'grant' | 'revoke') {
    setError(null);
    try {
      const state =
        next === 'grant'
          ? await grantPrivateAnalysisConsent()
          : await revokePrivateAnalysisConsent();
      setConsent(state);
      setConfirming(false);
      onChange(state.enabled);
    } catch (caught: unknown) {
      setError(caught instanceof Error ? caught.message : 'Could not update consent');
    }
  }

  if (consent === null) return null;

  return (
    <section className="mb-6 rounded-2xl border border-border bg-surface p-4" aria-labelledby="private-analysis-heading">
      <h2 id="private-analysis-heading" className="text-sm font-medium text-fg">
        {consent.enabled
          ? 'Private repository analysis is enabled'
          : 'Private repository analysis is off'}
      </h2>
      <p className="mt-1 text-xs text-muted" aria-live="polite">
        {consent.enabled
          ? `${excludedCount} private ${excludedCount === 1 ? 'repository is' : 'repositories are'} eligible for new analyses under the current filters.`
          : excludedCount > 0
            ? `${excludedCount} private ${excludedCount === 1 ? 'repository is' : 'repositories are'} excluded from new analyses.`
            : 'Private repositories stay visible but are excluded from new analyses.'}
      </p>
      {error && <p role="alert" className="mt-2 text-xs text-danger">{error}</p>}
      {consent.enabled ? (
        <button
          type="button"
          onClick={() => void update('revoke')}
          className="mt-3 rounded-lg border border-border px-3 py-1.5 text-xs text-fg hover:bg-border"
        >
          Disable private analysis
        </button>
      ) : confirming ? (
        <div
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="private-analysis-confirmation"
          aria-describedby="private-analysis-warning"
          className="mt-3 rounded-xl border border-warning/30 bg-warning/10 p-3"
        >
          <h3 id="private-analysis-confirmation" className="text-xs font-medium text-fg">
            Confirm private analysis
          </h3>
          <p id="private-analysis-warning" className="mt-1 text-xs text-fg">
            Selected source files will be sent to the configured AI provider. Do not enable this for repositories whose code you cannot share with that provider.
          </p>
          <div className="mt-3 flex gap-2">
            <button
              type="button"
              onClick={() => void update('grant')}
              className="rounded-lg bg-accent px-3 py-1.5 text-xs font-medium text-white"
            >
              Confirm and enable
            </button>
            <button
              type="button"
              onClick={() => setConfirming(false)}
              className="rounded-lg border border-border px-3 py-1.5 text-xs text-fg"
            >
              Cancel
            </button>
          </div>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => setConfirming(true)}
          className="mt-3 rounded-lg border border-border px-3 py-1.5 text-xs text-fg hover:bg-border"
        >
          Enable private analysis
        </button>
      )}
    </section>
  );
}
