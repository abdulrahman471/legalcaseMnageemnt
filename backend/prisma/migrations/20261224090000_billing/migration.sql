-- Billing (roadmap 14 time tracking, 15 invoicing, 93 disbursements): firm billing settings, time
-- entries, expenses, GST invoices with lines, and payments with receipt numbers.
--
-- Additive only: five enums, six new tables (invoice lines link to the time entry or expense they bill), indexes, composite tenant FKs, CHECKs, triggers, RLS,
-- grants, and three rows in the global permission catalog. No existing row is read or changed.
-- Existing firms get the new permissions on their system roles only when an operator runs
-- scripts/sync-system-roles.ts (dry run first), as for every catalog change.
--
-- Rules the database enforces (the API enforces them too):
--   * an issued invoice's number, dates, parties, tax and amounts never change (invoices_guard);
--     a cancelled invoice never changes; a paid invoice cannot be cancelled;
--   * invoice lines can be added, changed or removed only while the invoice is a DRAFT;
--   * a payment is append-only apart from a one-time void with a reason, and can be recorded only
--     against an issued, unpaid or part-paid invoice;
--   * time and expenses on an issued invoice cannot be edited, deleted or moved;
--   * totals add up: total = subtotal + CGST + SGST + IGST, and 0 <= amount paid <= total;
--   * the amount paid always equals the unvoided payments, and an invoice is created as a draft;
--   * a time entry or expense is on at most one invoice (its line requires it to be attached there).
--
-- Locking: FKs take SHARE ROW EXCLUSIVE briefly on organizations, clients, cases and users while the
-- empty tables are validated (instant). lock_timeout makes it fail fast instead of queueing.
-- Rollback (forward migration): DROP TABLE payments, invoice_lines, time_entries, expenses, invoices,
--   billing_settings; DROP FUNCTION lexflow_invoice_guard, lexflow_invoice_line_guard,
--   lexflow_payment_guard, lexflow_billed_item_guard; DROP the five enums; DELETE the three
--   permission keys (time:write, billing:read, billing:manage) after removing their role grants.
SET lock_timeout = '2s';
-- CreateEnum
CREATE TYPE "InvoiceStatus" AS ENUM ('DRAFT', 'ISSUED', 'PARTIALLY_PAID', 'PAID', 'CANCELLED');

-- CreateEnum
CREATE TYPE "InvoiceTaxMode" AS ENUM ('NONE', 'INTRA_STATE', 'INTER_STATE', 'REVERSE_CHARGE');

-- CreateEnum
CREATE TYPE "InvoiceLineKind" AS ENUM ('FEE', 'TIME', 'EXPENSE');

-- CreateEnum
CREATE TYPE "PaymentMethod" AS ENUM ('UPI', 'BANK_TRANSFER', 'CHEQUE', 'CASH', 'CARD', 'OTHER');

-- CreateEnum
CREATE TYPE "ExpenseCategory" AS ENUM ('COURT_FEE', 'STAMP_PAPER', 'FILING_CHARGES', 'CERTIFIED_COPY', 'PROCESS_FEE', 'TRAVEL', 'PHOTOCOPY', 'CLERKAGE', 'NOTARY', 'COURIER', 'OTHER');

-- CreateTable
CREATE TABLE "billing_settings" (
    "organizationId" UUID NOT NULL,
    "gstRegistered" BOOLEAN NOT NULL DEFAULT false,
    "gstin" VARCHAR(15),
    "legalName" VARCHAR(200),
    "sacCode" VARCHAR(8),
    "defaultGstRate" DECIMAL(5,2) NOT NULL DEFAULT 18,
    "defaultHourlyRate" DECIMAL(12,2),
    "invoicePrefix" VARCHAR(5) NOT NULL DEFAULT 'INV',
    "paymentTermsDays" INTEGER NOT NULL DEFAULT 15,
    "bankDetails" VARCHAR(500),
    "invoiceFooter" VARCHAR(1000),
    "numberingYear" VARCHAR(5),
    "nextInvoiceNumber" INTEGER NOT NULL DEFAULT 1,
    "nextReceiptNumber" INTEGER NOT NULL DEFAULT 1,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "billing_settings_pkey" PRIMARY KEY ("organizationId")
);

-- CreateTable
CREATE TABLE "time_entries" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "caseId" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "workDate" DATE NOT NULL,
    "minutes" INTEGER NOT NULL,
    "description" VARCHAR(500) NOT NULL,
    "billable" BOOLEAN NOT NULL DEFAULT true,
    "hourlyRate" DECIMAL(12,2),
    "invoiceId" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "time_entries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "expenses" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "caseId" UUID NOT NULL,
    "incurredById" UUID NOT NULL,
    "incurredOn" DATE NOT NULL,
    "category" "ExpenseCategory" NOT NULL,
    "description" VARCHAR(300) NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "billable" BOOLEAN NOT NULL DEFAULT true,
    "invoiceId" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "expenses_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "invoices" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "clientId" UUID NOT NULL,
    "caseId" UUID,
    "number" VARCHAR(20),
    "status" "InvoiceStatus" NOT NULL DEFAULT 'DRAFT',
    "issueDate" DATE,
    "dueDate" DATE,
    "taxMode" "InvoiceTaxMode" NOT NULL DEFAULT 'NONE',
    "clientGstin" VARCHAR(15),
    "placeOfSupply" VARCHAR(80),
    "interState" BOOLEAN NOT NULL DEFAULT false,
    "reverseCharge" BOOLEAN NOT NULL DEFAULT false,
    "subtotal" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "taxableAmount" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "cgst" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "sgst" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "igst" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "reverseChargeTax" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "total" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "amountPaid" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "notes" VARCHAR(2000),
    "sellerSnapshot" JSONB,
    "createdById" UUID NOT NULL,
    "issuedById" UUID,
    "issuedAt" TIMESTAMP(3),
    "cancelledById" UUID,
    "cancelledAt" TIMESTAMP(3),
    "cancelReason" VARCHAR(500),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "invoices_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "invoice_lines" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "invoiceId" UUID NOT NULL,
    "position" INTEGER NOT NULL,
    "kind" "InvoiceLineKind" NOT NULL,
    "description" VARCHAR(500) NOT NULL,
    "sacCode" VARCHAR(8),
    "quantity" DECIMAL(10,2) NOT NULL,
    "unitPrice" DECIMAL(12,2) NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,
    "taxable" BOOLEAN NOT NULL DEFAULT true,
    "gstRate" DECIMAL(5,2) NOT NULL DEFAULT 0,
    "timeEntryId" UUID,
    "expenseId" UUID,

    CONSTRAINT "invoice_lines_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payments" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "invoiceId" UUID NOT NULL,
    "receiptNumber" VARCHAR(20) NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,
    "method" "PaymentMethod" NOT NULL,
    "reference" VARCHAR(100),
    "receivedOn" DATE NOT NULL,
    "note" VARCHAR(500),
    "recordedById" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "voidedAt" TIMESTAMP(3),
    "voidedById" UUID,
    "voidReason" VARCHAR(500),

    CONSTRAINT "payments_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "time_entries_organizationId_caseId_workDate_idx" ON "time_entries"("organizationId", "caseId", "workDate");

-- CreateIndex
CREATE INDEX "time_entries_organizationId_userId_workDate_idx" ON "time_entries"("organizationId", "userId", "workDate");

-- CreateIndex
CREATE INDEX "time_entries_organizationId_invoiceId_idx" ON "time_entries"("organizationId", "invoiceId");

-- CreateIndex
CREATE UNIQUE INDEX "time_entries_organizationId_id_key" ON "time_entries"("organizationId", "id");

-- CreateIndex
CREATE INDEX "expenses_organizationId_caseId_incurredOn_idx" ON "expenses"("organizationId", "caseId", "incurredOn");

-- CreateIndex
CREATE INDEX "expenses_organizationId_invoiceId_idx" ON "expenses"("organizationId", "invoiceId");

-- CreateIndex
CREATE UNIQUE INDEX "expenses_organizationId_id_key" ON "expenses"("organizationId", "id");

-- CreateIndex
CREATE INDEX "invoices_organizationId_clientId_idx" ON "invoices"("organizationId", "clientId");

-- CreateIndex
CREATE INDEX "invoices_organizationId_caseId_idx" ON "invoices"("organizationId", "caseId");

-- CreateIndex
CREATE INDEX "invoices_organizationId_dueDate_idx" ON "invoices"("organizationId", "dueDate");

-- CreateIndex
CREATE INDEX "invoices_organizationId_createdAt_idx" ON "invoices"("organizationId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "invoices_organizationId_id_key" ON "invoices"("organizationId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "invoices_organizationId_number_key" ON "invoices"("organizationId", "number");

-- CreateIndex
CREATE UNIQUE INDEX "invoice_lines_organizationId_invoiceId_position_key" ON "invoice_lines"("organizationId", "invoiceId", "position");

-- CreateIndex
CREATE INDEX "invoice_lines_organizationId_timeEntryId_idx" ON "invoice_lines"("organizationId", "timeEntryId");

-- CreateIndex
CREATE INDEX "invoice_lines_organizationId_expenseId_idx" ON "invoice_lines"("organizationId", "expenseId");

-- CreateIndex
CREATE INDEX "payments_organizationId_invoiceId_idx" ON "payments"("organizationId", "invoiceId");

-- CreateIndex
CREATE INDEX "payments_organizationId_receivedOn_idx" ON "payments"("organizationId", "receivedOn");

-- CreateIndex
CREATE UNIQUE INDEX "payments_organizationId_receiptNumber_key" ON "payments"("organizationId", "receiptNumber");

-- AddForeignKey
ALTER TABLE "billing_settings" ADD CONSTRAINT "billing_settings_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "time_entries" ADD CONSTRAINT "time_entries_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "time_entries" ADD CONSTRAINT "time_entries_organizationId_caseId_fkey" FOREIGN KEY ("organizationId", "caseId") REFERENCES "cases"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "time_entries" ADD CONSTRAINT "time_entries_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "time_entries" ADD CONSTRAINT "time_entries_organizationId_invoiceId_fkey" FOREIGN KEY ("organizationId", "invoiceId") REFERENCES "invoices"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_organizationId_caseId_fkey" FOREIGN KEY ("organizationId", "caseId") REFERENCES "cases"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_incurredById_fkey" FOREIGN KEY ("incurredById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_organizationId_invoiceId_fkey" FOREIGN KEY ("organizationId", "invoiceId") REFERENCES "invoices"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_organizationId_clientId_fkey" FOREIGN KEY ("organizationId", "clientId") REFERENCES "clients"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_organizationId_caseId_fkey" FOREIGN KEY ("organizationId", "caseId") REFERENCES "cases"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_issuedById_fkey" FOREIGN KEY ("issuedById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_cancelledById_fkey" FOREIGN KEY ("cancelledById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "invoice_lines" ADD CONSTRAINT "invoice_lines_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "invoice_lines" ADD CONSTRAINT "invoice_lines_organizationId_invoiceId_fkey" FOREIGN KEY ("organizationId", "invoiceId") REFERENCES "invoices"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "invoice_lines" ADD CONSTRAINT "invoice_lines_organizationId_timeEntryId_fkey" FOREIGN KEY ("organizationId", "timeEntryId") REFERENCES "time_entries"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "invoice_lines" ADD CONSTRAINT "invoice_lines_organizationId_expenseId_fkey" FOREIGN KEY ("organizationId", "expenseId") REFERENCES "expenses"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payments" ADD CONSTRAINT "payments_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payments" ADD CONSTRAINT "payments_organizationId_invoiceId_fkey" FOREIGN KEY ("organizationId", "invoiceId") REFERENCES "invoices"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payments" ADD CONSTRAINT "payments_recordedById_fkey" FOREIGN KEY ("recordedById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payments" ADD CONSTRAINT "payments_voidedById_fkey" FOREIGN KEY ("voidedById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- ============================================================================= Integrity (CHECK)
ALTER TABLE "billing_settings"
  ADD CONSTRAINT "billing_settings_gst_rate" CHECK ("defaultGstRate" >= 0 AND "defaultGstRate" <= 28),
  ADD CONSTRAINT "billing_settings_rate" CHECK ("defaultHourlyRate" IS NULL OR "defaultHourlyRate" >= 0),
  ADD CONSTRAINT "billing_settings_terms" CHECK ("paymentTermsDays" BETWEEN 0 AND 365),
  ADD CONSTRAINT "billing_settings_counters" CHECK ("nextInvoiceNumber" >= 1 AND "nextReceiptNumber" >= 1),
  -- At most 4 characters so "PPPP/26-27/99999" still fits the 16-character GST limit.
  ADD CONSTRAINT "billing_settings_prefix" CHECK ("invoicePrefix" ~ '^[A-Z0-9]{1,4}$'),
  ADD CONSTRAINT "billing_settings_gstin" CHECK ("gstin" IS NULL OR "gstin" ~ '^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$'),
  ADD CONSTRAINT "billing_settings_registered_has_gstin" CHECK (NOT "gstRegistered" OR "gstin" IS NOT NULL);

ALTER TABLE "time_entries"
  ADD CONSTRAINT "time_entries_minutes" CHECK ("minutes" BETWEEN 1 AND 1440),
  ADD CONSTRAINT "time_entries_rate" CHECK ("hourlyRate" IS NULL OR "hourlyRate" >= 0),
  ADD CONSTRAINT "time_entries_description_not_blank" CHECK (length(btrim("description")) > 0);

ALTER TABLE "expenses"
  ADD CONSTRAINT "expenses_amount" CHECK ("amount" > 0),
  ADD CONSTRAINT "expenses_description_not_blank" CHECK (length(btrim("description")) > 0);

ALTER TABLE "invoices"
  ADD CONSTRAINT "invoices_amounts_non_negative" CHECK (
    "subtotal" >= 0 AND "taxableAmount" >= 0 AND "cgst" >= 0 AND "sgst" >= 0 AND "igst" >= 0
    AND "reverseChargeTax" >= 0 AND "amountPaid" >= 0),
  ADD CONSTRAINT "invoices_total_adds_up" CHECK ("total" = "subtotal" + "cgst" + "sgst" + "igst"),
  ADD CONSTRAINT "invoices_paid_within_total" CHECK ("amountPaid" <= "total"),
  ADD CONSTRAINT "invoices_tax_mode_consistent" CHECK (
    ("taxMode" = 'INTRA_STATE' AND "igst" = 0 AND "reverseChargeTax" = 0)
    OR ("taxMode" = 'INTER_STATE' AND "cgst" = 0 AND "sgst" = 0 AND "reverseChargeTax" = 0)
    OR ("taxMode" = 'REVERSE_CHARGE' AND "cgst" = 0 AND "sgst" = 0 AND "igst" = 0)
    OR ("taxMode" = 'NONE' AND "cgst" = 0 AND "sgst" = 0 AND "igst" = 0 AND "reverseChargeTax" = 0 AND "taxableAmount" = 0)),
  ADD CONSTRAINT "invoices_tax_flags" CHECK (
    "interState" = ("taxMode" = 'INTER_STATE') AND "reverseCharge" = ("taxMode" = 'REVERSE_CHARGE')),
  ADD CONSTRAINT "invoices_taxable_within_subtotal" CHECK ("taxableAmount" <= "subtotal"),
  -- GST Rule 46(b): at most 16 characters, letters, digits, "-" and "/".
  ADD CONSTRAINT "invoices_number_format" CHECK ("number" IS NULL OR "number" ~ '^[A-Za-z0-9/-]{1,16}$'),
  ADD CONSTRAINT "invoices_draft_unnumbered" CHECK (
    ("status" = 'DRAFT') = ("number" IS NULL AND "issuedAt" IS NULL)
    OR ("status" = 'CANCELLED')),
  ADD CONSTRAINT "invoices_issued_complete" CHECK (
    "status" IN ('DRAFT', 'CANCELLED')
    OR ("number" IS NOT NULL AND "issueDate" IS NOT NULL AND "issuedAt" IS NOT NULL AND "issuedById" IS NOT NULL AND "total" > 0)),
  ADD CONSTRAINT "invoices_status_matches_paid" CHECK (
    "status" IN ('DRAFT', 'CANCELLED')
    OR ("status" = 'ISSUED' AND "amountPaid" = 0)
    OR ("status" = 'PARTIALLY_PAID' AND "amountPaid" > 0 AND "amountPaid" < "total")
    OR ("status" = 'PAID' AND "amountPaid" = "total")),
  ADD CONSTRAINT "invoices_cancel_recorded" CHECK (
    ("status" = 'CANCELLED') = ("cancelledAt" IS NOT NULL AND "cancelledById" IS NOT NULL
      AND length(btrim(coalesce("cancelReason", ''))) > 0)),
  ADD CONSTRAINT "invoices_cancelled_unpaid" CHECK ("status" <> 'CANCELLED' OR "amountPaid" = 0),
  ADD CONSTRAINT "invoices_due_after_issue" CHECK ("dueDate" IS NULL OR "issueDate" IS NULL OR "dueDate" >= "issueDate"),
  ADD CONSTRAINT "invoices_client_gstin" CHECK ("clientGstin" IS NULL OR "clientGstin" ~ '^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$');

ALTER TABLE "invoice_lines"
  ADD CONSTRAINT "invoice_lines_amounts" CHECK ("quantity" > 0 AND "unitPrice" >= 0 AND "amount" >= 0),
  ADD CONSTRAINT "invoice_lines_gst_rate" CHECK ("gstRate" >= 0 AND "gstRate" <= 28),
  ADD CONSTRAINT "invoice_lines_position" CHECK ("position" >= 0),
  ADD CONSTRAINT "invoice_lines_description_not_blank" CHECK (length(btrim("description")) > 0),
  -- A TIME line always bills one time entry; only TIME lines name one, only EXPENSE lines name an expense.
  ADD CONSTRAINT "invoice_lines_source" CHECK (
    ("kind" = 'TIME') = ("timeEntryId" IS NOT NULL)
    AND ("expenseId" IS NULL OR "kind" = 'EXPENSE'));

ALTER TABLE "payments"
  ADD CONSTRAINT "payments_amount" CHECK ("amount" > 0),
  ADD CONSTRAINT "payments_void_recorded" CHECK (
    ("voidedAt" IS NULL) = ("voidedById" IS NULL)
    AND ("voidedAt" IS NULL) = ("voidReason" IS NULL)
    AND ("voidedAt" IS NULL OR length(btrim("voidReason")) > 0));

-- ============================================================================= Triggers
-- Every guard reads the rows it depends on FOR SHARE, so a concurrent issue, cancel or payment either
-- waits for it or is waited for (a plain read would let "issue" and "add a line" both commit). The API
-- also locks the invoice FOR UPDATE at the start of every billing write. search_path is pinned so a
-- temporary table cannot stand in for "invoices".

-- Invoices start as drafts; issued invoices are tax documents (only status, amount paid and the
-- cancellation fields may change); the amount paid always equals the live (unvoided) payments.
CREATE FUNCTION lexflow_invoice_guard() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
DECLARE
  paid numeric;
  lines_total numeric;
  line_count integer;
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW."status" <> 'DRAFT' OR NEW."amountPaid" <> 0 OR NEW."number" IS NOT NULL OR NEW."issuedAt" IS NOT NULL THEN
      RAISE EXCEPTION 'an invoice starts as an unnumbered, unpaid draft' USING ERRCODE = 'check_violation';
    END IF;
    RETURN NEW;
  END IF;
  IF OLD."status" = 'CANCELLED' THEN
    RAISE EXCEPTION 'invoice % is cancelled and cannot change', OLD."id" USING ERRCODE = 'check_violation';
  END IF;
  IF NEW."status" = 'DRAFT' AND OLD."status" <> 'DRAFT' THEN
    RAISE EXCEPTION 'an issued invoice cannot return to draft' USING ERRCODE = 'check_violation';
  END IF;
  IF NEW."id" <> OLD."id" OR NEW."organizationId" <> OLD."organizationId" OR NEW."createdById" <> OLD."createdById" THEN
    RAISE EXCEPTION 'invoice identity cannot change' USING ERRCODE = 'check_violation';
  END IF;
  IF OLD."status" <> 'DRAFT' AND (
       NEW."clientId" IS DISTINCT FROM OLD."clientId" OR NEW."caseId" IS DISTINCT FROM OLD."caseId"
    OR NEW."number" IS DISTINCT FROM OLD."number" OR NEW."issueDate" IS DISTINCT FROM OLD."issueDate"
    OR NEW."dueDate" IS DISTINCT FROM OLD."dueDate" OR NEW."taxMode" IS DISTINCT FROM OLD."taxMode"
    OR NEW."clientGstin" IS DISTINCT FROM OLD."clientGstin" OR NEW."placeOfSupply" IS DISTINCT FROM OLD."placeOfSupply"
    OR NEW."interState" IS DISTINCT FROM OLD."interState" OR NEW."reverseCharge" IS DISTINCT FROM OLD."reverseCharge"
    OR NEW."subtotal" IS DISTINCT FROM OLD."subtotal" OR NEW."taxableAmount" IS DISTINCT FROM OLD."taxableAmount"
    OR NEW."cgst" IS DISTINCT FROM OLD."cgst" OR NEW."sgst" IS DISTINCT FROM OLD."sgst" OR NEW."igst" IS DISTINCT FROM OLD."igst"
    OR NEW."reverseChargeTax" IS DISTINCT FROM OLD."reverseChargeTax" OR NEW."total" IS DISTINCT FROM OLD."total"
    OR NEW."notes" IS DISTINCT FROM OLD."notes" OR NEW."sellerSnapshot" IS DISTINCT FROM OLD."sellerSnapshot"
    OR NEW."issuedById" IS DISTINCT FROM OLD."issuedById" OR NEW."issuedAt" IS DISTINCT FROM OLD."issuedAt"
  ) THEN
    RAISE EXCEPTION 'invoice % is issued: its contents cannot change (cancel it and issue a new one)', OLD."number"
      USING ERRCODE = 'check_violation';
  END IF;
  -- Paid amount = live payments (record or void the payment first, then update the invoice).
  IF NEW."amountPaid" IS DISTINCT FROM OLD."amountPaid" OR NEW."status" IS DISTINCT FROM OLD."status" THEN
    SELECT coalesce(sum("amount"), 0) INTO paid FROM "payments" WHERE "invoiceId" = NEW."id" AND "voidedAt" IS NULL;
    IF NEW."amountPaid" <> paid THEN
      RAISE EXCEPTION 'amount paid (%) must equal the recorded payments (%)', NEW."amountPaid", paid USING ERRCODE = 'check_violation';
    END IF;
  END IF;
  -- Issuing: the invoice has lines and its subtotal is their sum.
  IF OLD."status" = 'DRAFT' AND NEW."status" IN ('ISSUED', 'PARTIALLY_PAID', 'PAID') THEN
    SELECT count(*), coalesce(sum("amount"), 0) INTO line_count, lines_total FROM "invoice_lines" WHERE "invoiceId" = NEW."id";
    IF line_count = 0 OR NEW."subtotal" <> lines_total THEN
      RAISE EXCEPTION 'an invoice is issued with at least one line and a subtotal equal to its lines' USING ERRCODE = 'check_violation';
    END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER invoices_guard BEFORE INSERT OR UPDATE ON "invoices" FOR EACH ROW EXECUTE FUNCTION lexflow_invoice_guard();

-- Lines belong to a draft, and a line that bills a time entry or expense requires that item to be
-- attached to the same invoice (so one item is never on two invoices). Order: attach the item, then
-- add the line; remove the line, then release the item. Rows are read under the caller's RLS, so a
-- foreign id finds nothing and is refused.
CREATE FUNCTION lexflow_invoice_line_guard() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
DECLARE
  st "InvoiceStatus";
  billed uuid;
BEGIN
  IF TG_OP IN ('UPDATE', 'DELETE') THEN
    SELECT "status" INTO st FROM "invoices" WHERE "id" = OLD."invoiceId" FOR SHARE;
    IF st IS NULL THEN
      RAISE EXCEPTION 'invoice not found' USING ERRCODE = 'check_violation';
    ELSIF st <> 'DRAFT' THEN
      RAISE EXCEPTION 'invoice lines can change only while the invoice is a draft' USING ERRCODE = 'check_violation';
    END IF;
  END IF;
  IF TG_OP IN ('INSERT', 'UPDATE') THEN
    SELECT "status" INTO st FROM "invoices" WHERE "id" = NEW."invoiceId" FOR SHARE;
    IF st IS NULL THEN
      RAISE EXCEPTION 'invoice not found' USING ERRCODE = 'check_violation';
    ELSIF st <> 'DRAFT' THEN
      RAISE EXCEPTION 'invoice lines can change only while the invoice is a draft' USING ERRCODE = 'check_violation';
    END IF;
    IF NEW."timeEntryId" IS NOT NULL THEN
      SELECT "invoiceId" INTO billed FROM "time_entries" WHERE "id" = NEW."timeEntryId" FOR SHARE;
      IF billed IS DISTINCT FROM NEW."invoiceId" THEN
        RAISE EXCEPTION 'the time entry must be attached to this invoice before it is billed' USING ERRCODE = 'check_violation';
      END IF;
    END IF;
    IF NEW."expenseId" IS NOT NULL THEN
      SELECT "invoiceId" INTO billed FROM "expenses" WHERE "id" = NEW."expenseId" FOR SHARE;
      IF billed IS DISTINCT FROM NEW."invoiceId" THEN
        RAISE EXCEPTION 'the expense must be attached to this invoice before it is billed' USING ERRCODE = 'check_violation';
      END IF;
    END IF;
    RETURN NEW;
  END IF;
  RETURN OLD;
END $$;
CREATE TRIGGER invoice_lines_guard BEFORE INSERT OR UPDATE OR DELETE ON "invoice_lines"
  FOR EACH ROW EXECUTE FUNCTION lexflow_invoice_line_guard();

-- Payments: recorded only against an issued, unpaid or part-paid invoice; afterwards only a single void.
CREATE FUNCTION lexflow_payment_guard() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
DECLARE
  st "InvoiceStatus";
BEGIN
  IF TG_OP = 'INSERT' THEN
    SELECT "status" INTO st FROM "invoices" WHERE "id" = NEW."invoiceId" FOR SHARE;
    IF st IS NULL OR st NOT IN ('ISSUED', 'PARTIALLY_PAID') THEN
      RAISE EXCEPTION 'a payment needs an issued invoice with a balance due' USING ERRCODE = 'check_violation';
    END IF;
    IF NEW."voidedAt" IS NOT NULL THEN
      RAISE EXCEPTION 'a payment cannot be recorded as void' USING ERRCODE = 'check_violation';
    END IF;
    RETURN NEW;
  END IF;
  IF OLD."voidedAt" IS NOT NULL THEN
    RAISE EXCEPTION 'payment % is void and cannot change', OLD."receiptNumber" USING ERRCODE = 'check_violation';
  END IF;
  IF NEW."id" <> OLD."id" OR NEW."organizationId" <> OLD."organizationId" OR NEW."invoiceId" <> OLD."invoiceId"
    OR NEW."receiptNumber" <> OLD."receiptNumber" OR NEW."amount" <> OLD."amount" OR NEW."method" <> OLD."method"
    OR NEW."reference" IS DISTINCT FROM OLD."reference" OR NEW."receivedOn" <> OLD."receivedOn"
    OR NEW."note" IS DISTINCT FROM OLD."note" OR NEW."recordedById" <> OLD."recordedById" OR NEW."createdAt" <> OLD."createdAt" THEN
    RAISE EXCEPTION 'a recorded payment cannot change; void it and record it again' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER payments_guard BEFORE INSERT OR UPDATE ON "payments" FOR EACH ROW EXECUTE FUNCTION lexflow_payment_guard();

-- Time and expenses: once on an issued invoice they are part of a tax document and are frozen; they
-- can only be attached to a draft, and are released when that invoice is cancelled.
CREATE FUNCTION lexflow_billed_item_guard() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
DECLARE
  st "InvoiceStatus";
BEGIN
  IF TG_OP IN ('UPDATE', 'DELETE') AND OLD."invoiceId" IS NOT NULL THEN
    SELECT "status" INTO st FROM "invoices" WHERE "id" = OLD."invoiceId" FOR SHARE;
    IF st IS DISTINCT FROM 'DRAFT' AND st IS DISTINCT FROM 'CANCELLED' THEN
      RAISE EXCEPTION 'this item is on an issued invoice and cannot change' USING ERRCODE = 'check_violation';
    END IF;
  END IF;
  IF TG_OP IN ('INSERT', 'UPDATE') THEN
    IF NEW."invoiceId" IS NOT NULL AND NEW."invoiceId" IS DISTINCT FROM (CASE WHEN TG_OP = 'UPDATE' THEN OLD."invoiceId" END) THEN
      SELECT "status" INTO st FROM "invoices" WHERE "id" = NEW."invoiceId" FOR SHARE;
      IF st IS DISTINCT FROM 'DRAFT' THEN
        RAISE EXCEPTION 'items can be added only to a draft invoice' USING ERRCODE = 'check_violation';
      END IF;
    END IF;
    RETURN NEW;
  END IF;
  RETURN OLD;
END $$;
CREATE TRIGGER time_entries_billed_guard BEFORE INSERT OR UPDATE OR DELETE ON "time_entries"
  FOR EACH ROW EXECUTE FUNCTION lexflow_billed_item_guard();
CREATE TRIGGER expenses_billed_guard BEFORE INSERT OR UPDATE OR DELETE ON "expenses"
  FOR EACH ROW EXECUTE FUNCTION lexflow_billed_item_guard();

-- ============================================================================= Row-level security
DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['billing_settings', 'time_entries', 'expenses', 'invoices', 'invoice_lines', 'payments'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('CREATE POLICY tenant_isolation ON %I
      USING (lexflow_rls_bypass() OR "organizationId" = lexflow_current_tenant())
      WITH CHECK (lexflow_rls_bypass() OR "organizationId" = lexflow_current_tenant())', t);
  END LOOP;
END
$$;

-- ============================================================================= Grants
-- Explicit, no TRUNCATE anywhere. Invoices and payments are never deleted (cancel or void instead);
-- lines are deleted only from drafts and unbilled time/expenses by their author (trigger + API).
DO $$
DECLARE
  t text;
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'lexflow_app') THEN
    FOREACH t IN ARRAY ARRAY['billing_settings', 'time_entries', 'expenses', 'invoices', 'invoice_lines', 'payments'] LOOP
      EXECUTE format('REVOKE ALL ON %I FROM lexflow_app', t);
    END LOOP;
    GRANT SELECT, INSERT, UPDATE ON "billing_settings", "invoices", "payments" TO lexflow_app;
    GRANT SELECT, INSERT, UPDATE, DELETE ON "time_entries", "expenses", "invoice_lines" TO lexflow_app;
  END IF;
  -- No cross-tenant job reads billing yet, so the system login gets nothing here (least privilege).
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'lexflow_system') THEN
    FOREACH t IN ARRAY ARRAY['billing_settings', 'time_entries', 'expenses', 'invoices', 'invoice_lines', 'payments'] LOOP
      EXECUTE format('REVOKE ALL ON %I FROM lexflow_system', t);
    END LOOP;
  END IF;
END
$$;

-- ============================================================================= Permission catalog
-- Global reference rows (no tenant). Role grants for existing firms: scripts/sync-system-roles.ts.
INSERT INTO "permissions" ("id", "key", "module", "description") VALUES
  (gen_random_uuid(), 'time:write', 'time', 'Log time and expenses on matters you can open'),
  (gen_random_uuid(), 'billing:read', 'billing', 'View invoices, payments, client statements and everyone''s time and expenses'),
  (gen_random_uuid(), 'billing:manage', 'billing', 'Draft, issue and cancel invoices, record payments, billing settings')
ON CONFLICT ("key") DO NOTHING;
