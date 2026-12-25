import { useEffect, useState } from 'react';

type Achiever = {
  id: string;
  name: string;
  company: string;
  package: string;
  photo: string;
  achievement?: string;
};

// Static data abhi ke liye. API baad mein Super Admin panel se aayega.
const ACHIEVERS: Achiever[] = [
  { id: '1', name: 'Student Name 1', company: 'Company A', package: '6.5 LPA', photo: '' },
  { id: '2', name: 'Student Name 2', company: 'Company B', package: '8 LPA', photo: '' },
  { id: '3', name: 'Student Name 3', company: '', package: '', photo: '', achievement: 'Competitive exam qualified' },
];

const SLIDE_MS = 1500; // 1–1.5 second ke beech

export function AchieversSlider() {
  const [index, setIndex] = useState(0);

  useEffect(() => {
    const id = setInterval(() => {
      setIndex((i) => (i + 1) % ACHIEVERS.length);
    }, SLIDE_MS);
    return () => clearInterval(id);
  }, []);

  const current = ACHIEVERS[index];
  if (!current) return null;
  return (
    <div className="rounded-2xl bg-slate-700 p-5 text-white shadow-lg">
      <p className="text-[11px] font-bold uppercase tracking-wider">Our Achievers</p>
      <div className="mt-3 flex items-center gap-4">
        <div className="h-16 w-16 shrink-0 rounded-full bg-white/20" />
        <div>
          <p className="text-lg font-semibold">{current.name}</p>
          <p className="text-sm opacity-80">{current.achievement ?? current.company}</p>
          {current.package && <p className="text-sm font-bold">{current.package}</p>}
        </div>
      </div>
    </div>
  );}