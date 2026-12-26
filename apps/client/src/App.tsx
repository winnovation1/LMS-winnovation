import { lazy, Suspense, type ReactNode } from 'react';
import { BrowserRouter, Navigate, Outlet, Route, Routes } from 'react-router-dom';
import { Role } from '@forge-loom/shared-types';
import { AuthProvider, useAuth } from './auth/AuthContext';
import { RequireAuth } from './auth/RequireAuth';
import { RequireAnyRole, RequireRole } from './auth/RequireRole';
import { ROLE_HOME_PATH } from './auth/roleHome';
import { AppShell } from './layout/AppShell';
import {
  AdminLayout,
  CollegeLayout,
  CourseAdminLayout,
  EcosystemComingSoonLayout,
  HrLayout,
  MentorLayout,
  StudentLayout,
  TrainerLayout,
  TestPanelLayout,
} from './layout/roles/RoleLayouts';
import { PageLoading } from './components/ui/PageLoading';

const LoginPage = lazy(() => import('./pages/auth/LoginPage').then((m) => ({ default: m.LoginPage })));
const RegisterPage = lazy(() =>
  import('./pages/auth/RegisterPage').then((m) => ({ default: m.RegisterPage }))
);
const VerifyCertificatePage = lazy(() =>
  import('./pages/public/VerifyCertificatePage').then((m) => ({ default: m.VerifyCertificatePage }))
);
const TestInvitationPage = lazy(() =>
  import('./pages/public/TestInvitationPage').then((m) => ({ default: m.TestInvitationPage }))
);
const ExternalTestPage = lazy(() =>
  import('./pages/public/ExternalTestPage').then((m) => ({ default: m.ExternalTestPage }))
);
const ComingSoonPage = lazy(() =>
  import('./pages/public/ComingSoonPage').then((m) => ({ default: m.ComingSoonPage }))
);
const AccountPage = lazy(() =>
  import('./pages/account/AccountPage').then((m) => ({ default: m.AccountPage }))
);

// Student Portal
const HomePage = lazy(() => import('./pages/student/HomePage').then((m) => ({ default: m.HomePage })));
const CoursesPage = lazy(() =>
  import('./pages/student/CoursesPage').then((m) => ({ default: m.CoursesPage }))
);
const CatalogPage = lazy(() =>
  import('./pages/student/CatalogPage').then((m) => ({ default: m.CatalogPage }))
);
const CourseDetailPage = lazy(() =>
  import('./pages/student/CourseDetailPage').then((m) => ({ default: m.CourseDetailPage }))
);
const CalendarPage = lazy(() =>
  import('./pages/student/CalendarPage').then((m) => ({ default: m.CalendarPage }))
);
const TrackerPage = lazy(() =>
  import('./pages/student/TrackerPage').then((m) => ({ default: m.TrackerPage }))
);
const MentorSessionsPage = lazy(() =>
  import('./pages/student/MentorSessionsPage').then((m) => ({ default: m.MentorSessionsPage }))
);
const EventsPage = lazy(() =>
  import('./pages/student/EventsPage').then((m) => ({ default: m.EventsPage }))
);
const CitadelHubPage = lazy(() =>
  import('./pages/student/citadel/CitadelHubPage').then((m) => ({ default: m.CitadelHubPage }))
);
const SprintCyclesPage = lazy(() =>
  import('./pages/student/citadel/SprintCyclesPage').then((m) => ({ default: m.SprintCyclesPage }))
);
const ProblemStatementPage = lazy(() =>
  import('./pages/student/citadel/ProblemStatementPage').then((m) => ({
    default: m.ProblemStatementPage,
  }))
);
const ProgressReportPage = lazy(() =>
  import('./pages/student/citadel/ProgressReportPage').then((m) => ({
    default: m.ProgressReportPage,
  }))
);
const FeedbackPage = lazy(() =>
  import('./pages/student/citadel/FeedbackPage').then((m) => ({ default: m.FeedbackPage }))
);
const StudentBatchesPage = lazy(() =>
  import('./pages/student/BatchesPage').then((m) => ({ default: m.BatchesPage }))
);
const StudentAssignmentsPage = lazy(() =>
  import('./pages/student/AssignmentsPage').then((m) => ({ default: m.AssignmentsPage }))
);
const CertificationsPage = lazy(() =>
  import('./pages/student/CertificationsPage').then((m) => ({ default: m.CertificationsPage }))
);

// Mentor Portal
const MentorDashboardPage = lazy(() =>
  import('./pages/mentor/DashboardPage').then((m) => ({ default: m.DashboardPage }))
);
const MentorRankingsPage = lazy(() =>
  import('./pages/mentor/RankingsPage').then((m) => ({ default: m.RankingsPage }))
);
const MentorTeamsPage = lazy(() =>
  import('./pages/mentor/TeamsPage').then((m) => ({ default: m.TeamsPage }))
);
const MentorBatchesPage = lazy(() =>
  import('./pages/mentor/BatchesPage').then((m) => ({ default: m.BatchesPage }))
);
const MentorSessionsRolePage = lazy(() =>
  import('./pages/mentor/SessionsPage').then((m) => ({ default: m.SessionsPage }))
);

// Trainer Portal
const TrainerDashboardPage = lazy(() =>
  import('./pages/trainer/DashboardPage').then((m) => ({ default: m.DashboardPage }))
);
const TrainerCourseSessionsPage = lazy(() =>
  import('./pages/trainer/CourseSessionsPage').then((m) => ({ default: m.CourseSessionsPage }))
);
const TrainerBatchesPage = lazy(() =>
  import('./pages/trainer/BatchesPage').then((m) => ({ default: m.BatchesPage }))
);
const TrainerCoursesPage = lazy(() =>
  import('./pages/trainer/CoursesPage').then((m) => ({ default: m.CoursesPage }))
);
const TrainerSessionsPage = lazy(() =>
  import('./pages/trainer/SessionsPage').then((m) => ({ default: m.SessionsPage }))
);
const TrainerAssessmentsPage = lazy(() =>
  import('./pages/trainer/AssessmentsPage').then((m) => ({ default: m.AssessmentsPage }))
);
const TrainerTeamsPage = lazy(() =>
  import('./pages/trainer/TeamsPage').then((m) => ({ default: m.TeamsPage }))
);

// HR Portal
const HrDashboardPage = lazy(() =>
  import('./pages/hr/DashboardPage').then((m) => ({ default: m.DashboardPage }))
);
const TalentPoolPage = lazy(() =>
  import('./pages/hr/TalentPoolPage').then((m) => ({ default: m.TalentPoolPage }))
);

// Governance & Course Admin Portals
const CollegeDashboardPage = lazy(() =>
  import('./pages/college/DashboardPage').then((m) => ({ default: m.DashboardPage }))
);
const CollegeStudentsPage = lazy(() =>
  import('./pages/college/StudentsPage').then((m) => ({ default: m.StudentsPage }))
);
const CollegeCoursesPage = lazy(() =>
  import('./pages/college/CoursesPage').then((m) => ({ default: m.CoursesPage }))
);
const CollegeFacultyPage = lazy(() =>
  import('./pages/college/FacultyPage').then((m) => ({ default: m.FacultyPage }))
);
const CollegeRequestsPage = lazy(() =>
  import('./pages/college/RequestsPage').then((m) => ({ default: m.RequestsPage }))
);
const CollegeAttendancePage = lazy(() =>
  import('./pages/college/AttendancePage').then((m) => ({ default: m.AttendancePage }))
);
const CollegeProgressPage = lazy(() =>
  import('./pages/college/ProgressPage').then((m) => ({ default: m.ProgressPage }))
);
const CollegeCertificatesPage = lazy(() =>
  import('./pages/college/CertificatesPage').then((m) => ({ default: m.CertificatesPage }))
);
const CollegeBatchesPage = lazy(() =>
  import('./pages/college/BatchesPage').then((m) => ({ default: m.BatchesPage }))
);
const CollegeTeamsPage = lazy(() =>
  import('./pages/college/TeamsPage').then((m) => ({ default: m.TeamsPage }))
);
const CollegeEventsPage = lazy(() =>
  import('./pages/college/EventsPage').then((m) => ({ default: m.EventsPage }))
);
const AdminDashboardPage = lazy(() =>
  import('./pages/admin/DashboardPage').then((m) => ({ default: m.DashboardPage }))
);
const AdminBatchesPage = lazy(() =>
  import('./pages/admin/BatchesPage').then((m) => ({ default: m.BatchesPage }))
);
const AdminCoursesPage = lazy(() =>
  import('./pages/admin/CoursesPage').then((m) => ({ default: m.CoursesPage }))
);
const AdminStudentsPage = lazy(() =>
  import('./pages/admin/PeoplePage').then((m) => ({ default: m.StudentsPage }))
);
const AdminTrainersPage = lazy(() =>
  import('./pages/admin/PeoplePage').then((m) => ({ default: m.TrainersPage }))
);
const AdminMentorsPage = lazy(() =>
  import('./pages/admin/PeoplePage').then((m) => ({ default: m.MentorsPage }))
);
const AdminCourseAdminsPage = lazy(() =>
  import('./pages/admin/PeoplePage').then((m) => ({ default: m.CourseAdminsPage }))
);
const AdminCollegesPage = lazy(() =>
  import('./pages/admin/CollegesPage').then((m) => ({ default: m.CollegesPage }))
);
const AdminUsersPage = lazy(() =>
  import('./pages/admin/UsersPage').then((m) => ({ default: m.UsersPage }))
);
const CourseAdminDashboardPage = lazy(() =>
  import('./pages/course-admin/DashboardPage').then((m) => ({ default: m.DashboardPage }))
);
const CourseAdminBatchesPage = lazy(() =>
  import('./pages/course-admin/BatchesPage').then((m) => ({ default: m.BatchesPage }))
);
const CourseAdminContentPage = lazy(() =>
  import('./pages/course-admin/ContentPage').then((m) => ({ default: m.ContentPage }))
);
const CourseAdminAssessmentsPage = lazy(() =>
  import('./pages/course-admin/AssessmentsPage').then((m) => ({ default: m.AssessmentsPage }))
);
const CourseAdminProgressPage = lazy(() =>
  import('./pages/course-admin/ProgressPage').then((m) => ({ default: m.ProgressPage }))
);
const CourseListPage = lazy(() =>
  import('./pages/course-admin/CourseListPage').then((m) => ({ default: m.CourseListPage }))
);
const CourseEditorPage = lazy(() =>
  import('./pages/course-admin/CourseEditorPage').then((m) => ({ default: m.CourseEditorPage }))
);
// Course Admin pages from latest main
const CourseStudentsPage = lazy(() =>
  import('./pages/course-admin/CourseStudentsPage').then((m) => ({
    default: m.CourseStudentsPage,
  }))
);

const CoursePreviewPage = lazy(() =>
  import('./pages/course-admin/CoursePreviewPage').then((m) => ({
    default: m.CoursePreviewPage,
  }))
);

// Industry Readiness Test Panel
const TestPanelDashboardPage = lazy(() =>
  import('./features/test-panel/pages/TestPanelPages').then((m) => ({
    default: m.TestPanelDashboardPage,
  }))
);
const TestPanelTestsPage = lazy(() =>
  import('./features/test-panel/pages/TestPanelPages').then((m) => ({
    default: m.TestPanelTestsPage,
  }))
);

const TestPanelAssignmentsPage = lazy(() =>
  import('./features/test-panel/pages/AssignmentsPage').then((m) => ({
    default: m.TestPanelAssignmentsPage,
  }))
);

const TestPanelResultsPage = lazy(() =>
  import('./features/test-panel/pages/TestPanelPages').then((m) => ({
    default: m.TestPanelResultsPage,
  }))
);

const TestPanelCreateTestPage = lazy(() =>
  import('./features/test-panel/pages/TestPanelPages').then((m) => ({
    default: m.TestPanelCreateTestPage,
  }))
);
function RootRedirect() {
  const { status, user } = useAuth();

  if (status === 'loading') {
    return <PageLoading fullScreen label="Checking session…" />;
  }

  if (status === 'authenticated' && user) {
    return <Navigate to={ROLE_HOME_PATH[user.role]} replace />;
  }

  return <Navigate to="/login" replace />;
}

function roleSection(role: Role, children: ReactNode) {
  return (
    <Route
      key={role}
      path={ROLE_HOME_PATH[role]}
      element={
        <RequireRole role={role}>
          <Outlet />
        </RequireRole>
      }
    >
      {children}
    </Route>
  );
}

export function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <Suspense fallback={<PageLoading fullScreen />}>
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route path="/register" element={<RegisterPage />} />
            <Route path="/verify/:token" element={<VerifyCertificatePage />} />
            <Route path="/test-invitation/:token" element={<TestInvitationPage />} />
            <Route path="/external-test/:token" element={<ExternalTestPage />} />

            <Route element={<RequireAuth />}>
              <Route element={<AppShell />}>
                <Route path="/account" element={<AccountPage />} />
              </Route>

              {/* Dedicated Role-Specific Layouts for Core 7 Portals */}
              <Route element={<StudentLayout />}>
                {roleSection(
                  Role.Student,
                  <>
                    <Route index element={<HomePage />} />
                    <Route path="courses" element={<CoursesPage />} />
                    <Route path="courses/:id" element={<CourseDetailPage />} />
                    <Route path="catalog" element={<CatalogPage />} />
                    <Route path="calendar" element={<CalendarPage />} />
                    <Route path="tracker" element={<TrackerPage />} />
                    <Route path="citadel" element={<CitadelHubPage />} />
                    <Route path="citadel/sprints" element={<SprintCyclesPage />} />
                    <Route path="citadel/problem-statement" element={<ProblemStatementPage />} />
                    <Route path="citadel/progress-report" element={<ProgressReportPage />} />
                    <Route path="citadel/feedback" element={<FeedbackPage />} />
                    <Route path="mentor" element={<MentorSessionsPage />} />
                    <Route path="batches" element={<StudentBatchesPage />} />
                    <Route path="assignments" element={<StudentAssignmentsPage />} />
                    <Route path="certifications" element={<CertificationsPage />} />
                    <Route path="events" element={<EventsPage />} />
                  </>
                )}
              </Route>

              <Route element={<MentorLayout />}>
                {roleSection(
                  Role.Mentor,
                  <>
                    <Route index element={<MentorDashboardPage />} />
                    <Route path="students" element={<Navigate to="/mentor/rankings" replace />} />
                    <Route path="batches" element={<MentorBatchesPage />} />
                    <Route
                      path="rankings"
                      element={
                        <Suspense fallback={<PageLoading variant="rankings" label="Loading rankings…" />}>
                          <MentorRankingsPage />
                        </Suspense>
                      }
                    />
                    <Route
                      path="teams"
                      element={
                        <Suspense fallback={<PageLoading variant="split" label="Loading teams…" />}>
                          <MentorTeamsPage />
                        </Suspense>
                      }
                    />
                    <Route
                      path="sessions"
                      element={
                        <Suspense fallback={<PageLoading variant="split" label="Loading sessions…" />}>
                          <MentorSessionsRolePage />
                        </Suspense>
                      }
                    />
                  </>
                )}
              </Route>

              <Route element={<TrainerLayout />}>
                {roleSection(
                  Role.Trainer,
                  <>
                    <Route index element={<TrainerDashboardPage />} />
                    <Route path="batches" element={<TrainerBatchesPage />} />
                    <Route path="courses" element={<TrainerCoursesPage />} />
                    <Route path="courses/:id" element={<TrainerCourseSessionsPage />} />
                    <Route path="sessions" element={<TrainerSessionsPage />} />
                    <Route path="assessments" element={<TrainerAssessmentsPage />} />
                    <Route path="teams" element={<TrainerTeamsPage />} />
                  </>
                )}
              </Route>

              <Route element={<HrLayout />}>
                {roleSection(
                  Role.Hr,
                  <>
                    <Route index element={<HrDashboardPage />} />
                    <Route path="talent-pool" element={<TalentPoolPage />} />
                  </>
                )}
              </Route>

              <Route element={<CollegeLayout />}>
                {roleSection(
                  Role.CollegeAdmin,
                  <>
                    <Route index element={<CollegeDashboardPage />} />
                    <Route path="students" element={<CollegeStudentsPage />} />
                    <Route path="batches" element={<CollegeBatchesPage />} />
                    <Route path="courses" element={<CollegeCoursesPage />} />
                    <Route path="faculty" element={<CollegeFacultyPage />} />
                    <Route path="requests" element={<CollegeRequestsPage />} />
                    <Route path="attendance" element={<CollegeAttendancePage />} />
                    <Route path="progress" element={<CollegeProgressPage />} />
                    <Route path="certificates" element={<CollegeCertificatesPage />} />
                    <Route path="teams" element={<CollegeTeamsPage />} />
                    <Route path="events" element={<CollegeEventsPage />} />
                  </>
                )}
              </Route>

              <Route element={<AdminLayout />}>
                {roleSection(
                  Role.ForgeAdmin,
                  <>
                    <Route index element={<AdminDashboardPage />} />
                    <Route path="batches" element={<AdminBatchesPage />} />
                    <Route path="courses" element={<AdminCoursesPage />} />
                    <Route path="courses/new" element={<CourseEditorPage />} />
                    <Route path="courses/:id/edit" element={<CourseEditorPage />} />
                    <Route path="courses/:id/students" element={<CourseStudentsPage />} />
                    <Route path="courses/:id/preview" element={<CoursePreviewPage />} />
                    <Route path="students" element={<AdminStudentsPage />} />
                    <Route path="trainers" element={<AdminTrainersPage />} />
                    <Route path="mentors" element={<AdminMentorsPage />} />
                    <Route path="course-admins" element={<AdminCourseAdminsPage />} />
                    <Route path="colleges" element={<AdminCollegesPage />} />
                    <Route path="users" element={<AdminUsersPage />} />
                  </>
                )}
              </Route>

              <Route element={<CourseAdminLayout />}>
                {roleSection(
                  Role.CourseAdmin,
                  <>
                    <Route index element={<CourseAdminDashboardPage />} />
                    <Route path="courses" element={<CourseListPage />} />
                    <Route path="batches" element={<CourseAdminBatchesPage />} />
                    <Route path="content" element={<CourseAdminContentPage />} />
                    <Route path="assessments" element={<CourseAdminAssessmentsPage />} />
                    <Route path="progress" element={<CourseAdminProgressPage />} />
                    <Route path="courses/new" element={<CourseEditorPage />} />
                    <Route path="courses/:id/edit" element={<CourseEditorPage />} />
                    <Route path="courses/:id/students" element={<CourseStudentsPage />} />
                    <Route path="courses/:id/preview" element={<CoursePreviewPage />} />
                  </>
                )}
              </Route>
              {/* Standalone Industry Readiness Test Panel */}
              <Route
                element={
                  <RequireAnyRole roles={[Role.Trainer]}>
                    <TestPanelLayout />
                  </RequireAnyRole>
                }
              >
                <Route path="test-panel" element={<TestPanelDashboardPage />} />
                <Route path="test-panel/tests" element={<TestPanelTestsPage />} />
                <Route path="test-panel/tests/new" element={<TestPanelCreateTestPage />} />
                <Route path="test-panel/tests/:testId/edit" element={<TestPanelCreateTestPage />} />
                <Route path="test-panel/assignments" element={<TestPanelAssignmentsPage />} />
                <Route path="test-panel/results" element={<TestPanelResultsPage />} />
              </Route>
              {/* Phase 2 Ecosystem Roles — Coming Soon */}
              <Route element={<EcosystemComingSoonLayout />}>
                {roleSection(Role.Speaker, <Route index element={<ComingSoonPage />} />)}
                {roleSection(Role.Sponsor, <Route index element={<ComingSoonPage />} />)}
                {roleSection(Role.CommunityLeader, <Route index element={<ComingSoonPage />} />)}
                {roleSection(Role.MediaPartner, <Route index element={<ComingSoonPage />} />)}
                {roleSection(Role.Member, <Route index element={<ComingSoonPage />} />)}
              </Route>
            </Route>

            <Route path="/" element={<RootRedirect />} />
            <Route path="*" element={<RootRedirect />} />
          </Routes>
        </Suspense>
      </AuthProvider>
    </BrowserRouter>
  );
}
