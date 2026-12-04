
import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import {
  Building2,
  CalendarClock,
  Send,
  Users,
  Trophy,
  ArrowRight,
  Search,
  GraduationCap,
} from 'lucide-react';

import {
  useCreateOpportunity,
  useHrCompanyProfile,
  useHrUpcomingEvents,
  useTalentPool,
} from '../../features/hr/data';

import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import { PageLoading } from '../../components/ui/PageLoading';

export function DashboardPage() {
  const {
    data: company,
    isLoading: companyLoading,
    isError: companyError,
  } = useHrCompanyProfile();

  const {
    data: events,
    isLoading: eventsLoading,
    isError: eventsError,
  } = useHrUpcomingEvents();

  const {
    data: talentData,
    isLoading: talentLoading,
    isError: talentError,
  } = useTalentPool({});

  const createOpportunity = useCreateOpportunity();

  const [role, setRole] = useState('');
  const [description, setDescription] = useState('');
  const [posted, setPosted] = useState(false);

  const candidates =
    talentData?.pages.flatMap((page) => page.results) ?? [];

  if (companyLoading || eventsLoading || talentLoading) {
    return <PageLoading />;
  }

  function handlePost(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!role.trim() || !description.trim()) return;

    setPosted(false);

    createOpportunity.mutate(
      {
        title: role.trim(),
        description: description.trim(),
      },
      {
        onSuccess: () => {
          setPosted(true);
          setRole('');
          setDescription('');
        },
      }
    );
  }

  return (
    <div className="space-y-6">
      {/* Dashboard Header */}
      <div>
        <h1 className="text-xl font-semibold text-slate-900">
          HR Dashboard
        </h1>

        <p className="mt-1 text-sm text-slate-500">
          Manage your company profile, discover talented candidates,
          and post opportunities.
        </p>
      </div>

      {/* Overview Cards */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">

        {/* Company Overview */}
        <Card>
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm text-slate-500">
                Company Profile
              </p>

              <h2 className="mt-2 text-lg font-semibold text-slate-900">
                {company?.companyName || 'Company not available'}
              </h2>
            </div>

            <div className="rounded-lg bg-blue-50 p-3 text-blue-600">
              <Building2 size={22} />
            </div>
          </div>

          <p className="mt-2 text-sm text-slate-500">
            {company?.industry || 'Industry not specified'}
          </p>

          <p className="mt-3 line-clamp-2 text-sm text-slate-600">
            {company?.description || 'No company description available.'}
          </p>
        </Card>

        {/* Talent Overview */}
        <Card>
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm text-slate-500">
                Candidates Loaded
              </p>

              <h2 className="mt-2 text-2xl font-bold text-slate-900">
                {talentError ? '--' : candidates.length}
              </h2>
            </div>

            <div className="rounded-lg bg-purple-50 p-3 text-purple-600">
              <Users size={22} />
            </div>
          </div>

          <p className="mt-3 text-xs text-slate-500">
            Candidates available on the first loaded page
          </p>

          <Link
            to="/hr/talent-pool"
            className="mt-3 inline-flex items-center gap-2 text-sm font-medium text-blue-600 hover:text-blue-700"
          >
            Explore Talent Pool
            <ArrowRight size={15} />
          </Link>
        </Card>

        {/* Events Overview */}
        <Card>
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm text-slate-500">
                Upcoming Events
              </p>

              <h2 className="mt-2 text-2xl font-bold text-slate-900">
                {eventsError ? '--' : events?.length ?? 0}
              </h2>
            </div>

            <div className="rounded-lg bg-green-50 p-3 text-green-600">
              <CalendarClock size={22} />
            </div>
          </div>

          <p className="mt-3 text-xs text-slate-500">
            Registered upcoming events
          </p>
        </Card>
      </div>

      {/* Main Dashboard Sections */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">

        {/* Company Profile */}
        <Card>
          <h2 className="mb-4 flex items-center gap-2 font-semibold text-slate-900">
            <Building2 size={18} />
            Company Profile
          </h2>

          {companyError ? (
            <p className="text-sm text-red-500">
              Unable to load company profile.
            </p>
          ) : (
            <>
              <p className="text-sm font-medium text-slate-900">
                {company?.companyName || 'Company name unavailable'}
              </p>

              <p className="mt-1 text-xs text-slate-500">
                {company?.industry || 'Industry not specified'}
              </p>

              <p className="mt-3 text-sm leading-6 text-slate-600">
                {company?.description || 'No company description available.'}
              </p>
            </>
          )}

          <Link to="/hr/talent-pool">
            <Button variant="secondary" className="mt-5 w-full">
              <Users size={16} />
              Browse Talent Pool
            </Button>
          </Link>
        </Card>

        {/* Upcoming Events */}
        <Card>
          <h2 className="mb-4 flex items-center gap-2 font-semibold text-slate-900">
            <CalendarClock size={18} />
            Upcoming Events
          </h2>

          {eventsError ? (
            <p className="text-sm text-red-500">
              Unable to load upcoming events.
            </p>
          ) : events && events.length > 0 ? (
            <div className="flex flex-col divide-y divide-slate-100">
              {events.map((event) => (
                <div
                  key={event.id}
                  className="flex items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"
                >
                  <span className="text-sm font-medium text-slate-800">
                    {event.title}
                  </span>

                  <span className="shrink-0 text-xs text-slate-400">
                    {event.dateLabel}
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <div className="py-8 text-center">
              <CalendarClock
                size={30}
                className="mx-auto text-slate-300"
              />

              <p className="mt-3 text-sm text-slate-500">
                No upcoming registered events.
              </p>
            </div>
          )}
        </Card>

        {/* Talent Pool Preview */}
        <Card className="lg:col-span-2">
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="flex items-center gap-2 font-semibold text-slate-900">
                <Trophy size={18} />
                Top Talent
              </h2>

              <p className="mt-1 text-xs text-slate-500">
                Candidates ordered by Builder Score
              </p>
            </div>

            <Link
              to="/hr/talent-pool"
              className="inline-flex items-center gap-2 text-sm font-medium text-blue-600 hover:text-blue-700"
            >
              View All
              <ArrowRight size={15} />
            </Link>
          </div>

          {talentError ? (
            <p className="text-sm text-red-500">
              Unable to load candidates. Please try again later.
            </p>
          ) : candidates.length > 0 ? (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
              {candidates.slice(0, 6).map((candidate) => (
                <div
                  key={candidate.studentId}
                  className="rounded-lg border border-slate-200 p-4 transition hover:border-blue-300 hover:shadow-sm"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h3 className="truncate text-sm font-semibold text-slate-900">
                        {candidate.name}
                      </h3>

                      <p className="mt-1 text-xs text-slate-500">
                        {candidate.domain || 'Domain not specified'}
                      </p>
                    </div>

                    <div className="shrink-0 rounded-md bg-blue-50 px-2 py-1 text-xs font-semibold text-blue-700">
                      Score: {candidate.score}
                    </div>
                  </div>

                  <div className="mt-3 flex items-center gap-2 text-xs text-slate-500">
                    <GraduationCap size={14} />

                    <span className="truncate">
                      {candidate.collegeName || 'College not specified'}
                    </span>
                  </div>

                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {candidate.skills.slice(0, 4).map((skill) => (
                      <span
                        key={skill}
                        className="rounded-full bg-slate-100 px-2 py-1 text-xs text-slate-600"
                      >
                        {skill}
                      </span>
                    ))}

                    {candidate.skills.length > 4 && (
                      <span className="rounded-full bg-slate-100 px-2 py-1 text-xs text-slate-500">
                        +{candidate.skills.length - 4}
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="py-8 text-center">
              <Search
                size={30}
                className="mx-auto text-slate-300"
              />

              <p className="mt-3 text-sm text-slate-500">
                No candidates found in the Talent Pool.
              </p>
            </div>
          )}
        </Card>

        {/* Post Opportunity */}
        <Card className="lg:col-span-2">
          <h2 className="mb-1 flex items-center gap-2 font-semibold text-slate-900">
            <Send size={18} />
            Post Opportunity
          </h2>

          <p className="mb-5 text-xs text-slate-500">
            Create an opportunity for students and potential candidates.
          </p>

          <form
            onSubmit={handlePost}
            className="grid grid-cols-1 gap-4 sm:grid-cols-2"
          >
            <div>
              <label
                className="mb-1 block text-sm font-medium text-slate-700"
                htmlFor="role-title"
              >
                Role Title
              </label>

              <Input
                id="role-title"
                value={role}
                onChange={(e) => setRole(e.target.value)}
                placeholder="e.g. Frontend Intern"
                required
              />
            </div>

            <div className="sm:col-span-2">
              <label
                className="mb-1 block text-sm font-medium text-slate-700"
                htmlFor="role-description"
              >
                Description
              </label>

              <Input
                id="role-description"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Describe the role and evaluation criteria"
                required
              />
            </div>

            <Button
              type="submit"
              className="sm:col-span-2"
              disabled={
                createOpportunity.isPending ||
                !role.trim() ||
                !description.trim()
              }
            >
              <Send size={16} />

              {createOpportunity.isPending
                ? 'Posting...'
                : 'Post Opportunity'}
            </Button>

            {posted && (
              <p className="text-sm text-green-600 sm:col-span-2">
                Opportunity posted successfully!
              </p>
            )}

            {createOpportunity.isError && (
              <p className="text-sm text-red-500 sm:col-span-2">
                Failed to post opportunity. Please try again.
              </p>
            )}
          </form>
        </Card>
      </div>
    </div>
  );
}
