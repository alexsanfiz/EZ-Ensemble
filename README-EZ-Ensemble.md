# EZ-Ensemble

[Open EZ-Ensemble](https://script.google.com/macros/s/AKfycbxQqzQhhDTYwFN8HAExT7jS7oQfUZTrB_O7DIUeIcsmz8ZZQMUVeI3DB87MWFUqfzl6Ig/exec).

The React interface follows the [Bergen County Technical Schools website](https://www.bergen.org/site/Default30cc.html?PageID=9): black headers, gold accents, Merriweather headings, Manrope body text, and horizontal navigation.

## Sign in and accounts

From a local HTML file, use **Open EZ-Ensemble to sign in** first. In the hosted app, choose Student or Teacher and use **Sign in with Microsoft**, then **Continue to Microsoft**. Approved demo identities are listed in `Code.js`. The backend exchanges the authorization code, reads the Microsoft Graph profile, and creates a one-hour application session. One-time OAuth state expires after ten minutes. Script-scoped caches let the redirect and application session work independently of the browser’s Google identity.

Your name appears at the top right. Click it to edit your EZ-Ensemble display name or link another Microsoft account. Linking requires a second Microsoft sign-in and retains the same internal profile ID. An identity already attached to another profile cannot be linked. Passwords remain with Microsoft. Display-name changes do not rename the Microsoft account itself.

Account records and verified identity mappings are stored in Apps Script Properties; client secrets and OAuth tokens are never sent to the frontend. The existing `MS_CLIENT_ID`, `MS_CLIENT_SECRET`, `MS_TENANT_ID`, and `DEMO_SHEET_ID` properties are retained. Sessions are checked server-side for profile changes and linking. The demonstration still lets approved users choose their role; assigned staff roles are needed before handling real audition records.

**Preview teacher view** and **Preview student view** use fictional data without authentication. Account linking is unavailable in previews.

## Current interface

- Teacher: Overview, Auditions, Roster, Seating, and Settings. Auditions and the roster show students across ensembles. Ensemble tabs appear only on Seating. Settings contains ensemble management.
- Teacher seating: separate ensemble drafts, generated placements, drag-and-drop ordering within instrument sections, staff comments, date-based attendance, a matching text list, PDF printing, CSV export, and publishing. Seat movement inserts the student at the new position and shifts the intervening students; it does not swap two seats. Touch dragging and Alt + arrow keys also support moving a student.
- Student: Overview, Ensembles, My results, and My profile. Students have no seating route or seating overview card.
- Both roles: the top-right name opens Account. The global ensemble dropdown and season label are removed.
- Music library, score exports, placement-rule settings, and browser backup controls are removed from the interface. Draft-seat and chair counters and the long generation explanation are also removed.

## Data and stack

The stack remains React, JavaScript, Google Apps Script, Microsoft OAuth/Graph, and Google Sheets. No new hosting service or backend has been added.

Audition and roster operations still use browser-local data. The interface does not display prototype badges or labels. Microsoft authentication and account linking are real backend operations; audition data has not been migrated to live Sheets-backed endpoints. Each authenticated account has its own browser-data namespace. Preview mode uses a separate shared local fixture. One audition result per student is modeled, with multiple independent ensemble memberships and charts.

`Plumbing Project/` is untouched. `.claspignore` limits uploads to root `Index.html`, `Code.js`, and `appsscript.json`. Existing spreadsheet endpoints remain in the backend but are not called by this prototype.

## Development and checks

Edit the root files in VS Code. Run:

```sh
node tests/model.test.cjs
node tests/auth.test.cjs
clasp status
clasp push
```

Update the existing deployment to publish; pushing source alone does not update `/exec`. Keep its URL matched to the Microsoft registration’s redirect URI.

The model tests cover independent rosters, generation, freshman placement, drag reordering, multi-instrument registrations, reconciliation, publication snapshots, and CSV escaping. Authentication tests mock Microsoft responses to cover state replay, approved identities, profile validation, verified linking, conflict rejection, and logout. These tests do not replace a live Microsoft login check.

Local browser review confirmed the horizontal Bergen-style layout, removed teacher settings and student seating sections, teacher ensemble tabs, and the top-right Account page. Live Microsoft verification requires an interactive user login.


## Audition Registration and Seating

Students may register for the same ensemble once per profile instrument. Already-registered instruments are excluded from subsequent registration choices. Editing a registration also checks profile membership and duplicates. Withdrawing a pending registration leaves the student’s other registrations intact. A profile instrument cannot be removed while a registration references it. Accepting another instrument does not silently replace an already accepted ensemble part; each student has one roster placement per ensemble.

The seating generator reads the accepted roster, groups students by instrument or voice part, sorts each section by total audition score from highest to lowest, and uses alphabetical order for ties. For sections of at least four, a leading freshman is moved behind the highest-scoring available non-freshman. If everyone is a freshman, the original order remains. Each accepted student gets one numbered seat. Current scores are prototype fixtures, not an AI ranking or a live Sheets query. The model currently stores one audition score per student; multiple registrations do not yet create separate instrument-specific score histories.

Drag-and-drop edits the draft order only. Regenerating replaces the draft order; publishing takes a separate snapshot. The interface uses title capitalization for headings, navigation, summary labels, and table headings.


## Seating Views, Attendance, and Exports

Every teacher seating chart has Chart, Text List, and Attendance views. The text list shows exactly the same full names, sections, and seat numbers as the current draft. Attendance is saved per ensemble and rehearsal date, with Present, Absent, Late, Excused, and Not Recorded choices; Mark All Present updates the current chart’s students.

Print PDF downloads a landscape PDF containing the visual chart followed by a full-name seating list. Open the downloaded file to print it. PDF generation runs in the browser with jsPDF 4.2.1; no student data is sent to a PDF service. Export CSV downloads the current ensemble’s seating assignments with ensemble and student identifiers, section, seat, and resolution status. Neither export includes private staff comments.

Equal audition totals within the same accepted ensemble section are marked Staff Resolution Needed on each tied student. The label appears on the chart, in the text list and relevant staff tables, and in PDF/CSV output. Dragging changes seat order but does not clear an equal-score flag; score ties remain visible for staff review.


## Registration Warnings

The default student’s Flute audition total is 88/100, above Symphony Orchestra’s suggested minimum of 85 and below Wind Ensemble’s 90. Existing unchanged default totals of 92 migrate to 88 once; customized scores are retained.

Ensemble cards display a below-minimum or missing-score warning for the student’s scored instrument. The registration dialog evaluates the selected instrument and updates its warning when the selection changes. A second instrument without a recorded audition receives the missing-score warning. Both warnings explicitly allow the student to submit; the profile-instrument restriction and duplicate-registration checks still apply.
