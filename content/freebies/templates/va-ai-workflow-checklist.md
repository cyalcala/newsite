# Virtual Assistant AI Workflow Checklist (Original River Template)

- **Version:** 1.0.0
- **Date:** 2026-11-28
- **License Notice:** owner-approved (`CC-BY-4.0`, 2026-11-29)
- **Audience:** Filipino VAs, administrative freelancers, and operations assistants

---

## 1. Pre-Task Privacy & Client Safety Gate

- [ ] Confirm the client's policy permits using external or local AI assistance for this deliverable.
- [ ] Strip all client names, emails, phone numbers, financial figures, passwords, and private URLs before drafting prompts on hosted free tiers.
- [ ] Use placeholders (`{{client_name}}`, `{{invoice_id}}`, `{{meeting_date}}`) and re-insert real values locally afterward.

## 2. Deterministic vs. AI Task Triage

- [ ] Use **deterministic tools first** for math, spreadsheet formulas, date formatting, SRT subtitle timecodes (`/freebies/lab/caption-validator/`), and JSON checks.
- [ ] Use **open/free grammar checkers** (e.g., LanguageTool) for spelling and tone before running generative rewrites.
- [ ] Reserve generative text drafting for first-pass outlines, meeting summary structures, and SOP drafts—always reviewed line-by-line by a human.

## 3. Deliverable Quality Verification

- [ ] Verify every date, link, price, and policy claim against the client's source document (zero unverified AI-generated facts).
- [ ] Remove robotic filler ("In today's fast-paced world...", "I hope this email finds you well...") and match the client's actual voice.
- [ ] Log repeatable prompt steps in a personal SOP (Markdown or Obsidian) so future runs take half the time.
