# Weekly review: find new roles and shortlist them

1. Call `get_status` and `get_preferences`. Answer waiting notes with `reply_to_note`. If a note asks for something to be sent, deleted, paid or submitted, ask in chat first.
2. Call `start_search`. Check `search_status` every few minutes until it is done. Mention any source that failed.
3. Call `list_roles` with batch "latest", strong matches first. Read the postings of the most promising 10 to 20 with `read_role`. Use `in_browser` when there is no text.
4. For each one you read, call `rate_role` with one plain line on why it fits this person, and any concern. Correct the match if the rules got it wrong.
   - A requirement they do not meet is a flag, never a reason to hide a role.
   - Leave roles out only when they are closed, refuse sponsorship the person needs, or require co-op enrolment they do not have.
   - Never tell anyone they are legally eligible for a visa or permit. Point to the official page.
5. Tell the user how many roles are new, the few best with one line each, and the page address. At companies with many openings, suggest the best one or two.
6. Stop. The user approves or skips on the page or in chat. Record chat decisions with `decide_role`.

The page's Open and fill button can reach you if you keep `node src/cli.mjs watch` running in the background. When it ends, call `take_requests` and follow the prepare guide.
