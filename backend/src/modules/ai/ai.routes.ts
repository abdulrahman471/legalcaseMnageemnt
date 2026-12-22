import { aiDraftRateLimit } from '../../middleware/security';
import { createModuleRouter } from '../../shared/http/router';
import { idParams } from '../../shared/validation';
import { aiController as c } from './ai.controller';
import { aiSettingsBody, draftBody } from './ai.validation';

/**
 * Matter assistant. Off unless the server has a provider AND the firm owner has switched it on.
 * Drafts use only records the caller can already open, and are returned, never stored.
 */
const r = createModuleRouter('/ai', 'AI assistant');
r.get('/status', { summary: 'Whether the AI assistant is available to the caller, and why not', permission: 'cases:read' }, c.status);
r.patch(
  '/settings',
  { summary: 'Switch the AI assistant on or off for the firm (firm owner only)', permission: 'org:manage', body: aiSettingsBody },
  c.updateSettings,
);
r.post(
  '/cases/:id/drafts',
  {
    summary: 'Draft a case brief, hearing checklist, next steps or client update from the matter’s own records (not saved)',
    permission: 'cases:read',
    params: idParams,
    body: draftBody,
    afterAuth: [aiDraftRateLimit],
  },
  c.draft,
);

export const aiRouter = r.router;
