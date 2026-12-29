import type { z } from 'zod';

/** An expected failure whose message may be shown to the user. */
export class ApiError extends Error {
  constructor(readonly statusCode: number, message: string) {
    super(message);
  }
}

export const notFound = (what = 'board'): ApiError => new ApiError(404, `This ${what} does not exist.`);

export function parse<T extends z.ZodType>(schema: T, value: unknown): z.output<T> {
  const result = schema.safeParse(value);
  if (result.success) return result.data;
  const issue = result.error.issues[0];
  throw new ApiError(400, issue.path.length > 0 ? `${issue.path.join('.')}: ${issue.message}` : issue.message);
}
