import { useEffect, useState } from 'react';

type Achiever = {
  id: string;
  name: string;
  company: string;
  pkg: string;
  initials: string;
  gradient: string;
};

// DUMMY data. Real achiever data Super Admin se aane ke baad yahin se aayega.
const ACHIEVERS: Achiever[] = [
  { id: 'a1', name: 'Student Name 1', company: 'Company A', pkg: '6.5 LPA', initials: 'SN', gradient: 'from-indigo-500 to-purple-600' },
  { id: 'a2', name: 'Student Name 2', company: 'Company B', pkg: '5.2 LPA', initials: 'SN', gradient: 'from-emerald-500 to-teal-600' },
  { id: 'a3', name: 'Student Name 3', company: 'Company C', pkg: '4.8 LPA', initials: 'SN', gradient: 'from-orange-500 to-rose-600' },
];

// Meeting decision: har slide 1 se 1.5 second par badle.
const SLIDE_MS = 1500;

export function AchieversSlider() {
  const [index, setIndex] = useState(0);

  useEffect(() => {
    if (ACHIEVERS.length < 2) return;
    const timer = window.setInterval(() => {
      setIndex((i) => (i + 1) % ACHIEVERS.length);
    }, SLIDE_MS);
    return () => window.clearInterval(timer);
  }, []);

  const item = ACHIEVERS[index];
  if (!item) return null;

  return (
    <section className="rounded-2xl bg-slate-900 p-5 text-white shadow-sm">
      <h3 className="mb-4 text-xs font-semibold uppercase tracking-wider text-slate-300">
        Our Achievers
      </h3>

      <div className="flex h-72 flex-col overflow-hidden rounded-xl bg-white text-slate-900">
        {/* Photo area: card ka lagbhag 60% */}
        <div
         className={"flex flex-[3] items-center justify-center bg-gradient-to-br " + item.gradient}  >
          <span className="text-5xl font-bold text-white/90">{item.initials}</span>
        </div>

        {/* Details: neeche naam, company aur package */}
        <div className="flex flex-[2] flex-col justify-center gap-1 px-4">
          <p className="text-base font-semibold">{item.name}</p>
          <p className="text-sm text-slate-600">{item.company}</p>
          <p className="text-sm font-bold text-indigo-600">{item.pkg}</p>
        </div>
      </div>

      <div className="mt-4 flex justify-center gap-1.5">
        {ACHIEVERS.map((a, i) => (
          <span
            key={a.id}
            className={`h-1.5 rounded-full transition-all ${
              i === index ? 'w-4 bg-white' : 'w-1.5 bg-slate-500'
            }`}
          />
        ))}
      </div>
    </section>
  );
}

export default AchieversSlider;