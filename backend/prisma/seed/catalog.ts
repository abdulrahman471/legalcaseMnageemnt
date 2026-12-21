import type { Prisma } from '@prisma/client';
import { PERMISSIONS, PERMISSION_KEYS } from '@lexflow/shared';

type Tx = Prisma.TransactionClient;

/**
 * Reference catalog required in EVERY environment (dev, test, production):
 *  - the permission catalog that system roles are built from;
 *  - Indian court types;
 *  - a starter set of public Indian courts and benches (global, read-only for firms).
 * Court halls carry numbers only: no judges' names are seeded.
 * Idempotent: safe to run repeatedly.
 */
const COURT_TYPES: [code: string, name: string][] = [
  ['SC', 'Supreme Court'],
  ['HC', 'High Court'],
  ['DSC', 'District & Sessions Court'],
  ['CIVIL', 'Civil Court'],
  ['MAG', 'Magistrate Court'],
  ['FAMILY', 'Family Court'],
  ['COMM', 'Commercial Court'],
  ['CONSUMER', 'Consumer Commission'],
  ['TRIBUNAL', 'Tribunal'],
  ['OTHER', 'Other forum'],
];

interface GlobalLocation {
  benchName: string;
  city: string;
  complexName?: string;
  halls: string[];
}
interface GlobalCourt {
  type: string;
  name: string;
  shortName: string;
  state: string;
  city: string;
  district?: string;
  jurisdiction: string;
  locations: GlobalLocation[];
}

const halls = (prefix: string, n: number, start = 1) => Array.from({ length: n }, (_, i) => `${prefix} ${start + i}`);

const GLOBAL_COURTS: GlobalCourt[] = [
  {
    type: 'SC',
    name: 'Supreme Court of India',
    shortName: 'SCI',
    state: 'Delhi',
    city: 'New Delhi',
    jurisdiction: 'Union of India',
    locations: [{ benchName: 'Principal Seat', city: 'New Delhi', complexName: 'Tilak Marg', halls: halls('Court No.', 6) }],
  },
  {
    type: 'HC',
    name: 'High Court of Delhi',
    shortName: 'DHC',
    state: 'Delhi',
    city: 'New Delhi',
    jurisdiction: 'NCT of Delhi',
    locations: [{ benchName: 'Principal Bench', city: 'New Delhi', complexName: 'Sher Shah Road', halls: halls('Court No.', 6) }],
  },
  {
    type: 'HC',
    name: 'High Court of Bombay',
    shortName: 'BHC',
    state: 'Maharashtra',
    city: 'Mumbai',
    jurisdiction: 'Maharashtra, Goa, Dadra & Nagar Haveli and Daman & Diu',
    locations: [
      { benchName: 'Principal Seat', city: 'Mumbai', complexName: 'Fort', halls: halls('Court Room', 5) },
      { benchName: 'Nagpur Bench', city: 'Nagpur', halls: halls('Court Room', 3) },
      { benchName: 'Aurangabad Bench', city: 'Chhatrapati Sambhajinagar', halls: halls('Court Room', 3) },
      { benchName: 'Goa Bench', city: 'Porvorim', halls: halls('Court Room', 2) },
    ],
  },
  {
    type: 'HC',
    name: 'High Court of Madras',
    shortName: 'MHC',
    state: 'Tamil Nadu',
    city: 'Chennai',
    jurisdiction: 'Tamil Nadu and Puducherry',
    locations: [
      { benchName: 'Principal Seat', city: 'Chennai', halls: halls('Court', 5) },
      { benchName: 'Madurai Bench', city: 'Madurai', halls: halls('Court', 3) },
    ],
  },
  {
    type: 'HC',
    name: 'High Court of Karnataka',
    shortName: 'KHC',
    state: 'Karnataka',
    city: 'Bengaluru',
    jurisdiction: 'Karnataka',
    locations: [
      { benchName: 'Principal Bench', city: 'Bengaluru', halls: halls('Court Hall', 5) },
      { benchName: 'Dharwad Bench', city: 'Dharwad', halls: halls('Court Hall', 2) },
      { benchName: 'Kalaburagi Bench', city: 'Kalaburagi', halls: halls('Court Hall', 2) },
    ],
  },
  {
    type: 'HC',
    name: 'High Court for the State of Telangana',
    shortName: 'TSHC',
    state: 'Telangana',
    city: 'Hyderabad',
    jurisdiction: 'Telangana',
    locations: [{ benchName: 'Principal Seat', city: 'Hyderabad', halls: halls('Court Hall', 4) }],
  },
  {
    type: 'HC',
    name: 'High Court at Calcutta',
    shortName: 'CHC',
    state: 'West Bengal',
    city: 'Kolkata',
    jurisdiction: 'West Bengal and Andaman & Nicobar Islands',
    locations: [
      { benchName: 'Principal Bench', city: 'Kolkata', halls: halls('Court Room', 4) },
      { benchName: 'Circuit Bench', city: 'Jalpaiguri', halls: halls('Court Room', 2) },
      { benchName: 'Circuit Bench', city: 'Port Blair', halls: halls('Court Room', 1) },
    ],
  },
  {
    type: 'HC',
    name: 'High Court of Judicature at Allahabad',
    shortName: 'AHC',
    state: 'Uttar Pradesh',
    city: 'Prayagraj',
    jurisdiction: 'Uttar Pradesh',
    locations: [
      { benchName: 'Principal Seat', city: 'Prayagraj', halls: halls('Court No.', 5) },
      { benchName: 'Lucknow Bench', city: 'Lucknow', halls: halls('Court No.', 3) },
    ],
  },
  {
    type: 'DSC',
    name: 'District & Sessions Court, Central Delhi',
    shortName: 'Tis Hazari',
    state: 'Delhi',
    city: 'New Delhi',
    district: 'Central Delhi',
    jurisdiction: 'Central District, Delhi',
    locations: [{ benchName: 'Tis Hazari Courts Complex', city: 'New Delhi', complexName: 'Tis Hazari', halls: halls('Court Room', 4, 101) }],
  },
  {
    type: 'DSC',
    name: 'District & Sessions Court, South Delhi',
    shortName: 'Saket',
    state: 'Delhi',
    city: 'New Delhi',
    district: 'South Delhi',
    jurisdiction: 'South District, Delhi',
    locations: [{ benchName: 'Saket Courts Complex', city: 'New Delhi', complexName: 'Saket', halls: halls('Court Room', 4, 201) }],
  },
  {
    type: 'CIVIL',
    name: 'City Civil & Sessions Court, Greater Mumbai',
    shortName: 'Mumbai City Civil',
    state: 'Maharashtra',
    city: 'Mumbai',
    district: 'Mumbai City',
    jurisdiction: 'Greater Mumbai',
    locations: [{ benchName: 'Main Building', city: 'Mumbai', complexName: 'Fort', halls: halls('Court Room', 4, 1) }],
  },
  {
    type: 'CIVIL',
    name: 'City Civil & Sessions Court, Bengaluru',
    shortName: 'Bengaluru City Civil',
    state: 'Karnataka',
    city: 'Bengaluru',
    district: 'Bengaluru Urban',
    jurisdiction: 'Bengaluru City',
    locations: [{ benchName: 'City Civil Court Complex', city: 'Bengaluru', halls: halls('Court Hall', 3, 1) }],
  },
  {
    type: 'FAMILY',
    name: 'Family Court, Bandra',
    shortName: 'Bandra Family Court',
    state: 'Maharashtra',
    city: 'Mumbai',
    district: 'Mumbai Suburban',
    jurisdiction: 'Greater Mumbai',
    locations: [{ benchName: 'Bandra Family Court Complex', city: 'Mumbai', halls: halls('Court Room', 3, 1) }],
  },
  {
    type: 'TRIBUNAL',
    name: 'National Company Law Tribunal',
    shortName: 'NCLT',
    state: 'Delhi',
    city: 'New Delhi',
    jurisdiction: 'Companies Act, 2013 / Insolvency and Bankruptcy Code, 2016',
    locations: [
      { benchName: 'Principal Bench', city: 'New Delhi', halls: halls('Court', 3) },
      { benchName: 'Mumbai Bench', city: 'Mumbai', halls: halls('Court', 3) },
      { benchName: 'Chennai Bench', city: 'Chennai', halls: halls('Court', 2) },
      { benchName: 'Bengaluru Bench', city: 'Bengaluru', halls: halls('Court', 2) },
    ],
  },
  {
    type: 'CONSUMER',
    name: 'National Consumer Disputes Redressal Commission',
    shortName: 'NCDRC',
    state: 'Delhi',
    city: 'New Delhi',
    jurisdiction: 'Consumer Protection Act, 2019 (national)',
    locations: [{ benchName: 'Principal Bench', city: 'New Delhi', halls: halls('Bench', 3) }],
  },
  {
    type: 'CONSUMER',
    name: 'District Consumer Disputes Redressal Commission, New Delhi',
    shortName: 'DCDRC New Delhi',
    state: 'Delhi',
    city: 'New Delhi',
    district: 'New Delhi',
    jurisdiction: 'New Delhi District',
    locations: [{ benchName: 'District Commission', city: 'New Delhi', halls: halls('Bench', 2) }],
  },
];

export async function seedCatalog(tx: Tx): Promise<{ permissions: number; courtTypes: number; courts: number }> {
  for (const key of PERMISSION_KEYS) {
    const module = key.split(':')[0]!;
    await tx.permission.upsert({
      where: { key },
      update: { module, description: PERMISSIONS[key] },
      create: { key, module, description: PERMISSIONS[key] },
    });
  }

  const typeIds = new Map<string, string>();
  for (const [i, [code, name]] of COURT_TYPES.entries()) {
    const t = await tx.courtType.upsert({ where: { code }, update: { name, sortOrder: i + 1 }, create: { code, name, sortOrder: i + 1 } });
    typeIds.set(code, t.id);
  }

  let courts = 0;
  for (const c of GLOBAL_COURTS) {
    const existing = await tx.court.findFirst({ where: { organizationId: null, name: c.name }, select: { id: true } });
    const court =
      existing ??
      (await tx.court.create({
        data: {
          organizationId: null,
          isGlobal: true,
          courtTypeId: typeIds.get(c.type)!,
          name: c.name,
          shortName: c.shortName,
          state: c.state,
          city: c.city,
          district: c.district ?? null,
          jurisdiction: c.jurisdiction,
        },
        select: { id: true },
      }));
    if (!existing) courts++;
    for (const loc of c.locations) {
      const existingLoc = await tx.courtLocation.findFirst({
        where: { organizationId: null, courtId: court.id, benchName: loc.benchName, city: loc.city },
        select: { id: true },
      });
      if (existingLoc) continue;
      const created = await tx.courtLocation.create({
        data: { organizationId: null, courtId: court.id, benchName: loc.benchName, city: loc.city, complexName: loc.complexName ?? null },
        select: { id: true },
      });
      for (const roomNumber of loc.halls) {
        await tx.courtroom.create({ data: { organizationId: null, courtLocationId: created.id, roomNumber } });
      }
    }
  }
  return { permissions: PERMISSION_KEYS.length, courtTypes: COURT_TYPES.length, courts };
}
