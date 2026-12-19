import { Link } from 'react-router-dom';

function TestPanelSection({
  title,
  description,
}: {
  title: string;
  description: string;
}) {
  return (
    <section className="space-y-3">
      <h1 className="text-2xl font-bold text-slate-900">{title}</h1>
      <p className="text-sm text-slate-600">{description}</p>
      <div className="rounded-xl border border-slate-200 bg-white p-6">
        <p className="text-sm text-slate-500">
          This section is ready for implementation.
        </p>
      </div>
    </section>
  );
}

export function TestPanelDashboardPage() {
  return (
    <section className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">
          Industry Readiness Dashboard
        </h1>
        <p className="mt-2 text-sm text-slate-600">
          Manage pre-joining assessments, candidate assignments and test results.
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Link to="/test-panel/tests" className="rounded-xl border bg-white p-5 hover:shadow-md">
          <h2 className="font-semibold text-slate-900">Test Management</h2>
          <p className="mt-2 text-sm text-slate-600">
            Create and manage industry readiness tests.
          </p>
        </Link>

        <Link to="/test-panel/assignments" className="rounded-xl border bg-white p-5 hover:shadow-md">
          <h2 className="font-semibold text-slate-900">Assignments</h2>
          <p className="mt-2 text-sm text-slate-600">
            Assign tests to individual candidates or batches.
          </p>
        </Link>

        <Link to="/test-panel/results" className="rounded-xl border bg-white p-5 hover:shadow-md">
          <h2 className="font-semibold text-slate-900">Results</h2>
          <p className="mt-2 text-sm text-slate-600">
            Review overall and skill-wise candidate performance.
          </p>
        </Link>
      </div>
    </section>
  );
}

export function TestPanelTestsPage() {
  return (
    <TestPanelSection
      title="Test Management"
      description="Create, edit and manage industry readiness tests."
    />
  );
}

export function TestPanelAssignmentsPage() {
  return (
    <TestPanelSection
      title="Test Assignments"
      description="Assign tests to individual candidates or existing batches."
    />
  );
}

export function TestPanelResultsPage() {
  return (
    <TestPanelSection
      title="Test Results"
      description="Review candidate scores and skill-wise performance."
    />
  );
}

export function TestPanelCreateTestPage() {
  return (
    <TestPanelSection
      title="Create New Test"
      description="Configure a new industry readiness test."
    />
  );
}