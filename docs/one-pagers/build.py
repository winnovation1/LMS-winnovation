"""Builds the Forge Loom one-pagers (HTML) from the data below.

Run:  python3 docs/one-pagers/build.py   then   node docs/one-pagers/render.cjs
Screenshots in ./screenshots are real captures of the app on demo seed data.
"""
import html
import pathlib

OUT = pathlib.Path(__file__).parent
SRC = OUT / 'html'
SRC.mkdir(exist_ok=True)

ICONS = {
    'grid': '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
    'layers': '<path d="M12 3 2 8l10 5 10-5-10-5Z"/><path d="m2 13 10 5 10-5"/>',
    'book': '<path d="M4 19.5V5a2 2 0 0 1 2-2h14v16H6a2 2 0 0 0-2 2Z"/><path d="M8 7h8"/>',
    'users': '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.8-3.5 3.4-5.5 6.5-5.5s5.7 2 6.5 5.5"/><circle cx="17.5" cy="9" r="2.5"/><path d="M17 14.5c2.4.2 4 1.9 4.5 4.5"/>',
    'cap': '<path d="M22 9 12 4 2 9l10 5 10-5Z"/><path d="M6 11v5c2 2 10 2 12 0v-5"/>',
    'building': '<rect x="4" y="3" width="16" height="18" rx="1.5"/><path d="M9 7h1M14 7h1M9 11h1M14 11h1M9 15h1M14 15h1"/>',
    'shield': '<path d="M12 3 4 6v6c0 4.5 3.4 8 8 9 4.6-1 8-4.5 8-9V6l-8-3Z"/><path d="m9 12 2 2 4-4"/>',
    'upload': '<path d="M12 16V4"/><path d="m7 9 5-5 5 5"/><path d="M4 20h16"/>',
    'check': '<rect x="4" y="3" width="16" height="18" rx="2"/><path d="m8.5 12 2.5 2.5 4.5-5"/>',
    'calendar': '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/><path d="m9 15 2 2 4-4"/>',
    'folder': '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7Z"/>',
    'chart': '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
    'award': '<circle cx="12" cy="9" r="6"/><path d="m8.5 14-1.5 7 5-3 5 3-1.5-7"/>',
    'bell': '<path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4l2-2Z"/><path d="M10 21h4"/>',
    'video': '<rect x="2" y="6" width="14" height="12" rx="2"/><path d="m16 10 6-3v10l-6-3"/>',
    'star': '<path d="m12 3 2.8 5.8 6.2.9-4.5 4.4 1 6.2L12 17.4 6.5 20.3l1-6.2L3 9.7l6.2-.9L12 3Z"/>',
    'edit': '<path d="M4 20h4L19 9l-4-4L4 16v4Z"/><path d="m13 7 4 4"/>',
    'rocket': '<path d="M5 15c-1.5 1.5-2 5-2 5s3.5-.5 5-2"/><path d="M9 15 5 11l2-3h4l6-5c2 0 3 1 3 3l-5 6v4l-3 2-4-4Z"/>',
    'search': '<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/>',
    'sheet': '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9h18M3 15h18M9 3v18"/>',
}


def icon(name: str, size: int = 22) -> str:
    return (f'<svg width="{size}" height="{size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" '
            f'stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">{ICONS[name]}</svg>')


CSS = """
*{box-sizing:border-box;margin:0;padding:0}
body{font-family:'Inter','Segoe UI',system-ui,-apple-system,sans-serif;color:#15213D;background:#fff}
.page{width:1600px;height:1130px;padding:44px 52px 36px;position:relative;overflow:hidden;
  background:radial-gradient(1200px 500px at 100% 0%,#EAF1FF 0%,rgba(234,241,255,0) 60%),linear-gradient(180deg,#FBFDFF,#F4F8FF)}
.brand{display:flex;align-items:center;gap:8px;font-weight:800;color:#2161F5;font-size:20px;letter-spacing:-.3px}
.brand small{color:#8A9BB7;font-size:12px;font-weight:700;letter-spacing:1.5px}
.top{display:flex;justify-content:space-between;align-items:flex-start}
.pill{display:inline-flex;align-items:center;gap:8px;padding:8px 16px;border-radius:999px;font-weight:700;font-size:15px;background:#EAF2FF;color:#2161F5;border:1px solid #D4E3FF}
h1{font-size:44px;line-height:1.1;font-weight:800;letter-spacing:-1px;margin-top:18px}
h1 span{color:#2161F5}
.lead{font-size:18px;color:#53627C;margin-top:10px;max-width:760px;line-height:1.5}
.underline{width:140px;height:5px;border-radius:9px;background:linear-gradient(90deg,#2161F5,#7AA5FF);margin-top:16px}
.grid{display:grid;grid-template-columns:660px 1fr;gap:34px;margin-top:24px;align-items:start}
.cards{display:grid;grid-template-columns:1fr 1fr;gap:14px;align-content:start}
.card{background:#fff;border:1px solid #E3EAF5;border-radius:18px;padding:16px 18px;box-shadow:0 6px 20px rgba(33,97,245,.06)}
.card .ic{width:40px;height:40px;border-radius:12px;display:flex;align-items:center;justify-content:center;background:#EAF2FF;color:#2161F5;margin-bottom:10px}
.card h3{font-size:16px;font-weight:700;margin-bottom:5px}
.card p{font-size:13.5px;color:#5B6B85;line-height:1.45}
.shot{background:#fff;border:1px solid #DCE5F3;border-radius:18px;box-shadow:0 20px 50px rgba(21,33,61,.14);overflow:hidden}
.shot .bar{height:30px;background:#F1F5FB;border-bottom:1px solid #E3EAF5;display:flex;align-items:center;gap:7px;padding:0 14px}
.shot .bar i{width:10px;height:10px;border-radius:50%;background:#D5DEEB;display:block}
.shot .bar em{margin-left:12px;font-style:normal;font-size:12px;color:#8A9BB7}
.shot img{display:block;width:100%;height:430px;object-fit:cover;object-position:top left}
.shot2 .shot img{height:150px}
.shot2{margin-top:16px;display:grid;grid-template-columns:1fr 1fr;gap:14px}
.cap{font-size:12px;color:#8A9BB7;text-align:center;margin-top:6px}
.flow{position:absolute;left:52px;right:52px;bottom:70px}
.flow h2{font-size:17px;font-weight:800;margin-bottom:12px;color:#15213D}
.steps{display:flex;align-items:stretch;gap:10px}
.step{flex:1;background:#fff;border:1px solid #E3EAF5;border-radius:16px;padding:14px 16px;box-shadow:0 4px 14px rgba(33,97,245,.05)}
.step b{display:inline-flex;width:30px;height:30px;border-radius:50%;background:#2161F5;color:#fff;align-items:center;justify-content:center;font-size:15px;margin-bottom:8px}
.step h4{font-size:15px;margin-bottom:4px}
.step p{font-size:12.5px;color:#5B6B85;line-height:1.4}
.arrow{display:flex;align-items:center;color:#2161F5;font-size:26px;font-weight:300}
.foot{position:absolute;left:52px;right:52px;bottom:24px;display:flex;justify-content:space-between;font-size:13px;color:#8A9BB7}
.foot b{color:#53627C}
/* platform page */
.cols{display:grid;grid-template-columns:repeat(6,1fr);gap:12px;margin-top:30px;min-height:600px}
.col{background:#fff;border:1px solid #E3EAF5;border-radius:20px;padding:16px;display:flex;flex-direction:column;box-shadow:0 8px 24px rgba(33,97,245,.07);position:relative}
.col .num{display:flex;align-items:center;gap:10px}
.col .num b{width:36px;height:36px;border-radius:50%;background:#2161F5;color:#fff;display:flex;align-items:center;justify-content:center;font-size:18px;flex:none}
.col .num h3{font-size:16px;line-height:1.2}
.col img{width:100%;border-radius:10px;border:1px solid #E3EAF5;margin:12px 0 10px;height:190px;object-fit:cover;object-position:top left}
.col ul{list-style:none;font-size:13px;color:#33425C;line-height:1.45;flex:1}
.col li{display:flex;gap:7px;margin-bottom:7px}
.col li:before{content:'';flex:none;width:15px;height:15px;margin-top:2px;border-radius:50%;background:#22A06B url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='white' stroke-width='3.5'%3E%3Cpath d='m6 12 4 4 8-8'/%3E%3C/svg%3E") center/11px no-repeat}
.role{margin-top:10px;text-align:center;font-weight:700;font-size:13px;padding:9px;border-radius:12px;background:#EAF2FF;color:#2161F5}
.col:not(:last-child):after{content:'›';position:absolute;right:-12px;top:22px;font-size:30px;color:#2161F5;font-weight:300}
.roles{display:grid;grid-template-columns:repeat(6,1fr);gap:12px;margin-top:22px}
.r{background:#15213D;color:#fff;border-radius:16px;padding:14px}
.r h4{font-size:14px;display:flex;gap:8px;align-items:center;color:#9CC0FF}
.r p{font-size:12.5px;line-height:1.45;color:#D7E2F5;margin-top:6px}
.kpis{display:flex;gap:12px;margin-top:20px}
.kpi{flex:1;background:#fff;border:1px dashed #C9D8F2;border-radius:14px;padding:12px 16px;font-size:13px;color:#53627C}
.kpi b{display:block;font-size:15px;color:#15213D;margin-bottom:2px}
"""


def page(body: str, title: str) -> str:
    return (f'<!DOCTYPE html><html><head><meta charset="utf-8"><title>{html.escape(title)}</title>'
            f'<style>{CSS}</style></head><body>{body}</body></html>')


def role_page(slug, role, icon_name, title_html, lead, url, shots, features, steps, login, handoff):
    cards = ''.join(
        f'<div class="card"><div class="ic">{icon(ic)}</div><h3>{html.escape(h)}</h3><p>{html.escape(p)}</p></div>'
        for ic, h, p in features)
    main_shot, *extra = shots
    extra_html = ''
    if extra:
        extra_html = '<div class="shot2">' + ''.join(
            f'<div><div class="shot"><img src="../screenshots/{s}.jpg"></div><div class="cap">{html.escape(c)}</div></div>'
            for s, c in extra) + '</div>'
    step_html = '<div class="arrow">›</div>'.join(
        f'<div class="step"><b>{i}</b><h4>{html.escape(h)}</h4><p>{html.escape(p)}</p></div>'
        for i, (h, p) in enumerate(steps, 1))
    body = f"""
<div class="page">
  <div class="top">
    <div class="brand">FORGE <small>LMS</small></div>
    <div class="pill">{icon(icon_name, 18)} {html.escape(role)}</div>
  </div>
  <h1>{title_html}</h1>
  <p class="lead">{html.escape(lead)}</p>
  <div class="underline"></div>
  <div class="grid">
    <div class="cards">{cards}</div>
    <div>
      <div class="shot"><div class="bar"><i></i><i></i><i></i><em>{html.escape(url)}</em></div>
        <img src="../screenshots/{main_shot[0]}.jpg"></div>
      <div class="cap">{html.escape(main_shot[1])}</div>
      {extra_html}
    </div>
  </div>
  <div class="flow"><h2>Workflow</h2><div class="steps">{step_html}</div></div>
  <div class="foot"><span>Demo login: <b>{html.escape(login)}</b> · password <b>test1234</b></span><span>{html.escape(handoff)}</span></div>
</div>"""
    (SRC / f'{slug}.html').write_text(page(body, role), encoding='utf-8')


# ─── Role one-pagers ─────────────────────────────────────────────────────────

role_page(
    '01-super-admin', 'Super Admin', 'shield',
    'Super Admin — <span>runs the whole platform</span>',
    'Sets up colleges and people, authors courses, and creates batches that connect a course, a trainer, a mentor and students.',
    'forge-lms / admin',
    [('admin-dashboard', 'Dashboard: platform numbers + batch management'),
     ('admin-create-batch', 'Create New Batch'), ('admin-students', 'Students directory')],
    [('grid', 'Platform dashboard', 'Students, batches, courses, trainers, mentors and colleges at a glance; analytics and attendance trend.'),
     ('layers', 'Create & manage batches', 'One form: college, course, dates, trainer, mentor, students. Edit, advance phase, delete.'),
     ('sheet', 'Enroll students fast', 'Pick from search, paste Gmail addresses, or upload an Excel/CSV — missing accounts are created.'),
     ('book', 'Courses', 'See every course with trainer, students and batches; create courses with the same editor.'),
     ('users', 'People directories', 'Students, trainers, mentors, course admins: add, edit, export, suspend or reinstate.'),
     ('building', 'Colleges & access', 'Add partner colleges, see their counts, and control every account on the platform.')],
    [('Add college', 'Colleges → Add College'),
     ('Add people', 'Students / Trainers / Mentors → Add or import'),
     ('Create course', 'Courses → Create Course → Publish'),
     ('Create batch', 'Batches → Create Batch: course + trainer + mentor + students'),
     ('Track', 'Dashboard & batch details: progress per student')],
    'anil.saxena@forgeloom.dev', 'Students are enrolled automatically → Trainer & Mentor take over')

role_page(
    '02-college-admin', 'College Admin', 'building',
    'College Admin — <span>sees their campus clearly</span>',
    'A read-only, college-scoped view of students, batches, faculty, attendance, progress and certificates — plus enrollment approvals.',
    'forge-lms / college',
    [('college-dashboard', 'College dashboard'), ('college-attendance', 'Attendance report')],
    [('grid', 'Compact dashboard', 'Students, batches, courses, faculty and pending requests; active batches with progress.'),
     ('check', 'Approve enrollments', 'Trainers request; the college admin approves or rejects. Student & trainer get notified.'),
     ('cap', 'Students', 'Search and filter by course or batch; profile with mentor, progress and attendance.'),
     ('users', 'Trainers & mentors', 'Courses, batches, student load and verification status for every faculty member.'),
     ('calendar', 'Attendance & progress', 'Course-, batch- and student-wise reports; Not recorded / N/A instead of fake 0%.'),
     ('award', 'Certificates', 'Every certificate issued to the college with a public verify link.')],
    [('Open dashboard', 'See today\'s numbers and pending requests'),
     ('Decide requests', 'Approve / reject — access is given instantly'),
     ('Review students', 'Filter by batch or course, open a profile'),
     ('Check attendance', 'Spot students below 75%'),
     ('Report', 'Progress & certificates — export to Excel')],
    'sanjay.gupta@forgeloom.dev', 'Only their own college\'s data — enforced on the server')

role_page(
    '03-course-admin', 'Course Admin', 'book',
    'Course Admin — <span>builds the curriculum</span>',
    'Authors courses day by day with videos, publishes them, shares common material, sets assessments and issues certificates.',
    'forge-lms / course-admin',
    [('courseadmin-dashboard', 'Course Admin dashboard'), ('courseadmin-editor', 'Course editor')],
    [('edit', 'Course editor', 'Title, mode (online/offline), duration, price, trainer and a day-by-day syllabus with YouTube lessons.'),
     ('rocket', 'Publish checklist', 'Draft → Published → Archived, with a checklist so nothing half-done goes live.'),
     ('layers', 'Batches on my courses', 'Which batches run each course, their trainer, mentor and progress.'),
     ('folder', 'Course content', 'Common PDFs, slides, notes and links for all students of a course.'),
     ('check', 'Assessments', 'Quizzes, exams and assignments with max score, due date and grading.'),
     ('award', 'Progress & certificates', 'Course- and batch-wise completion; issue certificates to eligible students.')],
    [('Create course', 'Courses → Create new course'),
     ('Add lessons', 'Syllabus: one day per lesson + video'),
     ('Assign trainer', 'Pick the trainer who teaches it'),
     ('Publish', 'Course appears in the student catalog'),
     ('Certify', 'Progress → issue certificates')],
    'neha.sharma@forgeloom.dev', 'Published courses are attached to batches by the Super Admin')

role_page(
    '04-trainer', 'Trainer', 'users',
    'Trainer — <span>teaches, tracks and grades</span>',
    'Runs the assigned batches: shares class material, takes attendance (manual or Excel), sets assignments and grades them.',
    'forge-lms / trainer',
    [('trainer-dashboard', 'Trainer dashboard'), ('trainer-assessments', 'Assessments & grading'), ('trainer-content', 'Courses & content')],
    [('layers', 'My batches', 'Students per batch, course, mentor and batch progress; roster per student.'),
     ('folder', 'Share class content', 'Upload assignment PDFs or paste Drive/GitHub links for a course or one batch.'),
     ('calendar', 'Sessions & attendance', 'Present / absent / excused per session, or import/export an Excel sheet.'),
     ('check', 'Assignments & grading', 'Create assignments, open submissions, score with feedback, export grades.'),
     ('users', 'Teams', 'Create Citadel teams and assign students and a mentor.'),
     ('award', 'Certificates', 'Issue certificates to students who met the completion rule.')],
    [('Open batch', 'See students and progress'),
     ('Share content', 'Courses & Content → Share'),
     ('Take attendance', 'Sessions → mark or import Excel'),
     ('Set assignment', 'Assessments → New assessment'),
     ('Grade', 'Submissions → score + feedback')],
    'rahul.deshmukh@forgeloom.dev', 'Students get a notification for every new resource and grade')

role_page(
    '05-mentor', 'Mentor', 'star',
    'Mentor — <span>guides students and teams</span>',
    'Keeps student records up to date, mentors Citadel teams through 3 sprint cycles, holds 1-on-1 sessions and reviews milestones.',
    'forge-lms / mentor',
    [('mentor-dashboard', 'Mentor dashboard'), ('mentor-rankings', 'Students & rankings')],
    [('cap', 'Add & edit students', 'Add a mentee by email or update name, domain, skills, LinkedIn and team.'),
     ('chart', 'Rankings', 'Mentees ranked by Builder Score with quick session attendance and Excel export.'),
     ('users', 'Teams & sprints', 'Track team progress across Ideation, Prototyping and Testing sprints.'),
     ('video', '1-on-1 sessions', 'Students book; mentors accept, join on Google Meet and leave notes.'),
     ('star', 'Milestone reviews', 'Rate and give feedback on sprint submissions — feeds the Builder Score.'),
     ('layers', 'My batches', 'Batches they mentor: course, trainer, students and progress.')],
    [('Check dashboard', 'Today\'s sessions and students needing attention'),
     ('Update records', 'Add / edit student information'),
     ('Run session', 'Accept booking → Google Meet'),
     ('Review sprint', 'Rate the milestone, add feedback'),
     ('Rank', 'Builder Score updates automatically')],
    'meera.iyer@forgeloom.dev', 'Top teams unlock investor access after 3 sprints')

role_page(
    '06-student', 'Student', 'cap',
    'Student — <span>learns, builds and gets certified</span>',
    'Sees their batch, learns from video lessons, submits assignments, works with a mentor and earns a verifiable certificate.',
    'forge-lms / student',
    [('student-home', 'Student home'), ('student-batches', 'My Batches'), ('student-assignments', 'Assignments')],
    [('layers', 'My Batches', 'Batch, course, trainer, mentor, dates and classmates — with one-click shortcuts.'),
     ('video', 'Learn', 'Video lessons with real watch-time tracking; offline courses track attendance.'),
     ('folder', 'Class content', 'PDFs and links shared by the trainer, right under the course player.'),
     ('upload', 'Assignments', 'Submit a file, link or written answer; see score and feedback.'),
     ('rocket', 'Citadel & mentor', 'Team sprints, milestone submissions and 1-on-1 mentor sessions.'),
     ('award', 'Certificates', 'Download the PDF; anyone can verify it with the QR code or link.')],
    [('Log in', 'Get notified: "added to batch"'),
     ('Open batch', 'My Batches → Open course'),
     ('Learn', 'Watch lessons, read class content'),
     ('Submit', 'Assignments → Submit'),
     ('Certify', 'Complete course → certificate + QR')],
    'priya.nair@forgeloom.dev', 'Progress, grades and attendance roll up to every dashboard')

# ─── Platform workflow ───────────────────────────────────────────────────────

stages = [
    ('Set up', 'admin-students', ['Super Admin adds colleges', 'Adds trainers, mentors, students (form or Excel)', 'Course Admins get accounts'], 'Super Admin'),
    ('Create course', 'courseadmin-editor', ['Course Admin builds day-by-day syllabus with videos', 'Assigns the trainer', 'Publishes'], 'Course Admin'),
    ('Create batch', 'admin-create-batch', ['One batch = college + course + trainer + mentor + dates', 'Add students by name / Gmail / Excel', 'Students auto-enrolled & notified'], 'Super Admin'),
    ('Learn & attend', 'trainer-content', ['Student opens My Batches → course', 'Trainer shares PDFs & links', 'Attendance: manual or Excel'], 'Student / Trainer'),
    ('Assess & mentor', 'mentor-rankings', ['Assignments submitted & graded', 'Mentor updates records, runs 1-on-1s', 'Citadel sprints build the Builder Score'], 'Trainer / Mentor'),
    ('Certify & report', 'college-dashboard', ['Trainer / Course Admin issues certificate', 'Verify by QR or link', 'College & Super Admin see live numbers'], 'All admins'),
]
cols = ''.join(
    f'<div class="col"><div class="num"><b>{i}</b><h3>{html.escape(t)}</h3></div>'
    f'<img src="../screenshots/{img}.jpg"><ul>' + ''.join(f'<li>{html.escape(x)}</li>' for x in items) +
    f'</ul><div class="role">{html.escape(role)}</div></div>'
    for i, (t, img, items, role) in enumerate(stages, 1))
roles = [
    ('shield', 'Super Admin', 'Owns colleges, people, courses and batches. Assigns trainer, mentor and students.'),
    ('book', 'Course Admin', 'Builds and publishes course content, assessments and certificates.'),
    ('building', 'College Admin', 'Read-only campus view + approves trainer enrollment requests.'),
    ('users', 'Trainer', 'Teaches the batch: content, attendance, assignments, grading.'),
    ('star', 'Mentor', 'Maintains student records, mentors teams and 1-on-1s.'),
    ('cap', 'Student', 'Learns, submits, builds in Citadel and earns a verified certificate.'),
]
role_html = ''.join(f'<div class="r"><h4>{icon(ic, 16)} {html.escape(n)}</h4><p>{html.escape(d)}</p></div>' for ic, n, d in roles)
body = f"""
<div class="page">
  <div class="top"><div class="brand">FORGE <small>LMS</small></div><div class="pill">{icon('rocket', 18)} Platform workflow</div></div>
  <h1>From <span>creating a student</span> to a <span>verified certificate</span></h1>
  <p class="lead">One batch connects everything: a college, a course, a trainer, a mentor and the students. Every action notifies the next person and rolls up to every dashboard.</p>
  <div class="underline"></div>
  <div class="cols">{cols}</div>
  <div class="roles">{role_html}</div>
  <div class="kpis">
    <div class="kpi"><b>Batch = the connector</b>Students in a batch are enrolled in its course automatically.</div>
    <div class="kpi"><b>Real data everywhere</b>No mock numbers — progress, attendance and grades come from the database.</div>
    <div class="kpi"><b>Scoped & secure</b>Each role and college sees only its own data, enforced on the server.</div>
    <div class="kpi"><b>Excel in, Excel out</b>Bulk students, attendance and grades import / export.</div>
  </div>
  <div class="foot"><span>Forge Loom LMS · Winnovation</span><span>Demo password for every account: <b>test1234</b></span></div>
</div>"""
(SRC / '00-platform-workflow.html').write_text(page(body, 'Platform workflow'), encoding='utf-8')
print('built', sorted(p.name for p in SRC.glob('*.html')))
