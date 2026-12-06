# Prompting strategy

One file per Claude Code session, exported unedited. Brackets give the session.

## How I prompted

- **Brief first, no code:** Claude listed the requirements and asked me about the five questions that would cost the most to get wrong; my answers became `docs/ASSUMPTIONS.md` and `CLAUDE.md` [01].
- **One task per session** from `/clear` [02–08]; the first prompt set inputs, constraints and proof.
- **Plan, approve, then build** [01, 04, 05, 07, 08].
- **Graded prose from my bullets only** (1.3 analysis, 2.1 and 2.2 explanations), with "flag anything wrong" [03, 05, 06].
- **Beyond the brief only when I said approved:** task mutations [07], login [08].

## Where I pushed back or changed direction

- Raw SQL and a custom migration runner became Drizzle; `closed_at` gave way to joining the status category; deletes became soft [01].
- Reviewing v1: `updateMemberRole` follows `addMember`'s rule, `restoreTask` needs ADMIN, `totalCount` goes [01].
- Against the critique: N1 is overrated, and the login stub can't be out of scope when every authorization finding assumes a real caller [03].
- I rejected the first board redesign ("the design feels off") and gave exact colours for the third [06].
- Claude corrected me too: Part 1 has no `moveTask`, so a move is `updateTask` with `statusId` [07].
- I asked for the database-session vs signed-cookie trade-off before choosing [08].
- From a twelve-finding review I chose six to fix [09].

## How I checked the output

- **Evidence, not claims:** every SQL query in `TECHNICAL.md` run against the database [02]; findings marked verified or suspected [03].
- **Compatibility first:** APIs against the installed types [01], GraphQL server and client against graphql 17 [05, 06].
- **Concurrency:** the zero-owner trigger tested with two concurrent demotions [04].
- **Browser:** against the live API and seed data, with before/after screenshots [06–08].
- **Review, then fix:** a report-only review against the brief, then each new test shown failing without its fix [09].
- **Formatting:** Prettier's change count before writing, then the SQL in template strings checked unchanged [09].

## Limits

- The export collapses tool output ("… +N lines (ctrl+o to expand)"), 387 times [09]. Prompts and replies are complete.
- Over the brief's 4–5 hours: sessions 01–08 alone span 07:05 to 13:38 by timestamp, not all of it active [09].
- Only Chrome was tested. Safari wasn't run and Firefox wasn't installed [06].
