import { z } from 'zod';

const boundedText = z.string().trim().min(1).max(4_000);
const boundedList = z.array(z.string().trim().min(1).max(200)).max(30);

const AnalysisOutputSchema = z.object({
  purpose: boundedText,
  tech_stack: boundedList,
  architectural_patterns: boundedText.nullable(),
  completeness: boundedText.nullable(),
  notable_qualities: boundedList,
  complexity_score: z.number().finite().min(0).max(1),
  resume_readiness_score: z.number().finite().min(0).max(1),
  summary: boundedText,
  resume_bullet: boundedText,
});

export interface ParsedAnalysisOutput {
  purpose: string;
  techStack: string[];
  architecturalPatterns: string | null;
  completeness: string | null;
  notableQualities: string[];
  complexityScore: number;
  resumeReadinessScore: number;
  summary: string;
  resumeBullet: string;
}

export function parseAnalysisOutput(value: unknown): ParsedAnalysisOutput {
  const parsed = AnalysisOutputSchema.parse(value);
  return {
    purpose: parsed.purpose,
    techStack: parsed.tech_stack,
    architecturalPatterns: parsed.architectural_patterns,
    completeness: parsed.completeness,
    notableQualities: parsed.notable_qualities,
    complexityScore: parsed.complexity_score,
    resumeReadinessScore: parsed.resume_readiness_score,
    summary: parsed.summary,
    resumeBullet: parsed.resume_bullet,
  };
}
