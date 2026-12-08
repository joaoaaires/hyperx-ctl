/** Error categories with distinct CLI exit codes (see specs/cli). */
export type ErrorCode =
  | 'VALIDATION'
  | 'NOT_FOUND'
  | 'IN_USE'
  | 'TIMEOUT'
  | 'BAD_RESPONSE'
  | 'UNSUPPORTED'
  | 'UNAVAILABLE'
  | 'FORBIDDEN';

export const EXIT_CODES: Record<ErrorCode, number> = {
  VALIDATION: 2,
  NOT_FOUND: 3,
  IN_USE: 4,
  TIMEOUT: 5,
  BAD_RESPONSE: 5,
  UNSUPPORTED: 6,
  UNAVAILABLE: 7,
  FORBIDDEN: 8,
};

export class HxError extends Error {
  constructor(
    readonly code: ErrorCode,
    message: string,
    readonly hint?: string,
  ) {
    super(message);
    this.name = 'HxError';
  }
}

export const validation = (msg: string, hint?: string) => new HxError('VALIDATION', msg, hint);
export const unsupported = (msg: string, hint?: string) => new HxError('UNSUPPORTED', msg, hint);
