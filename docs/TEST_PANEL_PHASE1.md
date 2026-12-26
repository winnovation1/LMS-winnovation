# Industry Readiness Test Panel — Phase 1

## Scope

Phase 1 delivers a shared test-authoring workspace for authenticated `course_admin` and `mentor` users. It is separate from the existing course-scoped `Assessment` module.

Included:
- Create, edit, list, search, and delete draft tests.
- Configure title, description, candidate instructions, and duration.
- Add, edit, and delete single-choice, multiple-choice, and short-answer questions.
- Configure answer keys, explanations, and marks per question.
- Publish a test after it contains at least one question; unpublish it to make edits again.
- View dashboard counts for tests, drafts, published tests, and questions.

The test library is shared between Course Admin and Mentor users. Both roles can manage tests created by either role.

Not included in Phase 1:
- Candidate registration/import, email invitations, or email notifications.
- Candidate test-taking portal, test attempts, automatic/manual grading, results, or Trainer scoreboard.
- Test-specific batch assignment.
- Changes to Student assignments or the existing Course Assessment module.

## Data model

- `TestPanelTest`: title, description, instructions, duration, draft/published status, creator, timestamps.
- `TestPanelQuestion`: prompt, question type, options, answer key, explanation, points, and display order.

Question answer keys are only returned by the authenticated Test Panel management endpoints. The candidate-facing API is not part of this phase.

## API

All endpoints are mounted at `/api/test-panel` and require authentication plus either `course_admin` or `mentor` role.

- `GET /summary`
- `GET /tests`
- `POST /tests`
- `GET /tests/:testId`
- `PATCH /tests/:testId`
- `DELETE /tests/:testId` (draft tests only)
- `POST /tests/:testId/publish`
- `POST /tests/:testId/unpublish`
- `POST /tests/:testId/questions`
- `PATCH /tests/:testId/questions/:questionId`
- `DELETE /tests/:testId/questions/:questionId`

Published tests must be unpublished before settings or questions can be changed. Publishing requires at least one question.

## Apply the database migration

From the repository root, after overlaying these source changes, run:

```powershell
npm run db:migrate
```

This project command applies pending migrations and regenerates Prisma Client. It does not reset the database. Do not run `prisma migrate reset`.

Then start the app:

```powershell
npm run dev
```

Open `http://localhost:5173/test-panel` while signed in as a Course Admin or Mentor. Both roles now also have a **Test Panel** entry in their sidebar.
