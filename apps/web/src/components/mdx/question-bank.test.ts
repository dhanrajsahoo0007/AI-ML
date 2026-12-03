import type React from "react";
import { isValidElement, type ReactElement, type ReactNode } from "react";
import { renderHtml } from "../../../tests/unit/render-html";
import { createElement } from "react";
import { describe, expect, it, vi } from "vitest";
import type { LibraryQuestion } from "@/lib/question-bank";
import { furtherReadingLabel, InterviewQuestions } from "./interview-qa";
import { QuestionList, questionItems, SourceCredit, TopicQuestions } from "./question-bank";
import { AnswerBody, compileAnswer } from "./question-answer";

// A premium answer with a diagram (plan §6.2). The locked path must not compile it: neither the answer text
// nor the diagram SVG may be in the rendered markup. The e2e leak suite checks the same on built pages when a
// premium interview category exists (tests/e2e/leak.spec.ts).

const SECRET = "Fan-out on write keeps the inbox hot for every recipient";
const fixture: LibraryQuestion = {
  id: "premium-diagram-fixture",
  q: "How does Messenger deliver a message to an online user?",
  a: `**Short answer.** ${SECRET}.\n\n<AnimatedDiagram name="messenger/architecture" highlight={["chat"]} />`,
  file: "question-bank/fixture.yaml",
  level: "Senior",
  category: "fixture",
  subcategory: "fixture",
  companies: [],
  reportedVia: [],
  topics: [],
  refs: [],
  source: "original",
  signals: [],
  followUps: [],
};

// A design question with one follow-up, as the loader returns them: the follow-up nested and also in the flat list.
const FOLLOW_SECRET = "Sequence numbers per conversation give a total order";
const followUp: LibraryQuestion = {
  ...fixture,
  id: "design-chat--how-do-you-order-messages",
  q: "How do you keep messages in order?",
  a: `${FOLLOW_SECRET}.`,
  level: "Mid",
  topics: [{ href: "/system-design/fundamentals/websockets", title: "WebSockets" }],
  parent: { id: "design-chat", q: "Design a chat app" },
};
const parent: LibraryQuestion = {
  ...fixture,
  id: "design-chat",
  q: "Design a chat app",
  topics: [
    { href: "/system-design-case-studies/case-studies/facebook-messenger", title: "Design Facebook Messenger" },
    { href: "/system-design/patterns/caching", title: "Caching" },
  ],
  followUps: [followUp],
};

const topicQuestions = vi.hoisted(() => ({ list: [] as unknown[] }));
vi.mock("@/lib/question-bank", async (original) => ({
  ...(await original<typeof import("@/lib/question-bank")>()),
  getQuestionsForTopic: () => topicQuestions.list,
}));

const answerOf = (item: ReactElement) => (item.props as { children: ReactNode }).children;

describe("questionItems", () => {
  it("compiles the fixture answer when unlocked, so the locked check below is meaningful", async () => {
    const [item] = questionItems([fixture]);
    const answer = answerOf(item);
    expect(isValidElement(answer) && answer.type).toBe(AnswerBody);
    const html = await renderHtml(await compileAnswer(fixture.a, fixture.id));
    expect(html).toContain(SECRET);
    expect(html).toContain("<svg");
  });

  it("renders a locked answer as the Pro placeholder without its text or diagram", async () => {
    const [item] = questionItems([fixture], undefined, () => true);
    const answer = answerOf(item);
    expect(isValidElement(answer) && answer.type).not.toBe(AnswerBody);
    const html = await renderHtml(answer);
    expect(html).toContain('data-premium="answer"');
    expect(html).not.toContain(SECRET);
    expect(html).not.toContain("<svg");
    expect(html).not.toContain("messenger");
    expect(JSON.stringify(item.props, (k, v) => (k === "_owner" ? undefined : v))).not.toContain(SECRET);
  });
});

describe("follow-ups", () => {
  const listHtml = (questions: LibraryQuestion[], locked?: () => boolean) =>
    renderHtml(createElement(InterviewQuestions, null, questionItems(questions, undefined, locked)));

  it("nests a follow-up under its question and counts both", async () => {
    const items = questionItems([parent, followUp]);
    expect(items).toHaveLength(1);
    const html = await listHtml([parent, followUp]);
    expect(html.match(/data-qa-item/g)).toHaveLength(1);
    expect(html).toContain('data-qa-weight="2"');
    expect(html).toMatch(/data-qa-count="true">2</);
    expect(html).toContain("Interviewers then ask");
    expect(html.match(/data-qa-followup="true"/g)).toHaveLength(1);
    expect(html).toContain(FOLLOW_SECRET);
    expect(html).not.toContain("Follow-up to:");
  });

  it("lists a question's topics in place of the single deep-dive link", async () => {
    const html = await listHtml([parent]);
    expect(html.replaceAll("<!-- -->", "")).toContain("Topics: ");
    expect(html).toContain('href="/system-design/patterns/caching"');
    expect(html).not.toContain("Deep-dive");
  });

  it("names the question when a follow-up is listed on its own", async () => {
    const html = await listHtml([followUp]);
    expect(html.replaceAll("<!-- -->", "")).toContain("Follow-up to: Design a chat app");
    expect(html).toContain('data-qa-weight="1"');
  });

  it("locks the follow-up answers with the question's", async () => {
    const html = await listHtml([parent, followUp], () => true);
    expect(html.match(/data-premium="answer"/g)).toHaveLength(2);
    expect(html).not.toContain(FOLLOW_SECRET);
    expect(html).not.toContain(SECRET);
  });
});

describe("further reading", () => {
  const listHtml = (questions: LibraryQuestion[]) =>
    renderHtml(createElement(InterviewQuestions, null, questionItems(questions)));
  const outcome = { title: "LLM Routing", url: "https://outcomeschool.com/blog/llm-routing" };
  const paper = { title: "Handling Overload", url: "https://sre.google/sre-book/handling-overload/" };

  it("credits Outcome School only when every link goes there", () => {
    expect(furtherReadingLabel([outcome])).toBe("Further reading (Outcome School):");
    expect(furtherReadingLabel([paper])).toBe("Further reading:");
    expect(furtherReadingLabel([outcome, paper])).toBe("Further reading:");
    expect(furtherReadingLabel([{ url: "https://outcomeschool.com.example.org/x" }])).toBe("Further reading:");
  });

  it("does not credit a paper or postmortem link to Outcome School on the page", async () => {
    const html = await listHtml([{ ...fixture, id: "refs-fixture", refs: [paper] }]);
    expect(html).toContain("Further reading:");
    expect(html).not.toContain("Outcome School");
    expect(html).toContain('href="https://sre.google/sre-book/handling-overload/"');
  });
});

// Only questions marked `source: outcome-school` are adapted from Outcome School's list; the rest are in-house.
// Crediting all of them to Outcome School would be false, and so would leaving the credit out when one is listed.
describe("SourceCredit", () => {
  const inHouse: LibraryQuestion = { ...fixture, id: "in-house", source: "original" };
  const fromArticle: LibraryQuestion = { ...fixture, id: "from-article", source: "article" };
  const adapted: LibraryQuestion = { ...fixture, id: "adapted", source: "outcome-school" };
  const credit = (questions: LibraryQuestion[]) => renderHtml(createElement(SourceCredit, { questions }));
  const SENTENCE = "Some questions are adapted from";

  it("shows no credit when none of the listed questions comes from Outcome School", async () => {
    expect(await credit([inHouse, fromArticle])).toBe("");
    expect(await credit([])).toBe("");
  });

  it("credits some questions, never all, when part of the list comes from Outcome School", async () => {
    const html = await credit([inHouse, adapted, fromArticle]);
    expect(html).toContain(SENTENCE);
    expect(html).not.toContain("Company-tagged questions are");
    expect(html).toContain("Outcome School");
    expect(html).toContain("(Apache 2.0)");
    expect(html).toContain("imply no affiliation");
  });

  it("uses the same sentence when every listed question comes from Outcome School", async () => {
    expect(await credit([adapted, { ...adapted, id: "adapted-2" }])).toBe(await credit([inHouse, adapted]));
    expect(await credit([adapted])).toContain(SENTENCE);
  });

  it("a question list carries the credit only when it lists an adapted question", async () => {
    const list = (questions: LibraryQuestion[]) =>
      renderHtml(createElement(QuestionList, { questions, title: "Questions" }));
    expect(await list([inHouse])).not.toContain("Outcome School");
    expect(await list([inHouse, adapted])).toContain(SENTENCE);
  });
});

describe("TopicQuestions", () => {
  it("renders nothing for a page with no tagged question", async () => {
    topicQuestions.list = [];
    expect(await renderHtml(createElement(TopicQuestions, { href: "/system-design/patterns/caching" }))).toBe("");
  });

  it("lists the tagged questions under a neutral heading, locked where asked", async () => {
    topicQuestions.list = [parent];
    const open = await renderHtml(createElement(TopicQuestions, { href: "/system-design/patterns/caching" }));
    expect(open).toContain("Practice questions on this topic");
    // The heading never claims a company asked or reported the question.
    expect(open).not.toMatch(/Asked in interviews|Reported in interviews/);
    expect(open).toContain("Design a chat app");
    expect(open).toContain(SECRET);
    const locked = await renderHtml(
      createElement(TopicQuestions, { href: "/system-design/patterns/caching", locked: () => true })
    );
    expect(locked).toContain("Design a chat app");
    expect(locked).not.toContain(SECRET);
    expect(locked).not.toContain(FOLLOW_SECRET);
  });
});

describe("practice mode", () => {
  const html = (practice: boolean) =>
    renderHtml(
      createElement(
        InterviewQuestions,
        { practice } as React.ComponentProps<typeof InterviewQuestions>,
        questionItems([parent, followUp])
      )
    );

  it("gives a practice list its toggle, toolbar and a timer slot per question", async () => {
    const out = await html(true);
    expect(out).toContain("data-qa-practice=");
    expect(out).toContain("data-qa-practice-bar=");
    expect(out).toContain('data-qa-id="design-chat"');
    expect(out.match(/data-qa-practice-slot/g)).toHaveLength(1);
    expect(out.match(/data-qa-answer/g)).toHaveLength(1);
    // The toggle stays hidden until its island loads, so the page never shows a button that does nothing.
    expect(out).toMatch(
      /<button[^>]*data-qa-practice="true"[^>]*hidden|<button[^>]*hidden[^>]*data-qa-practice="true"/
    );
  });

  it("leaves other lists without the toggle", async () => {
    const out = await html(false);
    expect(out).not.toContain("data-qa-practice=");
    expect(out).not.toContain("data-qa-practice-bar");
  });
});

// Company tags (governance T-030): a tag says "Reported at" only with a basis in the data, the licensed Outcome School
// source or reportedVia links; every other tag reads "Practice for" and never "reported".
describe("company tag basis", () => {
  // A real company from content/companies/companies.yaml, which questionItems resolves.
  const tagged: LibraryQuestion = { ...fixture, id: "tagged", companies: ["anthropic"] };
  const render = (questions: LibraryQuestion[]) =>
    renderHtml(createElement(InterviewQuestions, null, questionItems(questions)));

  it("words our own question as practice, never as reported", async () => {
    const html = await render([tagged]);
    expect(html).toContain("Practice for");
    expect(html).not.toMatch(/reported|asked at/i);
    expect(html).toContain('data-company-basis="representative"');
  });

  it("keeps 'Reported at' for an Outcome School question", async () => {
    const html = await render([{ ...tagged, source: "outcome-school" }]);
    expect(html).toContain("Reported at");
    expect(html).not.toContain("Practice for");
  });

  it("shows the reportedVia links of a reported question", async () => {
    const report = { title: "Acme interview write-up", url: "https://blog.example.com/acme" };
    const html = await render([{ ...tagged, reportedVia: [report] }]);
    expect(html).toContain("Reported at");
    expect(html).toContain("Reported via:");
    expect(html).toContain(report.url);
  });

  it("labels each follow-up by its own basis", async () => {
    const follow: LibraryQuestion = { ...followUp, companies: ["anthropic"], parent: { id: "tagged", q: tagged.q } };
    const html = await render([{ ...tagged, source: "outcome-school", followUps: [follow] }, follow]);
    expect(html).toContain("Reported at");
    expect(html).toContain("Practice for");
  });
});
