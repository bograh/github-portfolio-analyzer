import { ScoringService } from './scoring.service';
import { Repo } from '../database/entities/repo.entity';

function makeRepo(overrides: Partial<Repo> = {}): Repo {
  return {
    id: 'repo-1',
    githubId: 12345,
    name: 'test-repo',
    fullName: 'user/test-repo',
    description: null,
    language: null,
    size: 100,
    stargazersCount: 0,
    fork: false,
    archived: false,
    pushedAt: new Date(),
    createdAt: new Date(),
    updatedAt: new Date(),
    ownerId: 'user-1',
    ...overrides,
  } as unknown as Repo;
}

describe('ScoringService', () => {
  let service: ScoringService;

  beforeEach(() => {
    service = new ScoringService();
  });

  describe('scoreHeuristic', () => {
    it('should return null for fork repos', () => {
      const repo = makeRepo({ fork: true });
      expect(service.scoreHeuristic(repo)).toBeNull();
    });

    it('should return null for archived repos', () => {
      const repo = makeRepo({ archived: true });
      expect(service.scoreHeuristic(repo)).toBeNull();
    });

    it('should return null for both fork and archived', () => {
      const repo = makeRepo({ fork: true, archived: true });
      expect(service.scoreHeuristic(repo)).toBeNull();
    });

    describe('recencyScore', () => {
      it('should give 1.0 for repos pushed within 3 months', () => {
        const repo = makeRepo({ pushedAt: new Date() });
        const result = service.scoreHeuristic(repo);
        expect(result!.recencyScore).toBe(1.0);
      });

      it('should give 0.7 for repos pushed 3-6 months ago', () => {
        const fourMonthsAgo = new Date();
        fourMonthsAgo.setMonth(fourMonthsAgo.getMonth() - 4);
        const repo = makeRepo({ pushedAt: fourMonthsAgo });
        const result = service.scoreHeuristic(repo);
        expect(result!.recencyScore).toBe(0.7);
      });

      it('should give 0.4 for repos pushed 6-12 months ago', () => {
        const nineMonthsAgo = new Date();
        nineMonthsAgo.setMonth(nineMonthsAgo.getMonth() - 9);
        const repo = makeRepo({ pushedAt: nineMonthsAgo });
        const result = service.scoreHeuristic(repo);
        expect(result!.recencyScore).toBe(0.4);
      });

      it('should give 0.1 for repos pushed > 12 months ago', () => {
        const twoYearsAgo = new Date();
        twoYearsAgo.setFullYear(twoYearsAgo.getFullYear() - 2);
        const repo = makeRepo({ pushedAt: twoYearsAgo });
        const result = service.scoreHeuristic(repo);
        expect(result!.recencyScore).toBe(0.1);
      });

      it('should give 0.1 for repos with null pushedAt', () => {
        const repo = makeRepo({ pushedAt: undefined! });
        const result = service.scoreHeuristic(repo);
        expect(result!.recencyScore).toBe(0.1);
      });
    });

    describe('substanceScore', () => {
      it('should give 1.0 for size > 1000 KB', () => {
        const repo = makeRepo({ size: 2000 });
        const result = service.scoreHeuristic(repo);
        expect(result!.substanceScore).toBe(1.0);
      });

      it('should give 0.6 for size 100-1000 KB', () => {
        const repo = makeRepo({ size: 500 });
        const result = service.scoreHeuristic(repo);
        expect(result!.substanceScore).toBe(0.6);
      });

      it('should give 0.2 for size < 100 KB', () => {
        const repo = makeRepo({ size: 50 });
        const result = service.scoreHeuristic(repo);
        expect(result!.substanceScore).toBe(0.2);
      });

      it('should add star bonus capped at 0.3 extra', () => {
        const repo = makeRepo({ size: 500, stargazersCount: 5 });
        const result = service.scoreHeuristic(repo);
        expect(result!.substanceScore).toBeCloseTo(0.9, 10);
      });

      it('should cap substanceScore at 1.0', () => {
        const repo = makeRepo({ size: 2000, stargazersCount: 20 });
        const result = service.scoreHeuristic(repo);
        expect(result!.substanceScore).toBe(1.0);
      });
    });

    describe('readmeScore', () => {
      it('should give 0 for no description', () => {
        const repo = makeRepo({ description: undefined! });
        const result = service.scoreHeuristic(repo);
        expect(result!.readmeScore).toBe(0);
      });

      it('should give 0.5 for description > 100 chars', () => {
        const desc = 'A'.repeat(150);
        const repo = makeRepo({ description: desc });
        const result = service.scoreHeuristic(repo);
        expect(result!.readmeScore).toBe(0.5);
      });

      it('should give 1.0 for description > 300 chars', () => {
        const desc = 'A'.repeat(350);
        const repo = makeRepo({ description: desc });
        const result = service.scoreHeuristic(repo);
        expect(result!.readmeScore).toBe(1.0);
      });

      it('should give 0 for description <= 100 chars', () => {
        const desc = 'short desc';
        const repo = makeRepo({ description: desc });
        const result = service.scoreHeuristic(repo);
        expect(result!.readmeScore).toBe(0);
      });
    });

    describe('totalScore', () => {
      it('should compute weighted average (35% recency, 40% substance, 25% readme)', () => {
        const nineMonthsAgo = new Date();
        nineMonthsAgo.setMonth(nineMonthsAgo.getMonth() - 9);
        const repo = makeRepo({
          pushedAt: nineMonthsAgo,
          size: 500,
          stargazersCount: 0,
          description: 'A'.repeat(150),
        });
        const result = service.scoreHeuristic(repo);
        const expected = 0.35 * 0.4 + 0.4 * 0.6 + 0.25 * 0.5;
        expect(result!.totalScore).toBeCloseTo(expected, 10);
      });
    });
  });

  describe('rank', () => {
    it('blends heuristic (30%) and AI (70%) scores and ranks descending', () => {
      const repoA = makeRepo({ id: 'repo-a', name: 'alpha', size: 2000 });
      const repoB = makeRepo({ id: 'repo-b', name: 'beta', size: 2000 });

      const analyses = [
        {
          id: 'ra-a',
          repoId: 'repo-a',
          complexityScore: 0.4,
          resumeReadinessScore: 0.4,
        },
        {
          id: 'ra-b',
          repoId: 'repo-b',
          complexityScore: 0.9,
          resumeReadinessScore: 0.9,
        },
      ] as unknown as import('../database/entities/repo-analysis.entity').RepoAnalysis[];

      const ranked = service.rank(analyses, [repoA, repoB]);

      expect(ranked).toHaveLength(2);
      // repo-b has the higher AI score, so it should rank first.
      expect(ranked[0].repo.id).toBe('repo-b');
      expect(ranked[0].rank).toBe(1);
      expect(ranked[1].rank).toBe(2);

      const heuristic = service.scoreHeuristic(repoB)!.totalScore;
      const expectedComposite = 0.3 * heuristic + 0.7 * 0.9;
      expect(ranked[0].compositeScore).toBeCloseTo(expectedComposite, 10);
    });

    it('skips analyses whose repo is missing', () => {
      const analyses = [
        {
          id: 'ra-x',
          repoId: 'ghost',
          complexityScore: 1,
          resumeReadinessScore: 1,
        },
      ] as unknown as import('../database/entities/repo-analysis.entity').RepoAnalysis[];
      expect(service.rank(analyses, [])).toHaveLength(0);
    });
  });
});
