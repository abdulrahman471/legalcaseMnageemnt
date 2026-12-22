import Anthropic from '@anthropic-ai/sdk';
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';
import { AiProviderError, draftOutputSchema, type DraftProvider, type DraftRequest, type DraftResult } from './provider';

export interface AnthropicProviderOptions {
  apiKey: string;
  model: string;
  timeoutMs: number;
}

/**
 * Claude adapter for the matter assistant (server-side only; the key never reaches the browser).
 *
 * - Structured output: the reply must match `draftOutputSchema`. The request uses `create` rather than
 *   `parse` so the stop reason is checked before the JSON: a refusal or a cut-off reply is reported
 *   as such, instead of as a parse error.
 * - Adaptive thinking at medium effort: drafting from a few dozen records does not need more.
 * - Server-side fallbacks (`fallbacks: "default"`): if the model declines on a safety classifier,
 *   the API retries on a fallback model inside the same call.
 * - The SDK retries connection errors, 429 and 5xx (2 retries) within `timeoutMs` per attempt.
 * - Prompt and reply text are never logged here.
 */
export class AnthropicDraftProvider implements DraftProvider {
  readonly name = 'anthropic';
  readonly model: string;
  private readonly client: Anthropic;

  constructor(opts: AnthropicProviderOptions) {
    this.model = opts.model;
    this.client = new Anthropic({ apiKey: opts.apiKey, timeout: opts.timeoutMs, maxRetries: 2 });
  }

  async draft(req: DraftRequest): Promise<DraftResult> {
    let message: Anthropic.Beta.BetaMessage;
    try {
      message = await this.client.beta.messages.create({
        model: this.model,
        max_tokens: 16_000,
        betas: ['server-side-fallback-2026-07-01'],
        fallbacks: 'default',
        thinking: { type: 'adaptive' },
        output_config: { effort: 'medium', format: betaZodOutputFormat(draftOutputSchema) },
        system: req.system,
        messages: [{ role: 'user', content: req.prompt }],
      });
    } catch (err) {
      throw toProviderError(err);
    }

    if (message.stop_reason === 'refusal') throw new AiProviderError('refused', 'The model declined the request');
    if (message.stop_reason === 'max_tokens') throw new AiProviderError('incomplete', 'The reply hit the output limit');

    const text = message.content
      .filter((b): b is Anthropic.Beta.BetaTextBlock => b.type === 'text')
      .map((b) => b.text)
      .join('');
    let parsed: unknown;
    try {
      parsed = JSON.parse(text);
    } catch {
      throw new AiProviderError('invalid_output', 'The reply was not valid JSON');
    }
    const result = draftOutputSchema.safeParse(parsed);
    if (!result.success) throw new AiProviderError('invalid_output', 'The reply did not match the draft schema');

    return {
      output: result.data,
      // With a fallback, `message.model` names the model that actually answered.
      model: message.model,
      usage: { inputTokens: message.usage.input_tokens, outputTokens: message.usage.output_tokens },
    };
  }
}

/** Maps SDK errors (most specific first) to provider-neutral reasons. Messages carry no prompt text. */
function toProviderError(err: unknown): AiProviderError {
  if (err instanceof Anthropic.APIConnectionTimeoutError) return new AiProviderError('unavailable', 'The AI service timed out');
  if (err instanceof Anthropic.APIConnectionError) return new AiProviderError('unavailable', 'Could not reach the AI service');
  if (err instanceof Anthropic.RateLimitError) return new AiProviderError('rate_limited', 'The AI service rate limit was reached');
  if (err instanceof Anthropic.AuthenticationError || err instanceof Anthropic.PermissionDeniedError) {
    return new AiProviderError('misconfigured', 'The AI service rejected the API key');
  }
  if (err instanceof Anthropic.BadRequestError || err instanceof Anthropic.NotFoundError) {
    return new AiProviderError('misconfigured', `The AI service rejected the request (${err.status})`);
  }
  if (err instanceof Anthropic.APIError) return new AiProviderError('unavailable', `The AI service returned an error (${String(err.status)})`);
  return new AiProviderError('unavailable', 'The AI request failed');
}
