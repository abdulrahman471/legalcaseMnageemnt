import type { FieldValues, Path, UseFormSetError } from 'react-hook-form';
import { ApiError, errorMessage } from './api';

/**
 * Maps the server's Zod validation details (`error.details[].path`) onto react-hook-form fields.
 * The server is the authority on validation; client-side schemas only give earlier feedback.
 * Returns the message to show above the form when the error is not field-specific.
 */
export function applyServerErrors<T extends FieldValues>(err: unknown, setError: UseFormSetError<T>, knownFields?: readonly string[]): string | null {
  if (err instanceof ApiError) {
    const fields = err.fieldErrors;
    const keys = Object.keys(fields).filter((k) => !knownFields || knownFields.includes(k));
    for (const k of keys) setError(k as Path<T>, { message: fields[k] });
    const unmatched = Object.keys(fields).filter((k) => !keys.includes(k));
    if (unmatched.length) return unmatched.map((k) => `${k}: ${fields[k]}`).join('; ');
    return keys.length ? null : err.message;
  }
  return errorMessage(err);
}

/** Converts '' to undefined for optional numeric inputs. */
export const optionalNumber = (v: string): number | undefined => (v.trim() === '' ? undefined : Number(v));
