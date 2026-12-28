import { Router } from 'express';
import { Role } from '@forge-loom/shared-types';
import { authenticate } from '../../middleware/authenticate.js';
import { authorize } from '../../middleware/authorize.js';
import { asyncHandler } from '../../utils/asyncHandler.js';

import {
  listMine as listEnrollmentRequests,
  decide as decideEnrollmentRequest,
} from '../trainerEnrollmentRequests/trainerEnrollmentRequest.controller.js';

import {
  create,
  list,
  myFaculty,
  myPrograms,
  myStatistics,
  myAttendanceReport,
  myPlacements,
  partners,
  mySummary,
  myStudents,
  myFacultyDetails,
  myCourses,
  myStudentAttendance,
  myCourseAttendanceDetails,
  myAssignmentSummaries,
  myCourseAssignments,
  myClassActivity,
  myProgress,
  myCertificates,
} from './college.controller.js';

export const collegeRouter = Router();

// Public college listing for registration
collegeRouter.get('/', asyncHandler(list));

// Create college — Forge Admin only
collegeRouter.post('/', authenticate, authorize(Role.ForgeAdmin), asyncHandler(create));

// Partner colleges — Sponsor only
collegeRouter.get('/partners', authenticate, authorize(Role.Sponsor), asyncHandler(partners));

// College programs — College Admin only
collegeRouter.get(
  '/mine/programs',
  authenticate,
  authorize(Role.CollegeAdmin),
  asyncHandler(myPrograms)
);

// College faculty — College Admin only
collegeRouter.get(
  '/mine/faculty',
  authenticate,
  authorize(Role.CollegeAdmin),
  asyncHandler(myFaculty)
);

// College student and faculty statistics — College Admin only
collegeRouter.get(
  '/mine/statistics',
  authenticate,
  authorize(Role.CollegeAdmin),
  asyncHandler(myStatistics)
);

// College course-wise attendance report — College Admin only
collegeRouter.get(
  '/mine/attendance',
  authenticate,
  authorize(Role.CollegeAdmin),
  asyncHandler(myAttendanceReport)
);

// College placement statistics — College Admin only
collegeRouter.get(
  '/mine/placements',
  authenticate,
  authorize(Role.CollegeAdmin),
  asyncHandler(myPlacements)
);

// View trainer enrollment requests — College Admin only
collegeRouter.get(
  '/mine/enrollment-requests',
  authenticate,
  authorize(Role.CollegeAdmin),
  asyncHandler(listEnrollmentRequests)
);

// Approve or reject trainer enrollment requests — College Admin only
collegeRouter.post(
  '/mine/enrollment-requests/:id/decision',
  authenticate,
  authorize(Role.CollegeAdmin),
  asyncHandler(decideEnrollmentRequest)
);

// College Admin panel reports — read-only, pinned to the admin's own college.
const collegeAdminOnly = [authenticate, authorize(Role.CollegeAdmin)] as const;
collegeRouter.get('/mine/summary', ...collegeAdminOnly, asyncHandler(mySummary));
collegeRouter.get('/mine/students', ...collegeAdminOnly, asyncHandler(myStudents));
collegeRouter.get('/mine/faculty-details', ...collegeAdminOnly, asyncHandler(myFacultyDetails));
collegeRouter.get('/mine/courses', ...collegeAdminOnly, asyncHandler(myCourses));
collegeRouter.get('/mine/attendance/students', ...collegeAdminOnly, asyncHandler(myStudentAttendance));
collegeRouter.get(
  '/mine/attendance/courses/:courseId',
  ...collegeAdminOnly,
  asyncHandler(myCourseAttendanceDetails)
);
collegeRouter.get('/mine/attendance/activity', ...collegeAdminOnly, asyncHandler(myClassActivity));
collegeRouter.get('/mine/class-activity', ...collegeAdminOnly, asyncHandler(myClassActivity));
collegeRouter.get('/mine/progress', ...collegeAdminOnly, asyncHandler(myProgress));
collegeRouter.get('/mine/certificates', ...collegeAdminOnly, asyncHandler(myCertificates));
collegeRouter.get('/mine/assignments', ...collegeAdminOnly, asyncHandler(myAssignmentSummaries));
collegeRouter.get(
  '/mine/assignments/:courseId',
  ...collegeAdminOnly,
  asyncHandler(myCourseAssignments)
);
