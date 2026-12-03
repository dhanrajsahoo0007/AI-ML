import { Body, Container, Head, Heading, Hr, Html, Link, Preview, Text } from "@react-email/components";
import { createElement as h } from "react";
import { business, SITE_URL } from "../../../config/business";
import { renderEmail, s } from "../../email";
import type { EmailMessage } from "../../email";

// T-044: a request made with "Request a refund or withdraw from the contract" on Account → Billing. Two messages:
//   notice   to the billing address, so the owner can decide it and issue any refund at the merchant of record;
//            Reply-To is the buyer, so a reply reaches them
//   receipt  to the buyer: what we received and when, on a durable medium (the EU online withdrawal function
//            asks for an acknowledgement of receipt). It promises nothing beyond what the refund policy says.
// Transactional, no unsubscribe link. createElement, not JSX (see features/email/AGENTS.md).

export interface RefundRequestEmailProps {
  requestId: string;
  kind: "guarantee" | "withdrawal" | "other";
  note: string | null;
  /** "3 December 2026, 14:05 UTC". */
  receivedAt: string;
  /** "Pro monthly". */
  plan: string;
  /** "Applies until 9 December 2026" or "No longer applies (…)". */
  guarantee: string;
  /** Recipient of the notice's Reply-To: the buyer's account email and name. */
  customerEmail: string;
  customerName: string;
  /** The provider's subscription id, so the owner finds it in the Dodo dashboard. */
  providerSubscriptionId: string;
}

const KIND_LABELS: Record<RefundRequestEmailProps["kind"], string> = {
  guarantee: "Refund under the 7-day money-back guarantee",
  withdrawal: "Withdrawal from the contract",
  other: "Other refund request",
};

/** The message to the billing address. */
export async function refundRequestNoticeEmail(to: string, props: RefundRequestEmailProps): Promise<EmailMessage> {
  const subject = `${KIND_LABELS[props.kind]}: request ${props.requestId}`;
  const { html, text } = await renderEmail(
    frame(
      subject,
      h(Heading, { as: "h1", style: s.h1 }, "New refund or withdrawal request"),
      ...rows(props, true),
      h(
        Text,
        { style: s.text },
        "Decide it and issue any refund in the Dodo Payments dashboard, then close the request (refund_request.status). Reply to this email to answer the customer."
      )
    )
  );
  return {
    to,
    from: `${business.BRAND} <${business.BILLING_EMAIL}>`,
    replyTo: props.customerEmail,
    subject,
    html,
    text,
    template: "refund-request-notice",
  };
}

/** The acknowledgement to the buyer. */
export async function refundRequestReceiptEmail(to: string, props: RefundRequestEmailProps): Promise<EmailMessage> {
  const subject = `We received your request (${KIND_LABELS[props.kind].toLowerCase()})`;
  const { html, text } = await renderEmail(
    frame(
      subject,
      h(Heading, { as: "h1", style: s.h1 }, "We received your request"),
      h(Text, { style: s.text }, `Hi ${props.customerName},`),
      h(Text, { style: s.text }, "This confirms what you sent us from Account → Billing:"),
      ...rows(props, false),
      h(
        Text,
        { style: s.text },
        "Sending the request doesn't cancel your subscription or issue a refund by itself. We'll reply to this email address. Any refund is paid by our reseller, Dodo Payments, to your original payment method, as described in our ",
        h(Link, { href: `${SITE_URL}/legal/refunds`, style: s.link }, "Refund and Cancellation Policy"),
        "."
      )
    )
  );
  return {
    to,
    from: `${business.BRAND} <${business.BILLING_EMAIL}>`,
    replyTo: business.BILLING_EMAIL,
    subject,
    html,
    text,
    template: "refund-request-receipt",
  };
}

function rows(props: RefundRequestEmailProps, forOwner: boolean) {
  const line = (label: string, value: string) =>
    h(Text, { style: { ...s.text, margin: "0 0 8px" } }, h("strong", null, `${label}: `), value);
  return [
    line("Request", KIND_LABELS[props.kind]),
    line("Received", props.receivedAt),
    line("Plan", props.plan),
    line("7-day money-back guarantee", props.guarantee),
    line("Your note", props.note?.trim() ? props.note : "(none)"),
    ...(forOwner
      ? [
          line("Customer", `${props.customerName} <${props.customerEmail}>`),
          line("Dodo subscription", props.providerSubscriptionId),
          line("Request id", props.requestId),
        ]
      : [line("Reference", props.requestId)]),
  ];
}

function frame(preview: string, ...children: ReturnType<typeof h>[]) {
  return h(
    Html,
    { lang: "en" },
    h(Head),
    h(Preview, null, preview),
    h(
      Body,
      { style: s.body },
      h(
        Container,
        { style: s.container },
        h(Text, { style: s.brand }, business.BRAND),
        ...children,
        h(Hr, { style: s.hr }),
        h(
          Text,
          { style: s.footer },
          "Questions? Write to ",
          h(Link, { href: `mailto:${business.BILLING_EMAIL}`, style: s.footerLink }, business.BILLING_EMAIL),
          "."
        )
      )
    )
  );
}
