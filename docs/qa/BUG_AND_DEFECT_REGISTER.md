# LEXFLOW — Bug and defect register (QA round 6)

Defects found in this round. Older defects and their fixes are in [../audit/LEXFLOW_REMAINING_GAPS.md](../audit/LEXFLOW_REMAINING_GAPS.md).

| ID | Sev | Found by | Reproduction | Root cause | Fix | Regression test | Status |
|---|---|---|---|---|---|---|---|
| QA6-01 | **P1** | `concurrency.test.ts` | Two `POST /hearings` for the same advocate and slot sent at the same moment: both returned 201, so the advocate was double-booked | Check-then-insert. Each transaction ran the overlap check before the other had committed | Per-advocate transaction lock (`pg_advisory_xact_lock`) before the overlap check, on create, reschedule and adjournment (`hearings.repository.ts` `lockAdvocateCalendar`) | `concurrency.test.ts`: "two hearings for the same advocate and slot submitted at once" now gives `[201, 409]` | **Fixed and verified** |
| QA6-02 | P3 (test) | Phone/tablet run | `smoke.spec.ts` on `mobile`/`tablet` timed out after 60 s | 24 page loads in one test with the default 60 s budget. Separately, its `/hearings/` selector matched the "Daily board" toolbar link, so a hearing row was never opened | Test budget 3 min for that test only; selector skips `/board` and `/new` links. No assertion loosened | Itself | Fixed (see E2E results) |
| QA6-03 | P2 (perf) | Load script | At 10 concurrent requests on 2,000 matters, `GET /cases` p99 was 2.7–5.4 s, against about 0.2 s one at a time | Queuing in one API process (tsx dev runtime, Windows, Docker Desktop). Not yet profiled | Open: profile with the compiled build, check pool size and query plans | — | Open |
| QA6-04 | P3 | Migration rehearsal | The extra decrypt check in the upgrade rehearsal printed no result | The inline `tsx -e` check produced no output (cause not investigated). The backfill itself decrypts every value before clearing the plain text, and reported 2 updated, 0 unreadable | Re-run as a proper script next round | — | Open (backfill verified by its own check) |

No P0 defects were found in this round.
