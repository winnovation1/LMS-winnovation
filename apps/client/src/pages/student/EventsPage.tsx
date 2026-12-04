
import { useMemo, useState, type FormEvent } from 'react';
import {
  CalendarDays,
  Clock,
  MapPin,
  Users,
  CheckCircle2,
  Share2,
  X,
  User,
  Mail,
  Phone,
  GraduationCap,
  Building2,
  Check,
  AlertCircle,
} from 'lucide-react';

import { useEvents } from '../../features/student/hooks';
import type { EventStatus } from '../../features/student/types';

import { Card } from '../../components/ui/Card';
import { Badge } from '../../components/ui/Badge';
import { Tabs } from '../../components/ui/Tabs';
import { Button } from '../../components/ui/Button';
import { PageLoading } from '../../components/ui/PageLoading';

type TabValue = 'all' | EventStatus;

type RegistrationForm = {
  fullName: string;
  email: string;
  phone: string;
  college: string;
  year: string;
};

const INITIAL_FORM: RegistrationForm = {
  fullName: '',
  email: '',
  phone: '',
  college: '',
  year: '',
};

const TABS: { value: TabValue; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'upcoming', label: 'Upcoming' },
  { value: 'ongoing', label: 'Ongoing' },
  { value: 'completed', label: 'Completed' },
];

const STATUS_BADGE: Record<
  EventStatus,
  { tone: 'blue' | 'green' | 'slate'; label: string }
> = {
  upcoming: { tone: 'blue', label: 'Upcoming' },
  ongoing: { tone: 'green', label: 'Ongoing' },
  completed: { tone: 'slate', label: 'Completed' },
};

export function EventsPage() {
  const { data, isLoading } = useEvents();

  const [tab, setTab] = useState<TabValue>('all');
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const [registered, setRegistered] = useState<Record<string, boolean>>(
    {}
  );

  const [showRegistration, setShowRegistration] = useState(false);
  const [showSuccess, setShowSuccess] = useState(false);

  const [form, setForm] = useState<RegistrationForm>(INITIAL_FORM);
  const [formError, setFormError] = useState('');

  const [successEvent, setSuccessEvent] = useState('');

  const events = data ?? [];

  const filtered = useMemo(() => {
    return tab === 'all'
      ? events
      : events.filter((event) => event.status === tab);
  }, [events, tab]);

  const selected =
    events.find((e) => e.id === selectedId) ??
    filtered[filtered.length - 1] ??
    events[0];

  if (isLoading) {
    return <PageLoading />;
  }

  const isRegistered = selected
    ? registered[selected.id] ?? false
    : false;

  function openRegistration() {
    if (!selected) return;

    setForm(INITIAL_FORM);
    setFormError('');
    setShowRegistration(true);
  }

  function closeRegistration() {
    setShowRegistration(false);
    setFormError('');
  }

  function handleInputChange(
    field: keyof RegistrationForm,
    value: string
  ) {
    setForm((previous) => ({
      ...previous,
      [field]: value,
    }));

    setFormError('');
  }

  function handleRegistration(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();

    if (!selected) return;

    const name = form.fullName.trim();
    const email = form.email.trim();
    const phone = form.phone.trim();
    const college = form.college.trim();

    if (!name || !email || !phone || !college || !form.year) {
      setFormError('Please fill in all the required fields.');
      return;
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setFormError('Please enter a valid email address.');
      return;
    }

    if (!/^\+?[0-9\s-]{10,16}$/.test(phone) ||
        phone.replace(/\D/g, '').length < 10 ||
        phone.replace(/\D/g, '').length > 15) {
      setFormError('Please enter a valid phone number.');
      return;
    }

    // Mark the event as registered in the current page session.
    setRegistered((previous) => ({
      ...previous,
      [selected.id]: true,
    }));

    setSuccessEvent(selected.title);
    setShowRegistration(false);
    setShowSuccess(true);
    setForm(INITIAL_FORM);
  }

  return (
    <div>
      {/* PAGE HEADER */}
      <h1 className="mb-1 text-xl font-semibold text-slate-900">
        Events
      </h1>

      <p className="mb-6 text-sm text-slate-500">
        Explore, learn and grow with exciting events.
      </p>

      {/* EVENTS SECTION */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">

        {/* EVENT LIST */}
        <Card className="p-0">
          <div className="px-4 pt-2">
            <Tabs
              tabs={TABS}
              value={tab}
              onChange={setTab}
            />
          </div>

          <div className="flex flex-col divide-y divide-slate-100 p-4">
            {filtered.map((event) => {
              const badge = STATUS_BADGE[event.status];

              return (
                <button
                  key={event.id}
                  type="button"
                  onClick={() => setSelectedId(event.id)}
                  className={`flex items-center gap-3 py-4 text-left first:pt-0 last:pb-0 ${
                    selected?.id === event.id
                      ? 'text-blue-700'
                      : ''
                  }`}
                >
                  <div className="flex h-12 w-12 shrink-0 flex-col items-center justify-center rounded-lg bg-blue-50 text-blue-700">
                    <span className="text-xs font-medium">
                      {event.monthLabel}
                    </span>

                    <span className="text-sm font-bold">
                      {event.dayLabel}
                    </span>
                  </div>

                  <div className="flex-1">
                    <p className="text-sm font-medium text-slate-900">
                      {event.title}
                    </p>

                    <p className="text-xs text-slate-500">
                      {event.timeLabel} · {event.location}
                    </p>
                  </div>

                  <Badge tone={badge.tone}>
                    {badge.label}
                  </Badge>
                </button>
              );
            })}

            {filtered.length === 0 && (
              <p className="py-8 text-center text-sm text-slate-500">
                No events available in this category.
              </p>
            )}
          </div>
        </Card>

        {/* FEATURED EVENT */}
        {selected && (
          <Card>
            <div className="relative mb-4 h-48 w-full overflow-hidden rounded-xl border border-slate-200">
              <img
                src="/images/forge-live/forge-classroom-wide.jpg"
                alt="FORGE Workshop Event"
                className="h-full w-full object-cover"
              />

              <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-transparent" />

              <div className="absolute bottom-3 left-3 text-white">
                <span className="text-xs font-semibold uppercase tracking-wider text-blue-300">
                  Live Campus Event
                </span>

                <p className="text-sm font-bold">
                  WinNovation FORGE Studio
                </p>
              </div>
            </div>

            <span className="mb-2 flex items-center gap-1 text-xs font-medium text-blue-600">
              <Users size={12} />
              Featured Event
            </span>

            <h2 className="text-lg font-semibold text-slate-900">
              {selected.title}
            </h2>

            <p className="mt-2 text-sm text-slate-600">
              {selected.description}
            </p>

            <div className="my-4 grid grid-cols-2 gap-3 border-y border-slate-100 py-4 sm:grid-cols-4">
              <div className="text-center">
                <CalendarDays size={16} className="mx-auto mb-1 text-slate-400" />
                <p className="text-xs font-semibold text-slate-900">
                  {selected.dayLabel} {selected.monthLabel}
                </p>
              </div>

              <div className="text-center">
                <Clock size={16} className="mx-auto mb-1 text-slate-400" />
                <p className="text-xs font-semibold text-slate-900">
                  {selected.timeLabel}
                </p>
              </div>

              <div className="text-center">
                <MapPin size={16} className="mx-auto mb-1 text-slate-400" />
                <p className="text-xs font-semibold text-slate-900">
                  {selected.location}
                </p>
              </div>

              <div className="text-center">
                <Users size={16} className="mx-auto mb-1 text-slate-400" />
                <p className="text-xs font-semibold text-slate-900">
                  {selected.participants}
                </p>
              </div>
            </div>

            <h3 className="mb-2 text-sm font-semibold text-slate-900">
              What to Expect
            </h3>

            <div className="mb-6 flex flex-col gap-2">
              {selected.whatToExpect.map((item) => (
                <span
                  key={item}
                  className="flex items-center gap-2 text-sm text-slate-600"
                >
                  <CheckCircle2 size={14} className="text-green-600" />
                  {item}
                </span>
              ))}
            </div>

            <div className="flex gap-3">
              <Button
                className="flex-1"
                disabled={
                  isRegistered ||
                  selected.status === 'completed'
                }
                onClick={openRegistration}
              >
                {isRegistered
                  ? 'Registered'
                  : selected.status === 'completed'
                    ? 'Registration Closed'
                    : 'Register Now'}
              </Button>

              <Button variant="secondary">
                <Share2 size={16} />
                Share
              </Button>
            </div>
          </Card>
        )}
      </div>

      {/* REGISTRATION FORM MODAL */}
      {showRegistration && selected && (
        <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-slate-950/50 p-4 backdrop-blur-sm">

          <div className="my-auto w-full max-w-lg overflow-hidden rounded-2xl bg-white shadow-2xl">

            {/* MODAL HEADER */}
            <div className="flex items-center justify-between border-b border-slate-100 px-6 py-5">
              <div>
                <h2 className="text-lg font-bold text-slate-900">
                  Event Registration
                </h2>

                <p className="mt-1 text-sm text-slate-500">
                  Complete your details to reserve your seat.
                </p>
              </div>

              <button
                type="button"
                onClick={closeRegistration}
                className="rounded-lg p-2 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
                aria-label="Close registration"
              >
                <X size={20} />
              </button>
            </div>

            {/* FORM BODY */}
            <form
              onSubmit={handleRegistration}
              className="space-y-4 p-6"
            >

              {/* EVENT NAME */}
              <div className="rounded-xl bg-blue-50 p-4">
                <p className="text-xs font-medium uppercase tracking-wide text-blue-600">
                  Selected Event
                </p>

                <p className="mt-1 font-semibold text-slate-900">
                  {selected.title}
                </p>

                <p className="mt-1 text-xs text-slate-500">
                  {selected.dayLabel} {selected.monthLabel} · {selected.timeLabel}
                </p>
              </div>

              {/* FULL NAME */}
              <div>
                <label className="mb-1.5 block text-sm font-medium text-slate-700">
                  Full Name *
                </label>

                <div className="relative">
                  <User
                    size={17}
                    className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
                  />

                  <input
                    type="text"
                    required
                    minLength={2}
                    maxLength={80}
                    value={form.fullName}
                    onChange={(e) =>
                      handleInputChange('fullName', e.target.value)
                    }
                    placeholder="Enter your full name"
                    className="w-full rounded-lg border border-slate-200 py-3 pl-10 pr-3 text-sm outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                  />
                </div>
              </div>

              {/* EMAIL */}
              <div>
                <label className="mb-1.5 block text-sm font-medium text-slate-700">
                  Email Address *
                </label>

                <div className="relative">
                  <Mail
                    size={17}
                    className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
                  />

                  <input
                    type="email"
                    required
                    value={form.email}
                    onChange={(e) =>
                      handleInputChange('email', e.target.value)
                    }
                    placeholder="Enter your email address"
                    className="w-full rounded-lg border border-slate-200 py-3 pl-10 pr-3 text-sm outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                  />
                </div>
              </div>

              {/* PHONE */}
              <div>
                <label className="mb-1.5 block text-sm font-medium text-slate-700">
                  Phone Number *
                </label>

                <div className="relative">
                  <Phone
                    size={17}
                    className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
                  />

                  <input
                    type="tel"
                    required
                    value={form.phone}
                    onChange={(e) =>
                      handleInputChange('phone', e.target.value)
                    }
                    placeholder="Enter your phone number"
                    className="w-full rounded-lg border border-slate-200 py-3 pl-10 pr-3 text-sm outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                  />
                </div>
              </div>

              {/* COLLEGE */}
              <div>
                <label className="mb-1.5 block text-sm font-medium text-slate-700">
                  College / Institution *
                </label>

                <div className="relative">
                  <Building2
                    size={17}
                    className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
                  />

                  <input
                    type="text"
                    required
                    value={form.college}
                    onChange={(e) =>
                      handleInputChange('college', e.target.value)
                    }
                    placeholder="Enter your college name"
                    className="w-full rounded-lg border border-slate-200 py-3 pl-10 pr-3 text-sm outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                  />
                </div>
              </div>

              {/* YEAR */}
              <div>
                <label className="mb-1.5 block text-sm font-medium text-slate-700">
                  Year of Study *
                </label>

                <div className="relative">
                  <GraduationCap
                    size={17}
                    className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
                  />

                  <select
                    required
                    value={form.year}
                    onChange={(e) =>
                      handleInputChange('year', e.target.value)
                    }
                    className="w-full appearance-none rounded-lg border border-slate-200 bg-white py-3 pl-10 pr-3 text-sm outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                  >
                    <option value="">Select your year</option>
                    <option value="1st Year">1st Year</option>
                    <option value="2nd Year">2nd Year</option>
                    <option value="3rd Year">3rd Year</option>
                    <option value="4th Year">4th Year</option>
                    <option value="Postgraduate">Postgraduate</option>
                    <option value="Other">Other</option>
                  </select>
                </div>
              </div>

              {/* VALIDATION ERROR */}
              {formError && (
                <div className="flex items-center gap-2 rounded-lg bg-red-50 p-3 text-sm text-red-600">
                  <AlertCircle size={17} />
                  {formError}
                </div>
              )}

              {/* SUBMIT */}
              <Button
                type="submit"
                className="w-full justify-center"
              >
                Submit Registration
              </Button>

              <p className="text-center text-xs text-slate-400">
                Please verify your details before submitting.
              </p>
            </form>
          </div>
        </div>
      )}

      {/* SUCCESS POPUP */}
      {showSuccess && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-sm">

          <div className="w-full max-w-md rounded-2xl bg-white p-8 text-center shadow-2xl">

            <div className="mx-auto mb-5 flex h-20 w-20 items-center justify-center rounded-full bg-green-100">
              <Check
                size={40}
                strokeWidth={3}
                className="text-green-600"
              />
            </div>

            <h2 className="text-2xl font-bold text-slate-900">
              Registration Successful!
            </h2>

            <p className="mt-3 text-sm leading-6 text-slate-500">
              Congratulations! You have successfully registered for:
            </p>

            <div className="my-5 rounded-xl bg-green-50 p-4">
              <p className="font-semibold text-green-800">
                {successEvent}
              </p>

              <div className="mt-2 flex items-center justify-center gap-2 text-sm text-green-700">
                <CheckCircle2 size={16} />
                Registration completed
              </div>
            </div>

            <p className="mb-6 text-xs text-slate-400">
              Thank you for registering. We look forward to seeing you!
            </p>

            <Button
              className="w-full justify-center"
              onClick={() => setShowSuccess(false)}
            >
              Done
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
