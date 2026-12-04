// Every governance check, in report order. To add one: one import line and one array line in its area's block
// (see governance/README.md "How to extend"). Keep one check per line so parallel additions merge cleanly.
import type { Check } from "../types";

// identity
import gId01 from "./g-id-01-business-identity";
// ip
import gIp01 from "./g-ip-01-logo-verdicts";
import gIp02 from "./g-ip-02-attributions";
import gIp03 from "./g-ip-03-adapted-originals";
import gIp04 from "./g-ip-04-company-tags";
import gIp05 from "./g-ip-05-licences";
import gIp06 from "./g-ip-06-hotlinks";
// claims
import gCl01 from "./g-cl-01-claims";
// privacy
import gPr01 from "./g-pr-01-storage-keys";
import gPr02 from "./g-pr-02-vendor-hosts";
import gPr03 from "./g-pr-03-tables";
import gPr04 from "./g-pr-04-legal-versions";
import gPr05 from "./g-pr-05-legal-versions-code";
// security
import gSec01 from "./g-sec-01-osv-exceptions";
import gSec02 from "./g-sec-02-security-txt";
import gSec03 from "./g-sec-03-workflow-pinning";
// ops
import gOps01 from "./g-ops-01-migrations";
import gOps02 from "./g-ops-02-production-config";
import gCal01 from "./g-cal-01-calendar";
// release
import gRel01 from "./g-rel-01-release-blocks";
// docs
import gDoc00 from "./g-doc-00-registers";
import gDoc01 from "./g-doc-01-risk-reviews";
import gDoc02 from "./g-doc-02-readme-table";
import gDoc03 from "./g-doc-03-agent-guidance";

export const CHECKS: Check[] = [
  // identity
  gId01,
  // ip
  gIp01,
  gIp02,
  gIp03,
  gIp04,
  gIp05,
  gIp06,
  // claims
  gCl01,
  // privacy
  gPr01,
  gPr02,
  gPr03,
  gPr04,
  gPr05,
  // security
  gSec01,
  gSec02,
  gSec03,
  // ops
  gOps01,
  gOps02,
  gCal01,
  // release
  gRel01,
  // docs
  gDoc00,
  gDoc01,
  gDoc02,
  gDoc03,
];
