import { z } from "zod";

export const CategorySchema = z.enum(["requirement", "deliverable", "feature", "constraint", "date", "responsibility"]);
export const StatusSchema = z.enum(["confirmed", "unclear", "missing"]);
export const AnalysisLanguageSchema = z.enum(["auto", "en", "hi", "mr"]);

export const ItemSchema = z.object({
  id: z.string().default(""),
  category: CategorySchema,
  text: z.string().min(1),
  status: StatusSchema,
  evidence: z.string().default(""),
  issue: z.string().default(""),
});
export const ConflictSchema = z.object({
  description: z.string().min(1),
  evidence: z.array(z.string()).default([]),
});
export const QuestionSchema = z.object({
  question: z.string().min(1),
  priority: z.enum(["high", "medium", "low"]),
  itemId: z.string().optional(),
});
export const AnalysisSchema = z.object({
  summary: z.string().default(""),
  items: z.array(ItemSchema),
  conflicts: z.array(ConflictSchema).default([]),
  questions: z.array(QuestionSchema).default([]),
});

export const ReviewItemSchema = ItemSchema.extend({
  verified: z.boolean(),
  start: z.number().int().nonnegative().optional(),
  end: z.number().int().nonnegative().optional(),
});
export const ReviewConflictSchema = z.object({
  description: z.string(),
  evidence: z.array(z.object({
    quote: z.string(),
    start: z.number().int().nonnegative(),
    end: z.number().int().nonnegative(),
  })),
});
export const VagueHitSchema = z.object({
  term: z.string(),
  start: z.number().int().nonnegative(),
  end: z.number().int().nonnegative(),
});
export const AnalysisResultSchema = z.object({
  mode: z.enum(["gemini", "demo"]),
  summary: z.string(),
  items: z.array(ReviewItemSchema),
  conflicts: z.array(ReviewConflictSchema),
  questions: z.array(QuestionSchema),
  vague: z.array(VagueHitSchema),
  warnings: z.array(z.string()),
});

export type Item = z.infer<typeof ItemSchema>;
export type Question = z.infer<typeof QuestionSchema>;
export type Analysis = z.infer<typeof AnalysisSchema>;
export type AnalysisLanguage = z.infer<typeof AnalysisLanguageSchema>;

export type ReviewItem = Item & { verified: boolean; start?: number; end?: number };
export type ReviewConflict = { description: string; evidence: { quote: string; start: number; end: number }[] };
export type VagueHit = { term: string; start: number; end: number };
export type AnalysisResult = {
  mode: "gemini" | "demo";
  summary: string;
  items: ReviewItem[];
  conflicts: ReviewConflict[];
  questions: Question[];
  vague: VagueHit[];
  warnings: string[];
};
