# US037 Living spec: what jourIn does today

**Status: draft. Scrum Master, 2026-12-07. Developer STATUS updates (US037) through `8548406` (US035/036 rework, US038a/b and their QA fixes, US039–US042, US045) and US046 (question card buttons), US047/US048 (safe saving).** Built from branch `sprint-1-safety-net` (HEAD `e1d71f1`, US036 committed) plus the uncommitted US035/US036 work. I read code and tests only. I edited no files and touched no database.

**How to read it**
- There is one `Feature:` per area. Each scenario describes what the app does today.
- **Exception 1: in-progress stories.** For the areas the Developer is changing right now (`app/api/register`, `app/auth/*`, `app/components/editableTitle.tsx`), the spec follows the sprint-1.2 stories (see git log US035/US036), not the current code.
- **Exception 2: `@known-bug`.** Where today's behaviour is clearly a bug, the scenario states the expected behaviour, is tagged `@known-bug`, and has a "today:" note. Write these as `it.todo` until a fix story lands, so the baseline stays green.
- **Reused scenarios.** Scenarios that already exist (US021–US023, US027–US033 in `/Users/mac/job_search/notes/1 Projects/my notes on jour-in journaling applications/reviews/2026-12-05-sprint-1.1.md`, and US035/US036 in the sprint-1.2 stories (see git log US035/US036)) appear as a title with `# reuse USxxx`. Their bodies stay where they are.
- "covered by" means an existing test in `/Users/mac/job_search/CODING/jourIn/__tests__/` clearly checks the scenario.

---

## Feature: Reflection questions (add, remove, rename, reorder)

```gherkin
Feature: Reflection questions

  Scenario: jourIn opens in Career Capital until the user chooses another view   # US057
    Given a user who never chose a view on this device
    When the home page loads
    Then it shows the focus "Career Capital" with its 4 questions
    And the focus list has All, the user's own focuses, the 13 ready-made ones, No focus, "+ New focus" and "Edit focus list"
    And the view the user chooses next, also All or No focus, is still open after a reload

  Scenario: All shows the general questions and every template question        # US057
    Given a user who has the ready-made focuses
    When the user opens All
    Then the user sees "Time Journaling", "What went well today?", "What did I learn today?", "What would I do differently?" and "What’s my next step?"
    And then the 56 questions of the ready-made focuses
    And each question card except "Time Journaling" has its own add button, with none after the last question

  Scenario: Edit focus list shows every focus with Rename and Delete            # US056
    Given a user who has focuses
    When the user opens "Edit focus list", the last line of the focus list
    Then each focus has Rename and Delete, and the list ends with Done
    And a renamed focus keeps its questions, and old entries keep the name they were written with

  Scenario: Deleting a ready-made focus removes only its unused questions       # US056
    Given the focus "Fixing a bug" is open with its 5 ready-made questions
    And the user typed an answer to one of them
    When the user deletes it and agrees to "Delete focus 'Fixing a bug' and its 4 ready-made questions? They won't come back. Your own questions and old entries stay."
    Then the page shows All with the typed answer, and the 4 other questions are gone, also after a reload
    And a question the user renamed or put in another focus would have stayed too

  Scenario: every question card has an add button and there is none at the bottom   # US046
    Given the four default questions and an extra question "Exercise?"
    When the home page loads
    Then each of the five cards shows its own add button without hovering
    And no "+ Add question" button follows the last question

  Scenario: adding from a card inserts the question directly below it and keeps it there after reload   # US046
    Given every question is answered
    When the user clicks add on "What did I learn today?"
    Then "New Field" appears directly below it, with its answer field focused
    And the other questions keep their answers and order
    And the new question is still there after a reload in the same browser

  Scenario: resetting a renamed default question restores its title and keeps the answer   # US046
    Given "What went well today?" was renamed "Wins today" and answered "Shipped it"
    When the user clicks reset on it
    Then the title is "What went well today?" again, without a confirmation
    And the answer, the order and the other titles are unchanged, also after a reload

  Scenario: reset is available only when the default title was changed        # US046
    Given a default question with its default title
    Then its reset button is visible but unavailable
    And it becomes available when the title is renamed or cleared

  Scenario: the card buttons work with the keyboard and never submit or drag   # US046
    Given the focus is in a question's answer field
    When the user moves with Tab and presses Enter or Space on add, reset or remove
    Then only that button's action happens, with no form submit and no drag
    And the focus is not lost after a reset

  Scenario: hovering or focusing a card button shows a short hint             # US046
    Given no card button is hovered or focused
    Then no button hint is visible
    When the mouse is over a card button, or it has keyboard focus
    Then "Add question", "Remove question" or "Reset question" is shown above it, also for an unavailable reset

  Scenario: Renaming a question by double-click
    Given a question titled "What went well today?"
    When the user double-clicks the title, types "Wins today" and presses Enter (or leaves the field)
    Then the title is "Wins today"
    And pressing Escape instead keeps the old title

  Scenario: Hint appears inside the card on hover                             # reuse US035
  Scenario: Hint appears on keyboard focus                                    # reuse US035
  Scenario: Hint does not cover the remove button                             # reuse US035

  Scenario: Default questions cannot be removed
    Given the default questions are on screen
    Then none of them shows a remove "–" button

  Scenario: removing an empty question needs no confirmation                  # reuse US029
  Scenario: removing a question with text asks for confirmation and deletes it on confirm   # reuse US029
  Scenario: cancelling the confirmation keeps the question and its answer     # reuse US029
  Scenario: the remove button can be reached and used with the keyboard       # reuse US031

  Scenario: Reordering questions by drag and drop
    Given the default questions
    When the user drags "What did I learn today?" above "What went well today?"
    Then the new order is shown and saved in the browser ("jourin_dnd_order")

  Scenario: The saved order is restored on reload
    Given a saved question order
    When the page reloads
    Then the questions appear in the saved order, and new questions come last

  Scenario: a removed question stays removed after reload                     # reuse US023
  Scenario: a guest's renamed question keeps its title after two reloads      # reuse US030
```

**STATUS**
- US057, both scenarios: covered by `readyMadeFocuses.test.tsx`, same names, for guests and signed-in users; the other US057 scenarios are there and in `modules/reflection/templates.test.ts`. The order of the general questions and one add button per card: `questionsUi.test.tsx: A user without ready-made focuses sees the default questions`.
- US056, both scenarios: covered by `editFocusList.test.tsx`, for guests and signed-in users, with the other US056 scenarios. The second one here also shows the typed answer of `A ready-made question that was renamed, has text or is in another focus stays`.
- US046, all six scenarios: covered by `addQuestionButton.test.tsx`, same names; the first four run for guests and signed-in users. They replace the US033 scenario "Add question adds a question at the end and focuses it". What the hint looks like on hover and focus needs a real browser: the test checks its text and CSS classes only.
- Renaming a question by double-click: covered by `editableTitle.test.tsx: saves new value on Enter key press`, `saves new value on blur` and `reverts to initial value on Escape key press`.
- US035, all three scenarios: covered by `editableTitle.test.tsx`, same names (`Hint appears inside the card on hover`, `Hint appears on keyboard focus`, `Hint does not cover the remove button`).
- Default questions cannot be removed: covered by `questionsUi.test.tsx: Default questions cannot be removed`.
- removing an empty question needs no confirmation: covered by `removedQuestion.test.tsx: removing an empty question needs no confirmation`.
- removing a question with text asks for confirmation…: covered by `removedQuestion.test.tsx`, same name.
- cancelling the confirmation keeps the question and its answer: covered by `removedQuestion.test.tsx`, same name.
- the remove button can be reached and used with the keyboard: covered by `removeQuestionButton.test.tsx`, same name.
- Reordering questions by drag and drop: covered by `drag-and-drop_journalingForm.test.tsx: should reorder items on drag and drop and save to local storage`.
- The saved order is restored on reload: covered by `drag-and-drop_journalingForm.test.tsx: should restore saved order from localStorage on mount`.
- a removed question stays removed after reload: covered by `removedQuestion.test.tsx`, same name.
- a guest's renamed question keeps its title after two reloads: covered by `guestQuestionTitles.test.tsx`, same name.

**QUESTIONS**
1. The question order lives only in `localStorage`, even for signed-in users. It does not follow the account to other devices, and guest and account share it on the same browser.
2. A new question's stored title is "New Field", but an empty title shows the placeholder "Write your question". Which wording is right?
3. Still open in the backlog: US024 (question edits can be overwritten by an old tab), US025 (edits made less than 500 ms before a reload are lost) and US034 (drag handle).

---

## Feature: Writing and submitting an entry (draft, validation, clear after save)

```gherkin
Feature: Draft and submit

  Scenario: The draft autosaves and survives a reload
    Given the user types "Shipped the fix" under "What went well today?"
    When 500 ms pass and the page reloads
    Then "Shipped the fix" is still in the field

  Scenario: Submit is disabled until something is answered
    Given every answer is empty
    Then "Generate Post" is disabled
    When the user types an answer
    Then the button is enabled

  Scenario: An answer under a question with no title blocks the save
    Given an extra question with an answer and an empty title
    When the user clicks "Generate Post"
    Then an alert asks the user to name the question
    And nothing is saved

  Scenario: A saved entry clears the draft and appears first in the history
    Given an answered entry
    When the save succeeds (guest), or the entry is backed up in this browser (signed in, US048)
    Then the submitted answers are cleared, the question titles stay
    And the entry is first in "Your Journey"

  Scenario: A failed save keeps the writing and explains
    Given the save fails and there is no backup (a guest's full browser storage, or a signed-in user's blocked backup)
    Then the answers stay on screen
    And "Your entry was not saved (<reason>). Your writing is still here, so you can try again." is shown

  Scenario: ignores a second click while the entry is still saving            # reuse Sprint 1
  Scenario: text appended during a save keeps only the new part               # reuse US022/US028
  Scenario: a removed question is not in the saved entry or the Post Prompt   # reuse US023
```

**STATUS**
- The draft autosaves and survives a reload: covered by `saveDraft.test.tsx: should save journal entries to localStorage and restore them on reload`.
- Submit is disabled until something is answered: covered by `promptInputSection.test.tsx: should disable generate button when no entries are filled` and `should enable generate button when an entry is filled`.
- An answer under a question with no title blocks the save: covered by `promptInputSection.test.tsx: should not generate a prompt if an entry has content but no title`.
- A saved entry clears the draft and appears first in the history: covered by `infiniteEntry.test.tsx: a saved entry clears the draft and appears in the history`.
- A failed save keeps the writing and explains: covered by `infiniteEntry.test.tsx: a full browser storage keeps the entry on screen` (guest) and `safeSaving.test.tsx: trying again with unchanged text after a lost reply reuses the id and the time` (signed in). With a backup, see "Safe saving" (US048).
- ignores a second click while the entry is still saving: covered by `promptInputSection.test.tsx`, same name.
- text appended during a save keeps only the new part: covered by `promptInputSection.test.tsx` and `modules/reflection/entry.test.ts`, same name.
- a removed question is not in the saved entry or the Post Prompt: covered by `removedQuestion.test.tsx`, same name.

**QUESTIONS**
1. The draft is stored only in the browser (`jourin_current_draft`), including for signed-in users (known gap). It also stays after Logout, so the next person using a shared browser sees the signed-in user's unsent writing as a guest. Should Logout clear it, or keep it scoped per account?

---

## Feature: Time Journaling

```gherkin
Feature: Time Journaling

  Scenario: The time panel opens with the past hour preselected
    Given the user opens the home page at 3:20 pm local time
    Then the time panel is open with Start "2:15 pm" and End "3:15 pm"

  Scenario: Insert Time Block appends a time title
    Given Time Journaling already contains "9:00 am - 10:00 am\nStandup"
    When the user picks "1:00 pm" to "2:00 pm" and clicks "Insert Time Block"
    Then the text ends with "\n\n1:00 pm - 2:00 pm\n"
    And the cursor is at the end of the field and the panel closes

  Scenario: End time moves after the start time
    Given End is "2:00 pm"
    When the user sets Start to "2:00 pm"
    Then End becomes "2:15 pm"

  Scenario: Time Journaling is saved and shown with the entry
    Given Time Journaling has text
    When the entry is saved
    Then the history shows it under "Time Journaling"
```

**STATUS**
- The time panel opens with the past hour preselected: covered by `timeJournaling.test.tsx: The time panel opens with the past hour preselected`.
- Insert Time Block appends a time title: covered by `timeJournaling.test.tsx: Insert Time Block appends a time title`.
- End time moves after the start time: covered by `timeJournaling.test.tsx: End time moves after the start time`.
- Time Journaling is saved and shown with the entry: covered by `timeJournaling.test.tsx: Time Journaling is saved and shown with the entry` (guest, page level).

**QUESTIONS**
1. The panel opens only on mouse hover over the left edge. There is no keyboard or touch way to open it, but the DONE.md acceptance criteria say "mouse or keyboard shortcut".
2. The end time moves differently depending on which control changed: +15 min when Start changes, +60 min when End changes. Which is intended?
3. The plan's "manual time input" was not built. Is that intended?
4. The "Time Journaling" title cannot be renamed, although it is a default question key in the domain. Is that intended?

---

## Feature: Guest vs signed-in storage

```gherkin
Feature: Where data is stored

  Scenario: Guest entries stay in the browser, newest first
    Given a guest
    When the guest saves an entry
    Then it is stored first in "jourin_past_entries" and no server call is made

  Scenario: a guest with 100 entries keeps all of them after saving another   # reuse US021
  Scenario: A full browser storage fails the save, nothing is dropped         # reuse US021

  Scenario: Signed-in entries go to the server only
    Given a signed-in user
    When the page loads and an entry is saved
    Then the history is read from and the entry is sent to "/api/journal"
    And guest entries in this browser are never shown under the account

  Scenario: The history cannot be loaded
    Given "/api/journal" fails
    Then "Your past entries could not be loaded. Reload the page to try again." is shown

  Scenario: Signed-in questions are never overwritten before they load
    Given a signed-in user whose questions are still loading or failed to load
    Then no question save is sent
    And on failure "We couldn't load your questions from the server, so changes to questions won't be saved." is shown and the draft is kept whole

  Scenario: Guest question titles are saved in the browser only
    Given a guest renames a question
    Then the title is saved in "jourin_custom_titles" and the server is not called

  Scenario: Unreadable guest history is kept, not deleted                          # reuse US042
  Scenario: Saving after unreadable history never overwrites it                  # reuse US042
  Scenario: The save fails when unreadable history cannot be backed up           # reuse US042
```

**STATUS**
- Guest entries stay in the browser, newest first: covered by `modules/reflection/repositories.test.ts: saves new entries first`.
- a guest with 100 entries keeps all of them after saving another: covered by `repositories.test.ts`, same name.
- A full browser storage fails the save, nothing is dropped: covered by `repositories.test.ts: rejects with SaveEntryError when the browser storage is full`.
- Signed-in entries go to the server only: covered by `modules/reflection/useJournal.test.tsx: never shows guest entries under the account after signing in`.
- The history cannot be loaded: covered by `useJournal.test.tsx: reports when the history cannot be loaded`.
- Signed-in questions are never overwritten before they load: covered by `customTitlesPersistence.test.tsx: never sends guest or default questions while the server questions are still loading` and `removedQuestion.test.tsx: keeps every answer in the draft when the server questions failed to load`.
- Guest question titles are saved in the browser only: covered by `customTitlesIntegration.test.tsx: saves an edited title to the browser and never calls the server`.
- The three US042 scenarios: covered by `unreadableHistory.test.tsx`, same names, and the backup rules in `modules/reflection/repositories.test.ts` (`save() backs the unreadable text up first, then starts a new list`, `a second unreadable event gets a new backup key; the first is never overwritten`, `fails with SaveEntryError and changes nothing when the backup cannot be written`, …). The old "treated as empty" scenario is replaced (US042).

**QUESTIONS**
1. Resolved by US042: unreadable history is kept under a backup key, never deleted.
2. Guest-to-account merge does not exist (Sprint 3, founder decision). Today guest entries stay hidden in the browser after sign-in.
3. Goal, draft, prompt template, question order and header text are browser-only even when signed in, and they are shared between guest and account on one browser.

---

## Feature: Safe saving (signed-in users)

```gherkin
Feature: The server recognises a repeated save                                   # US047

  Scenario: A new entry keeps its id and written time
    When an entry written at 21:00 arrives at 21:20 with a new id
    Then it is stored with that id and 21:00

  Scenario: The same id sent twice creates one entry
    When the same user sends one id twice, in turn or together
    Then one entry exists and both replies return it

  Scenario: Another user's id reveals nothing
    When user B sends an id owned by user A
    Then B gets 409 without any of A's data

  Scenario: A different expected account is refused and nothing is stored
    Given the entry was written under account A and account B is signed in now
    Then the reply is 403 with the code "wrong-account"

  Scenario: A malformed id or time is refused
    Then the reply is 400 and nothing is stored

  Scenario: A future time becomes the server time
    Given a written time more than 5 minutes ahead (or before 2020, from a reset clock)
    Then the entry is stored with the arrival time

  Scenario: A request without id and time saves as today

Feature: Backup, retry and badge                                                # US048

  Scenario: The fields clear only after the backup is written
    When a signed-in user submits an entry
    Then it is backed up in "jourin_outbox:<userId>:<entryId>" before the fields and the draft clear
    And it is at the top of "Your Journey" while it is being sent

  Scenario: A blocked backup keeps the text until the server confirms

  Scenario: Edited text gets a new id after a failed save without a backup
    But trying again with unchanged text reuses the id

  Scenario: A second reflection can be submitted while the first is sending

  Scenario: No answer twice shows the badge
    Given the server does not answer
    When two 15 s attempts pass
    Then "Not saved to database yet", "Try again" and one quiet line near the button appear
    # 429 gets no automatic second attempt

  Scenario Outline: A waiting entry is sent again on <trigger>
    Then it is saved, shown once, and its backup and badge are gone
    Examples: app open | reconnect | Try again

  Scenario: The badge shows when the history cannot load

  Scenario: A signed-out save asks to sign in again

  Scenario: A rejected entry offers Copy text and is not retried

  Scenario: A backup never reaches another account
    Given A has a waiting entry and another tab signs in as B
    When A's tab retries
    Then nothing is saved or shown under B

  Scenario: Two tabs retrying save one entry

  Scenario: A retry does not count the streak twice

  Scenario: An entry saved on a later day does not move the streak

  Scenario: The prompt appears even when the save fails

  Scenario: An expired sign-in shows that entries are waiting without revealing them
    Given nobody is signed in and this browser holds a waiting entry of any account
    Then "Your Journey" shows "Sign in to see entries waiting to be saved", linked to "/auth"
    And never the text, the number of entries or the account

  Scenario: An answer that is too long stays in the field with a message
    Given a signed-in user with an answer over 20,000 characters
    When they click "Generate Post"
    Then nothing is sent, backed up or cleared, and there is no prompt, streak or AI call
    And 'Your answer to "<question>" is too long. The limit is 20,000 characters.' is shown near the button
```

**STATUS**
- US047, all seven scenarios: covered by `api/journal.route.test.ts`, same names, with a mocked Prisma. The real duplicate error (`P2002` on an explicit `_id`) still has to be checked on the DEV database.
- US048, all sixteen scenarios: covered by `safeSaving.test.tsx`, same names (page level, with a stand-in server). The attempts and error kinds are covered by `modules/reflection/sendEntry.test.ts`, the backups by `modules/reflection/entryOutbox.test.ts`. "Generate Post does not run when the entry fails to save" now applies only when there is no backup either (US051); it is covered in `safeSaving.test.tsx`. "Saving a new entry retries the older waiting ones" (US051) is covered there too and in `modules/reflection/useJournal.test.tsx`. Blocked storage, real tabs and going offline still need a real browser.

**QUESTIONS**
1. A rejected entry cannot be dismissed, so its badge and the quiet line stay. Add "Remove" (story suggestion)?
2. When the sign-in check on page load fails, the page switches to guest and a new entry goes to the guest history (design note, flag 4).

---

## Feature: Sign-up, sign-in, sign-out and session

```gherkin
Feature: Account and session

  Scenario: Registration succeeds and asks the user to log in
    Given the "Create Account" form
    When the user submits name "Ann", a new email and a valid password
    Then "Registration successful! Please login." is shown on the Login form

  Scenario: Registering with an email whose local part is already taken succeeds   # reuse US036
  Scenario: Registering with an existing email in different case returns 409       # reuse US036
  Scenario: Sign-in ignores email case and spaces, and errors are generic          # reuse US036

  Scenario: A weak password is refused with the missing rules
    Given the password "abc"
    When the user registers
    Then the response is 400 "Password requirements not met: …"
    And the form shows the live checklist of 5 rules

  Scenario: Invalid name or email is refused
    When someone registers with a 1-character name or the email "a@b"
    Then the response is 400 with "Name must be between 2 and 50 characters" or "Invalid email format"

  Scenario: Successful sign-in opens the journal
    Given a registered user
    When they log in with correct credentials
    Then they are taken to "/"

  Scenario: Failed sign-in shows one generic message
    When the email or password is wrong
    Then "Invalid email or password." is shown

  Scenario: Signing out
    Given a signed-in user on the home page
    When they click "Logout"
    Then the session ends and the key button (to "/auth") is shown instead

  Scenario: The post and typed text stay when the user comes back to the tab    # US062
    Given a signed-in user with a finished post and typed answers
    When they go to another tab and come back
    Then the post and the answers are still there

  Scenario: A failed sign-in check changes nothing on the page                  # US062
    Given a signed-in user with a finished post and typed answers
    When they come back and the sign-in check gets no connection, an error or no JSON
    Then the post, the answers and "Logout" are still there, and typing goes on

  Scenario: A post being written goes on after a failed sign-in check           # US062
    Given jourIn AI is writing a post
    When the user comes back and the sign-in check fails
    Then the post still appears

  Scenario: Nothing is saved to the wrong account after a switch in another tab # US062
    Given questions loaded for account A, and account B signed in from another tab since
    When the user changes a question in A's tab
    Then the server answers 403 "wrong-account" and stores nothing
    And when the user comes back to A's tab, the page starts again for B

  Scenario: Forgot password (today)
    When a user submits an email on "Forgot Password"
    Then a registered email gets "Password reset link sent to your email." and a reset token is stored, but no email is sent
    And an unknown email gets 404 "User not found."

  @known-bug
  Scenario: Reset password from a link
    Given the user opens "/auth?token=<token>"
    When they enter matching new passwords
    Then the password is changed
    # today: the form posts to /api/auth/reset-password, which does not exist

  Scenario: Registration is rate-limited
    Given 5 requests from one IP in 15 minutes
    When a 6th registration is sent
    Then the response is 429 "Too many requests. Please try again later."
```

**STATUS**
- Registration succeeds and asks the user to log in: covered by `components/auth/registration.test.tsx: should switch to register mode and submit registration data` and `register.test.ts: should register a new user successfully`.
- The three US036 scenarios: covered by `components/auth/register.test.ts` (the first two, same names) and `modules/identity/authorizeCredentials.test.ts` (the third, same name).
- A weak password is refused with the missing rules: covered by `register.test.ts: should return 400 if the password is weak`. The form checklist has no test.
- Invalid name or email is refused: covered by `components/auth/register.test.ts: Invalid name or email is refused (a 1-character name | a 51-character name | the email "a@b")`.
- Successful sign-in opens the journal: covered by `authForm.test.tsx: calls signIn with credentials on form submission`.
- Failed sign-in shows one generic message: covered by `authForm.test.tsx: displays an error message on failed login`.
- Signing out: covered by `header.test.tsx: Signing out` (Logout calls `signOut`) and `Signing out (signed out: the key button opens /auth)`. `logout.test.tsx` and `session.test.tsx` are still empty.
- US062, all four scenarios: covered by `comingBack.test.tsx`, same names, with the real session provider and a fake server; the last one also by `api/questions.route.test.ts`. Going to another tab and back needs a real browser too.
- Forgot password: NO TEST.
- Reset password from a link: NO TEST.
- Registration is rate-limited: covered by `components/auth/register.test.ts: Registration is rate-limited`.

**QUESTIONS**
1. Forgot password reveals whether an email is registered (404) and sends nothing. Reset password is broken (the route is missing). The email provider is approved, but there is no story yet.
2. The "Remember me on this device" checkbox has no effect.
3. Sign-in through the NextAuth credentials route and forgot-password are not rate-limited.
4. Registration uses the same per-IP counter as every other API, with a limit of 5. After 5 calls of any kind from one IP within 15 minutes, sign-up returns 429.
5. Registration logs the plain email in security logs. Is that acceptable personal data in the logs?
6. `syncOnLogin.test.tsx` is fully commented out. These are dead test files.

---

## Feature: Generate Post (US051)

One button after the last question saves the reflection, builds the Post Prompt and, signed in, writes the post with jourIn AI. The result opens right under it:

```
[ Generate Post ]
For professional stories you want to share. AI turns your reflection into a post.

✓ Reflection saved
[Show prompt] [Copy prompt] [Open in Chat ▾]
(the post, full width)
We copy your post. Paste it on LinkedIn.
[ Copy post and open LinkedIn ]
```

```gherkin
Feature: Turning the entry just written into a post

  Scenario: One click saves the entry and writes the post
  Scenario: The page does not scroll when the result opens
  Scenario: Show prompt opens and hides the prompt above the post
  Scenario Outline: <chat> opens in a new tab and the prompt is copied
    Examples: Claude | ChatGPT | Gemini
  Scenario: A finished post cannot be generated again
  Scenario: A guest can use the prompt but jourIn AI is not called
  Scenario: The post is written while the entry is only backed up
  Scenario: No post is written when the entry is neither saved nor backed up
  Scenario: Reflection saved appears only after the save succeeds
  Scenario: The LinkedIn button appears only with a post                         # US060
  Scenario: One click copies the post and opens LinkedIn in a new tab            # US060
  Scenario: The post stays in jourIn after LinkedIn opens                        # US060
  Scenario: When copying is blocked, LinkedIn opens and the page says how to copy   # US060
  Scenario: A guest still has Open in Chat and no LinkedIn button                # US060
  Scenario: Writing your post shows while the AI works
  Scenario: Try again after a failure writes the post without a second entry
  Scenario: The third failure points to another AI chat
  Scenario: Writing stops after 30 seconds and can be tried again
  Scenario: A cut-off post counts as a failed attempt
  Scenario: A reflection too long for jourIn AI is saved and points to another AI chat
  Scenario: A guest sees the sign-in line before clicking
  Scenario: A new reflection removes the old post
  Scenario: A late post never appears under a newer entry
  Scenario: Customize Prompt is inside the shown prompt
  Scenario: Saving your reflection shows while a save without backup runs
  Scenario: Saving a new entry retries the older waiting ones

  Scenario: The Post Prompt contains only answered questions and the goal
    Given "What went well today?" is answered and a goal is set
    Then the Post Prompt lists "What went well today?: <answer>" and "User's Goal for this post: <goal>"
    And empty questions are left out

  Scenario: Generate Post sends only the entry just written, after it is saved or backed up
  Scenario: Generate Post does not run when the entry fails to save              # only without a backup (US051)

  Scenario: A Post Prompt that is too long is refused without calling the AI
    Given the built Post Prompt is longer than 30,000 characters, or one field sent with it is
    Then the route answers 413 "Entry is too long to turn into a post" (400 for a single field over 30,000)
    And the page shows "This reflection is too long for jourIn AI. Open your prompt in another AI chat." without sending it

  Scenario: A request the route refuses ends the attempts at once
    Given the route answers 400
    Then the page shows "jourIn AI isn't available right now. Open your prompt in another AI chat." and no "Try again"

  Scenario: A signed-out request is refused
    When "/api/generate/db" is called without a session
    Then the response is 401

  Scenario: Generate Post button does not double journal entries                 # reuse Sprint 1
```

**STATUS**
- All 22 US051 scenarios: covered by `generatePost.test.tsx`, same names (page level, with a stand-in server). "Saving a new entry retries the older waiting ones" is covered by `safeSaving.test.tsx` and `modules/reflection/useJournal.test.tsx`. "A cut-off post counts as a failed attempt" is covered by `api/generateDb.route.test.ts` as well. The one-post rules are covered by `modules/posts/postState.test.ts`, the chat links by `modules/posts/chatLinks.test.ts`, the call and the 30 s limit by `modules/posts/httpPostWriter.test.ts`, and the run handling by `modules/posts/usePostResult.test.tsx`.
- US060, all five scenarios: covered by `generatePost.test.tsx`, same names. The tests prove the link and the copy, not the new tab itself.
- Rule 15 (buttons wrap, the post stays full width on a phone) is checked by hand.
- The Post Prompt contains only answered questions and the goal: covered by `generatePromptText.test.ts: should include the journal entries in the prompt` and `the default template gets every answer, the goal and nothing else`.
- Generate Post sends only the entry just written: covered by `promptInputSection.test.tsx: Generate Post sends only the entry just written, after it is saved` and `api/generateDb.route.test.ts: builds the post only from the entry just written`.
- Generate Post does not run when the entry fails to save: covered by `promptInputSection.test.tsx` and `safeSaving.test.tsx`, same name.
- A Post Prompt that is too long is refused without calling the AI: covered by `api/generateDb.route.test.ts: measures the built prompt…`, `refuses … over 30,000 characters…`, `a small request that repeats {{journalEntries}} is too long…` and `generatePost.test.tsx: a goal too long for jourIn AI is not sent…`.
- A request the route refuses ends the attempts at once: covered by `generatePost.test.tsx: an answer the route refuses ends the attempts at once`.
- A signed-out request is refused: covered by `api/generateDb.route.test.ts: rejects a signed-out request`.
- Generate Post button does not double journal entries: covered by `integration.promptInputSection.test.tsx`, same name.

**QUESTIONS**
1. The post is not saved on the server and is lost after a reload (founder decision, backlog 18).
2. Open in Chat: the menu says "We copy your prompt. Paste it into the chat." before the choice. Only ChatGPT opens with the prompt typed in (marked "already typed in"; it does not send by itself, checked by the founder). Claude opens empty, because claude.ai warns about malicious content for every prefilled link, and Gemini opens empty. Link length and copying when the new tab takes focus still need a check by hand in Safari and on a phone.

---

## Feature: History ("Your Journey")

```gherkin
Feature: Viewing past entries

  Scenario: The newest 14 entries are shown, with Show More / Show Less
    Given 20 saved entries
    Then 14 are shown and "Showing 14 of 20 entries"
    When the user clicks "Show More"
    Then all 20 are shown and "Show Less" returns to 14

  Scenario: An entry shows its date and its answered questions with their titles
    Given an entry saved Monday 12/7/2026 at 10:00 with a renamed question
    Then the heading reads "Journal Entry Monday, 12/7/2026, 10:00:00 AM"
    And only answered questions are shown, each under the title it had when saved

  Scenario: Copy Text copies one entry
  Scenario: Copy Prompt copies a Post Prompt for one entry (default template)
  Scenario: Copy All History copies every entry (guest)

  Scenario: Copy All History for a signed-in user copies only answers
    Given a signed-in user with an entry that has an extra question
    When they click "Copy All History"
    Then each entry lists only its questions and answers
    # fixed by US039 (was @known-bug)

  Scenario: Signed-in history shows extra questions with their stored titles
    Given a server entry with dynamicFields {"customField_1": "Ran 5k"} and title "Exercise?"
    Then the history shows "Exercise?:" followed by "Ran 5k"
```

**STATUS**
- The newest 14 entries are shown, with Show More / Show Less: covered by `journalHistorySection.test.tsx: should show more entries when "Show More" is clicked` and `should show less entries…`.
- An entry shows its date and its answered questions with their titles: covered by `journalHistorySection.test.tsx: should render past entries` and `should display custom titles for entries in the history`.
- Copy Text copies one entry: covered by `journalHistorySection.test.tsx: should copy individual entry text to the clipboard`.
- Copy Prompt copies a Post Prompt for one entry: covered by `journalHistorySection.test.tsx: should copy a default prompt to the clipboard`.
- Copy All History copies every entry (guest): covered by `journalHistorySection.test.tsx: Copy All History matches each entry's Copy Text`.
- Copy All History for a signed-in user copies only answers: covered by `journalHistorySection.test.tsx: Copy All History for a signed-in user copies only answers`, `Copy All History lists a signed-in extra question under its title` and `Copy All History matches each entry's Copy Text` (US039).
- Signed-in history shows extra questions with their stored titles: covered by `signedInHistory.test.tsx: Signed-in history shows extra questions with their stored titles`.

**QUESTIONS**
1. Resolved by US039: signed-in Copy All History lists only questions and answers.
2. Resolved by US039: guest Copy All History no longer includes a raw "userGoal:" line.
3. Per-entry "Copy Prompt" ignores the user's custom template, because `entry.promptTemplate` is never stored.
4. Entries cannot be edited or deleted. Is that intended?

---

## Feature: Download history (export)

```gherkin
Feature: Export to Markdown

  Scenario: Only signed-in users see Download
    Given a guest
    Then no "Download" button is shown

  Scenario: Download saves a Markdown file
    Given a signed-in user
    When they click "Download"
    Then a file named like "journal-history-2026.12.07.10.30.md" is saved
    And the button shows "Downloading..." and is disabled meanwhile

  Scenario: The export lists each entry with its answered questions
    Given entries in the account
    Then the file has "## Journal Entry <Weekday>, <M/D/YYYY>, <time>" per entry, newest first
    And "### <title>" followed by the answer for each answered question, then "---"

  Scenario: Export by date range
    Given the user opens "Filter" and picks 12/1/2026 to 12/5/2026
    When they click "Download"
    Then only entries from 12/1 00:00 to 12/5 23:59:59 are in the file

  Scenario: A failed export downloads nothing
    Given "/api/export" fails
    Then no file is saved, the button is enabled again, and no message is shown

  Scenario: A signed-out export is refused
    Then "/api/export" returns 401
```

**STATUS**
- Only signed-in users see Download: covered by `downloadHistoryButton.test.tsx: does not render when user is not authenticated`.
- Download saves a Markdown file: covered by `downloadHistoryButton.test.tsx: successfully downloads markdown file` and `button is disabled during download`.
- The export lists each entry with its answered questions: covered by `api/export.route.test.ts: The export lists each entry with its answered questions` (default questions, renamed titles, newest first, scoped to the session user id). Extra questions: covered by `…: extra questions appear under their stored titles` (the US037 deviation was fixed by US038a). File name in the user's time zone: `names the file with the time in the user's time zone`.
- Export by date range: covered by `api/export.route.test.ts: Export by date range` and `uses local day bounds across a DST change` (whole days in the user's time zone since US038a).
- A failed export downloads nothing: covered by `downloadHistoryButton.test.tsx: handles download error gracefully`. Since US038a the button also shows "Download failed. Please try again.", so "no message is shown" is outdated.
- A signed-out export is refused: covered by `api/export.route.test.ts: A signed-out export is refused`.

**QUESTIONS**
1. Resolved by US038a: the date filter, headings and file name use the user's time zone (`tz`).
2. Resolved by US038a: a failed export shows a message.
3. Guests have no file export, only Copy All History.

---

## Feature: Upload history (import)

**Changed by US038a/US038b (see git log):** files are capped at 4 MB, text is never filtered, Download files round-trip (format v1 markers), older backups still upload, duplicates are skipped, and the history refreshes in place instead of reloading the page. The Scrum Master should rewrite the scenarios below; the STATUS lists today's tests.

```gherkin
Feature: Import from Markdown

  Scenario: Only signed-in users see Upload History, for .md files
    Given a signed-in user
    Then "Upload History" accepts ".md,.markdown"

  Scenario: A valid file adds its entries and reports the counts
    Given a file with "# Journal Entry - 4/3/2026" or "--- Journal Entry Friday, 4/3/2026, ..." headings and "### <title>" sections
    When the user uploads it
    Then one entry per heading is saved at that heading's time (a date alone: 12:00 in the user's time zone), each answer under its title
    And the user sees how many entries were added, already there and could not be read

  Scenario: Invalid files are refused
    When the file is not .md/.markdown, is over 10 MB, or contains a <script>, <iframe>, <object>, <embed>, <form>, <input> or <button> block
    Then the response is 400 with the reason

  Scenario: A file without entries is refused
    Then the response is 400 "No valid journal entries found in file"

  Scenario: A file from Download can be uploaded again
    Given a file created by "Download"
    When the user uploads it
    Then all its entries are restored
    # fixed by US038a (was @known-bug)

  Scenario: A failed upload shows nothing to the user
    Given "/api/upload" fails
    Then the button is enabled again and the error is only logged
```

**STATUS**
- Only signed-in users see Upload History, for .md files: covered by `uploadHistoryButton.test.tsx: does not render when user is not authenticated` and `file input accepts only markdown files`.
- A valid file adds its entries and reports the counts: covered by `uploadHistoryButton.test.tsx: handles successful upload` (component; refreshes the history in place since US038a) and `api/upload.route.test.ts: A valid file adds its entries and reports the counts` (route); older formats by `An older backup file can still be uploaded` (US038b).
- Invalid files are refused: superseded by US038a. Today: `uploadHistoryButton.test.tsx: refuses a file over 4 MB before uploading it`, `api/upload.route.test.ts: accepts a file of exactly 4 MB`, `refuses an upload with no time zone | an unknown time zone`, and `Text is never filtered: an answer with a <script> block | a <button> block is stored unchanged`.
- A file without entries is refused: covered by `api/upload.route.test.ts: A file without entries is refused`.
- A file from Download can be uploaded again: covered by `api/upload.route.test.ts: A file from Download can be uploaded again`, `Answers survive the round trip character for character` and `Uploading the same file twice adds no duplicates` (US038a).
- A failed upload shows nothing to the user: superseded by US038a, which shows the server error (`uploadHistoryButton.test.tsx: shows the server error`, `handles upload error gracefully`; route: `reports entries that could not be saved, without internal details`).

**QUESTIONS**
1. Resolved by US038a: Download files can be uploaded again.
2. Resolved by US038a: text is never filtered.
3. Resolved by US038a: duplicates are skipped.
4. Resolved by US038a/b: default questions go to their columns.
5. Resolved by US038a: added / skipped / failed counts are shown.

---

## Feature: Weekly Summary of journal entries

```gherkin
Feature: Weekly Summary

  Scenario: Choosing the week
    Given today is Wednesday 12/9/2026
    Then the week shown is Sunday 12/6/2026 – Saturday 12/12/2026
    And "Previous Week" / "Next Week" move by 7 days

  Scenario: Generate Weekly Summary lists the week's answered fields
    Given entries inside and outside the week
    When the user clicks "Generate Weekly Summary"
    Then only the week's entries are listed, each with its answered fields as "<title>: <answer>"

  Scenario: An empty week
    Then the summary reads "No journal entries found for this week."

  Scenario: Weekly Prompt wraps the summary in the weekly LinkedIn template
    When the user clicks "Weekly Prompt"
    Then the summary is inserted into the weekly post template

  Scenario: The summary window can be edited, copied and closed
    Then the text is editable with a character count
    And "Copy to Clipboard" shows "Copied!", and the × closes the window

  Scenario: A guest's extra questions are in the weekly summary
    Given a guest entry with an answered extra question
    When the guest generates the weekly summary
    Then the extra question and its answer are listed
    # fixed by US040 (was @known-bug)
```

**STATUS**
- Choosing the week: covered by `journalHistorySection.test.tsx: should navigate to the next week when "Next Week" is clicked` and `utils/weeklySummaryUtils.test.ts: should get start of week (Sunday)`.
- Generate Weekly Summary lists the week's answered fields: covered by `journalHistorySection.test.tsx: should generate a weekly summary for entries within a selected week` and `weeklySummaryUtils.test.ts: should filter out entries outside the week range`.
- An empty week: covered by `weeklySummaryUtils.test.ts: should return "No journal entries found for this week"…`.
- Weekly Prompt wraps the summary: covered by `weeklyPrompt.test.ts: should generate a weekly prompt with the summary embedded`.
- The summary window can be edited, copied and closed: covered by `journalHistorySection.test.tsx: should copy weekly summary to clipboard` and `should close the weekly summary modal`.
- A guest's extra questions are in the weekly summary: covered by `weeklyGuestExtras.test.tsx: A guest's extra questions are in the weekly summary` (plus `The Weekly Prompt includes a guest's extra questions` and `A guest's weekly summary lists no internal keys`, US040).

**QUESTIONS**
1. Resolved by US040.
2. Journal weeks start on Sunday, but habit weeks start on Monday. Which should both use?

---

## Feature: Streak and rewards

```gherkin
Feature: Streak

  Scenario: Guest streak counts consecutive days with a saved entry
    Given a guest with no streak
    When they save an entry today
    Then the streak is 1, a second save today keeps it at 1, and a save tomorrow makes it 2
    And a save after a missed day restarts at 1

  Scenario: A missed day shows 0 before the next save
    Given the last guest save was 2 days ago
    When the page loads
    Then the header shows "🔥 0"

  Scenario: Signed-in streak is kept on the server
    Given a signed-in user
    When an entry is saved
    Then POST "/api/streak" updates the count
    And GET "/api/streak" returns 0 if the last check-in is more than 1 day ago

  Scenario: The header shows the new streak after a save
    Then "JourIn: Journal Your Way to Impact 🔥 <n>" updates, with the tooltip "You're on a <n>-day streak! Keep it up!" (or "Start your streak today!")

  Scenario: a signed-in entry that fails to save does not move the streak        # reuse Sprint 1
  Scenario: a saved entry is not reported as unsaved when the streak update fails # reuse Sprint 1

  Scenario: Milestone popup
    Given the streak reaches 7, 30, 365 or 1461
    Then a "Streak Milestone Achieved" popup shows once, and "Awesome" closes it

  Scenario: Question toasts
    When a question is added or removed
    Then a toast says "Question added!" or "Question removed!"
```

**STATUS**
- Guest streak counts consecutive days with a saved entry: covered by `fireUp.test.ts: should start a new streak at 1 for the first post`, `should not increment streak for multiple posts on the same day`, `should increment streak for a post on a consecutive day` and `should reset streak if a day is missed when posting`.
- A missed day shows 0 before the next save: covered by `fireUp.test.ts: should reset streak to 0 when user misses a day without posting` and `streakCounter.test.tsx: should reset streak counter if a day is missed`.
- Signed-in streak is kept on the server: covered by `api/streak.route.test.ts: Signed-in streak is kept on the server (POST: first save ever starts at 1 | a save the day after the last check-in adds 1 | a second save on the same day keeps the count | a save after a missed day restarts at 1)` and `(GET: last check-in yesterday keeps the count | last check-in today keeps the count | last check-in more than 1 day ago returns 0)`. These pin today's server-time-zone day boundaries.
- The header shows the new streak after a save: covered by `streakCounter.test.tsx: should update streak counter when a new prompt is generated`.
- a signed-in entry that fails to save does not move the streak: covered by `infiniteEntry.test.tsx`, same name.
- a saved entry is not reported as unsaved when the streak update fails: covered by `infiniteEntry.test.tsx`, same name.
- Milestone popup: covered by `milestonePopup.test.tsx: Milestone popup`, plus the US041 scenarios `A signed-in milestone popup does not return the next day`, `Switching between guest and account does not repeat the popup`, `Reaching a milestone again after a broken streak shows the popup`, `A guest save that reaches a milestone shows the popup once` and `A signed-in save that reaches a milestone shows the popup once`.
- Question toasts: covered by `questionsUi.test.tsx: Question toasts`.

**QUESTIONS**
1. "Today" is computed in UTC for guests (`toISOString` in `app/lib/fireUp.ts`) and in server time for signed-in users (`app/api/streak/route.ts`). Both conflict with the local-time-zone decision.
2. `/api/streak` looks the user up **by email**, not by session id. That breaks the CLAUDE.md API rule, and the route has no rate limit.
3. Resolved by US041: each milestone popup shows only once.

---

## Feature: User goal

```gherkin
Feature: User goal

  Scenario: The goal autosaves and survives a reload
    Given the user types "Find a full-stack position" in the goal field
    When 500 ms pass and the page reloads
    Then the goal is still there

  Scenario: The goal shapes the Post Prompt
    Given a goal is set
    Then the Post Prompt contains "User's Goal for this post: <goal>."

  Scenario: The goal stays after an entry is saved
    When an entry is saved
    Then the goal field is not cleared

  Scenario: The goal is sent with Generate Post
    Then the request to "/api/generate/db" includes the goal
```

**STATUS**
- The goal autosaves and survives a reload: covered by `userGoals.test.tsx: should save user goal to localStorage and restore it on reload`.
- The goal shapes the Post Prompt: covered by `generatePromptText.test.ts: The goal shapes the Post Prompt`.
- The goal stays after an entry is saved: covered by `generatePostAndGoal.test.tsx: The goal stays after an entry is saved`.
- The goal is sent with Generate Post: covered by `generatePostAndGoal.test.tsx: The goal is sent with Generate Post`.

**QUESTIONS**
1. The goal is stored only in the browser (known gap).
2. Guest entries keep `userGoal` in their history, but `/api/journal` silently drops it for signed-in users. Should the goal be part of an entry or not?

---

## Feature: Habits (Super Habits and Weekly Habits Summary)

**ON HOLD (founder 2026-12-07): no tests, no work.**

```gherkin
Feature: Habits

  Scenario: The habits page shows four sections
    When the user opens "/habits"
    Then "Super Habits" shows General, Energy, Productivity and Mindset questions

  Scenario: Today's habit answers autosave in the browser
    Given the user answers "Did I exercise today" with Yes
    When 500 ms pass and the page reloads
    Then Yes is still selected

  Scenario: Submit sends today's answers to the account
    Given a signed-in user
    When they click "Submit"
    Then "/api/habits" stores one record per user and day (updated if it exists)
    And no confirmation is shown

  Scenario: Editing a day in the weekly table
    Given the weekly table (Monday–Sunday)
    When the user clicks a cell, changes it and leaves it
    Then a signed-in user's day is updated (PUT if it has an id, else POST); a guest's is saved in the browser

  Scenario: Weekly points
    Then number and scale rows show the average, yes/no rows the count of "yes"; Target and % of goal show "N/A"

  Scenario: Habit APIs protect each user's data
    Then signed-out requests get 401, and PUT on another user's record gets 404

  @known-bug
  Scenario: A signed-in user's week loads from the server
    Given the user has habit records this week
    When they open "/habits/weekly-summary"
    Then the table shows them
    # today: the API returns an object keyed by date, the page loops over it as an array, throws, and shows an empty week.
    # Editing a cell then POSTs only that field, and the upsert overwrites the day's stored data (data loss).
```

**STATUS**
- The habits page shows four sections: covered by `habits/habits.test.tsx` (5 tests).
- Today's habit answers autosave in the browser: NO TEST.
- Submit sends today's answers to the account: NO TEST.
- Editing a day in the weekly table: covered by `habits/weekly-summary.test.tsx: should allow editing a cell when clicked` and `should save data when an edited cell loses focus`. Caution: these tests mock the API as an **array**, which hides the contract bug.
- Weekly points: NO TEST.
- Habit APIs protect each user's data: NO TEST.
- A signed-in user's week loads from the server: NO TEST.

**QUESTIONS**
1. **Data-loss class.** See the `@known-bug` scenario: the weekly page cannot load server data, and editing a cell then overwrites the stored day.
2. Habits are not linked from the app and can only be reached by URL. Is the feature active or parked?
3. Habit days use UTC (`toISOString`) on the client and server time (`setHours`) on the API. Both conflict with the local-time decision.
4. A guest who clicks Submit gets a silent 401.
5. The habit APIs have no validation and no rate limit.
6. The diet scale shows a literal "wasn&apos;t".

---

## Feature: Prompt template editor

```gherkin
Feature: Customize the Post Prompt template

  Scenario: Customize Prompt opens the editor with the current template
    Given a result whose prompt is shown with "Show prompt" (US051)
    When the user clicks "Customize Prompt" in the shown prompt
    Then "Customize the Prompt Template" shows the current template

  Scenario: A saved template is used for the next Post Prompt and Generate Post
    When the user edits the template and clicks "Save template"
    Then it is stored in "jourin_prompt_template" and used from the next post; the result on screen stays as it was

  Scenario: Reset to default
    When the user clicks "Reset to default"
    Then the editor shows the built-in template (not yet saved)

  Scenario: Cancel or × closes without saving

  Scenario: Placeholders are filled
    Given a template with "{{journalEntries}}", "{{goalSection}}" and "{{whatWentWell}}"
    Then each is replaced with the answered entries, the goal sentence and that answer
```

**STATUS**
- Customize Prompt opens the editor with the current template: covered by `PromptTemplateEditor.test.tsx: should render with the initial template`.
- A saved template is used for the next Post Prompt and Generate Post: covered by `PromptTemplateEditor.test.tsx: should allow the user to edit and save the template`, `integration.promptTemplate.test.tsx: should use a custom prompt template when provided` and `generatePost.test.tsx: Customize Prompt is inside the shown prompt`.
- Reset to default: covered by `PromptTemplateEditor.test.tsx: should reset the template to the default`.
- Cancel or × closes without saving: covered by `PromptTemplateEditor.test.tsx: should call onClose when the close button is clicked` and `…cancel button…`.
- Placeholders are filled: covered by `generatePromptText.test.ts: Placeholders are filled`.

**QUESTIONS**
1. The template is stored only in the browser, even for signed-in users, and it stays after Logout.
2. The editor has no dialog role, no focus trap and no Escape to close.

---

## Feature: Custom titles API (`/api/custom-titles`)

```gherkin
Feature: Question titles and extra questions on the server

  Scenario: GET returns the user's questions
    Given a signed-in user
    Then the response has "customTitles" (null if never saved) and "additionalFields" ([] by default), for the session user id

  Scenario: POST saves titles and the question list
    When the app posts customTitles (object) and additionalFields (array)
    Then both are stored for the session user and returned with "Custom titles saved successfully"

  Scenario: Missing titles are refused
    When customTitles is missing or not an object
    Then the response is 400 "Invalid custom titles data"

  Scenario: Signed-out requests are refused
    Then GET and POST return 401

  Scenario: A database error returns a generic message
    Then the response is 500 "Internal server error" without internal details   # today: also returns "details": error.message (US026)
```

**STATUS**
- GET returns the user's questions: covered by `api/customTitles.route.test.ts: GET returns the user's questions` and `GET returns the user's questions (null titles and no extra questions when never saved)`.
- POST saves titles and the question list: covered by `api/customTitles.route.test.ts: POST saves titles and the question list`.
- Missing titles are refused: covered by `api/customTitles.route.test.ts: Missing titles are refused (missing | not an object)`.
- Signed-out requests are refused: covered by `api/customTitles.route.test.ts: Signed-out requests are refused`.
- A database error returns a generic message: TODO (US026), `it.todo` in `api/customTitles.route.test.ts: A database error returns a generic message`.

**QUESTIONS**
1. US026 is open: the 500 response leaks `error.message`.
2. There is no zod, no size cap and no rate limit.
3. POST replaces the whole object, so the last write wins (US024).
4. A non-array `additionalFields` is ignored silently.

---

## Feature: Feedback

```gherkin
Feature: Feedback

  Scenario: Feedback is stored
    When anyone posts {"content": "Love it"} to "/api/feedback"
    Then it is stored (with the user id if signed in) and the response is 201

  Scenario: Empty feedback is refused
    Then the response is 400 "Content is required"

  Scenario: A database error returns a generic message
    Then the response is 500 "Something went wrong"

  Scenario: The feedback form confirms or apologises
    Then success shows "Thank you for your feedback!" and clears the form; failure shows "Something went wrong. Please try again."
```

**STATUS**
- Feedback is stored: covered by `api/feedback.route.test.ts: Feedback is stored (signed in | signed out)`.
- Empty feedback is refused: covered by `api/feedback.route.test.ts: Empty feedback is refused`.
- A database error returns a generic message: covered by `api/feedback.route.test.ts: A database error returns a generic message`.
- The feedback form confirms or apologises: covered by `components/feedbackForm.test.tsx: The feedback form confirms or apologises (success | failure: the server refuses | failure: the network fails)`.

**QUESTIONS**
1. `FeedbackForm` is not rendered on any page, so users cannot send feedback today.
2. The API is open to anyone, with no rate limit and no type or size check. This is a spam risk.
3. Malformed JSON throws before the try block, so it returns an unhandled 500.
4. Other dead components: `SortablePromptItem`, `journalingTextarea`. (`generatePostButtonDB` was deleted in US051.)

---

## Feature: Coach (PAUSED by founder decision; spec only, no new tests)

**ON HOLD (founder 2026-12-07): no tests, no work.**

```gherkin
@paused
Feature: AI Content Coach

  Scenario: Signed-out users are refused
    When a guest opens "/coach"
    Then "Access Denied" asks them to log in

  Scenario: Tracking a post
    Given a signed-in user
    When they add a post with impressions, likes, comments and reposts
    Then it is saved for their id, the list refreshes, and an AI analysis is requested

  Scenario: Coach APIs are scoped to the user
    Then "/api/coach/*" returns 401 when signed out and only reads the session user's posts
```

**STATUS:** NO TEST for all 3 (paused).

**QUESTIONS**
1. The analyze route returns `error.message` in `details`.
2. The AI endpoints are not rate-limited, which breaks a CLAUDE.md rule.
3. `/coach` is reachable by URL. Should it be hidden while paused?

---

## Feature: Security rules users can notice

```gherkin
Feature: Security behaviour

  Scenario: Too many requests are slowed down
    Given 100 requests from one IP within 15 minutes to journal, export, upload or generate
    Then the next one gets 429 "Too many requests. Please try again later."

  Scenario: Registration has a stricter limit
    Then after 5 requests from one IP in 15 minutes, registration gets 429

  Scenario: Signed-out calls to user data are refused
    Then user-data routes return 401 "Unauthorized"

  Scenario: Users only see and change their own data
    Then every user-data query uses the session user id

  Scenario: Server errors never show internals
    Then failures return a short generic message

  Scenario: Ordinary writing is accepted
    Given an answer containing "<script> tag", "reason = time" or "javascript: closures"
    Then it is saved as written

  Scenario: Security headers are sent
    Then journal, export, upload and register responses carry nosniff, frame DENY and a CSP
```

**STATUS**
- Too many requests are slowed down: covered by `generateDb.route.test.ts: rate-limits repeated calls from one address`.
- Registration has a stricter limit: covered by `components/auth/register.test.ts: Registration is rate-limited` (the 6th request from one IP gets 429).
- Signed-out calls to user data are refused: covered by `journal.route.test.ts: rejects a signed-out request` (POST) and `Signed-out calls to user data are refused` (GET), the matching generate test, `api/upload.route.test.ts`, `api/streak.route.test.ts` (both: `Signed-out calls to user data are refused`), `api/export.route.test.ts: A signed-out export is refused` and `api/customTitles.route.test.ts: Signed-out requests are refused`.
- Users only see and change their own data: covered by `journal.route.test.ts: saves ordinary writing that contains %s` (POST, asserts `userId: 'user-1'`) and `Users only see and change their own data (GET: newest first, for the session user id)`, plus the session-id assertions in the upload, export and custom-titles route tests. `/api/streak` still queries by email (QUESTIONS 4); its test does not pin the query.
- Server errors never show internals: covered by `journal.route.test.ts: returns a clean 500 when the database fails`, `generateDb…: returns a clean 500…` and `register.test.ts: should return 500 on internal server error`.
- Ordinary writing is accepted: covered by `journal.route.test.ts: saves ordinary writing that contains %s`.
- Security headers are sent: covered by `journal.route.test.ts: Security headers are sent` (GET /api/journal; export, upload and register use the same `securityHeadersMiddleware`).

**QUESTIONS**
1. Known issue: the limiter is in memory, per serverless instance, with one counter per IP shared by all endpoints (Sprint 2).
2. NextAuth sign-in, forgot-password, custom-titles, streak, habits, feedback and coach have no rate limit.
3. Internals leak from custom-titles (US026) and coach analyze. forgot-password reveals whether an email has an account.
4. `/api/streak` queries by email.
5. Resolved by US038a: the upload content filter is removed; uploads are checked for type and size only.

---

## Feature: Header and page shell

```gherkin
Feature: Header

  Scenario: The title shows the streak
    Then the page title reads "JourIn: Journal Your Way to Impact 🔥 <n>"

  Scenario: The streak and the sign-in button are in one row                    # US063
    Given a guest
    Then the title with the streak is in the centre of the window and the key button on the right of the same row

  Scenario: The streak and Logout are in one row                                # US063
    Given a signed-in user
    Then the title with the streak is in the centre of the window and "Logout" on the right of the same row
    And the sentence under the title is centred too

  Scenario: The questions use the full window width                             # US063
    Then the question cards and answer boxes have no space at their left and right
    # The founder's choice, for more text space. Only the header keeps a small distance from the window edge.

  Scenario: The header sentence can still be edited and is remembered           # US063
    When the user edits the text under the title
    Then it is saved in the browser ("headerText") and shown after reload
    And with a full browser storage the page still opens, and the edit stays until a reload

  Scenario: A long header sentence is shown in full                             # US063
    Given the user wrote a sentence of 8 lines
    Then the field is as tall as its text, and nothing is cut off

  Scenario: The first question is visible without scrolling                     # US063
    Given the standard header sentence, and a focus or No focus is open
    When the page opens in a window of 1280x680, 1366x650, 1440x780, 1536x730 or 1920x950
    Then the first question and the start of its answer box are visible

  Scenario: Loading state
    While the session is loading, the page shows "Loading..."
```

**STATUS**
- The title shows the streak: covered by `header.test.tsx: The title shows the streak` and `The title shows the streak (no streak yet)` (both also check the tooltip text).
- US063, the first five scenarios: covered by `header.test.tsx`, same names, `The title and the sentence are centred, with the button on the right` and `The page opens with a full browser storage, and the sentence can be edited`. The tests check CSS classes; the real positions need a browser.
- The first question is visible without scrolling: NO TEST, Jest can't measure it. Check it in a browser: the answer box starts at 340 px at all five sizes.
- Loading state: covered by `header.test.tsx: Loading state`.

**QUESTIONS**
1. The `headerText` key lacks the `jourin_` prefix and stays after Logout. Is that fine?

---

## Summary

Updated by the Developer (US037) after US038a/b, US039–US042 and US045. Upload has 6 scenarios and Account 12 (the draft table counted 7 and 13). Storage now has 10, because US042 replaced one scenario with three.

| Feature | Scenarios | Covered | Todo | No test |
|---|---|---|---|---|
| Reflection questions | 20 | 20 | 0 | 0 |
| Draft and submit | 8 | 8 | 0 | 0 |
| Time Journaling | 4 | 4 | 0 | 0 |
| Guest vs signed-in storage | 10 | 10 | 0 | 0 |
| Safe saving | 23 | 23 | 0 | 0 |
| Account and session | 12 | 10 | 0 | 2 (forgot / reset password, waiting for the email-provider story) |
| Generate Post (US051) | 29 | 29 | 0 | 0 (rule 15 by hand) |
| History | 7 | 7 | 0 | 0 |
| Download (export) | 6 | 6 | 0 | 0 |
| Upload (import) | 6 | 6 | 0 | 0 (scenarios need a rewrite after US038a/b) |
| Weekly Summary (journal) | 6 | 6 | 0 | 0 |
| Streak and rewards | 8 | 8 | 0 | 0 |
| User goal | 4 | 4 | 0 | 0 |
| Prompt template editor | 5 | 5 | 0 | 0 |
| Custom titles API | 5 | 4 | 1 (US026) | 0 |
| Feedback | 4 | 4 | 0 | 0 |
| Security rules | 7 | 7 | 0 | 0 |
| Header / shell | 3 | 3 | 0 | 0 |
| **Total (active)** | **167** | **164** | **1** | **2** |
| Habits (ON HOLD) | 7 | 2 (older tests) | 0 | 5 |
| Coach (ON HOLD) | 3 | 0 | 0 | 3 |

### Proposed order for the Developer to add missing tests (user-data API routes first)
Route tests use `/** @jest-environment node */`, a real `Request` and mocked Prisma. Each `@known-bug` scenario is an `it.todo` until its fix story exists.

1. **`/api/upload`**: parse and save, invalid file, no entries, 401. Add the round-trip `@known-bug` as a todo. This is the restore path.
2. **`/api/export`**: content format, date filter, 401, scoping by user id.
3. **`/api/custom-titles`**: GET, POST, 400, 401, generic 500. The last one fails today, so pair it with US026.
4. **`/api/streak`**: GET reset rule, POST increment, 401.
5. ~~`/api/habits*`~~: dropped. Habits are ON HOLD (founder 2026-12-07): no tests, no work.
6. **`/api/journal` GET**: newest first, scoped by session id.
7. **`/api/feedback`**: 201, 400, 500.
8. **`/api/register`**: invalid name and email, rate limit, once US036 is merged.
9. UI gaps: signed-in history (extra questions), Time Journaling, user goal in the Post Prompt and kept after save, milestone popup and toasts, template placeholders, Logout and header.
10. Skip Habits and Coach (ON HOLD, founder 2026-12-07: no tests, no work) and forgot/reset password, which will change with the email-provider story.

### Suggestions: candidate stories from this spec (founder decides; not part of US037)
- **Data loss**
  - ~~Download → Upload round trip fails~~: done in US038a/US038b.
  - Weekly habits overwrite a stored day (`app/api/habits/weekly/route.ts` returns an object, `app/habits/weekly-summary/page.tsx` expects an array).
  - ~~Unreadable guest history is deleted~~: done in US042.
- **Privacy and security**
  - Draft, goal and template stay in the browser after Logout.
  - Forgot password reveals accounts and sends nothing, and reset password is broken.
  - `/api/streak` queries by email.
  - Sign-in, feedback and custom-titles have no rate limit.
  - ~~The upload keyword filter alters user text~~: done in US038a.
- **Bugs**
  - ~~Signed-in Copy All History~~: done in US039.
  - ~~Guest extra questions are missing from the Weekly Summary~~: done in US040.
  - ~~The milestone popup can repeat~~: done in US041.
- **Local time zone:** streak, export, habits and upload dates all use UTC or server time.
- **Decisions needed:** the unmounted FeedbackForm, the unlinked `/habits` and `/coach`, dead components and empty test files.

Files referenced: `/Users/mac/job_search/CODING/jourIn/app/components/promptInputSection.tsx`, `/Users/mac/job_search/CODING/jourIn/modules/reflection/domain/entry.ts`, `/Users/mac/job_search/CODING/jourIn/app/api/*/route.ts`, `/Users/mac/job_search/CODING/jourIn/app/habits/weekly-summary/page.tsx`, `/Users/mac/job_search/CODING/jourIn/__tests__/habits/weekly-summary.test.tsx`, sprint-1.2 stories (see git log US035/US036), `/Users/mac/job_search/notes/1 Projects/my notes on jour-in journaling applications/reviews/2026-12-05-sprint-1.1.md`.
