import { config } from '../../config/env';
import { AnthropicDraftProvider } from './anthropic-provider';
import { testDraftProvider, type DraftProvider } from './provider';

let configured: DraftProvider | null | undefined;

/**
 * The AI provider for this server, or null when AI is switched off (`AI_PROVIDER=off`, the default).
 * Created on first use. The firm-level opt-in is checked separately by the AI service.
 */
export function getDraftProvider(): DraftProvider | null {
  const override = testDraftProvider();
  if (override !== undefined) return override;
  if (configured === undefined) {
    configured =
      config.AI_PROVIDER === 'anthropic' && config.ANTHROPIC_API_KEY
        ? new AnthropicDraftProvider({ apiKey: config.ANTHROPIC_API_KEY, model: config.AI_MODEL, timeoutMs: config.AI_TIMEOUT_MS })
        : null;
  }
  return configured;
}
