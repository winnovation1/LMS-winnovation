// Demo dataset for scripts/resetAndSeed.ts — every person, course, team and
// event the Dec 11 MVP demo needs, across all five steps of the LMS flow.
//
// Shapes follow what the app itself writes (see the services named in each
// section), so screens render seeded rows exactly like real ones. Dates are
// relative to the moment the seed runs (`day` offsets, India Standard Time),
// so the demo never shows stale "upcoming" items.
//
// Every YouTube id below was checked against YouTube's public oEmbed endpoint
// on 2026-12-11 and points at a real, on-topic tutorial.

export const DEMO_PASSWORD = 'test1234';
export const EMAIL_DOMAIN = 'forgeloom.dev';

export type RoleName =
  | 'student'
  | 'mentor'
  | 'trainer'
  | 'speaker'
  | 'hr'
  | 'sponsor'
  | 'college_admin'
  | 'community_leader'
  | 'media_partner'
  | 'member'
  | 'forge_admin'
  | 'course_admin';

export type CollegeKey = 'fit' | 'rce';

// ─── Colleges ──────────────────────────────────────────────────────────────

export const COLLEGES: Record<
  CollegeKey,
  { name: string; location: string; partnerTier: 'bronze' | 'silver' | 'gold'; createdDay: number }
> = {
  fit: {
    name: 'Forge Institute of Technology',
    location: 'Greater Noida, Uttar Pradesh',
    partnerTier: 'gold',
    createdDay: -95,
  },
  rce: {
    name: 'Riverside College of Engineering',
    location: 'Pune, Maharashtra',
    partnerTier: 'silver',
    createdDay: -90,
  },
};

export const COHORTS: Array<{
  college: CollegeKey;
  name: string;
  start: string;
  end: string;
  phase: 'activation' | 'bootcamp' | 'citadel';
}> = [
  { college: 'fit', name: 'Citadel Winter Cohort 2026', start: '2026-09-15', end: '2027-01-31', phase: 'citadel' },
  { college: 'rce', name: 'Riverside Citadel Cohort 2026', start: '2026-08-24', end: '2027-01-15', phase: 'citadel' },
];

// ─── People ────────────────────────────────────────────────────────────────
// Email is firstname.lastname@forgeloom.dev: the client shows the part before
// "@" as the signed-in user's name, so this reads as a real person everywhere.

export interface PersonSpec {
  key: string;
  first: string;
  last: string;
  /** Shown name; defaults to "first last". */
  displayName?: string;
  role: RoleName;
  college?: CollegeKey;
  /** Account creation, in days relative to the seed run. */
  createdDay: number;
}

export interface StudentExtra {
  skills: string[];
  domain: string;
  /** StudentProfile.course: the program/course the student is mainly on. */
  course: string;
}

export const PEOPLE: PersonSpec[] = [
  // Platform staff & partners (no college)
  { key: 'anil', first: 'Anil', last: 'Saxena', role: 'forge_admin', createdDay: -100 },
  { key: 'neha', first: 'Neha', last: 'Sharma', role: 'course_admin', createdDay: -98 },
  { key: 'divya', first: 'Divya', last: 'Bhatia', role: 'hr', createdDay: -80 },
  { key: 'karan', first: 'Karan', last: 'Oberoi', role: 'speaker', createdDay: -60 },
  { key: 'rohit', first: 'Rohit', last: 'Agarwal', role: 'sponsor', createdDay: -55 },
  { key: 'aman', first: 'Aman', last: 'Chauhan', role: 'community_leader', createdDay: -70 },
  { key: 'shreya', first: 'Shreya', last: 'Menon', role: 'media_partner', createdDay: -40 },
  { key: 'manish', first: 'Manish', last: 'Tiwari', role: 'member', createdDay: -35 },
  { key: 'tanvi', first: 'Tanvi', last: 'Arora', role: 'member', createdDay: -28 },

  // Forge Institute of Technology
  { key: 'sanjay', first: 'Sanjay', last: 'Gupta', role: 'college_admin', college: 'fit', createdDay: -95 },
  { key: 'meera', first: 'Meera', last: 'Iyer', role: 'mentor', college: 'fit', createdDay: -92 },
  { key: 'rahul', first: 'Rahul', last: 'Deshmukh', role: 'trainer', college: 'fit', createdDay: -92 },
  { key: 'kavya', first: 'Kavya', last: 'Reddy', role: 'trainer', college: 'fit', createdDay: -85 },
  { key: 'arjun', first: 'Arjun', last: 'Malhotra', role: 'student', college: 'fit', createdDay: -60 },
  { key: 'ishita', first: 'Ishita', last: 'Sharma', role: 'student', college: 'fit', createdDay: -60 },
  { key: 'aarav', first: 'Aarav', last: 'Mehta', role: 'student', college: 'fit', createdDay: -58 },
  { key: 'priya', first: 'Priya', last: 'Nair', role: 'student', college: 'fit', createdDay: -58 },
  { key: 'rohan', first: 'Rohan', last: 'Verma', role: 'student', college: 'fit', createdDay: -55 },
  { key: 'ananya', first: 'Ananya', last: 'Kapoor', role: 'student', college: 'fit', createdDay: -55 },
  { key: 'kabir', first: 'Kabir', last: 'Singh', role: 'student', college: 'fit', createdDay: -50 },
  { key: 'sneha', first: 'Sneha', last: 'Patel', role: 'student', college: 'fit', createdDay: -50 },
  { key: 'nikhil', first: 'Nikhil', last: 'Yadav', role: 'student', college: 'fit', createdDay: -6 },

  // Riverside College of Engineering
  { key: 'lakshmi', first: 'Lakshmi', last: 'Pillai', role: 'college_admin', college: 'rce', createdDay: -90 },
  { key: 'vikram', first: 'Vikram', last: 'Rao', role: 'mentor', college: 'rce', createdDay: -88 },
  { key: 'pooja', first: 'Pooja', last: 'Bansal', role: 'trainer', college: 'rce', createdDay: -88 },
  { key: 'aditya', first: 'Aditya', last: 'Kulkarni', role: 'student', college: 'rce', createdDay: -62 },
  { key: 'riya', first: 'Riya', last: 'Joshi', role: 'student', college: 'rce', createdDay: -62 },
  { key: 'siddharth', first: 'Siddharth', last: 'Jain', role: 'student', college: 'rce', createdDay: -60 },
];

export const STUDENTS: Record<string, StudentExtra> = {
  arjun: { skills: ['TypeScript', 'React', 'Node.js', 'PostgreSQL', 'AWS'], domain: 'FinTech & AI', course: 'Full Stack Web Development' },
  ishita: { skills: ['Python', 'Distributed Systems', 'Go', 'Docker'], domain: 'Distributed Systems & AI', course: 'AWS Cloud Fundamentals' },
  aarav: { skills: ['TypeScript', 'React', 'PostgreSQL', 'Docker', 'GraphQL'], domain: 'Cloud & SaaS', course: 'Full Stack Web Development' },
  priya: { skills: ['Python', 'FastAPI', 'PyTorch', 'Distributed Systems'], domain: 'Distributed Systems & AI', course: 'Full Stack Web Development' },
  rohan: { skills: ['React', 'Tailwind CSS', 'Node.js', 'Figma'], domain: 'Product & UI Engineering', course: 'Unity Game Development' },
  ananya: { skills: ['JavaScript', 'HTML/CSS', 'REST APIs', 'SQL'], domain: 'FinTech & AI', course: 'Full Stack Web Development' },
  kabir: { skills: ['Java', 'Spring Boot', 'MySQL', 'Python'], domain: 'FinTech & AI', course: 'Machine Learning Foundations' },
  sneha: { skills: ['Python', 'Pandas', 'Machine Learning', 'Prompt Engineering'], domain: 'Distributed Systems & AI', course: 'Full Stack Web Development with Generative AI' },
  nikhil: { skills: ['C++', 'Data Structures', 'Linux'], domain: 'Cloud & SaaS', course: 'AWS Cloud Fundamentals' },
  aditya: { skills: ['Python', 'IoT', 'MQTT', 'Grafana'], domain: 'Smart Infrastructure', course: 'Python for Beginners' },
  riya: { skills: ['Python', 'Data Visualization', 'Power BI'], domain: 'Smart Infrastructure', course: 'Python for Beginners' },
  siddharth: { skills: ['Embedded C', 'Python', 'Node.js'], domain: 'Smart Infrastructure', course: 'Python for Beginners' },
};

export const MENTOR_PROFILES: Record<string, { expertise: string[]; bio: string }> = {
  meera: {
    expertise: ['System Design', 'FinTech', 'Distributed Systems', 'Product Strategy'],
    bio: 'Principal engineer with 14 years in payments and trading platforms. Mentors Citadel teams on architecture, scoping and investor-ready demos.',
  },
  vikram: {
    expertise: ['IoT', 'Embedded Systems', 'Cloud Architecture'],
    bio: 'Smart-infrastructure architect who has shipped energy-monitoring systems for three state utilities. Guides Riverside teams from prototype to pilot.',
  },
};

export const TRAINER_EXPERTISE: Record<string, string[]> = {
  rahul: ['Full Stack Development', 'React', 'Node.js', 'AWS'],
  kavya: ['Machine Learning', 'Python', 'Data Analytics', 'Generative AI'],
  pooja: ['Python', 'Data Structures', 'Problem Solving'],
};

export const PARTNER_PROFILES = {
  neha: { department: 'Academic Programs' },
  divya: {
    companyName: 'Winnovation',
    industry: 'Technology & Talent Solutions',
    companyDetails:
      'Winnovation is a Greater Noida–based technology and training company. Its talent team hires FORGE graduates into full-stack, cloud and data roles.',
  },
  karan: {
    topics: ['Generative AI in production', 'Cloud-native architecture', 'Engineering careers'],
    bio: 'Staff engineer and conference speaker. Has built LLM-powered products used by over two million people.',
  },
  rohit: { orgName: 'Aravali Capital Partners', sponsorshipTier: 'Gold' },
  aman: { orgName: 'Greater Noida Developers Circle' },
  shreya: { outlet: 'TechPulse India', accessLevel: 'press' },
  manish: { interests: ['Cloud computing', 'Open source', 'Hackathons'] },
  tanvi: { interests: ['UI/UX design', 'Startups', 'Product management'] },
} as const;

// ─── Courses (Course Admin: Neha Sharma) ───────────────────────────────────
// Lesson counts on the two short-video courses (Generative AI, Unity) are kept
// as the team set them up: completing a lesson requires really playing 90% of
// it (videoProgress.policy), so short single-lesson courses are what make a
// live "enroll → finish → certificate" walkthrough possible on stage.

export type CourseKey = 'fullstack' | 'aws' | 'python' | 'genai' | 'unity' | 'ml' | 'data';

export interface LessonSpec {
  title: string;
  description: string;
  youtubeVideoId: string | null;
  /** Approximate video length in seconds, used only for seeded progress rows. */
  seconds: number;
}

export interface CourseSpec {
  key: CourseKey;
  title: string;
  description: string;
  deliveryMode: 'online' | 'offline';
  durationHours: number;
  durationDays: number;
  status: 'draft' | 'published';
  trainer: string | null;
  createdDay: number;
  lessons: LessonSpec[];
}

export const COURSES: CourseSpec[] = [
  {
    key: 'fullstack',
    title: 'Full Stack Web Development',
    description:
      'An in-person, three-day bootcamp covering the modern web stack end to end: semantic HTML, responsive CSS and JavaScript, React components and state, and REST APIs with Node.js and Express.',
    deliveryMode: 'offline',
    durationHours: 20,
    durationDays: 3,
    status: 'published',
    trainer: 'rahul',
    createdDay: -26,
    lessons: [
      { title: 'HTML, CSS & JavaScript Fundamentals', description: 'Page structure, responsive layouts with Flexbox and Grid, and core JavaScript.', youtubeVideoId: 'mU6anWqZJcc', seconds: 4 * 3600 },
      { title: 'React Basics: Components, Props & State', description: 'Building interactive UIs with function components and hooks.', youtubeVideoId: 'SqcY0GlETPk', seconds: 2 * 3600 },
      { title: 'Backend APIs with Node.js & Express', description: 'Routing, middleware and connecting a React front end to a REST API.', youtubeVideoId: 'TlB_eWDSMt4', seconds: 3600 },
    ],
  },
  {
    key: 'aws',
    title: 'AWS Cloud Fundamentals',
    description:
      'Launch and manage real cloud infrastructure on AWS: EC2 instances, S3 storage, IAM and core networking, ending with preparation for the AWS Certified Cloud Practitioner exam.',
    deliveryMode: 'online',
    durationHours: 60,
    durationDays: 30,
    status: 'published',
    trainer: 'rahul',
    createdDay: -45,
    lessons: [
      { title: 'Introduction to AWS EC2', description: 'Launching, connecting to and securing your first EC2 instance.', youtubeVideoId: '2Qlw6_pq00A', seconds: 665 },
      { title: 'Core AWS Services: Compute, Storage & Networking', description: 'EC2, S3, VPC and IAM, and how they fit together.', youtubeVideoId: 'SOTamWNgDKc', seconds: 12 * 3600 },
      { title: 'Cloud Practitioner Exam Preparation', description: 'Billing, the shared responsibility model and exam-style practice.', youtubeVideoId: '3hLmDS179YE', seconds: 4 * 3600 },
    ],
  },
  {
    key: 'python',
    title: 'Python for Beginners',
    description:
      'Learn Python 3 from the ground up: variables, control flow, lists and functions. Practise debugging your own code and finish by writing programs that fetch and parse JSON data from web APIs.',
    deliveryMode: 'online',
    durationHours: 30,
    durationDays: 15,
    status: 'published',
    trainer: 'pooja',
    createdDay: -40,
    lessons: [
      { title: 'Introduction to Programming & Python', description: 'Course overview, programming fundamentals and environment setup.', youtubeVideoId: '7wnove7K-ZQ', seconds: 710 },
      { title: 'Python Core Syntax in One Hour', description: 'Expressions, strings, conditionals, loops and functions.', youtubeVideoId: 'kqtD5dpn9C8', seconds: 3600 },
      { title: 'Variables & Data Types', description: 'How Python stores values, and when to use each built-in type.', youtubeVideoId: 'Z1Yd7upQsXY', seconds: 420 },
      { title: 'Working with JSON & Web APIs', description: 'Reading, writing and transforming JSON with the json module.', youtubeVideoId: '9N6a-VLBa2I', seconds: 1200 },
    ],
  },
  {
    key: 'genai',
    title: 'Full Stack Web Development with Generative AI',
    description:
      'A fast-track module on building AI-powered web features: how large language models work, prompting, and where generative AI fits in a full-stack product.',
    deliveryMode: 'online',
    durationHours: 4,
    durationDays: 1,
    status: 'published',
    trainer: 'kavya',
    createdDay: -12,
    lessons: [
      { title: 'How Large Language Models Work', description: 'Tokens, training and inference, explained for developers.', youtubeVideoId: '5sLYAQS9sWQ', seconds: 334 },
    ],
  },
  {
    key: 'unity',
    title: 'Unity Game Development',
    description:
      'Get started with the Unity engine: the editor, scenes and GameObjects, and building your first playable prototype.',
    deliveryMode: 'online',
    durationHours: 30,
    durationDays: 4,
    status: 'published',
    trainer: null,
    createdDay: -10,
    lessons: [
      { title: 'Getting Started with Unity', description: 'Installing Unity, the editor layout and your first scene.', youtubeVideoId: 'j48LtUkZRjU', seconds: 201 },
    ],
  },
  {
    key: 'ml',
    title: 'Machine Learning Foundations',
    description:
      'An in-person, four-day course on practical machine learning with Python: core concepts, data preparation, regression and classification, and an introduction to neural networks.',
    deliveryMode: 'offline',
    durationHours: 16,
    durationDays: 4,
    status: 'published',
    trainer: 'kavya',
    createdDay: -14,
    lessons: [
      { title: 'What is Machine Learning?', description: 'Supervised vs unsupervised learning and the ML workflow.', youtubeVideoId: 'ukzFI9rgwfU', seconds: 600 },
      { title: 'Python for Machine Learning', description: 'NumPy, pandas and scikit-learn essentials.', youtubeVideoId: '7eh4d6sabA0', seconds: 3600 },
      { title: 'Regression & Classification Models', description: 'Training, evaluating and comparing models.', youtubeVideoId: 'i_LwzRVP7bg', seconds: 4 * 3600 },
      { title: 'Neural Networks & Backpropagation', description: 'How networks learn, intuitively.', youtubeVideoId: 'Ilg3gGewQ5U', seconds: 840 },
    ],
  },
  {
    key: 'data',
    title: 'Data Analytics with Python & SQL',
    description:
      'Turn raw data into decisions: Excel fundamentals, SQL queries, and analysis and visualisation with pandas and Seaborn.',
    deliveryMode: 'online',
    durationHours: 40,
    durationDays: 15,
    status: 'draft',
    trainer: 'rahul',
    createdDay: -4,
    lessons: [
      { title: 'Introduction to Data Analytics', description: 'The analyst workflow and the tools used on the job.', youtubeVideoId: '5zEt1_Nkiio', seconds: 1800 },
      { title: 'Excel Basics', description: 'Formulas, sorting, filtering and pivot tables.', youtubeVideoId: 'FMSJXtwt6hE', seconds: 1800 },
      { title: 'SQL for Data Analysis', description: 'SELECT, JOIN, GROUP BY and window functions.', youtubeVideoId: 'HXV3zeQKqGY', seconds: 4 * 3600 },
      { title: 'Data Analysis with Pandas & Seaborn', description: 'Cleaning, aggregating and charting datasets.', youtubeVideoId: 'r-uOLxNrNk8', seconds: 10 * 3600 },
    ],
  },
];

/** Offline course calendars: one session per syllabus day. */
export const SESSIONS: Record<'fullstack' | 'ml', Array<{ day: number; hour: number; status: 'completed' | 'scheduled' }>> = {
  fullstack: [
    { day: -17, hour: 10, status: 'completed' },
    { day: -15, hour: 10, status: 'completed' },
    { day: -13, hour: 10, status: 'completed' },
  ],
  ml: [
    { day: -6, hour: 14, status: 'completed' },
    { day: -3, hour: 14, status: 'completed' },
    // Today: left "scheduled" so a trainer can mark attendance live.
    { day: 0, hour: 16, status: 'scheduled' },
    { day: 3, hour: 14, status: 'scheduled' },
  ],
};

/**
 * Who sat in which held offline session (true = present). Students not in a
 * session's list weren't marked. Completion follows the real 80% rule with no
 * sessions still scheduled (courseCompletion.offlineAttendance).
 */
export const OFFLINE_ATTENDANCE: Record<'fullstack' | 'ml', Record<string, boolean[]>> = {
  fullstack: {
    arjun: [true, true, true],
    priya: [true, true, true],
    ananya: [true, true, true],
    aarav: [true, true, true],
    rohan: [true, false, false],
    kabir: [false, true, true],
  },
  ml: {
    kabir: [true, true],
    ishita: [false, true],
    aarav: [true, true],
    priya: [true, true],
  },
};

/**
 * Online progress per student per course: for each syllabus lesson, the
 * percentage watched (100 = completed). Partial rows only sit on lessons whose
 * real length is known (seconds above), so resuming playback keeps working.
 */
export const ONLINE_PROGRESS: Array<{
  student: string;
  course: Exclude<CourseKey, 'fullstack' | 'ml'>;
  enrolledDay: number;
  lessons: number[];
  certificate: boolean;
}> = [
  { student: 'arjun', course: 'aws', enrolledDay: -40, lessons: [100, 100, 100], certificate: true },
  { student: 'ishita', course: 'aws', enrolledDay: -38, lessons: [100, 100, 100], certificate: true },
  { student: 'priya', course: 'aws', enrolledDay: -12, lessons: [60], certificate: false },
  { student: 'ananya', course: 'aws', enrolledDay: -11, lessons: [32], certificate: false },
  { student: 'rohan', course: 'aws', enrolledDay: -12, lessons: [100], certificate: false },
  { student: 'arjun', course: 'python', enrolledDay: -36, lessons: [100, 100, 100, 100], certificate: true },
  { student: 'aditya', course: 'python', enrolledDay: -35, lessons: [100, 100, 100, 100], certificate: true },
  // Finished but not yet certified: the trainer/course admin can issue live.
  { student: 'siddharth', course: 'python', enrolledDay: -30, lessons: [100, 100, 100, 100], certificate: false },
  { student: 'riya', course: 'python', enrolledDay: -20, lessons: [45], certificate: false },
  { student: 'sneha', course: 'python', enrolledDay: -18, lessons: [100], certificate: false },
  { student: 'aarav', course: 'genai', enrolledDay: -9, lessons: [100], certificate: true },
  { student: 'sneha', course: 'genai', enrolledDay: -5, lessons: [100], certificate: false },
  { student: 'ishita', course: 'genai', enrolledDay: -2, lessons: [], certificate: false },
  { student: 'rohan', course: 'unity', enrolledDay: -8, lessons: [100], certificate: true },
  // Enrolled, not started: ready for a live "watch → complete" walkthrough.
  { student: 'arjun', course: 'unity', enrolledDay: -1, lessons: [], certificate: false },
];

export const OFFLINE_ENROLLMENTS: Array<{ student: string; course: 'fullstack' | 'ml'; enrolledDay: number; certificate: boolean }> = [
  { student: 'arjun', course: 'fullstack', enrolledDay: -22, certificate: true },
  { student: 'priya', course: 'fullstack', enrolledDay: -21, certificate: true },
  { student: 'ananya', course: 'fullstack', enrolledDay: -21, certificate: true },
  { student: 'aarav', course: 'fullstack', enrolledDay: -20, certificate: true },
  { student: 'rohan', course: 'fullstack', enrolledDay: -19, certificate: false },
  { student: 'kabir', course: 'fullstack', enrolledDay: -18, certificate: false },
  { student: 'kabir', course: 'ml', enrolledDay: -8, certificate: false },
  { student: 'ishita', course: 'ml', enrolledDay: -8, certificate: false },
  { student: 'aarav', course: 'ml', enrolledDay: -7, certificate: false },
  { student: 'priya', course: 'ml', enrolledDay: -7, certificate: false },
];

/** Trainer-initiated enrollment requests (trainerEnrollmentRequest.service). */
export const TRAINER_REQUESTS: Array<{
  trainer: string;
  student: string;
  course: CourseKey;
  status: 'pending' | 'approved' | 'rejected';
  requestedDay: number;
  decidedDay?: number;
}> = [
  { trainer: 'rahul', student: 'kabir', course: 'fullstack', status: 'approved', requestedDay: -19, decidedDay: -18 },
  { trainer: 'rahul', student: 'rohan', course: 'aws', status: 'approved', requestedDay: -13, decidedDay: -12 },
  { trainer: 'rahul', student: 'nikhil', course: 'fullstack', status: 'rejected', requestedDay: -5, decidedDay: -4 },
  { trainer: 'rahul', student: 'nikhil', course: 'aws', status: 'pending', requestedDay: -1 },
  { trainer: 'kavya', student: 'kabir', course: 'ml', status: 'approved', requestedDay: -9, decidedDay: -8 },
  { trainer: 'kavya', student: 'ishita', course: 'ml', status: 'approved', requestedDay: -9, decidedDay: -8 },
  { trainer: 'kavya', student: 'sneha', course: 'ml', status: 'pending', requestedDay: 0 },
  { trainer: 'pooja', student: 'riya', course: 'python', status: 'approved', requestedDay: -21, decidedDay: -20 },
];

export const ASSESSMENTS: Array<{ course: CourseKey; title: string; type: 'quiz' | 'exam' | 'assignment'; day: number }> = [
  { course: 'fullstack', title: 'HTML & CSS Fundamentals Quiz', type: 'quiz', day: -16 },
  { course: 'fullstack', title: 'React Components Assignment', type: 'assignment', day: -14 },
  { course: 'fullstack', title: 'Full Stack Final Assessment', type: 'exam', day: -12 },
  { course: 'aws', title: 'EC2 & S3 Hands-on Quiz', type: 'quiz', day: -20 },
  { course: 'aws', title: 'Cloud Practitioner Mock Exam', type: 'exam', day: 6 },
  { course: 'python', title: 'Python Basics Quiz', type: 'quiz', day: -15 },
  { course: 'python', title: 'API Data Fetcher Assignment', type: 'assignment', day: 4 },
  { course: 'ml', title: 'Linear Regression Assignment', type: 'assignment', day: 2 },
  { course: 'data', title: 'Excel Fundamentals Quiz', type: 'quiz', day: 12 },
];

// ─── Citadel (Mentor portal, sprints, Builder Score) ───────────────────────

export interface ProblemStatementSpec {
  key: string;
  title: string;
  description: string;
  overview: string;
  source: 'industry' | 'government' | 'internal';
  domain: string;
  tags: string[];
  teamSize: number;
  durationWeeks: number;
  difficulty: 'easy' | 'medium' | 'hard';
  featured: boolean;
  postedBy: string;
  createdDay: number;
  deliverables: string[];
}

export const PROBLEM_STATEMENTS: ProblemStatementSpec[] = [
  {
    key: 'fintech',
    title: 'AI-Driven FinTech Portfolio Platform',
    description: 'Portfolio analytics, algorithmic trading indicators and real-time risk monitoring for retail investors.',
    overview: 'Build an institutional-grade web app with React, Node.js and PostgreSQL that ingests market data, computes risk metrics and explains them in plain language.',
    source: 'industry',
    domain: 'FinTech & AI',
    tags: ['TypeScript', 'React', 'Node.js', 'PostgreSQL', 'AI/ML'],
    teamSize: 4,
    durationWeeks: 6,
    difficulty: 'hard',
    featured: true,
    postedBy: 'meera',
    createdDay: -30,
    deliverables: ['Data model & auth API', 'Portfolio dashboard', 'Risk metric engine', 'Live demo deployment'],
  },
  {
    key: 'agents',
    title: 'Autonomous Multi-Agent Coordination Protocol',
    description: 'Decentralised agent communication, task auctions and Byzantine fault-tolerant consensus.',
    overview: 'Design and benchmark a coordination layer that lets autonomous agents bid for tasks and agree on results even when some nodes misbehave.',
    source: 'industry',
    domain: 'Distributed Systems & AI',
    tags: ['TypeScript', 'Node.js', 'Distributed Systems', 'AI Agents'],
    teamSize: 4,
    durationWeeks: 6,
    difficulty: 'hard',
    featured: true,
    postedBy: 'meera',
    createdDay: -50,
    deliverables: ['Message-passing spec', 'Consensus & retry worker', 'Fault-injection harness', 'Latency benchmark report'],
  },
  {
    key: 'saas',
    title: 'Multi-Tenant SaaS Analytics Platform',
    description: 'A self-serve analytics product with tenant isolation, role-based access and usage billing.',
    overview: 'Ship a multi-tenant dashboard product: per-tenant schemas, RBAC, streaming telemetry and a Docker-based staging environment.',
    source: 'internal',
    domain: 'Cloud & SaaS',
    tags: ['React', 'PostgreSQL', 'Docker', 'GraphQL'],
    teamSize: 3,
    durationWeeks: 6,
    difficulty: 'medium',
    featured: false,
    postedBy: 'meera',
    createdDay: -38,
    deliverables: ['Tenant-aware schema', 'RBAC guards', 'Telemetry stream', 'Staging environment'],
  },
  {
    key: 'energy',
    title: 'Smart Campus Energy Monitoring System',
    description: 'Real-time electricity monitoring across campus buildings with anomaly alerts.',
    overview: 'Instrument campus buildings with IoT meters, stream readings to the cloud and flag waste with simple anomaly detection.',
    source: 'government',
    domain: 'Smart Infrastructure',
    tags: ['Python', 'IoT', 'MQTT', 'Grafana'],
    teamSize: 3,
    durationWeeks: 6,
    difficulty: 'medium',
    featured: true,
    postedBy: 'vikram',
    createdDay: -58,
    deliverables: ['Sensor ingestion pipeline', 'Live energy dashboard', 'Anomaly alerts', 'Pilot report'],
  },
  {
    key: 'frontend',
    title: 'Frontend Engineering Internship Challenge',
    description: 'Rebuild a slow, inaccessible product page into a fast, accessible, responsive React experience.',
    overview: 'Winnovation hiring challenge: hit a Lighthouse score of 90+ on performance and accessibility while keeping feature parity.',
    source: 'industry',
    domain: 'Product & UI Engineering',
    tags: ['React', 'Accessibility', 'Performance', 'Tailwind CSS'],
    teamSize: 2,
    durationWeeks: 3,
    difficulty: 'medium',
    featured: false,
    postedBy: 'divya',
    createdDay: -15,
    deliverables: ['Accessibility audit', 'Responsive rebuild', 'Performance report'],
  },
  {
    key: 'grievance',
    title: 'Accessible Public Grievance Portal',
    description: 'A multilingual, screen-reader-friendly portal for citizens to file and track civic complaints.',
    overview: 'Build a grievance workflow with Hindi and English support, SMS status updates and a dashboard for municipal officers.',
    source: 'government',
    domain: 'GovTech',
    tags: ['React', 'Node.js', 'i18n', 'Accessibility'],
    teamSize: 4,
    durationWeeks: 8,
    difficulty: 'easy',
    featured: false,
    postedBy: 'anil',
    createdDay: -20,
    deliverables: ['Citizen filing flow', 'Officer dashboard', 'SMS notifications'],
  },
];

export interface SprintSpec {
  cycle: 1 | 2 | 3;
  status: 'not_started' | 'in_progress' | 'submitted' | 'reviewed' | 'complete';
  startDay: number;
  tasks: Array<{ title: string; status: 'pending' | 'in_progress' | 'completed'; dueDay: number }>;
  submission?: { artifactUrls: string[]; demoDay: number };
  feedback?: { comment: string; rating: number; day: number };
}

export interface TeamSpec {
  name: string;
  college: CollegeKey;
  mentor: string;
  trainer: string;
  problem: string;
  members: string[];
  createdDay: number;
  sprints: SprintSpec[];
  /** Investor access granted (all 3 cycles complete). */
  grantDay?: number;
}

export const TEAMS: TeamSpec[] = [
  {
    // Demo: mentor reviews Sprint 1 live (submitted → reviewed → complete).
    name: 'Team Alpha',
    college: 'fit',
    mentor: 'meera',
    trainer: 'rahul',
    problem: 'fintech',
    members: ['arjun', 'ananya', 'kabir'],
    createdDay: -20,
    sprints: [
      {
        cycle: 1,
        status: 'submitted',
        startDay: -14,
        tasks: [
          { title: 'Design FinTech data schema & auth API', status: 'completed', dueDay: -10 },
          { title: 'Build interactive portfolio dashboard charts', status: 'completed', dueDay: -6 },
          { title: 'Implement risk metric calculation engine', status: 'completed', dueDay: -2 },
          { title: 'Finalize live demo deployment & documentation', status: 'in_progress', dueDay: 1 },
        ],
        submission: { artifactUrls: ['https://github.com/forgeloom/alpha-fintech-portfolio'], demoDay: -1 },
      },
      {
        cycle: 2,
        status: 'not_started',
        startDay: 0,
        tasks: [
          { title: 'Add live market data ingestion', status: 'pending', dueDay: 5 },
          { title: 'Explain risk scores with an LLM summary', status: 'pending', dueDay: 10 },
        ],
      },
      { cycle: 3, status: 'not_started', startDay: 14, tasks: [] },
    ],
  },
  {
    // Demo: Sprint 3 is submitted — completing it fires the investor unlock live.
    name: 'Team Beta',
    college: 'fit',
    mentor: 'meera',
    trainer: 'rahul',
    problem: 'agents',
    members: ['ishita', 'priya', 'sneha'],
    createdDay: -44,
    sprints: [
      {
        cycle: 1,
        status: 'complete',
        startDay: -42,
        tasks: [
          { title: 'Define multi-agent message-passing spec', status: 'completed', dueDay: -38 },
          { title: 'Implement consensus quorum & retry worker', status: 'completed', dueDay: -33 },
          { title: 'Record Sprint 1 protocol walkthrough video', status: 'completed', dueDay: -29 },
        ],
        submission: { artifactUrls: ['https://github.com/forgeloom/beta-multi-agent-protocol'], demoDay: -29 },
        feedback: { comment: 'Clean consensus state machine and solid test coverage. Cleared for Cycle 2.', rating: 5, day: -28 },
      },
      {
        cycle: 2,
        status: 'complete',
        startDay: -28,
        tasks: [
          { title: 'Add peer fault-injection simulation harness', status: 'completed', dueDay: -22 },
          { title: 'Benchmark tail latency across 8 agent nodes', status: 'completed', dueDay: -16 },
        ],
        submission: { artifactUrls: ['https://github.com/forgeloom/beta-multi-agent-protocol/releases/tag/v0.2'], demoDay: -15 },
        feedback: { comment: 'Fault injection is convincing. Tighten the p99 latency write-up before the final cycle.', rating: 4, day: -14 },
      },
      {
        cycle: 3,
        status: 'submitted',
        startDay: -14,
        tasks: [
          { title: 'Task auction marketplace with bidding strategies', status: 'completed', dueDay: -8 },
          { title: 'Byzantine node detection & quarantine', status: 'completed', dueDay: -4 },
          { title: 'Investor pitch deck & live demo script', status: 'completed', dueDay: -1 },
        ],
        submission: {
          artifactUrls: [
            'https://github.com/forgeloom/beta-multi-agent-protocol/releases/tag/v1.0',
            'https://github.com/forgeloom/beta-multi-agent-protocol/blob/main/docs/pitch.md',
          ],
          demoDay: -1,
        },
      },
    ],
  },
  {
    name: 'Team Gamma',
    college: 'fit',
    mentor: 'meera',
    trainer: 'rahul',
    problem: 'saas',
    members: ['aarav', 'rohan'],
    createdDay: -32,
    sprints: [
      {
        cycle: 1,
        status: 'complete',
        startDay: -30,
        tasks: [
          { title: 'Bootstrap SaaS workspace & PostgreSQL migrations', status: 'completed', dueDay: -25 },
          { title: 'Implement RBAC guards & billing webhooks', status: 'completed', dueDay: -18 },
        ],
        submission: { artifactUrls: ['https://github.com/forgeloom/gamma-saas-foundations'], demoDay: -17 },
        feedback: { comment: 'Strong multi-tenant schema design and test suite. Cleared to begin Cycle 2.', rating: 5, day: -16 },
      },
      {
        cycle: 2,
        status: 'submitted',
        startDay: -16,
        tasks: [
          { title: 'Launch live telemetry analytics stream', status: 'completed', dueDay: -8 },
          { title: 'Complete end-to-end Docker staging setup', status: 'completed', dueDay: -4 },
          { title: 'Tenant usage billing report', status: 'in_progress', dueDay: 1 },
        ],
        submission: { artifactUrls: ['https://github.com/forgeloom/gamma-cloud-saas-mvp'], demoDay: -2 },
      },
      { cycle: 3, status: 'not_started', startDay: -2, tasks: [] },
    ],
  },
  {
    name: 'Team Delta',
    college: 'rce',
    mentor: 'vikram',
    trainer: 'pooja',
    problem: 'energy',
    members: ['aditya', 'riya', 'siddharth'],
    createdDay: -52,
    grantDay: -7,
    sprints: [
      {
        cycle: 1,
        status: 'complete',
        startDay: -50,
        tasks: [
          { title: 'Deploy MQTT sensor ingestion pipeline', status: 'completed', dueDay: -44 },
          { title: 'Store readings in a time-series schema', status: 'completed', dueDay: -38 },
        ],
        submission: { artifactUrls: ['https://github.com/forgeloom/delta-campus-energy'], demoDay: -37 },
        feedback: { comment: 'Reliable ingestion with good back-pressure handling.', rating: 5, day: -36 },
      },
      {
        cycle: 2,
        status: 'complete',
        startDay: -36,
        tasks: [
          { title: 'Build live Grafana energy dashboard', status: 'completed', dueDay: -28 },
          { title: 'Add building-level anomaly alerts', status: 'completed', dueDay: -23 },
        ],
        submission: { artifactUrls: ['https://github.com/forgeloom/delta-campus-energy/releases/tag/v0.2'], demoDay: -23 },
        feedback: { comment: 'Alerts are useful but noisy at night; tune thresholds per building.', rating: 4, day: -22 },
      },
      {
        cycle: 3,
        status: 'complete',
        startDay: -22,
        tasks: [
          { title: 'Pilot in two hostels with facilities team', status: 'completed', dueDay: -12 },
          { title: 'Publish pilot savings report', status: 'completed', dueDay: -9 },
        ],
        submission: { artifactUrls: ['https://github.com/forgeloom/delta-campus-energy/releases/tag/v1.0'], demoDay: -9 },
        feedback: { comment: 'An 11% measured saving in the pilot hostels. Investor-ready.', rating: 5, day: -8 },
      },
    ],
  },
];

// ─── Events, engagement & partners ─────────────────────────────────────────

export interface EventSpec {
  key: string;
  title: string;
  description: string;
  type: 'hackathon' | 'seminar' | 'workshop' | 'other';
  host: string;
  college: CollegeKey | null;
  venue: string;
  day: number;
  hour: number;
  agenda: string[];
  featured: boolean;
  registrations: string[];
}

export const EVENTS: EventSpec[] = [
  {
    key: 'uiux',
    title: 'UI/UX Design Workshop',
    description: 'Hands-on session on wireframing, design systems and usability testing for student projects.',
    type: 'workshop',
    host: 'meera',
    college: 'fit',
    venue: 'Design Lab, Block C',
    day: -21,
    hour: 15,
    agenda: ['Design thinking primer', 'Wireframing in Figma', 'Peer usability testing'],
    featured: false,
    registrations: ['arjun', 'ananya', 'priya', 'aarav', 'rohan', 'ishita'],
  },
  {
    key: 'cloud',
    title: 'Cloud Basics Seminar: AWS Essentials',
    description: 'An introduction to cloud computing and the AWS services every developer should know.',
    type: 'seminar',
    host: 'rahul',
    college: 'fit',
    venue: 'Seminar Hall 2',
    day: -14,
    hour: 11,
    agenda: ['Why the cloud', 'EC2, S3 and IAM walkthrough', 'Free-tier project ideas'],
    featured: false,
    registrations: ['arjun', 'kabir', 'ishita', 'priya', 'sneha', 'aarav'],
  },
  {
    key: 'resume',
    title: 'Resume & LinkedIn Workshop',
    description: 'Winnovation’s talent team reviews resumes live and shares what recruiters look for.',
    type: 'workshop',
    host: 'divya',
    college: 'fit',
    venue: 'Placement Cell, Admin Block',
    day: -8,
    hour: 16,
    agenda: ['What recruiters scan for', 'Live resume reviews', 'LinkedIn profile tips'],
    featured: false,
    registrations: ['ananya', 'priya', 'aarav', 'nikhil', 'sneha'],
  },
  {
    key: 'careers',
    title: 'Riverside Tech Talks: Careers in Data',
    description: 'Alumni working in data engineering and analytics share how they broke into the field.',
    type: 'seminar',
    host: 'vikram',
    college: 'rce',
    venue: 'Main Auditorium, Riverside College',
    day: -10,
    hour: 14,
    agenda: ['Alumni panel', 'Portfolio projects that stand out', 'Q&A'],
    featured: false,
    registrations: ['aditya', 'riya', 'siddharth'],
  },
  {
    key: 'llm',
    title: 'Building with LLMs: From Prompt to Production',
    description: 'How to design, evaluate and ship features powered by large language models.',
    type: 'seminar',
    host: 'karan',
    college: null,
    venue: 'Online (Google Meet)',
    day: 4,
    hour: 18,
    agenda: ['Prompt design patterns', 'Retrieval-augmented generation', 'Evaluating LLM output', 'Live Q&A'],
    featured: true,
    registrations: ['arjun', 'ishita', 'aarav', 'sneha', 'manish', 'tanvi'],
  },
  {
    key: 'demoday',
    title: 'Citadel Demo Day — Winter 2026',
    description: 'Citadel teams pitch their products to mentors, sponsors and investors.',
    type: 'other',
    host: 'meera',
    college: 'fit',
    venue: 'Main Auditorium, Forge Institute of Technology',
    day: 7,
    hour: 10,
    agenda: ['Opening remarks', 'Team pitches (8 min each)', 'Investor feedback round', 'Awards'],
    featured: true,
    registrations: ['arjun', 'ananya', 'kabir', 'ishita', 'priya', 'sneha', 'aarav', 'rohan'],
  },
  {
    key: 'hackathon',
    title: 'Smart Campus Hackathon 2027',
    description: 'A 24-hour build sprint on campus sustainability, safety and accessibility.',
    type: 'hackathon',
    host: 'aman',
    college: null,
    venue: 'Greater Noida Developers Circle Hub',
    day: 29,
    hour: 9,
    agenda: ['Problem briefing', '24-hour build', 'Judging & prizes'],
    featured: false,
    registrations: ['rohan', 'kabir', 'manish'],
  },
];

export const ACCESS_REQUESTS: Array<{ requester: string; event: string; status: 'pending' | 'approved'; requestedDay: number; decidedDay?: number }> = [
  { requester: 'shreya', event: 'demoday', status: 'pending', requestedDay: -1 },
  { requester: 'rohit', event: 'demoday', status: 'approved', requestedDay: -4, decidedDay: -3 },
];

export const SPEAKER_TOPICS: Array<{ title: string; description: string; status: 'proposed' | 'booked'; eventKey?: string }> = [
  {
    title: 'Building with LLMs: From Prompt to Production',
    description: 'A practical walkthrough of shipping LLM features: prompting, RAG and evaluation.',
    status: 'booked',
    eventKey: 'llm',
  },
  {
    title: 'Designing Cloud-Native Systems on AWS',
    description: 'Patterns for resilient, cost-aware architectures, with real outage post-mortems.',
    status: 'proposed',
  },
];

export const COMMUNITY_MEMBERS: Array<{ user: string; role: 'lead' | 'volunteer' | 'public' }> = [
  { user: 'manish', role: 'volunteer' },
  { user: 'rohan', role: 'volunteer' },
  { user: 'tanvi', role: 'public' },
  { user: 'arjun', role: 'public' },
  { user: 'karan', role: 'public' },
];

export const COMMUNITY_POSTS: Array<{ author: string; day: number; content: string }> = [
  { author: 'aman', day: -12, content: 'Registrations for the Smart Campus Hackathon 2027 are open! Teams of 2–4, all skill levels welcome.' },
  { author: 'karan', day: -9, content: 'Slides and starter repo from my LLM talk prep are up. Bring your questions on RAG and evals to the session next week.' },
  { author: 'manish', day: -6, content: 'Looking for two teammates for the hackathon. I can cover the backend and cloud deployment.' },
  { author: 'arjun', day: -3, content: 'Team Alpha just submitted Sprint 1 of our FinTech portfolio platform. Big thanks to Dr. Iyer for the architecture review!' },
  { author: 'tanvi', day: -1, content: 'Running a small Figma meetup this Saturday for anyone prepping Demo Day slides. DM me to join.' },
];

export const HR_SHORTLIST = ['aarav', 'priya', 'ishita'];

export const HR_MESSAGES: Array<{ student: string; day: number; body: string }> = [
  {
    student: 'aarav',
    day: -4,
    body: 'Hi Aarav, Team Gamma’s multi-tenant analytics work stood out in the Talent Pool. Would you be open to a 30-minute chat about our full-stack graduate role next week?',
  },
  {
    student: 'priya',
    day: -2,
    body: 'Hi Priya, we are hiring for a platform engineering internship focused on distributed systems. Your Team Beta work is a strong fit. Can you share your availability for an intro call?',
  },
];

export const BOOKMARKS: Array<{ user: string; problem: string }> = [
  { user: 'nikhil', problem: 'frontend' },
  { user: 'arjun', problem: 'grievance' },
  { user: 'rohan', problem: 'frontend' },
];

export const INTERESTS: Array<{ user: string; problem: string }> = [
  { user: 'nikhil', problem: 'frontend' },
  { user: 'sneha', problem: 'grievance' },
];
