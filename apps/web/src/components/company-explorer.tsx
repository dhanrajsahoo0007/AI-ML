"use client";

import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { X } from "lucide-react";
import { CompanyLogo } from "@/components/company-logo";
import { InterviewQuestions, type QuestionIcons } from "@/components/mdx/interview-qa";
import { Eyebrow } from "@/components/ui/editorial";
import { cn } from "@/lib/utils";
import {
  COMPANY_TAG_BASES,
  companyQuestionsHeading,
  companyQuestionsNote,
  type CompanyTagBasis,
} from "@/lib/company-tags";

export interface ExplorerCompany {
  slug: string;
  name: string;
  group: string;
  roles: string;
  loop: string;
  count: number;
  /** Questions tagged with the company, by basis (lib/company-tags.ts). */
  byBasis: Record<CompanyTagBasis, number>;
}

// Logo grid that filters the company-tagged question lists; the choice is kept in ?company=. Questions come in two
// lists under their own headings: reported at the company (a public source says so) and selected for its
// interviews (our own questions, chosen to fit its loop).
export function CompanyExplorer({
  groups,
  companies,
  footer,
  icons,
  lists,
}: {
  groups: string[];
  companies: ExplorerCompany[];
  /** The source credit, shown under the reported list. */
  footer: React.ReactNode;
  /** Area and topic icons for the question list, rendered by the server page. */
  icons?: QuestionIcons;
  /** The question items of each basis, and how many questions each list holds. */
  lists: Record<CompanyTagBasis, { count: number; items: React.ReactNode }>;
}) {
  const [selected, setSelected] = useState("");
  const params = useSearchParams();

  // Follows ?company= so links from the header menu work while already on this page.
  useEffect(() => {
    const slug = params.get("company") ?? "";
    if (companies.some((c) => c.slug === slug)) setSelected(slug);
  }, [companies, params]);

  function choose(slug: string) {
    setSelected(slug);
    const url = new URL(window.location.href);
    if (slug) url.searchParams.set("company", slug);
    else url.searchParams.delete("company");
    window.history.replaceState(null, "", url);
    if (slug) document.getElementById("company-questions")?.scrollIntoView({ behavior: "smooth" });
  }

  const current = companies.find((c) => c.slug === selected);

  return (
    <>
      <div className="space-y-10">
        {groups.map((group) => (
          <section key={group}>
            <Eyebrow className="mb-4">{group}</Eyebrow>
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-4 min-[1600px]:grid-cols-5 min-[2200px]:grid-cols-6">
              {companies
                .filter((c) => c.group === group)
                .map((c) => (
                  <button
                    key={c.slug}
                    type="button"
                    onClick={() => choose(selected === c.slug ? "" : c.slug)}
                    aria-pressed={selected === c.slug}
                    className={cn(
                      "flex items-center gap-3 rounded-xl border p-3.5 text-left transition-colors",
                      selected === c.slug ? "border-ink bg-paper-2" : "border-hairline bg-paper hover:border-ink/30"
                    )}
                  >
                    <span className="flex size-9 shrink-0 items-center justify-center rounded-lg border border-hairline bg-background">
                      <CompanyLogo company={c} className="size-5" />
                    </span>
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-medium text-ink">{c.name}</span>
                      <span className="block text-xs text-muted-foreground">{c.count} questions</span>
                    </span>
                  </button>
                ))}
            </div>
          </section>
        ))}
      </div>

      <div id="company-questions" className="scroll-mt-24">
        {current && (
          <div className="mt-14 rounded-xl border border-hairline bg-paper-2/50 p-6">
            <div className="flex items-start justify-between gap-4">
              <div className="flex items-center gap-3">
                <span className="flex size-11 items-center justify-center rounded-lg border border-hairline bg-background">
                  <CompanyLogo company={current} className="size-6" />
                </span>
                <div>
                  <h2 className="font-display text-2xl leading-tight text-ink">{current.name}</h2>
                  <p className="text-xs text-muted-foreground">{current.group}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => choose("")}
                className="inline-flex items-center gap-1 rounded-full border border-hairline px-3 py-1 text-xs text-ink-2 hover:border-ink/40"
              >
                <X aria-hidden className="size-3.5" />
                All companies
              </button>
            </div>
            <p className="mt-5 text-[15px] leading-relaxed text-ink-2">
              <strong className="text-ink">Roles:</strong> {current.roles}
            </p>
            <p className="mt-3 text-[15px] leading-relaxed text-ink-2">
              <strong className="text-ink">Interview loop (from public accounts):</strong> {current.loop}
            </p>
          </div>
        )}
        {COMPANY_TAG_BASES.map((basis) => {
          const count = current ? current.byBasis[basis] : lists[basis].count;
          if (count === 0) return null;
          return (
            <div key={basis} data-company-list={basis}>
              <InterviewQuestions
                title={companyQuestionsHeading(basis, current?.name)}
                note={companyQuestionsNote(basis)}
                company={selected}
                basis={basis}
                footer={basis === "reported" ? footer : undefined}
                icons={icons}
              >
                {lists[basis].items}
              </InterviewQuestions>
            </div>
          );
        })}
      </div>
    </>
  );
}
