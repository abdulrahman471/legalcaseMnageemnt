import { computeInvoiceTotals, formatINR, gstinStateCode } from '@lexflow/shared';
import { formatDate } from '@/lib/utils';
import type { Invoice } from './api';
import { amountInWords, formatDay, inr, positive, trimDecimal, wireToPaise } from './format';

/** Print title: a tax invoice when GST is charged (or reverse charge applies), else a bill of supply / invoice. */
export function documentTitle(inv: Pick<Invoice, 'taxMode' | 'seller'>): string {
  if (!inv.seller.gstRegistered) return 'Invoice';
  return inv.taxMode === 'NONE' ? 'Bill of Supply' : 'Tax Invoice';
}

/** Tax per GST rate, rounded per rate exactly as the API does, for the breakup table. */
export function taxBreakup(inv: Invoice) {
  const byRate = new Map<number, number>();
  for (const l of inv.lines) {
    if (!l.taxable || l.gstRate <= 0) continue;
    byRate.set(l.gstRate, (byRate.get(l.gstRate) ?? 0) + wireToPaise(l.amount));
  }
  return [...byRate.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([rate, base]) => ({ rate, base, ...computeInvoiceTotals([{ amountPaise: base, taxable: true, gstRate: rate }], inv.taxMode) }));
}

const cell = 'border border-neutral-400 px-2 py-1 align-top';
const head = 'border border-neutral-400 bg-neutral-100 px-2 py-1 text-left font-semibold';

/**
 * Print-only layout (hidden on screen): an Indian GST invoice with the particulars of rule 46 of
 * the CGST Rules: supplier name, address and GSTIN; serial number and date; recipient and GSTIN;
 * place of supply; SAC; taxable value; rate and amount of tax; and whether reverse charge applies.
 */
export function InvoicePrint({ inv }: { inv: Invoice }) {
  const s = inv.seller;
  const draft = inv.status === 'DRAFT';
  const breakup = taxBreakup(inv);
  const intra = inv.taxMode === 'INTRA_STATE';
  const inter = inv.taxMode === 'INTER_STATE';
  const rcm = inv.taxMode === 'REVERSE_CHARGE';
  const sellerState = [s.state, gstinStateCode(s.gstin) ? `(code ${gstinStateCode(s.gstin)})` : null].filter(Boolean).join(' ');
  const clientCode = gstinStateCode(inv.clientGstin);
  const livePayments = inv.payments.filter((p) => !p.voidedAt);

  return (
    <article className="hidden bg-white text-[10pt] leading-snug text-black print:block">
      <header className="flex items-start justify-between gap-6 border-b-2 border-black pb-3">
        <div className="min-w-0">
          <p className="font-serif text-[16pt] font-bold">{s.name}</p>
          {s.legalName && s.legalName !== s.name ? <p>{s.legalName}</p> : null}
          {s.address ? <p className="whitespace-pre-line">{s.address}</p> : null}
          <p>{[s.city, sellerState].filter(Boolean).join(', ')}</p>
          <p className="mt-1">
            <span className="font-semibold">GSTIN:</span> {s.gstRegistered && s.gstin ? s.gstin : 'Not registered under GST'}
          </p>
        </div>
        <div className="shrink-0 text-right">
          <h1 className="text-[15pt] font-bold tracking-wide uppercase">{documentTitle(inv)}</h1>
          <p className="text-[8.5pt]">Original for recipient</p>
        </div>
      </header>

      {draft ? <p className="mt-3 border-2 border-black py-1 text-center font-bold tracking-wide uppercase">Draft — not a valid invoice until issued</p> : null}
      {inv.status === 'CANCELLED' ? (
        <p className="mt-3 border-2 border-black py-1 text-center font-bold uppercase">
          Cancelled {inv.cancelledAt ? formatDate(inv.cancelledAt) : ''}
          {inv.cancelReason ? `: ${inv.cancelReason}` : ''}
        </p>
      ) : null}

      <section className="mt-3 grid grid-cols-2 border border-neutral-400">
        <div className="border-r border-neutral-400 p-2">
          <p className="text-[8.5pt] font-semibold uppercase">Bill to</p>
          <p className="font-semibold">{inv.client.name}</p>
          {inv.client.address ? <p className="whitespace-pre-line">{inv.client.address}</p> : null}
          <p>{[inv.client.city, inv.client.state, inv.client.pincode].filter(Boolean).join(', ')}</p>
          <p className="mt-1">
            <span className="font-semibold">GSTIN:</span> {inv.clientGstin ?? 'Unregistered'}
          </p>
        </div>
        <table className="w-full border-collapse">
          <tbody>
            {[
              ['Invoice no.', inv.number ?? 'Draft'],
              ['Invoice date', formatDay(inv.issueDate)],
              ['Due date', formatDay(inv.dueDate)],
              ['Place of supply', [inv.placeOfSupply, clientCode ? `(code ${clientCode})` : null].filter(Boolean).join(' ') || '—'],
              ['Reverse charge', rcm ? 'Yes' : 'No'],
              ...(inv.case ? [['Matter', `${inv.case.caseRef} · ${inv.case.title}`]] : []),
            ].map(([k, v]) => (
              <tr key={k}>
                <th scope="row" className="w-32 px-2 py-0.5 text-left font-semibold">
                  {k}
                </th>
                <td className="px-2 py-0.5">{v}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <table className="mt-3 w-full border-collapse">
        <thead>
          <tr>
            <th className={head}>#</th>
            <th className={head}>Description of services</th>
            <th className={head}>SAC</th>
            <th className={`${head} text-right`}>Qty</th>
            <th className={`${head} text-right`}>Rate (₹)</th>
            <th className={`${head} text-right`}>GST %</th>
            <th className={`${head} text-right`}>Amount (₹)</th>
          </tr>
        </thead>
        <tbody>
          {inv.lines.map((l, i) => (
            <tr key={l.id} className="break-inside-avoid">
              <td className={cell}>{i + 1}</td>
              <td className={cell}>
                {l.description}
                {l.kind === 'EXPENSE' ? <span className="block text-[8.5pt]">Disbursement (reimbursement at actuals)</span> : null}
              </td>
              <td className={cell}>{l.sacCode ?? '—'}</td>
              <td className={`${cell} text-right tabular-nums`}>{trimDecimal(l.quantity)}</td>
              <td className={`${cell} text-right tabular-nums`}>{inr(l.unitPrice)}</td>
              <td className={`${cell} text-right tabular-nums`}>{l.taxable && inv.taxMode !== 'NONE' ? `${trimDecimal(l.gstRate)}%` : '—'}</td>
              <td className={`${cell} text-right tabular-nums`}>{inr(l.amount)}</td>
            </tr>
          ))}
        </tbody>
      </table>

      {inv.taxMode !== 'NONE' && breakup.length ? (
        <table className="mt-3 w-full border-collapse break-inside-avoid">
          <caption className="pb-1 text-left font-semibold">{rcm ? 'GST payable by the recipient under reverse charge' : 'Tax breakup'}</caption>
          <thead>
            <tr>
              <th className={head}>GST rate</th>
              <th className={`${head} text-right`}>Taxable value (₹)</th>
              {intra ? (
                <>
                  <th className={`${head} text-right`}>CGST (₹)</th>
                  <th className={`${head} text-right`}>SGST (₹)</th>
                </>
              ) : null}
              {inter ? <th className={`${head} text-right`}>IGST (₹)</th> : null}
              {rcm ? <th className={`${head} text-right`}>GST payable by the recipient (₹)</th> : null}
            </tr>
          </thead>
          <tbody>
            {breakup.map((b) => (
              <tr key={b.rate}>
                <td className={cell}>{trimDecimal(b.rate)}%</td>
                <td className={`${cell} text-right tabular-nums`}>{formatINR(b.base)}</td>
                {intra ? (
                  <>
                    <td className={`${cell} text-right tabular-nums`}>
                      {formatINR(b.cgst)} @ {trimDecimal(b.rate / 2)}%
                    </td>
                    <td className={`${cell} text-right tabular-nums`}>
                      {formatINR(b.sgst)} @ {trimDecimal(b.rate / 2)}%
                    </td>
                  </>
                ) : null}
                {rcm ? (
                  <td className={`${cell} text-right tabular-nums`}>
                    {formatINR(b.reverseChargeTax)} @ {trimDecimal(b.rate)}%
                  </td>
                ) : null}
                {inter ? (
                  <td className={`${cell} text-right tabular-nums`}>
                    {formatINR(b.igst)} @ {trimDecimal(b.rate)}%
                  </td>
                ) : null}
              </tr>
            ))}
          </tbody>
        </table>
      ) : null}

      <section className="mt-3 flex items-start justify-between gap-6 break-inside-avoid">
        <div className="min-w-0 flex-1 text-[9pt]">
          <p>
            <span className="font-semibold">Amount in words:</span> {amountInWords(wireToPaise(inv.total))}
          </p>
          {rcm ? (
            <p className="mt-2">
              <span className="font-semibold">Tax payable on reverse charge: Yes.</span> GST of {inr(inv.reverseChargeTax)} on these legal services is payable by the recipient under section 9(3) of the
              CGST Act, 2017 and is not included in the invoice total.
            </p>
          ) : null}
          {inv.taxMode === 'NONE' ? <p className="mt-2">No GST is charged on this {s.gstRegistered ? 'bill of supply' : 'invoice'}.</p> : null}
          {inv.notes ? <p className="mt-2 whitespace-pre-line">{inv.notes}</p> : null}
          {s.bankDetails ? (
            <div className="mt-2">
              <p className="font-semibold">Payment details</p>
              <p className="whitespace-pre-line">{s.bankDetails}</p>
            </div>
          ) : null}
        </div>
        <table className="w-72 shrink-0 border-collapse">
          <tbody>
            <tr>
              <th scope="row" className="px-2 py-0.5 text-left font-normal">
                Subtotal
              </th>
              <td className="px-2 py-0.5 text-right tabular-nums">{inr(inv.subtotal)}</td>
            </tr>
            {inv.taxMode !== 'NONE' ? (
              <tr>
                <th scope="row" className="px-2 py-0.5 text-left font-normal">
                  Taxable value
                </th>
                <td className="px-2 py-0.5 text-right tabular-nums">{inr(inv.taxableAmount)}</td>
              </tr>
            ) : null}
            {intra ? (
              <>
                <tr>
                  <th scope="row" className="px-2 py-0.5 text-left font-normal">
                    CGST
                  </th>
                  <td className="px-2 py-0.5 text-right tabular-nums">{inr(inv.cgst)}</td>
                </tr>
                <tr>
                  <th scope="row" className="px-2 py-0.5 text-left font-normal">
                    SGST
                  </th>
                  <td className="px-2 py-0.5 text-right tabular-nums">{inr(inv.sgst)}</td>
                </tr>
              </>
            ) : null}
            {inter ? (
              <tr>
                <th scope="row" className="px-2 py-0.5 text-left font-normal">
                  IGST
                </th>
                <td className="px-2 py-0.5 text-right tabular-nums">{inr(inv.igst)}</td>
              </tr>
            ) : null}
            <tr className="border-y-2 border-black">
              <th scope="row" className="px-2 py-1 text-left font-bold">
                Total
              </th>
              <td className="px-2 py-1 text-right font-bold tabular-nums">{inr(inv.total)}</td>
            </tr>
            {livePayments.length ? (
              <>
                <tr>
                  <th scope="row" className="px-2 py-0.5 text-left font-normal">
                    Received
                  </th>
                  <td className="px-2 py-0.5 text-right tabular-nums">{inr(inv.amountPaid)}</td>
                </tr>
                <tr>
                  <th scope="row" className="px-2 py-0.5 text-left font-semibold">
                    Balance due
                  </th>
                  <td className="px-2 py-0.5 text-right font-semibold tabular-nums">{inr(inv.balance)}</td>
                </tr>
              </>
            ) : null}
          </tbody>
        </table>
      </section>

      {livePayments.length && positive(inv.amountPaid) ? (
        <p className="mt-2 text-[9pt]">
          Receipts: {livePayments.map((p) => `${p.receiptNumber} (${formatDay(p.receivedOn)}, ${inr(p.amount)})`).join('; ')}
        </p>
      ) : null}

      <footer className="mt-8 flex items-end justify-between gap-6 break-inside-avoid">
        <div className="max-w-md text-[8.5pt]">
          {s.footer ? <p className="whitespace-pre-line">{s.footer}</p> : null}
          <p className="mt-1">This is a computer-generated document.</p>
        </div>
        <div className="text-center">
          <p>For {s.legalName ?? s.name}</p>
          <div className="h-14" />
          <p className="border-t border-black px-6 pt-1">Authorised signatory</p>
        </div>
      </footer>
    </article>
  );
}
