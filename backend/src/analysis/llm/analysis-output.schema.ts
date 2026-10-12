import { z } from 'zod';

const boundedText = z.string().trim().min(1).max(4_000);
const boundedList = (maxItemLength: number) =>
  z.array(z.string().trim().min(1).max(maxItemLength)).max(30);

/** Models frequently ignore a 0–1 scale and return 0–100; normalize that. */
const unitScore = z
  .number()
  .finite()
  .transform((value) => (value > 1 && value <= 100 ? value / 100 : value))
  .refine((value) => value >= 0 && value <= 1, {
    message: 'expected number between 0 and 1',
  });

/** Some models return lists where the schema asks for prose; join them. */
const textOrList = z
  .union([z.string(), z.array(z.string()), z.null()])
  .transform((value) =>
    Array.isArray(value)
      ? value
          .map((item) => item.trim())
          .filter(Boolean)
          .join('; ')
      : value,
  )
  .pipe(boundedText.nullable());

const AnalysisOutputSchema = z.object({
  purpose: boundedText,
  tech_stack: boundedList(200),
  architectural_patterns: textOrList,
  completeness: textOrList,
  // Qualities are short sentences, not labels; models often run past 200 chars.
  notable_qualities: boundedList(1_000),
  complexity_score: unitScore,
  resume_readiness_score: unitScore,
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
