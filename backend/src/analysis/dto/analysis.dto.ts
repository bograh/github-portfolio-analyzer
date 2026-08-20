import type { RepoContents } from '../../github/github.service';

/** Everything the LLM needs to analyze a single repo. */
export interface RepoContext extends RepoContents {
  name: string;
  fullName: string;
  description: string | null;
  language: string | null;
}

/** Structured result parsed from the LLM's JSON response. */
export interface RepoAnalysisResult {
  purpose: string;
  techStack: string[];
  architecturalPatterns: string | null;
  completeness: string | null;
  notableQualities: string[];
  complexityScore: number;
  resumeReadinessScore: number;
  summary: string;
  resumeBullet: string;
  raw: unknown;
  provenance: AnalysisProvenance;
}

export interface AnalysisProvenance {
  provider: string;
  model: string;
  promptVersion: 'prompt-v1';
  outputSchemaVersion: 'analysis-output-v1';
  scoringVersion: 'scoring-v1';
  latencyMs: number;
  inputTokens: number | null;
  outputTokens: number | null;
  repaired: boolean;
}
