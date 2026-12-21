import type { Response } from 'express';

export interface PageMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

/** Uniform success envelope: { success: true, data, meta? } */
export function sendOk<T>(res: Response, data: T, meta?: PageMeta | Record<string, unknown>): void {
  res.status(200).json(meta ? { success: true, data, meta } : { success: true, data });
}

export function sendCreated<T>(res: Response, data: T): void {
  res.status(201).json({ success: true, data });
}
