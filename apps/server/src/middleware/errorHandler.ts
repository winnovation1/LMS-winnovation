import type { NextFunction, Request, Response } from 'express';
import { Prisma } from '@prisma/client';
import { ZodError } from 'zod';
import { ApiError } from '../utils/ApiError.js';

function databaseDiagnostic(error: Error): string {
  const lines = error.message.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  const detail = lines.find((line) =>
    /can't reach database server|timed out|connection refused|authentication error|channel binding|could not translate host name/i.test(
      line
    )
  );

  return (detail ?? error.name).replace(/(postgres(?:ql)?:\/\/)[^@\s]+@/gi, '$1[redacted]@');
}

export function notFoundHandler(req: Request, res: Response): void {
  res.status(404).json({ message: `No route for ${req.method} ${req.originalUrl}` });
}

export function errorHandler(
  err: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction
): void {
  if (err instanceof ZodError) {
    res.status(400).json({ message: 'Validation failed', details: err.flatten() });
    return;
  }

  if (err instanceof ApiError) {
    res.status(err.statusCode).json({ message: err.message, details: err.details });
    return;
  }

  // Missing table / column: the database has not had the latest migration.
  if (
    err instanceof Prisma.PrismaClientKnownRequestError &&
    (err.code === 'P2021' || err.code === 'P2022')
  ) {
    console.error(
      `[db] Database schema is out of date (${err.code}: ${String(err.meta?.table ?? err.meta?.column ?? '')}). ` +
        'Run `npm run db:migrate` from the repo root, then restart the server.'
    );
    res.status(503).json({
      message: 'The database is not up to date. Ask an admin to run `npm run db:migrate`.',
    });
    return;
  }

  // Database unreachable (Neon asleep, no network, wrong DATABASE_URL).
  if (
    err instanceof Prisma.PrismaClientInitializationError ||
    (err instanceof Prisma.PrismaClientKnownRequestError && ['P1001', 'P1002', 'P1017'].includes(err.code))
  ) {
    const code =
      err instanceof Prisma.PrismaClientInitializationError
        ? (err.errorCode ?? 'initialization')
        : err.code;
    const error = err instanceof Error ? err : new Error(String(err));
    console.error(`[db] Database unreachable (${code}):`, databaseDiagnostic(error));
    res.status(503).json({ message: "Can't reach the database right now. Please try again in a moment." });
    return;
  }

  console.error(err);
  res.status(500).json({ message: 'Internal server error' });
}
