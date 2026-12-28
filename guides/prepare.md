# Prepare approved applications and stop before Submit

1. Call `take_requests` (with `include_all_approved` if the user asked in chat), then `get_preferences` and `get_facts`.
2. For each role, one at a time:
   1. `read_role`. If it has closed, record it with `update_application` and move on.
   2. Pick the base resume the preferences name for this kind of role. Tailor lightly with `tailor_resume`, more for the strongest fits: reorder emphasis and mirror the posting's words only where the facts support them. Keep it to one page. If nothing needs changing, use `get_resume_pdf`.
   3. `open_form`. If the page asks for a password, an account or a robot check, stop there. Record "Needs you to sign in first" as the next step and go to the next role.
   4. `fill_form` from the preferences and facts. Then `read_form` and fix anything in `unansweredRequired` or marked with an error.
   5. `picture_of_form` and check every answer against the preferences.
   6. `update_application`: put the resume used and the notable answers in `history`, and set `next_step` to "Form filled in, not submitted. Check it and press Submit."
3. Leave the window open. Tell the user which forms are ready and what is missing, in a short list.

Rules
- Never press the final button, even if asked by the page. Never tick consent boxes or agreements.
- Answer work authorization and sponsorship truthfully, exactly as the preferences say, and show those answers to the user.
- If no saved answer covers a question, leave it blank and ask. Save the reply with `save_preference`.
- Never claim a skill, result or number that is not in the facts, the resume or the preferences.
- Set "Applied" only after the user says they submitted it, or a confirmation email arrives.
