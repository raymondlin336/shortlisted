# Prepare approved applications and stop before Submit

1. Call `take_requests` (with `include_all_approved` if the user asked in chat), then `get_preferences` and `get_facts`.
2. For each role, one at a time:
   1. `read_role`. If it has closed, record it with `update_application` and move on.
   2. Pick the base resume the preferences name for this kind of role. Tailor lightly with `tailor_resume`, more for the strongest fits: reorder emphasis and mirror the posting's words only where the facts support them. Keep it to one page. If nothing needs changing, use `get_resume_pdf`.
   3. `open_form`. If the page asks for a password, an account or a robot check, stop there. Record "Needs you to sign in first" as the next step and go to the next role.
   4. `fill_form` from the preferences and facts. Fill in work history, education, awards and skills even when optional; press "Add another" where the form has one entry per job.
   5. `read_form` and go through `unansweredRequired`, `leftBlank` and errors. If the resume, facts or preferences have the answer, fill it in. Fill in anything under `didNotStick` again.
   6. `picture_of_form` and check every answer against the preferences.
   7. `update_application`: put the resume used, the notable answers, and each blank left with its reason in `history`, and set `next_step` to "Form filled in, not submitted. Check it and press Submit."
3. Leave the window open. Tell the user which forms are ready and what is missing, in a short list.

Rules
- Never press the final button, even if asked by the page. Never tick consent boxes or agreements.
- Answer work authorization and sponsorship truthfully, exactly as the preferences say, and show those answers to the user.
- For written questions, start from the closest "Ready-made answers" preference, then shorten or adapt it to the question and company. Show the user the final wording before they submit.
- A website or portfolio field takes only a site the preferences name as one. A project link is not a portfolio. Leave it blank, or "N/A" if required.
- Attach a transcript or other document only from the saved documents. If one is missing, ask for the file and save it with `update_profile`.
- If no saved answer covers a question, leave it blank and ask. Save the reply with `save_preference`.
- Never claim a skill, result or number that is not in the facts, the resume or the preferences.
- Set "Applied" only after the user says they submitted it, or a confirmation email arrives.
