import type { Repo } from '../../database/entities/repo.entity';
import type { RepoAnalysis } from '../../database/entities/repo-analysis.entity';

export interface HeuristicScore {
  recencyScore: number;
  substanceScore: number;
  readmeScore: number;
  totalScore: number;
}

export interface AiBreakdown {
  complexityScore: number;
  resumeReadinessScore: number;
  aiScore: number;
}

export interface RankedRepo {
  repo: Repo;
  analysis: RepoAnalysis;
  rank: number;
  heuristicsBreakdown: HeuristicScore | null;
  aiBreakdown: AiBreakdown;
  compositeScore: number;
}
