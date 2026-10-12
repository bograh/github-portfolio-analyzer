import { parseAnalysisOutput } from './analysis-output.schema';

const valid = {
  purpose: 'Analyze GitHub repositories',
  tech_stack: ['TypeScript', 'NestJS'],
  architectural_patterns: 'Feature modules',
  completeness: 'Complete',
  notable_qualities: ['Tests'],
  complexity_score: 0.7,
  resume_readiness_score: 0.8,
  summary: 'A repository analysis service.',
  resume_bullet: 'Built a repository analyzer.',
};

describe('parseAnalysisOutput', () => {
  it('normalizes valid provider output', () => {
    expect(parseAnalysisOutput(valid)).toEqual({
      purpose: valid.purpose,
      techStack: valid.tech_stack,
      architecturalPatterns: valid.architectural_patterns,
      completeness: valid.completeness,
      notableQualities: valid.notable_qualities,
      complexityScore: valid.complexity_score,
      resumeReadinessScore: valid.resume_readiness_score,
      summary: valid.summary,
      resumeBullet: valid.resume_bullet,
    });
  });

  it('rejects malformed arrays and out-of-range scores', () => {
    expect(() =>
      parseAnalysisOutput({
        ...valid,
        tech_stack: 'TypeScript',
        complexity_score: 1.2,
      }),
    ).toThrow(/tech_stack|complexity_score/);
  });

  it('accepts sentence-length notable qualities but keeps tech names short', () => {
    const sentence = 'x'.repeat(400);
    expect(
      parseAnalysisOutput({ ...valid, notable_qualities: [sentence] })
        .notableQualities,
    ).toEqual([sentence]);
    expect(() =>
      parseAnalysisOutput({ ...valid, tech_stack: [sentence] }),
    ).toThrow(/tech_stack/);
  });
});
