# acc re

- The app uses Next.js App Router, React, TypeScript, Tailwind CSS 3, CSS Modules, and Supabase PostgreSQL. Pages and route handlers live in `app/`, server-side database access in `lib/db/`, and schema changes in `supabase/migrations/`.
- Follow the neighboring route and component patterns. Keep database access and secrets on the server. Use Client Components where browser APIs or interactive state require them. Reuse `components/ui/` where its controls fit the current screen.
- Preserve existing authorization, session, and CSRF checks when changing routes or forms. Keep customer-facing Vietnamese text in UTF-8 and follow the copy used by adjacent screens.
- After TypeScript or UI changes, run `npm run typecheck` and `npm run lint`. Run the relevant Vitest tests with `npm test -- tests/<file>.test.ts` when behavior changes. Report verification that could not run.
- For UI changes, use the `accre-ui` skill in `.agents/skills/accre-ui/SKILL.md` for design references and local browser checks when available.
