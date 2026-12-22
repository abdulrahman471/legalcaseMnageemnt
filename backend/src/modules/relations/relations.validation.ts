import { CASE_LINK_KINDS } from '@lexflow/shared';
import { z } from 'zod';
import { optionalText, uuid } from '../../shared/validation';

export const createLinkBody = z
  .object({
    /** The other matter. This matter is "<kind>" it (e.g. this appeal is APPEAL_OF the trial matter). */
    toCaseId: uuid(),
    kind: z.enum(CASE_LINK_KINDS),
    note: optionalText(500),
  })
  .strict();
export type CreateLinkBody = z.infer<typeof createLinkBody>;

export const linkParams = z.object({ id: uuid(), linkId: uuid() }).strict();
