// Every governance check, in report order. To add one: one import line and one array line in its area's block
// (see governance/README.md "How to extend"). Keep one check per line so parallel additions merge cleanly.
import type { Check } from "../types";

// identity
import gId01 from "./g-id-01-business-identity";
// release
import gRel01 from "./g-rel-01-release-blocks";
// docs
import gDoc00 from "./g-doc-00-registers";
import gDoc01 from "./g-doc-01-risk-reviews";
import gDoc02 from "./g-doc-02-readme-table";

export const CHECKS: Check[] = [
  // identity
  gId01,
  // release
  gRel01,
  // docs
  gDoc00,
  gDoc01,
  gDoc02,
];
