# LEXFLOW — Accessibility test results (QA round 6, 2026-12-22)

**What was tested:** `frontend/e2e/accessibility.spec.ts` (new). It needs no new package and runs in every E2E run.

| Check | Desktop Edge | Desktop Chrome | Mobile (Pixel 7) | Tablet 820×1180 |
|---|---|---|---|---|
| Sign-in with the keyboard alone (Tab order, Enter submits) | pass | pass | pass | pass |
| Every visible input/select/textarea on 12 main pages has an accessible name (label, `aria-label`, `aria-labelledby` or `title`) | pass | pass | pass | pass |
| A dialog opened with Enter is a `role=dialog` with a name, and Escape closes it | pass | pass | pass | pass |

Pages checked: dashboard, clients, cases, hearings, calendar, documents, tasks, compliance, team, courts, audit, settings.

**Not tested, so no claim is made:**
- Colour contrast.
- Screen-reader output (NVDA, VoiceOver).
- Focus return after a dialog closes.
- Full WCAG 2.2 AA.

An automated WCAG scan needs `@axe-core/playwright` (a new dependency: your approval). A manual screen-reader pass needs a person.
