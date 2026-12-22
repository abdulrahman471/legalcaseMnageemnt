import { z } from 'zod';

/**
 * Provider-neutral contract for AI drafting. The matter assistant depends on this interface only;
 * the Anthropic adapter lives in `anthropic-provider.ts`, and tests install a fake with
 * `setDraftProviderForTests`. Nothing here knows about tenants: callers pass already-scoped,
 * already-masked text.
 */

/** What the model must return. Kept flat and simple so it works with structured outputs. */
export const draftOutputSchema = z.object({
  summary: z.string(),
  sections: z.array(
    z.object({
      heading: z.string(),
      points: z.array(
        z.object({
          text: z.string(),
          /** Record keys from the prompt, e.g. ["H2", "N1"]. */
          sources: z.array(z.string()),
          uncertain: z.boolean(),
        }),
      ),
    }),
  ),
  openQuestions: z.array(z.string()),
});
export type DraftOutput = z.infer<typeof draftOutputSchema>;

export interface DraftRequest {
  system: string;
  prompt: string;
}

export interface DraftResult {
  output: DraftOutput;
  model: string;
  usage: { inputTokens: number; outputTokens: number };
}

export type AiFailureReason = 'refused' | 'incomplete' | 'invalid_output' | 'unavailable' | 'rate_limited' | 'misconfigured';

/** A provider failure with a reason the service can map to an HTTP error. Never carries prompt text. */
export class AiProviderError extends Error {
  constructor(
    public readonly reason: AiFailureReason,
    message: string,
  ) {
    super(message);
    this.name = 'AiProviderError';
  }
}

export interface DraftProvider {
  readonly name: string;
  readonly model: string;
  draft(request: DraftRequest): Promise<DraftResult>;
}

let testProvider: DraftProvider | null | undefined;

/**
 * Test hook: replaces the configured provider (pass `undefined` to restore). Refused outside tests,
 * so a fake provider can never answer real users.
 */
export function setDraftProviderForTests(provider: DraftProvider | null | undefined): void {
  if (process.env.NODE_ENV !== 'test') throw new Error('setDraftProviderForTests is only available in tests');
  testProvider = provider;
}

export function testDraftProvider(): DraftProvider | null | undefined {
  return testProvider;
}
