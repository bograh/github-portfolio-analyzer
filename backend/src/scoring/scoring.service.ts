import { Injectable } from '@nestjs/common';
import { Repo } from '../database/entities/repo.entity';
import { RepoAnalysis } from '../database/entities/repo-analysis.entity';
import { HeuristicScore, RankedRepo } from './dto/score.dto';

// Composite score weights (PRD §8): cheap heuristics inform, AI deep-read decides.
const HEURISTIC_WEIGHT = 0.3;
const AI_WEIGHT = 0.7;

@Injectable()
export class ScoringService {
  scoreHeuristic(repo: Repo): HeuristicScore | null {
    if (repo.fork || repo.archived) {
      return null;
    }

    const recencyScore = this.computeRecencyScore(repo.pushedAt);
    const substanceScore = this.computeSubstanceScore(
      repo.size,
      repo.stargazersCount,
    );
    const readmeScore = this.computeReadmeScore(repo.description);
    const totalScore =
      0.35 * recencyScore + 0.4 * substanceScore + 0.25 * readmeScore;

    return { recencyScore, substanceScore, readmeScore, totalScore };
  }

  /**
   * Blend pass 1 heuristics (30%) and pass 2 AI scores (70%) into a composite
   * ranking. Returns repos sorted by composite score, highest first, with a
   * 1-based rank assigned.
   */
  rank(analyses: RepoAnalysis[], repos: Repo[]): RankedRepo[] {
    const repoById = new Map(repos.map((r) => [r.id, r]));

    const ranked = analyses
      .map((analysis) => {
        const repo = repoById.get(analysis.repoId);
        if (!repo) return null;

        const heuristicsBreakdown = this.scoreHeuristic(repo);
        const heuristicTotal = heuristicsBreakdown?.totalScore ?? 0;

        const aiScore =
          (analysis.complexityScore + analysis.resumeReadinessScore) / 2;
        const compositeScore =
          HEURISTIC_WEIGHT * heuristicTotal + AI_WEIGHT * aiScore;

        return {
          repo,
          analysis,
          rank: 0,
          heuristicsBreakdown,
          aiBreakdown: {
            complexityScore: analysis.complexityScore,
            resumeReadinessScore: analysis.resumeReadinessScore,
            aiScore,
          },
          compositeScore,
        } satisfies RankedRepo;
      })
      .filter((entry): entry is RankedRepo => entry !== null);

    ranked.sort((a, b) => b.compositeScore - a.compositeScore);
    ranked.forEach((entry, index) => {
      entry.rank = index + 1;
    });

    return ranked;
  }

  private computeRecencyScore(pushedAt: Date | null | undefined): number {
    if (!pushedAt) return 0.1;

    const now = new Date();
    const monthsDiff =
      (now.getFullYear() - pushedAt.getFullYear()) * 12 +
      (now.getMonth() - pushedAt.getMonth());

    if (monthsDiff <= 3) return 1.0;
    if (monthsDiff <= 6) return 0.7;
    if (monthsDiff <= 12) return 0.4;
    return 0.1;
  }

  private computeSubstanceScore(size: number, stargazersCount: number): number {
    let baseScore: number;
    if (size > 1000) baseScore = 1.0;
    else if (size >= 100) baseScore = 0.6;
    else baseScore = 0.2;

    const starBonus = Math.min(stargazersCount * 0.1, 0.3);
    return Math.min(baseScore + starBonus, 1.0);
  }

  private computeReadmeScore(description: string | null | undefined): number {
    if (!description) return 0;
    if (description.length > 300) return 1.0;
    if (description.length > 100) return 0.5;
    return 0;
  }
}
