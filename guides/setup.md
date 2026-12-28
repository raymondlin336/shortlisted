# Set up the profile

Ask one small question at a time. Save each answer before asking the next.

1. Call `get_status` and `get_preferences`. Skip anything already answered.
2. Ask where their Word resume and their CV or facts file are, and save both with `update_profile`.
3. Read the resume, then list the skills it shows and ask if the list is right. Save skills with `update_profile`. Weight 2 is their strongest, 1 is solid, 0.5 is some experience.
4. Ask, one at a time: graduation month, GPA (they may skip it), whether they are enrolled in a co-op program, whether they would need US sponsorship, and the earliest start.
5. Save form answers with `save_preference` under "Form answers": legal and preferred name, email, phone, links, work authorization in Canada and in the US, relocation, and how to answer voluntary personal questions. If they would rather decide each time, save that.
6. Ask if they have a transcript file to save under documents, and whether they have a personal website. Save both answers.
7. Draft "Ready-made answers" from the facts file: a challenge, proudest work, a project, teamwork, and why this kind of work. Save each with `save_preference`, and ask the user to edit any that do not sound like them. Leave out anything the facts do not say.
8. Offer to start the first search.
