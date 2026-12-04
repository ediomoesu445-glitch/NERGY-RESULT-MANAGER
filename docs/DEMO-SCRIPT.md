# NERGY demo script

Live demo: https://nergy-pi.vercel.app

A 10-minute walk through one term's results, from a teacher typing scores to a parent
downloading the report card that shows them. The school is **Greenfield Model College,
Abuja**, 2025/2026 session. First and Second Term are published; Third Term is mid-way.
The demo treats **17 July 2026** as today.

**The presentation class is SS2A.** Every SS2A subject is already approved except
Mrs Okafor's **SS2A Mathematics**, which is in draft with four exam scores missing. So
the one-click accounts can take that one sheet through every step, publish the class,
and finish on Chiamaka Eze's Third Term report card.

Grading: 1st CA 10, 2nd CA 10, Note/Assignment 10, Midterm Project 10, Exam 60.
Grades A 95–100 Distinction, AB 85–94 Very Good, B 75–84 Satisfactory, C 65–74
Average, D 55–64 Fair, E 50–54 Barely Passing, F below 50 Fail.

Sign in with the **Demo accounts** buttons on the login page. Switch roles from the
avatar menu → **Sign out**. Every step works without an AI key: the AI features run in
their labelled rule-based mode ("AI isn't set up").

> Before a client session, reset the data (see [Reset](#reset)) so SS2A is back at the
> start of the story.

## The 10-minute path

| Time | Role | What you show |
|---|---|---|
| 0:00 | Teacher | Enter SS2A Mathematics scores, submit, comments and ratings |
| 3:00 | Head of Department | The flag raised on submit, then review |
| 4:30 | Principal | Approve, school dashboard, Ask NERGY |
| 6:30 | School Admin | Publish SS2A, report-card zip, audit log |
| 8:30 | Parent / Student | Chiamaka's new Third Term report card on a phone |

### 1. Teacher: Mrs Ngozi Okafor (0:00)

SS Mathematics teacher, and class teacher of SS2A.

1. **Dashboard** → the **Enter scores** card lists her draft sheets with how many
   students still have missing scores. Click **Enter scores** on **SS2A Mathematics**
   (4 of 25 missing). Scores are entered by each subject's teacher; as class teacher she
   also writes comments and rates traits.
2. In the grid:
   - Type the four missing **Examination** scores (bottom of the list). Arrow keys and
     Enter move between cells; the status shows **Saved** with the time.
   - Change any score you like, for example Chiamaka Eze's exam: her total and grade
     update at once. This is what will appear on her report card.
   - Type `75` in an Exam cell: it is refused (maximum 60).
   - **Submit for review** stays disabled until no score is missing.
3. **Submit for review**. A toast says an item was flagged for the reviewer: Akpevwe
   Okpako's Mathematics jumped 41 points on last term.
4. **Report comments** (SS2A): for Chiamaka, **Suggest**, edit, save. Comments lock once
   the class is published, so write any you want on the report card now.
5. **Traits & skills** (SS2A): rate a few traits A–E (on a phone, one student at a
   time). They print in the Affective and Psychomotor tables.
6. Optional: **Broadsheets** (SS2A): the whole class with every component, marked
   **Provisional** until it's published.

### 2. Head of Department: Mr Ibrahim Musa, Sciences (3:00)

1. **Approvals**: SS2A Mathematics is waiting for his review.
2. Open it → **Flags** tab: "Needs review: unusual rise of 40 points" with the numbers
   behind it (41 → 38 → 79).
3. Try **Mark as reviewed**: it's blocked until the flag is settled.
4. **Dismiss** the flag with a note (or **Confirm** it and **Return to teacher**), then
   **Mark as reviewed**.
5. Optional: **SS1A Chemistry** → Flags shows a refused entry of 105.

### 3. Principal: Dr Aminu Bello (4:30)

1. **Approvals** → **SS2A Mathematics** → **Approve**. SS2A is now fully approved.
2. **Dashboard**: school KPIs with change since Second Term, subject performance, class
   × subject heatmap, students who may need support.
3. **Ask NERGY**: **Which students are at high risk?** and **Compare classes this
   term**. Answers come from the school's own records.

### 4. School Admin: Mrs Funmilayo Adeyemi (6:30)

1. **Approvals**: completion by class. **SS2A** and **JSS1A** have all 9 sheets approved.
2. **Publish all 9** for **SS2A**. Each SS2A student and parent gets one notification.
3. **Dashboard** → **SS2A** class page → **All report cards (.zip)**: one PDF per student.
4. **Audit log**: Mrs Okafor's score entries, the submission, the flag decision, the
   approval and the publish, each with who and when. Entries can't be edited or deleted.
5. Optional: **Broadsheets** → SS2A: now **Final**. Publish **JSS1A** as well.

### 5. Parent: Mr Emeka Eze, and Student: Chiamaka Eze (8:30)

Best shown on a phone or at a narrow window.

1. Parent: two children, **Chiamaka** (SS2A) and **Tobenna** (JSS2B).
2. Chiamaka → **Third Term**: the Mathematics score the teacher entered is there, with
   the grade, position and average recalculated.
3. **Download PDF**: the terminal result sheet with component scores, grades, subject
   positions, grade analysis, attendance, traits, comments and the Third Term promotion
   status. Scan its QR code: the **verify** page confirms the card is genuine without
   showing scores.
4. Student: Chiamaka sees the "results available" notification and the same card.

## Things clients often ask

- **"Who enters scores?"** Each subject's teacher, for the classes they teach. The class
  teacher writes the class comment, rates traits and sees the class broadsheet.
- **"What if a teacher made a mistake after publishing?"** The teacher requests a
  correction on the published sheet; the Principal decides it, and the old and new
  values stay in the audit log. Closing the term locks everything.
- **"Can teachers see other teachers' scores?"** No. Teachers see only the sheets they
  teach; HODs see their department; leadership sees the school.
- **"Is the AI marking students?"** No. All scores, grades and positions are computed
  by the app. AI only drafts comments, summaries and phrasing, and staff accept them.

## Reset

- **Live demo:** it resets itself every night at 02:00 Lagos time. To reset before a
  session, sign in as `superadmin@greenfield.demo` (password `SEED_DEMO_PASSWORD`) →
  **School settings** → **Reset demo data** (about 20 seconds).
- **Locally:** `npm run seed` rebuilds everything (stop the dev server first: the local
  database accepts one connection), or use the same Reset button.
