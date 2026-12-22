import { describe, expect, it } from 'vitest';
import { assertNoOpenTransaction, runAfterCommit, withSystem, withTenant } from '../src/shared/db/prisma';
import { sendEmailSafely } from '../src/shared/email/email';
import { storage } from '../src/shared/storage/storage';
import { outbox, registerFirm, uid } from './helpers';

/** DOC-TX: network calls (storage, scanner, AI provider) must never run inside a DB transaction. */
describe('transaction guard', () => {
  it('refuses storage calls made inside withTenant or withSystem, and allows them outside', async () => {
    const firm = await registerFirm('TxGuard');
    await expect(withTenant(firm.organizationId!, () => storage.exists('nothing-here'))).rejects.toThrow(/storage\.exists was called inside a tenant database transaction/);
    await expect(withSystem(() => storage.exists('nothing-here'))).rejects.toThrow(/inside a system database transaction/);
    expect(() => assertNoOpenTransaction('test call')).not.toThrow();
  });

  it('after-commit work runs once the transaction commits, outside it, and is dropped on rollback', async () => {
    const ran: string[] = [];
    const task = (label: string) => async () => {
      assertNoOpenTransaction(label); // would throw if still inside the transaction
      ran.push(label);
    };
    await withSystem(async () => {
      await runAfterCommit(task('committed'));
      expect(ran).toEqual([]); // not yet: the transaction is still open
    });
    expect(ran).toEqual(['committed']);

    await expect(
      withSystem(async () => {
        await runAfterCommit(task('rolled-back'));
        throw new Error('boom');
      }),
    ).rejects.toThrow('boom');
    expect(ran).toEqual(['committed']);
  });

  it('emails queued inside a transaction that rolls back are never sent', async () => {
    const to = `rollback.${uid()}@email.test`;
    await expect(
      withSystem(async () => {
        await sendEmailSafely({ to, subject: 'Should not arrive', text: 'x' });
        throw new Error('rollback');
      }),
    ).rejects.toThrow('rollback');
    expect(outbox.lastTo(to)).toBeUndefined();
    await withSystem(() => sendEmailSafely({ to, subject: 'Arrives', text: 'y' }));
    expect(outbox.lastTo(to)?.subject).toBe('Arrives');
  });
});
