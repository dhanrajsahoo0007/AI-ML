import Link from "next/link";
import { getIconComponent } from "@/lib/icons";
import { INTERVIEW_AREAS } from "@/lib/interview-areas";
import { InterviewQuestions, InterviewQuestion, type QuestionIcons } from "@/components/mdx/interview-qa";
import { AnswerBody } from "@/components/mdx/question-answer";
import { getCompanies, getQuestionsForTopic, type LibraryQuestion, getCategories } from "@/lib/question-bank";

const SOURCE_URL = "https://github.com/pallavi-shekhar/ai-engineering-interview-questions-company-wise";

/**
 * The credit under a question list. Only the questions marked `source: outcome-school` in the question YAML are
 * adapted from Outcome School's list (the rest are written in-house), so the credit is shown only when at least
 * one of the listed `questions` is, and it never claims more than "some".
 */
export function SourceCredit({ questions }: { questions: Pick<LibraryQuestion, "source">[] }) {
  if (!questions.some((q) => q.source === "outcome-school")) return null;
  return (
    <p>
      Some questions are adapted from{" "}
      <a href={SOURCE_URL} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2">
        AI Engineering Interview Questions Company Wise
      </a>{" "}
      by{" "}
      <a
        href="https://outcomeschool.com"
        target="_blank"
        rel="noopener noreferrer"
        className="underline underline-offset-2"
      >
        Outcome School
      </a>{" "}
      (Apache 2.0), compiled from publicly reported interviews. Answers are written by TokensToScale. Company names and
      logos are trademarks of their owners and imply no affiliation.
    </p>
  );
}

// Stands in for a Pro answer on public pages (plan §9.1): the answer text is not in the page at all.
function LockedAnswer() {
  return (
    <p data-premium="answer" className="text-muted-foreground">
      This answer is part of Pro.{" "}
      <Link href="/pricing" className="text-primary underline underline-offset-2">
        See plans
      </Link>
    </p>
  );
}

// Library questions as <InterviewQuestion> elements; `tagOf` labels each one for the topic chips. Answers are
// MDX compiled by AnswerBody (components/mdx/question-answer.tsx). An answer for which `locked` is true is
// replaced by the Pro placeholder and is never compiled, so its text and diagrams are not in the page.
/** The icons a question list shows, rendered here on the server: one per area and one per topic title. */
export function questionIcons(): QuestionIcons {
  const icons: QuestionIcons = {};
  const add = (key: string, name: string) => {
    const Component = getIconComponent(name);
    if (Component) icons[key] = <Component aria-hidden />;
  };
  for (const area of INTERVIEW_AREAS) add(`area:${area.name}`, area.icon);
  for (const c of getCategories()) add(`topic:${c.title}`, c.icon);
  return icons;
}

export function questionItems(
  questions: LibraryQuestion[],
  tagOf?: (q: LibraryQuestion) => string,
  locked?: (q: LibraryQuestion) => boolean
) {
  // Every question carries its area (LLM, GenAI, System Design), shown on the question and used by the Area filter.
  const areas = new Map(getCategories().map((c) => [c.slug, c.group]));
  const companies = new Map(getCompanies().map((c) => [c.slug, { slug: c.slug, name: c.name }]));
  const tags = (q: LibraryQuestion) => q.companies.map((slug) => companies.get(slug)!);
  const answer = (q: LibraryQuestion) => (locked?.(q) ? <LockedAnswer /> : <AnswerBody question={q} />);
  // A follow-up is drawn nested under its question, so it is left out of the top level when that question is in
  // the list. Listed without it (a topic page it is tagged to), it stands alone and names its question.
  const ids = new Set(questions.map((q) => q.id));
  return questions
    .filter((q) => !q.parent || !ids.has(q.parent.id))
    .map((q) => (
      <InterviewQuestion
        key={q.id}
        id={q.id}
        question={q.q}
        category={tagOf?.(q)}
        area={areas.get(q.category)}
        level={q.level}
        companies={tags(q)}
        source={q.source}
        reportedVia={q.reportedVia}
        related={q.related}
        topics={q.topics}
        refs={q.refs}
        followUpTo={q.parent?.q}
        followUps={q.followUps.map((f) => ({
          question: f.q,
          level: f.level,
          companies: tags(f),
          reportedVia: f.reportedVia,
          topics: f.topics,
          answer: answer(f),
        }))}
      >
        {answer(q)}
      </InterviewQuestion>
    ));
}

// A filterable list of library questions.
export function QuestionList({
  questions,
  title,
  tagOf,
  locked,
}: {
  questions: LibraryQuestion[];
  title: string;
  tagOf?: (q: LibraryQuestion) => string;
  locked?: (q: LibraryQuestion) => boolean;
}) {
  if (questions.length === 0) return null;
  // Behavioural answers are spoken stories, so those lists offer practice mode (timer, self-rating, follow-ups).
  const tracks = new Map(getCategories().map((c) => [c.slug, c.track]));
  const practice = questions.every((q) => tracks.get(q.category) === "leadership");
  return (
    <InterviewQuestions
      title={title}
      footer={<SourceCredit questions={questions} />}
      icons={questionIcons()}
      practice={practice}
    >
      {questionItems(questions, tagOf, locked)}
    </InterviewQuestions>
  );
}

// "Practice questions on this topic" at the end of a topic page: the library questions tagged to that page (`topics` in the
// question YAML). The page's own questions, written in its MDX, are listed by the article itself above this.
export function TopicQuestions({ href, locked }: { href: string; locked?: (q: LibraryQuestion) => boolean }) {
  const questions = getQuestionsForTopic(href);
  if (questions.length === 0) return null;
  const titles = new Map(getCategories().map((c) => [c.slug, c.title]));
  return (
    <div data-topic-questions>
      <QuestionList
        questions={questions}
        title="Practice questions on this topic"
        tagOf={(q) => titles.get(q.category) ?? q.category}
        locked={locked}
      />
    </div>
  );
}
