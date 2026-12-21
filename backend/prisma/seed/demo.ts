import { randomUUID } from 'node:crypto';
import type { PrismaClient } from '@prisma/client';
import { SYSTEM_ROLES, type PermissionKey, type SystemRoleKey } from '@lexflow/shared';
import type { Actor } from '../../src/shared/http/context';
import { hashPassword } from '../../src/shared/security/crypto';
import { casesService } from '../../src/modules/cases/cases.service';
import { createCaseBody } from '../../src/modules/cases/cases.validation';
import { clientsService } from '../../src/modules/clients/clients.service';
import { createClientBody } from '../../src/modules/clients/clients.validation';
import { documentsService } from '../../src/modules/documents/documents.service';
import { uploadDocumentBody } from '../../src/modules/documents/documents.validation';
import { hearingsService } from '../../src/modules/hearings/hearings.service';
import { createHearingBody, outcomeBody } from '../../src/modules/hearings/hearings.validation';
import { lawyersService } from '../../src/modules/lawyers/lawyers.service';
import { createLawyerBody } from '../../src/modules/lawyers/lawyers.validation';
import { notesService } from '../../src/modules/notes/notes.service';
import { createNoteBody } from '../../src/modules/notes/notes.validation';
import { rolesService } from '../../src/modules/roles/roles.service';
import { tasksService } from '../../src/modules/tasks/tasks.service';
import { createTaskBody } from '../../src/modules/tasks/tasks.validation';

/**
 * SYNTHETIC DEMO DATA ONLY (AGENTS.md data policy). Every person, firm, client, case number,
 * PAN/GSTIN and phone number below is fictional. E-mail addresses use the reserved `.test` TLD.
 *
 * Identities (users, firms, memberships, roles) are created directly; everything else goes through
 * the real services so demo data carries genuine case references, timelines, audit entries,
 * notifications and hearing-conflict checks.
 */
export const DEMO_PASSWORD = 'LexflowDemo@2026';
export const DEMO_FIRM_SLUGS = ['saffron-lane-advocates-demo', 'harbourline-legal-demo'] as const;

const DAY = 24 * 60 * 60 * 1000;
const IST_DAY = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' });

/** Fixed national holidays (MM-DD) on which courts do not sit. */
const NATIONAL_HOLIDAYS = new Set(['01-26', '08-15', '10-02', '12-25']);

/** A working day `days` from today at hh:mm IST (weekends/national holidays roll to the next working day). */
function istAt(days: number, hh: number, mm = 0): Date {
  let d = new Date(Date.now() + days * DAY);
  const closed = () => {
    const ymd = IST_DAY.format(d);
    const dow = new Date(`${ymd}T12:00:00+05:30`).getUTCDay();
    return dow === 0 || dow === 6 || NATIONAL_HOLIDAYS.has(ymd.slice(5));
  };
  while (closed()) d = new Date(d.getTime() + (days >= 0 ? DAY : -DAY));
  return new Date(`${IST_DAY.format(d)}T${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}:00+05:30`);
}

interface DemoUser {
  key: string;
  fullName: string;
  email: string;
  phone?: string;
  memberships: { firm: 0 | 1; role: SystemRoleKey }[];
}

const USERS: DemoUser[] = [
  { key: 'aditi', fullName: 'Aditi Verma', email: 'aditi.verma@saffronlane.test', memberships: [{ firm: 0, role: 'ORG_OWNER' }] },
  {
    key: 'rajiv',
    fullName: 'Rajiv Menon',
    email: 'rajiv.menon@saffronlane.test',
    memberships: [
      { firm: 0, role: 'SENIOR_ADVOCATE' },
      { firm: 1, role: 'SENIOR_ADVOCATE' },
    ],
  },
  { key: 'kavya', fullName: 'Kavya Iyer', email: 'kavya.iyer@saffronlane.test', memberships: [{ firm: 0, role: 'LAWYER' }] },
  { key: 'arjun', fullName: 'Arjun Nair', email: 'arjun.nair@saffronlane.test', memberships: [{ firm: 0, role: 'ASSOCIATE' }] },
  { key: 'neha', fullName: 'Neha Kapoor', email: 'neha.kapoor@saffronlane.test', memberships: [{ firm: 0, role: 'ORG_ADMIN' }] },
  { key: 'sneha', fullName: 'Sneha Kulkarni', email: 'sneha.kulkarni@saffronlane.test', memberships: [{ firm: 0, role: 'PARALEGAL' }] },
  { key: 'imran', fullName: 'Imran Qureshi', email: 'imran.qureshi@saffronlane.test', memberships: [{ firm: 0, role: 'CASE_MANAGER' }] },
  { key: 'pooja', fullName: 'Pooja Bansal', email: 'pooja.bansal@saffronlane.test', memberships: [{ firm: 0, role: 'ACCOUNTANT' }] },
  { key: 'ravi', fullName: 'Ravi Das', email: 'ravi.das@saffronlane.test', memberships: [{ firm: 0, role: 'GENERAL_STAFF' }] },
  { key: 'farhan', fullName: 'Farhan Sheikh', email: 'farhan.sheikh@harbourline.test', memberships: [{ firm: 1, role: 'ORG_OWNER' }] },
  { key: 'meera', fullName: 'Meera Pillai', email: 'meera.pillai@harbourline.test', memberships: [{ firm: 1, role: 'LAWYER' }] },
];

const FIRMS = [
  { slug: DEMO_FIRM_SLUGS[0], name: 'Saffron Lane Advocates (Demo)', city: 'New Delhi', state: 'Delhi', caseRefPrefix: 'SLA', email: 'office@saffronlane.test' },
  { slug: DEMO_FIRM_SLUGS[1], name: 'Harbourline Legal LLP (Demo)', city: 'Mumbai', state: 'Maharashtra', caseRefPrefix: 'HLL', email: 'office@harbourline.test' },
] as const;

/** A tiny but valid single-page PDF, generated so demo downloads open in any viewer. */
function syntheticPdf(lines: string[]): Buffer {
  const esc = (s: string) => s.replace(/[\\()]/g, (c) => `\\${c}`);
  const text = lines.map((l, i) => `BT /F1 12 Tf 72 ${760 - i * 18} Td (${esc(l)}) Tj ET`).join('\n');
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    `<< /Length ${Buffer.byteLength(text)} >>\nstream\n${text}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ];
  let body = '%PDF-1.4\n';
  const offsets: number[] = [];
  objects.forEach((o, i) => {
    offsets.push(Buffer.byteLength(body));
    body += `${i + 1} 0 obj\n${o}\nendobj\n`;
  });
  const xref = Buffer.byteLength(body);
  body += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}`;
  body += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(body, 'latin1');
}

const fileOf = (originalname: string, mimetype: string, buffer: Buffer) =>
  ({ fieldname: 'file', originalname, mimetype, size: buffer.length, buffer, encoding: '7bit' }) as Express.Multer.File;

export async function demoAlreadySeeded(owner: PrismaClient): Promise<boolean> {
  return owner.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT set_config('app.rls_bypass', 'on', true)`;
    return (await tx.organization.count({ where: { slug: { in: [...DEMO_FIRM_SLUGS] } } })) > 0;
  });
}

export async function seedDemo(owner: PrismaClient): Promise<void> {
  const passwordHash = await hashPassword(DEMO_PASSWORD);

  // ---------- identities (owner connection, RLS bypass is transaction-local)
  const ids = await owner.$transaction(
    async (tx) => {
      await tx.$executeRaw`SELECT set_config('app.rls_bypass', 'on', true)`;
      const orgIds: string[] = [];
      const roleIds: Map<string, string>[] = [];
      for (const f of FIRMS) {
        const org = await tx.organization.create({ data: { ...f } });
        orgIds.push(org.id);
        roleIds.push(await rolesService.provisionSystemRoles(tx, org.id));
      }
      const userIds = new Map<string, string>();
      const membershipIds = new Map<string, string>(); // `${userKey}:${firm}`
      for (const u of USERS) {
        const user = await tx.user.create({
          data: { email: u.email, fullName: u.fullName, passwordHash, emailVerifiedAt: new Date() },
        });
        userIds.set(u.key, user.id);
        for (const m of u.memberships) {
          const membership = await tx.organizationMembership.create({
            data: {
              organizationId: orgIds[m.firm]!,
              userId: user.id,
              roleId: roleIds[m.firm]!.get(m.role)!,
              status: 'ACTIVE',
              joinedAt: new Date(),
            },
          });
          membershipIds.set(`${u.key}:${m.firm}`, membership.id);
        }
      }
      return { orgIds, userIds, membershipIds };
    },
    { timeout: 60_000 },
  );

  const lawyerIds = new Map<string, string>(); // `${userKey}:${firm}` -> lawyerProfileId
  const actor = (userKey: string, firm: 0 | 1): Actor => {
    const u = USERS.find((x) => x.key === userKey)!;
    const m = u.memberships.find((x) => x.firm === firm)!;
    return {
      auth: {
        userId: ids.userIds.get(userKey)!,
        tokenFamilyId: 'seed',
        organizationId: ids.orgIds[firm]!,
        membershipId: ids.membershipIds.get(`${userKey}:${firm}`)!,
        roleKey: m.role,
        roleName: SYSTEM_ROLES[m.role].name,
        permissions: new Set<PermissionKey>(SYSTEM_ROLES[m.role].permissions),
        lawyerProfileId: lawyerIds.get(`${userKey}:${firm}`) ?? null,
      },
      meta: { requestId: `seed-${randomUUID()}`, ip: null, userAgent: 'lexflow-demo-seed' },
    };
  };
  const A = (k: string) => actor(k, 0);
  const B = (k: string) => actor(k, 1);

  // ---------- team profiles
  const lawyer = async (userKey: string, firm: 0 | 1, body: Record<string, unknown>) => {
    const owner = firm === 0 ? A('aditi') : B('farhan');
    const created = await lawyersService.create(owner, createLawyerBody.parse({ userId: ids.userIds.get(userKey), ...body }));
    lawyerIds.set(`${userKey}:${firm}`, (created as { id: string }).id);
  };
  await lawyer('aditi', 0, { designation: 'Managing Partner', barEnrollmentNo: 'D/1234/2008', barCouncilState: 'Delhi', enrollmentYear: 2008, practiceAreas: ['Civil', 'Commercial', 'Arbitration'], maxActiveCases: 40 });
  await lawyer('rajiv', 0, { designation: 'Senior Advocate', barEnrollmentNo: 'D/0456/1998', barCouncilState: 'Delhi', enrollmentYear: 1998, practiceAreas: ['Constitutional', 'Criminal'], maxActiveCases: 30 });
  await lawyer('kavya', 0, { designation: 'Advocate', barEnrollmentNo: 'D/2210/2016', barCouncilState: 'Delhi', enrollmentYear: 2016, practiceAreas: ['Family', 'Consumer'], maxActiveCases: 25 });
  await lawyer('arjun', 0, { designation: 'Associate Advocate', barEnrollmentNo: 'D/3105/2021', barCouncilState: 'Delhi', enrollmentYear: 2021, practiceAreas: ['Civil', 'Property', 'Criminal'], maxActiveCases: 20 });
  await lawyer('farhan', 1, { designation: 'Founding Partner', barEnrollmentNo: 'MAH/1530/2010', barCouncilState: 'Maharashtra', enrollmentYear: 2010, practiceAreas: ['Admiralty', 'Commercial'] });
  await lawyer('meera', 1, { designation: 'Advocate', barEnrollmentNo: 'MAH/4421/2018', barCouncilState: 'Maharashtra', enrollmentYear: 2018, practiceAreas: ['Civil', 'Family'] });
  await lawyer('rajiv', 1, { designation: 'Senior Advocate (briefed)', barEnrollmentNo: 'D/0456/1998', barCouncilState: 'Delhi', enrollmentYear: 1998, practiceAreas: ['Constitutional'] });
  for (const [k, designation, department] of [
    ['neha', 'Office Administrator', 'Administration'],
    ['sneha', 'Senior Paralegal', 'Litigation support'],
    ['imran', 'Case Manager', 'Litigation support'],
    ['pooja', 'Accounts Executive', 'Accounts'],
    ['ravi', 'Court Clerk', 'Registry & filing'],
  ] as const) {
    await lawyersService.createStaff(A('aditi'), { userId: ids.userIds.get(k)!, designation, department });
  }
  const L = (k: string, firm: 0 | 1 = 0) => lawyerIds.get(`${k}:${firm}`)!;

  // ---------- courts (global catalog)
  const court = async (name: string) => {
    const c = await owner.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT set_config('app.rls_bypass', 'on', true)`;
      return tx.court.findFirstOrThrow({
        where: { organizationId: null, name },
        include: { locations: { include: { courtrooms: { orderBy: { roomNumber: 'asc' } } }, orderBy: { benchName: 'asc' } } },
      });
    });
    const loc = c.locations[0]!;
    return { courtId: c.id, courtLocationId: loc.id, rooms: loc.courtrooms.map((r) => r.id) };
  };
  const tisHazari = await court('District & Sessions Court, Central Delhi');
  const saket = await court('District & Sessions Court, South Delhi');
  const delhiHc = await court('High Court of Delhi');
  const dcdrc = await court('District Consumer Disputes Redressal Commission, New Delhi');
  const nclt = await court('National Company Law Tribunal');
  const bombayHc = await court('High Court of Bombay');
  const mumbaiCivil = await court('City Civil & Sessions Court, Greater Mumbai');

  // ---------- clients (firm A)
  const client = async (a: Actor, body: Record<string, unknown>) => ((await clientsService.create(a, createClientBody.parse(body))) as { id: string }).id;
  const gupta = await client(A('imran'), {
    clientType: 'INDIVIDUAL', name: 'Suresh Gupta', email: 'suresh.gupta@example.test', phone: '9000000101',
    address: '14, Lotus Enclave, Pitampura', city: 'New Delhi', state: 'Delhi', pincode: '110034', pan: 'DEMPG1001A', occupation: 'Retired government officer', consentRecorded: true,
  });
  const bluepeak = await client(A('aditi'), {
    clientType: 'CORPORATE', name: 'Bluepeak Infra Pvt Ltd (Demo)', email: 'legal@bluepeak.test', phone: '9000000102',
    address: 'Plot 22, Sector 44', city: 'Gurugram', state: 'Haryana', pincode: '122003', pan: 'DEMCB1002B', gstin: '06DEMCB1002B1Z5', consentRecorded: true,
    contacts: [
      { name: 'Vandana Sethi', designation: 'General Counsel', email: 'vandana.sethi@bluepeak.test', phone: '9000000103', isPrimary: true },
      { name: 'Karan Malhotra', designation: 'Director (Projects)', email: 'karan.malhotra@bluepeak.test' },
    ],
  });
  const mishra = await client(A('imran'), {
    clientType: 'INDIVIDUAL', name: 'Anand Kumar Mishra', email: 'anand.mishra@example.test', phone: '9000000104',
    city: 'Noida', state: 'Uttar Pradesh', pincode: '201301', occupation: 'Software engineer', consentRecorded: true,
  });
  const farida = await client(A('kavya'), {
    clientType: 'INDIVIDUAL', name: 'Farida Begum', phone: '9000000105', city: 'New Delhi', state: 'Delhi', pincode: '110025', consentRecorded: true,
  });
  const meenakshi = await client(A('kavya'), {
    clientType: 'INDIVIDUAL', name: 'Meenakshi Raghavan', email: 'meenakshi.r@example.test', phone: '9000000106', city: 'New Delhi', state: 'Delhi', pincode: '110017', consentRecorded: true,
  });
  const greenleaf = await client(A('aditi'), {
    clientType: 'CORPORATE', name: 'Greenleaf Organics LLP (Demo)', email: 'accounts@greenleaf.test', city: 'New Delhi', state: 'Delhi', pincode: '110020',
    gstin: '07DEMGL1003C1Z2', consentRecorded: true,
    contacts: [{ name: 'Harpreet Sandhu', designation: 'Designated Partner', email: 'harpreet@greenleaf.test', isPrimary: true }],
  });

  // ---------- cases (firm A)
  const kase = async (a: Actor, body: Record<string, unknown>) => ((await casesService.create(a, createCaseBody.parse(body))) as { id: string }).id;
  const caseRecovery = await kase(A('imran'), {
    title: 'Suresh Gupta v. Northwind Builders (Demo) — recovery of earnest money', primaryClientId: gupta, category: 'CIVIL',
    caseType: 'Civil suit for recovery (Order XXXVII CPC)', priority: 'HIGH', ...pick(tisHazari), courtCaseNumber: 'CS DJ 1234/2025',
    cnrNumber: 'DLCT010012342025', filingDate: new Date(Date.now() - 180 * DAY), stage: 'WRITTEN_STATEMENT', leadLawyerId: L('arjun'),
    description: 'Recovery of ₹18,50,000 earnest money paid under an agreement to sell; builder failed to hand over possession.',
    parties: [
      { partyRole: 'PLAINTIFF', name: 'Suresh Gupta', isOurClient: true },
      { partyRole: 'DEFENDANT', name: 'Northwind Builders Pvt Ltd (Demo)', counselName: 'Adv. P. Saxena (Demo)' },
    ],
  });
  const caseWrit = await kase(A('aditi'), {
    title: 'Bluepeak Infra Pvt Ltd v. Delhi Development Authority (Demo) — challenge to blacklisting', primaryClientId: bluepeak,
    category: 'CONSTITUTIONAL', caseType: 'Writ petition (Civil) under Article 226', priority: 'URGENT', ...pick(delhiHc),
    courtCaseNumber: 'W.P.(C) 5678/2026', cnrNumber: 'DLHC010056782026', filingDate: new Date(Date.now() - 40 * DAY), stage: 'ADMISSION', leadLawyerId: L('rajiv'),
    parties: [
      { partyRole: 'PETITIONER', name: 'Bluepeak Infra Pvt Ltd (Demo)', isOurClient: true },
      { partyRole: 'RESPONDENT', name: 'Delhi Development Authority (Demo respondent)', counselName: 'Standing Counsel (Demo)' },
    ],
  });
  const caseBail = await kase(A('imran'), {
    title: 'State v. Anand Kumar Mishra (Demo) — regular bail and trial', primaryClientId: mishra, category: 'CRIMINAL',
    caseType: 'Sessions trial', priority: 'URGENT', ...pick(saket), courtCaseNumber: 'SC 412/2026', cnrNumber: 'DLST010004122026',
    filingDate: new Date(Date.now() - 25 * DAY), stage: 'BAIL', leadLawyerId: L('rajiv'),
    parties: [
      { partyRole: 'COMPLAINANT', name: 'State (through SHO, Demo police station)' },
      { partyRole: 'ACCUSED', name: 'Anand Kumar Mishra', isOurClient: true },
    ],
  });
  const caseFamily = await kase(A('kavya'), {
    title: 'Farida Begum v. Imtiaz Ahmed (Demo) — maintenance petition', primaryClientId: farida, category: 'FAMILY',
    caseType: 'Maintenance petition (Section 144 BNSS)', ...pick(saket), filingDate: new Date(Date.now() - 60 * DAY), stage: 'NOTICE',
    parties: [
      { partyRole: 'PETITIONER', name: 'Farida Begum', isOurClient: true },
      { partyRole: 'RESPONDENT', name: 'Imtiaz Ahmed (Demo)' },
    ],
  });
  const caseConsumer = await kase(A('kavya'), {
    title: 'Meenakshi Raghavan v. SwiftKart Retail (Demo) — defective appliance', primaryClientId: meenakshi, category: 'CONSUMER',
    caseType: 'Consumer complaint (Consumer Protection Act, 2019)', priority: 'LOW', ...pick(dcdrc), courtCaseNumber: 'CC/88/2026',
    filingDate: new Date(Date.now() - 90 * DAY), stage: 'REPLY',
    parties: [
      { partyRole: 'COMPLAINANT', name: 'Meenakshi Raghavan', isOurClient: true },
      { partyRole: 'RESPONDENT', name: 'SwiftKart Retail Pvt Ltd (Demo)' },
    ],
  });
  const caseArbitration = await kase(A('aditi'), {
    title: 'Greenleaf Organics LLP v. Monsoon Agro Traders (Demo) — supply contract arbitration', primaryClientId: greenleaf,
    category: 'ARBITRATION', caseType: 'Ad hoc arbitration (Arbitration and Conciliation Act, 1996)', priority: 'MEDIUM', stage: 'PLEADINGS',
    jurisdiction: 'Seat: New Delhi', parties: [
      { partyRole: 'PETITIONER', name: 'Greenleaf Organics LLP (Demo)', isOurClient: true },
      { partyRole: 'RESPONDENT', name: 'Monsoon Agro Traders (Demo)' },
    ],
  });
  const caseInsolvency = await kase(A('aditi'), {
    title: 'Bluepeak Infra — operational creditor claim before NCLT (Demo)', primaryClientId: bluepeak, category: 'CORPORATE',
    caseType: 'Section 9 IBC application', ...pick(nclt), lifecycleConfigKey: 'GENERAL', stage: 'OPENED',
  });
  const caseCheque = await kase(A('imran'), {
    title: 'Suresh Gupta v. Lalit Chopra (Demo) — cheque dishonour (Section 138 NI Act)', primaryClientId: gupta, category: 'CRIMINAL',
    caseType: 'Complaint under Section 138, Negotiable Instruments Act', ...pick(tisHazari), courtCaseNumber: 'CT Cases 7781/2024',
    filingDate: new Date(Date.now() - 400 * DAY), stage: 'JUDGMENT', leadLawyerId: L('arjun'),
  });

  // assistants and senior counsel
  await casesService.assignLawyer(A('aditi'), caseRecovery, { lawyerId: L('aditi'), assignmentRole: 'ASSISTING' });
  await casesService.assignLawyer(A('aditi'), caseWrit, { lawyerId: L('kavya'), assignmentRole: 'ASSISTING' });
  await casesService.assignLawyer(A('aditi'), caseBail, { lawyerId: L('arjun'), assignmentRole: 'ASSISTING' });
  await casesService.assignLawyer(A('aditi'), caseArbitration, { lawyerId: L('rajiv'), assignmentRole: 'SENIOR_COUNSEL' });
  await casesService.addReference(A('aditi'), caseWrit, { referenceType: 'DIARY', referenceNumber: 'Diary No. 30117/2026', courtId: delhiHc.courtId, notes: null });
  await casesService.changeStatus(A('aditi'), caseInsolvency, { status: 'ON_HOLD', reason: 'Client negotiating settlement; instructions awaited' });
  await casesService.changeStatus(A('aditi'), caseCheque, { status: 'CLOSED', outcome: 'SETTLED', reason: 'Compounded before the court under Section 147 NI Act' });

  // ---------- hearings (past outcomes create follow-ups; upcoming ones populate the calendar)
  const hearing = async (a: Actor, body: Record<string, unknown>) =>
    ((await hearingsService.create(a, createHearingBody.parse(body))) as { hearing: { id: string } }).hearing.id;
  const pastRecovery = await hearing(A('arjun'), {
    caseId: caseRecovery, startAt: istAt(-14, 10, 30), durationMinutes: 30, hearingType: 'FIRST_HEARING', purpose: 'Appearance of defendant',
    ...pickPlace(tisHazari, 0), assignedLawyerId: L('arjun'), causeListItemNo: '17',
  });
  await hearingsService.recordOutcome(A('arjun'), pastRecovery, outcomeBody.parse({
    status: 'ADJOURNED', adjournmentReason: 'Defendant sought time to file written statement; last opportunity granted.',
    orderSummary: 'Written statement to be filed within 30 days with advance copy.', nextHearingAt: istAt(4, 10, 30).toISOString(),
    nextHearingType: 'FIRST_HEARING', nextPurpose: 'Filing of written statement',
  }));
  const pastBail = await hearing(A('rajiv'), {
    caseId: caseBail, startAt: istAt(-7, 11, 0), durationMinutes: 45, hearingType: 'BAIL', purpose: 'Arguments on regular bail',
    ...pickPlace(saket, 1), assignedLawyerId: L('rajiv'),
  });
  await hearingsService.recordOutcome(A('rajiv'), pastBail, outcomeBody.parse({
    status: 'ADJOURNED', adjournmentReason: 'Status report from the investigating officer awaited.',
    nextHearingAt: istAt(2, 11, 0).toISOString(), nextPurpose: 'Bail arguments after status report',
  }));
  const pastWrit = await hearing(A('rajiv'), {
    caseId: caseWrit, startAt: istAt(-10, 10, 30), durationMinutes: 30, hearingType: 'ADMISSION', ...pickPlace(delhiHc, 2), assignedLawyerId: L('rajiv'),
  });
  await hearingsService.recordOutcome(A('rajiv'), pastWrit, outcomeBody.parse({
    status: 'COMPLETED', outcomeSummary: 'Notice issued to the respondent. Interim protection granted against coercive steps.',
    orderSummary: 'Issue notice, returnable on the next date. No coercive steps till then.', nextHearingAt: istAt(8, 10, 30).toISOString(),
    nextHearingType: 'FINAL_HEARING', nextPurpose: 'Counter affidavit and arguments',
  }));
  await hearing(A('kavya'), {
    caseId: caseFamily, startAt: istAt(3, 14, 0), durationMinutes: 30, hearingType: 'FIRST_HEARING', purpose: 'Service of notice on respondent',
    ...pickPlace(saket, 2), assignedLawyerId: L('kavya'),
  });
  await hearing(A('kavya'), {
    caseId: caseConsumer, startAt: istAt(9, 11, 30), durationMinutes: 30, hearingType: 'EVIDENCE', purpose: 'Evidence by affidavit of complainant',
    ...pickPlace(dcdrc, 0), assignedLawyerId: L('kavya'),
  });
  await hearing(A('aditi'), {
    caseId: caseArbitration, startAt: istAt(6, 15, 0), durationMinutes: 120, hearingType: 'ARGUMENTS', purpose: 'Procedural hearing before the arbitral tribunal (venue: firm conference room)',
    assignedLawyerId: L('aditi'),
  });

  // ---------- notes
  const note = (a: Actor, caseId: string, body: string, isClientVisible = false) =>
    notesService.create(a, caseId, createNoteBody.parse({ body, isClientVisible }));
  await note(A('arjun'), caseRecovery, 'Client confirms payments were made by RTGS; bank statements obtained. Agreement to sell is unregistered — check stamp duty position before evidence.');
  await note(A('aditi'), caseRecovery, 'Explore summary judgment under Order XXXVII if the defence is moonshine.');
  await note(A('rajiv'), caseWrit, 'Show-cause notice was never served on the registered office — strongest ground on natural justice.');
  await note(A('kavya'), caseFamily, 'Respondent has changed address; serve through the SHO and by speed post to the last known address.');
  await note(A('rajiv'), caseBail, 'Accused has no criminal antecedents and has joined investigation on every date. Prepare a compilation of parity orders.');

  // ---------- tasks (the managing partner delegates; staff own clerical work)
  const task = async (a: Actor, body: Record<string, unknown>) => ((await tasksService.create(a, createTaskBody.parse(body))) as { id: string }).id;
  const tCollect = await task(A('aditi'), {
    title: 'Collect sale agreement, receipts and bank statements from client', caseId: caseRecovery, assigneeId: ids.userIds.get('sneha'),
    priority: 'HIGH', dueDate: istAt(-3, 18).toISOString(),
  });
  const tDraftWs = await task(A('aditi'), {
    title: 'Draft replication to the written statement', caseId: caseRecovery, assigneeId: ids.userIds.get('arjun'), priority: 'HIGH',
    status: 'IN_PROGRESS', dueDate: istAt(3, 18).toISOString(), description: 'Deal with each preliminary objection; annex payment proofs.',
  });
  await tasksService.addDependency(A('aditi'), tDraftWs, tCollect);
  await tasksService.move(A('sneha'), tCollect, { status: 'DONE' });
  const tBail = await task(A('aditi'), {
    title: 'Prepare compilation of parity bail orders', caseId: caseBail, assigneeId: ids.userIds.get('arjun'), priority: 'URGENT', dueDate: istAt(1, 17).toISOString(),
  });
  await tasksService.addComment(A('arjun'), tBail, 'Two co-accused orders located; awaiting certified copy of the third.');
  const tVakalat = await task(A('aditi'), {
    title: 'File vakalatnama and memo of appearance', caseId: caseWrit, assigneeId: ids.userIds.get('ravi'), priority: 'HIGH', dueDate: istAt(2, 13).toISOString(),
  });
  const tCounter = await task(A('aditi'), {
    title: 'Prepare reply to counter affidavit', caseId: caseWrit, assigneeId: ids.userIds.get('kavya'), priority: 'MEDIUM', status: 'TODO', dueDate: istAt(7, 18).toISOString(),
  });
  await tasksService.addDependency(A('aditi'), tCounter, tVakalat);
  await task(A('aditi'), {
    title: 'Serve notice on respondent through SHO', caseId: caseFamily, assigneeId: ids.userIds.get('kavya'), priority: 'HIGH', dueDate: istAt(-2, 17).toISOString(),
  });
  await task(A('aditi'), {
    title: 'Draft statement of claim', caseId: caseArbitration, assigneeId: ids.userIds.get('aditi'), priority: 'MEDIUM', status: 'IN_REVIEW', dueDate: istAt(10, 18).toISOString(),
  });
  await task(A('ravi'), { title: "Update this week's cause list tracker", priority: 'LOW', dueDate: istAt(1, 9).toISOString() });

  // ---------- documents (synthetic files written to the private vault)
  const doc = (a: Actor, body: Record<string, unknown>, file: Express.Multer.File) =>
    documentsService.upload(a, uploadDocumentBody.parse(body), file);
  await doc(A('arjun'), { caseId: caseRecovery, category: 'PLEADING', title: 'Plaint (as filed)' },
    fileOf('plaint-cs-dj-1234-2025.pdf', 'application/pdf', syntheticPdf(['SYNTHETIC DEMO DOCUMENT', 'Plaint - Suresh Gupta v. Northwind Builders (Demo)', 'Not a real pleading.'])));
  await doc(A('rajiv'), { caseId: caseWrit, category: 'VAKALATNAMA', title: 'Vakalatnama — Bluepeak Infra' },
    fileOf('vakalatnama-bluepeak.pdf', 'application/pdf', syntheticPdf(['SYNTHETIC DEMO DOCUMENT', 'Vakalatnama (Demo)'])));
  await doc(A('rajiv'), { caseId: caseBail, category: 'OTHER', title: 'Strategy memo — bail', visibility: 'PRIVATE' },
    fileOf('bail-strategy.txt', 'text/plain', Buffer.from('SYNTHETIC DEMO DOCUMENT\nPrivate strategy memo visible only to the uploader and partners.\n')));

  // ---------- firm B (a second, isolated tenant)
  const coastal = await client(B('farhan'), {
    clientType: 'CORPORATE', name: 'Coastal Shipping Co. (Demo)', email: 'legal@coastalshipping.test', city: 'Mumbai', state: 'Maharashtra', pincode: '400001', consentRecorded: true,
  });
  const rohan = await client(B('meera'), {
    clientType: 'INDIVIDUAL', name: 'Rohan Deshmukh', phone: '9000000201', city: 'Pune', state: 'Maharashtra', pincode: '411001', consentRecorded: true,
  });
  const caseAdmiralty = await kase(B('farhan'), {
    title: 'Coastal Shipping Co. v. MV Sea Lark (Demo) — admiralty suit', primaryClientId: coastal, category: 'CORPORATE',
    caseType: 'Admiralty suit (Admiralty Act, 2017)', priority: 'HIGH', ...pick(bombayHc), courtCaseNumber: 'Adm. Suit 45/2026', leadLawyerId: L('farhan', 1),
  });
  await casesService.assignLawyer(B('farhan'), caseAdmiralty, { lawyerId: L('rajiv', 1), assignmentRole: 'SENIOR_COUNSEL' });
  const caseTenancy = await kase(B('meera'), {
    title: 'Rohan Deshmukh v. Skyview Housing Society (Demo) — injunction', primaryClientId: rohan, category: 'PROPERTY',
    caseType: 'Suit for permanent injunction', ...pick(mumbaiCivil), stage: 'SUMMONS',
  });
  await hearingsService.create(B('farhan'), createHearingBody.parse({
    caseId: caseAdmiralty, startAt: istAt(5, 11, 0).toISOString(), durationMinutes: 60, hearingType: 'INTERIM_APPLICATION',
    purpose: 'Arrest of vessel — interim application', ...pickPlace(bombayHc, 0), assignedLawyerId: L('farhan', 1),
  }));
  await hearingsService.create(B('meera'), createHearingBody.parse({
    caseId: caseTenancy, startAt: istAt(4, 14, 30).toISOString(), durationMinutes: 30, hearingType: 'FIRST_HEARING', ...pickPlace(mumbaiCivil, 1), assignedLawyerId: L('meera', 1),
  }));
  await tasksService.create(B('farhan'), createTaskBody.parse({
    title: 'Obtain vessel particulars from the port registry', caseId: caseAdmiralty, assigneeId: ids.userIds.get('meera'), priority: 'URGENT', dueDate: istAt(2, 17).toISOString(),
  }));
}

function pick(c: { courtId: string; courtLocationId: string }) {
  return { courtId: c.courtId, courtLocationId: c.courtLocationId };
}
function pickPlace(c: { courtId: string; courtLocationId: string; rooms: string[] }, room: number) {
  return { courtId: c.courtId, courtLocationId: c.courtLocationId, courtroomId: c.rooms[room] ?? null };
}

export const DEMO_LOGINS = USERS.map((u) => ({ name: u.fullName, email: u.email, roles: u.memberships.map((m) => `${FIRMS[m.firm].name}: ${m.role}`) }));
