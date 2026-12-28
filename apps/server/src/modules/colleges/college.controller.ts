import { z } from 'zod';
import type { Request, Response } from 'express';
import { ApiError } from '../../utils/ApiError.js';
import { createCollegeSchema } from './college.validation.js';
import * as collegeService from './college.service.js';
import * as insights from './collegeInsights.service.js';
import * as assignments from './collegeAssignments.service.js';
import { toCollegeDto, toPartnerCollegeDto } from './college.mapper.js';

function requireOwnCollegeId(req: Request): string {
  if (!req.user) {
    throw new ApiError(401, 'Not authenticated');
  }

  if (!req.user.collegeId) {
    throw new ApiError(403, 'This account is not associated with a college');
  }

  return req.user.collegeId;
}

export async function create(req: Request, res: Response): Promise<void> {
  const input = createCollegeSchema.parse(req.body);
  const college = await collegeService.createCollege(input);

  res.status(201).json({
    college: toCollegeDto(college),
  });
}

export async function list(_req: Request, res: Response): Promise<void> {
  const colleges = await collegeService.listColleges();

  res.json({
    colleges: colleges.map(toCollegeDto),
  });
}

export async function myPrograms(req: Request, res: Response): Promise<void> {
  const collegeId = requireOwnCollegeId(req);
  const programs = await collegeService.getCollegePrograms(collegeId);

  res.json({ programs });
}

export async function myFaculty(req: Request, res: Response): Promise<void> {
  const collegeId = requireOwnCollegeId(req);
  const faculty = await collegeService.getCollegeFaculty(collegeId);

  res.json({ faculty });
}

// College Dashboard Statistics
export async function myStatistics(req: Request, res: Response): Promise<void> {
  const collegeId = requireOwnCollegeId(req);
  const statistics = await collegeService.getCollegeStatistics(collegeId);

  res.json({ statistics });
}

export async function partners(_req: Request, res: Response): Promise<void> {
  const rows = await collegeService.listPartnerColleges();

  res.json({
    colleges: rows.map(toPartnerCollegeDto),
  });
}
// College Course-wise Attendance Report
export async function myAttendanceReport(req: Request, res: Response): Promise<void> {
  const collegeId = requireOwnCollegeId(req);
  const filter = reportFilterSchema.parse(req.query);
  const attendanceReport = await collegeService.getCollegeAttendanceReport(collegeId, filter);

  res.json({
    attendanceReport,
  });
}

export async function myPlacements(req: Request, res: Response): Promise<void> {
  const collegeId = requireOwnCollegeId(req);
  const placements = await collegeService.getCollegePlacements(collegeId);

  res.json({ placements });
}

const studentQuerySchema = z.object({
  q: z.string().max(120).optional(),
  courseId: z.string().min(1).optional(),
  batchId: z.string().min(1).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

const reportFilterSchema = z.object({
  courseId: z.string().min(1).optional(),
  batchId: z.string().min(1).optional(),
});

export async function mySummary(req: Request, res: Response): Promise<void> {
  res.json({ summary: await insights.getDashboardSummary(requireOwnCollegeId(req)) });
}

export async function myStudents(req: Request, res: Response): Promise<void> {
  const query = studentQuerySchema.parse(req.query);
  res.json(await insights.listCollegeStudents(requireOwnCollegeId(req), query));
}

export async function myFacultyDetails(req: Request, res: Response): Promise<void> {
  res.json({ faculty: await insights.listCollegeFacultyDetails(requireOwnCollegeId(req)) });
}

export async function myCourses(req: Request, res: Response): Promise<void> {
  res.json({ courses: await insights.listCollegeCourses(requireOwnCollegeId(req)) });
}

export async function myStudentAttendance(req: Request, res: Response): Promise<void> {
  const filter = reportFilterSchema.parse(req.query);
  res.json({ rows: await insights.listStudentAttendance(requireOwnCollegeId(req), filter) });
}

export async function myCourseAttendanceDetails(req: Request, res: Response): Promise<void> {
  const courseId = z.string().min(1).parse(req.params.courseId);
  const filter = z.object({ batchId: z.string().min(1).optional() }).parse(req.query);
  const report = await insights.getCollegeCourseAttendanceDetails(
    requireOwnCollegeId(req),
    courseId,
    filter.batchId
  );
  res.json({ report });
}

export async function myAttendanceActivity(req: Request, res: Response): Promise<void> {
  const filter = reportFilterSchema.parse(req.query);
  res.json({ courses: await insights.listCollegeClassActivity(requireOwnCollegeId(req), filter) });
}

export async function myProgress(req: Request, res: Response): Promise<void> {
  const filter = reportFilterSchema.parse(req.query);
  res.json({ rows: await insights.listProgress(requireOwnCollegeId(req), filter) });
}

export async function myCertificates(req: Request, res: Response): Promise<void> {
  const filter = reportFilterSchema.parse(req.query);
  res.json({ certificates: await insights.listCertificates(requireOwnCollegeId(req), filter) });
}

export async function myAssignmentSummaries(req: Request, res: Response): Promise<void> {
  res.json({ courses: await assignments.listCollegeAssignmentSummaries(requireOwnCollegeId(req)) });
}

export async function myCourseAssignments(req: Request, res: Response): Promise<void> {
  const courseId = z.string().min(1).parse(req.params.courseId);
  res.json({
    assignments: await assignments.listCollegeCourseAssignments(requireOwnCollegeId(req), courseId),
  });
}
