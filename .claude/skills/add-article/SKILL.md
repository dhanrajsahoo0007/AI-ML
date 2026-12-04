---
name: add-article
description: Use when adding or outlining an article or hub in a docs section (GenAI & LLM Foundations, GenAI or ML System Design, Classic System Design and Case Studies, Behavioral, Cloud, AI-Assisted Coding) under apps/web/content, or writing claims about companies in content.
---

# Add an article to a docs section

Background: `apps/web/content/AGENTS.md` and `apps/web/src/features/docs/AGENTS.md`.

1. **Put the file in the right place.** Article: `apps/web/content/<section>/<hub>/<slug>.mdx`, kebab-case slug,
   inside an existing hub folder. The URL is `/<section>/<hub>/<slug>`.
   - Good: `apps/web/content/system-design/patterns/back-pressure.mdx`
   - Bad: "apps/web/content/system-design/BackPressure.mdx" (no hub, not kebab-case)

2. **Write valid frontmatter** (strict schema in `apps/web/src/features/sections/schema.ts`): `title`, and a
   `description` of one plain sentence ≤ 160 characters. Optional `icon` (a key in `apps/web/src/lib/icons.ts`),
   `status`, `access`, `order`.
   - Good: `description: "How a busy system pushes back on callers instead of falling over."`
   - Bad: `description: "In this article we will explore..."` (filler) or an unknown key such as `author:`

3. **Write it in your own words** (`governance/CHECKLIST.md` step 3). Read sources, close them, then write. No
   passage of more than about 25 words from any source; a source appears only as a citation (title, author, link),
   never as copied or lightly reworded text. A figure must not follow the layout of a paper, book or course figure:
   draw your own, or use one whose licence is recorded (`.claude/skills/add-asset/SKILL.md`).
   - Good: "Raft elects a leader by majority vote ([Ongaro and Ousterhout, 2014](https://raft.github.io/raft.pdf))."
   - Bad: a paragraph paraphrased sentence by sentence from a blog post, or Figure 2 of a paper redrawn as Mermaid

4. **Make three edits, not one.** The MDX file, a `<ModelCard>` in the hub MDX (`<section>/<hub>.mdx`), and the same
   card (`title`, `href`, `icon`, `description`, `status`) in `apps/web/content/<section>/_index.yaml`.
   content-check fails when the hub grid and the nav index disagree.

5. **Outlines are explicit.** A planned page gets `status: outline` in the frontmatter, `status="outline"` on its
   card, and the "Outline." callout as its body. Never publish a page with placeholder text and no status.

6. **Don't decide access.** Leave `access` unset unless the owner chose this article as free (`access: free`).
   Hubs and outlines are free automatically.

7. **Media by ID only.** Reuse or add assets (`.claude/skills/add-asset/SKILL.md`) and reference them with
   `<Img id>`, `<Figure id>`, `<Mermaid ref>`. Inline ```` ```mermaid ```` fences are fine for one-off diagrams in
   the article body, but not inside an `<InterviewQuestion>` answer (step 9). A company or product logo shows only
   when its brand has an `ok` verdict in `governance/logo-verdicts.yaml` (check G-IP-01); otherwise use the name.
   - Bad: a Markdown image pointing at /images/x.png, or any file in `apps/web/public/`

8. **Say only what the data supports about companies and outcomes.**
   - A company tag is worded by `apps/web/src/lib/company-tags.ts`, never by hand: it is "reported" only when the
     question has `source: outcome-school` or a `reportedVia` list of public https reports (`<InterviewQuestion
     reportedVia>`); every other tag is "representative" ("Practice for …"). Never write "asked at", "reported at" or
     "<company> asks" yourself (check G-IP-04).
   - A claim about a company's system says where it comes from ("publicly reported", with a link) and implies no
     affiliation or endorsement.
   - No outcome promises, invented numbers or social proof ("job-ready", "get hired", "trusted by engineers at");
     `governance/claims.yaml` lists the banned wording.

9. **Interview questions need mapping.** If the article has `<InterviewQuestion>` blocks and its section has
   `questions: true`, add `/<section>/<hub>/<slug>: <category>/<subsection>` to
   `apps/web/content/question-bank/articles.yaml` (slugs from `apps/web/content/question-bank/taxonomy.yaml`).
   Answers are also compiled for the `/interviews` library, so inside `<InterviewQuestion>` use only
   `AnimatedDiagram`, `Callout`, `Compare`, `KeyIdea`, `Tabs` and `Tab` (`ANSWER_COMPONENTS` in
   `apps/web/src/lib/question-answer.ts`) and no mermaid fence; anything else fails content-check. Details in
   `apps/web/content/AGENTS.md`.

10. **Links resolve.** Internal links are site paths (`/system-design/databases/b-trees`), never full URLs to our own
    site.

11. **Verify:** `npm run content-check -w web` (no errors; fix new warnings) and `npm run check:governance` (licences,
    logos, company-tag wording, claims), then `npm run dev` and open the page; for a final check
    `APP_ENV=production npm run build`.
