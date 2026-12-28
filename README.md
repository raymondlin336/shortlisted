# Shortlisted

A local MCP server that helps one student run an internship and new-grad job search with Claude, in Canada and the US.

It collects postings from public job lists and company career sites, checks each one against your own situation, and shows them on a page on your computer. You approve the ones you like. Claude then tailors your resume, fills in the application form in a browser window, and stops. **You press Submit.**

Early and personal: built for one person's search, tested on Windows.

## What it does

- **Weekly search.** Reads 19 public job lists and boards, plus the career boards of companies it already knows.
- **Eligibility checks.** Graduation date, degree, GPA, co-op enrolment, US sponsorship, start date and experience, using the posting's own words. It can be wrong, so read the posting before you apply.
- **Review page.** Roles by match level as a list or a map, approvals, application progress, documents, preferences and notes for Claude.
- **Resumes.** Edits a copy of your Word file, keeps the formatting, makes the PDF, and refuses any number that is not in your resume or facts file.
- **Forms.** Opens a form, fills it in and attaches your files. It has no submit tool, and it blocks submit buttons.
- **Saved form answers.** Every question and answer is kept with the application. You can read and edit them on the page, and if the browser window closes, **Open and fill** puts them all back.
- **Written answers.** Keeps ready-made answers you can edit, and adapts the closest one to each question.
- **Tracking.** Keeps a history for each application. With a Gmail connector in Claude, it marks applications as submitted from confirmation emails and records replies. Claude does the check; the page can't read your email by itself.

## What it will not do

- Submit, sign in, create accounts, tick consent boxes or fill in ID numbers.
- Get around robot checks or sign-in walls.
- Send your data anywhere itself. Your data stays in `.shortlisted` in your home folder. What Claude reads through the tools goes to Claude, as with anything in a chat.

## Set up

You need Node 24 or newer, Microsoft Edge or Chrome, and Microsoft Word for making PDFs.

```
npm install
```

Open this folder in Claude Code and allow the `shortlisted` server when asked. To use it from every folder instead:

```
claude mcp add --scope user shortlisted -- node "FULL/PATH/TO/shortlisted/src/server.mjs"
```

Then tell Claude: **"Set up Shortlisted."**

## Use it

| Say | What happens |
|---|---|
| "Run my weekly review" | Searches, reads the best new postings, shows you a shortlist |
| "Open my page" | Gives you the address, normally http://127.0.0.1:8791/ |
| "Open and fill my forms" | Tailors resumes and fills in forms, then stops |
| "I submitted the Acme one" | Records it as applied |
| "Check my email" | Marks confirmed applications as submitted and records replies from Gmail, read only |

Nothing runs on a schedule unless you set one up in Claude.

## Settings

Upload your transcript and other files on the page, under Preferences, Documents, and Claude attaches them when a form asks. `trackEmailsFrom` ignores application emails before a date.

`.shortlisted/settings.json` in your home folder. Claude changes most of it for you. [examples/settings.json](examples/settings.json) lists every option. Set `browser` to `chrome` to use Chrome.

`careerOpsPath` is optional: point it at a local copy of [career-ops](https://github.com/santifer/career-ops) to add seven more job boards.

## Limits

- One person, one computer, no phone access.
- Many postings can't be read by a program. They are marked "not read yet" instead of guessed at.
- Some forms, mostly Workday, need you to sign in first.
- Job lists are for one search year. Change `searchYear` when new lists appear.

## Tests

```
npm test
```

## Credits

Listings come from lists kept by [Simplify](https://github.com/SimplifyJobs), [vanshb03](https://github.com/vanshb03), [SpeedyApply](https://github.com/speedyapply), [Zapply](https://github.com/zapplyjobs), [negarprh](https://github.com/negarprh/Canadian-Tech-Internships-2027), [TheoXiong7](https://github.com/TheoXiong7), Y Combinator, Job Bank Canada and the University of Toronto. No listing data is included here.

MIT licence.
