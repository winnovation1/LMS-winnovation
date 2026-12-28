import type { Request, Response } from 'express';
import type {
  CourseAdminDashboardStatsDto,
  CourseAdminCourseDto,
  CourseListPageDto,
  TrainerOptionDto,
} from '@forge-loom/shared-types';
import { ApiError } from '../../utils/ApiError.js';
import {
  createCourseSchema,
  listCoursesQuerySchema,
  updateCourseSchema,
  updateCourseStatusSchema,
} from './course.validation.js';
import * as courseService from './course.service.js';
import * as courseAdminDashboardService from './courseAdminDashboard.service.js';
import * as trainerDashboardService from './trainerDashboard.service.js';
import { toCourseDto } from './course.mapper.js';
import { canAccessLessonContent } from './courseAccess.js';
import { toPublicInfo } from './coursePublicInfo.js';

// Owner- and trainer-only endpoints below return playable lesson content; the
// browse/catalog listing never does (see getOne for per-viewer decisions).
const WITH_VIDEOS = { lessonVideos: 'include' } as const;
const WITHOUT_VIDEOS = { lessonVideos: 'withhold' } as const;

function requireUser(req: Request) {
  if (!req.user) {
    throw new ApiError(401, 'Not authenticated');
  }
  return req.user;
}

function requireParam(req: Request, name: string): string {
  const value = req.params[name];
  if (!value) {
    throw new ApiError(400, `Missing required parameter: ${name}`);
  }
  return value;
}

export async function create(req: Request, res: Response): Promise<void> {
  const user = requireUser(req);
  const input = createCourseSchema.parse(req.body);
  const course = await courseService.createCourse(user.userId, input);
  res.status(201).json({ course: toCourseDto(course, WITH_VIDEOS) });
}

export async function getForEditing(req: Request, res: Response): Promise<void> {
  const user = requireUser(req);
  const course = await courseService.getCourseForEditing(user.userId, requireParam(req, 'id'));
  res.json({ course: toCourseDto(course, WITH_VIDEOS) });
}

export async function remove(req: Request, res: Response): Promise<void> {
  const user = requireUser(req);
  await courseService.deleteCourse(user.userId, requireParam(req, 'id'));
  res.status(204).end();
}

export async function update(req: Request, res: Response): Promise<void> {
  const user = requireUser(req);
  const input = updateCourseSchema.parse(req.body);
  const course = await courseService.updateCourse(user.userId, requireParam(req, 'id'), input);
  res.json({ course: toCourseDto(course, WITH_VIDEOS) });
}

export async function updateStatus(req: Request, res: Response): Promise<void> {
  const user = requireUser(req);
  const { status } = updateCourseStatusSchema.parse(req.body);
  const course = await courseService.updateCourseStatus(
    user.userId,
    requireParam(req, 'id'),
    status
  );
  res.json({ course: toCourseDto(course, WITH_VIDEOS) });
}

export async function listMine(req: Request, res: Response): Promise<void> {
  const user = requireUser(req);
  const rows = await courseService.listMyCourses(user.userId);
  res.json({
    courses: rows.map(
      ({ course, stats, trainerEmail }): CourseAdminCourseDto => ({
        ...toCourseDto(course, WITH_VIDEOS),
        stats,
        trainerEmail,
      })
    ),
  });
}

export async function listTrainers(_req: Request, res: Response): Promise<void> {
  const trainers: TrainerOptionDto[] = await courseService.listAssignableTrainers();
  res.json({ trainers });
}

export async function getDashboardStats(req: Request, res: Response): Promise<void> {
  const stats: CourseAdminDashboardStatsDto = await courseAdminDashboardService.getCourseAdminDashboardStats(requireUser(req));
  res.json({ stats });
}

export async function getTrainerDashboardStats(req: Request, res: Response): Promise<void> {
  const stats = await trainerDashboardService.getTrainerDashboardStats(requireUser(req).userId);
  res.json({ stats });
}

export async function list(req: Request, res: Response): Promise<void> {
  const query = listCoursesQuerySchema.parse(req.query);
  const page = await courseService.listPublishedCourses(query);
  const body: CourseListPageDto = {
    // Catalog: never any video ids, whoever is asking.
    courses: page.courses.map((course) => ({
      ...toCourseDto(course, WITHOUT_VIDEOS),
      publicInfo: toPublicInfo(course),
    })),
    nextCursor: page.nextCursor,
    total: page.total,
  };
  res.json(body);
}

export async function listTeaching(req: Request, res: Response): Promise<void> {
  const user = requireUser(req);
  const courses = await courseService.listTeachingCourses(user.userId);
  res.json({ courses: courses.map((course) => toCourseDto(course, WITH_VIDEOS)) });
}

export async function getOne(req: Request, res: Response): Promise<void> {
  const user = requireUser(req);
  const { course, access } = await courseService.getCourseById(requireParam(req, 'id'), user);
  res.json({
    course: {
      ...toCourseDto(course, {
        lessonVideos: canAccessLessonContent(access) ? 'include' : 'withhold',
        viewerAccess: access,
      }),
      publicInfo: toPublicInfo(course),
    },
  });
}
