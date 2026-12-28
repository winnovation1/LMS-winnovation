export const COURSE_ADMIN_DASHBOARD_LINKS = {
  courses: '/course-admin/courses',
  activeBatches: '/course-admin/batches?state=running',
  studentsEnrolled: '/course-admin/students',
  completion: '/course-admin/progress',
  toGrade: '/course-admin/assessments?status=pending',
  classes: '/course-admin/scheduling',
  classAssignments: '/course-admin/assessments?source=class&type=assignment',
  classSubmissions: '/course-admin/assessments?source=class&type=assignment&view=submissions',
  classWorkToGrade: '/course-admin/assessments?source=class&type=assignment&status=pending',
} as const;
