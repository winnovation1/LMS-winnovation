import type { Request, Response } from 'express';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Role } from '@forge-loom/shared-types';
import type { EventRow } from './event.service.js';

const eventService = vi.hoisted(() => ({
  listEvents: vi.fn(),
  registerForEvent: vi.fn(),
}));

vi.mock('./event.service.js', () => eventService);
vi.mock('./event.mapper.js', () => ({ toEventDto: vi.fn(async (row: EventRow) => row) }));

const { list, register } = await import('./event.controller.js');

beforeEach(() => {
  vi.resetAllMocks();
});

function requestFor(user: NonNullable<Request['user']>, query = {}, params = {}): Request {
  return { user, query, params } as Request;
}

describe('College Admin event access', () => {
  it('forces event listings to the authenticated college even if another college is requested', async () => {
    const json = vi.fn();
    const response = { json } as unknown as Response;
    const req = requestFor(
      { userId: 'college-admin', role: Role.CollegeAdmin, collegeId: 'college-a' },
      { collegeId: 'college-b' }
    );
    eventService.listEvents.mockResolvedValue([]);

    await list(req, response);

    expect(eventService.listEvents).toHaveBeenCalledWith('college-admin', 'college-a');
    expect(json).toHaveBeenCalledWith({ events: [] });
  });

  it('rejects event registration by College Admins', async () => {
    const req = requestFor(
      { userId: 'college-admin', role: Role.CollegeAdmin, collegeId: 'college-a' },
      {},
      { id: 'event-1' }
    );

    await expect(register(req, {} as Response)).rejects.toMatchObject({ statusCode: 403 });
    expect(eventService.registerForEvent).not.toHaveBeenCalled();
  });

  it('rejects event listings when the College Admin has no college association', async () => {
    const req = requestFor({ userId: 'college-admin', role: Role.CollegeAdmin });

    await expect(list(req, {} as Response)).rejects.toMatchObject({ statusCode: 403 });
    expect(eventService.listEvents).not.toHaveBeenCalled();
  });
});
