import { Prisma } from '@prisma/client';
import type { Request, Response } from 'express';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { errorHandler } from './errorHandler.js';

describe('errorHandler database connection errors', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('logs the underlying connection failure without exposing database credentials', () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const response = {
      status: vi.fn().mockReturnThis(),
      json: vi.fn(),
    } as unknown as Response;
    const error = new Prisma.PrismaClientInitializationError(
      'Invalid `prisma.user.findUnique()` invocation:\n\n' +
        "Can't reach database server at postgresql://db-user:secret-pass@db.example.test:5432/lms",
      '5.22.0',
      'P1001'
    );

    errorHandler(error, {} as Request, response, vi.fn());

    expect(log).toHaveBeenCalledWith(
      '[db] Database unreachable (P1001):',
      "Can't reach database server at postgresql://[redacted]@db.example.test:5432/lms"
    );
    expect(log.mock.calls.flat().join(' ')).not.toContain('secret-pass');
    expect(response.status).toHaveBeenCalledWith(503);
    expect(response.json).toHaveBeenCalledWith({
      message: "Can't reach the database right now. Please try again in a moment.",
    });
  });
});
