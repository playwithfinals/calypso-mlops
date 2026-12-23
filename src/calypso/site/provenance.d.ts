export interface ExplainResult {
  title: string;
  lines: string[];
}

export function explain(
  key: string,
  ctx: { floats: unknown[]; meta: unknown; float?: unknown; now?: Date | undefined },
): ExplainResult | null;

export function wireProvenance(floats: unknown[]): () => void;
