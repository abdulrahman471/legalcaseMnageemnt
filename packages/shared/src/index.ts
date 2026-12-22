export * from './enums';
export * from './permissions';
export * from './lifecycles';
export * from './monitoring';
export * from './billing';

/** Upload policy shared by API validation and the web dropzone. */
export const UPLOAD_POLICY = {
  maxBytes: 25 * 1024 * 1024,
  extensions: ['pdf', 'docx', 'doc', 'png', 'jpg', 'jpeg', 'txt'] as const,
  mimeTypes: [
    'application/pdf',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/msword',
    'image/png',
    'image/jpeg',
    'text/plain',
  ] as const,
};

/** Password policy (REQ-AUTH-001: >= 8 chars; we require 10 with mixed classes). */
export const PASSWORD_POLICY = {
  minLength: 10,
  maxLength: 128,
  description: 'At least 10 characters, including an uppercase letter, a lowercase letter and a number.',
  pattern: /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).{10,128}$/,
};
