export interface CourtDto {
  id: string;
  name: string;
  shortName: string | null;
  courtType: { id: string; code: string; name: string };
  state: string | null;
  district: string | null;
  city: string | null;
  jurisdiction: string | null;
  isGlobal: boolean;
  /** true when this firm created the entry (and may edit it). */
  isOwn: boolean;
  locationCount: number;
}
