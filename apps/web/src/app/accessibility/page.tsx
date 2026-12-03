import { SitePage, pageMetadata } from "@/features/pages";

// The accessibility statement (T-048): target WCAG 2.2 AA, known limits, how to ask for an accessible copy.
export const dynamic = "force-static";

export function generateMetadata() {
  return pageMetadata("accessibility");
}

export default function AccessibilityPage() {
  return <SitePage slug="accessibility" />;
}
