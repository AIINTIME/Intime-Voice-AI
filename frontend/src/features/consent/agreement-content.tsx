import { siteHref } from "@/lib/hosts";
import type { ReactNode } from "react";

/**
 * The text of the "Corporate / Business User Consent & Declaration" for Hi & Hello. One copy, used by the sign-in
 * screen and by the profile's "View agreement" dialog, so they can never drift apart.
 *
 * If the wording changes materially, also bump CONSENT_VERSION in backend/app/models/user.py: everyone is then asked
 * to accept again.
 */

const linkCls =
  "font-semibold text-[#1646c9] underline decoration-[#1646c9]/30 underline-offset-2 transition hover:decoration-[#1646c9]";

function PolicyLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a href={siteHref(href)} target="_blank" rel="noopener noreferrer" className={linkCls}>
      {children}
    </a>
  );
}

export const AGREEMENT_TITLE = "Corporate / Business User Consent & Declaration";

export function AgreementIntro() {
  return (
    <p>
      By registering or purchasing a subscription to Hi &amp; Hello (operated by Intime IT Services Private Limited, the
      “Company”) on behalf of a company, firm, organisation or other business entity (“Subscriber”), the undersigned
      authorised representative hereby acknowledges and agrees to the following:
    </p>
  );
}

const SECTIONS: { title: string; body: ReactNode }[] = [
  {
    title: "Authorisation and Consent",
    body: (
      <>
        I confirm that I am duly authorised to register and use Hi &amp; Hello on behalf of the Subscriber and to provide
        the necessary consent for the processing of information submitted through the platform.
      </>
    ),
  },
  {
    title: "Data Collection and Processing",
    body: (
      <>
        The Subscriber consents to the collection, access, storage and processing of business information, call and
        message data (including recordings and transcripts), contact lists, knowledge-base documents and other
        information voluntarily submitted through Hi &amp; Hello for providing its services.
      </>
    ),
  },
  {
    title: "AI-Based Processing",
    body: (
      <>
        The Subscriber understands that Hi &amp; Hello uses artificial intelligence and automated technology — including
        speech recognition, language models and speech synthesis — to analyse submitted information and conversations and
        to generate agent responses, summaries, reports and other outputs.
      </>
    ),
  },
  {
    title: "Third-Party Processing",
    body: (
      <>
        The Subscriber acknowledges that information may be processed through authorised third-party AI, speech,
        telephony, cloud and technology service providers, subject to applicable data protection requirements and the
        Company’s <PolicyLink href="/privacy">Privacy Policy</PolicyLink>.
      </>
    ),
  },
  {
    title: "Responsibility for Information",
    body: (
      <>
        The Subscriber confirms that it has the necessary authority and lawful basis to submit the information and
        documents, including personal data relating to its employees, customers, callers, representatives or other
        individuals. The Subscriber shall remain responsible for the accuracy, completeness and lawful submission of such
        information.
      </>
    ),
  },
  {
    title: "Privacy and Data Protection",
    body: (
      <>
        The Subscriber acknowledges that information will be handled in accordance with the Company’s{" "}
        <PolicyLink href="/privacy">Privacy Policy</PolicyLink> and applicable data protection laws. The Subscriber agrees
        to ensure that all necessary notices, permissions and consents — including for calls, messages and call
        recording — are obtained from relevant individuals wherever required.
      </>
    ),
  },
  {
    title: "Subscription and Refund Policy",
    body: (
      <>
        The Subscriber expressly acknowledges that subscription payments are made at its own risk and peril and are
        non-refundable once received by the Company, subject to applicable law. No portion of the subscription payment
        shall be refundable except where required by applicable law.
      </>
    ),
  },
  {
    title: "AI Output Disclaimer",
    body: (
      <>
        The Subscriber understands that AI-generated outputs — including what agents say in calls and messages — may
        contain inaccuracies or omissions and shall independently verify such outputs before using them for business,
        financial, legal, compliance or other decisions.
      </>
    ),
  },
];

/** The eight numbered clauses. */
export function AgreementClauses() {
  return (
    <ol className="space-y-5">
      {SECTIONS.map((s, i) => (
        <li key={s.title} className="flex gap-4">
          <span
            aria-hidden="true"
            className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#4189f5] to-[#10408f] text-[13px] font-bold text-white shadow-[0_6px_14px_rgba(10,37,87,0.22)]"
          >
            {i + 1}
          </span>
          <div className="min-w-0">
            <h3 className="text-[15.5px] font-bold leading-snug text-[#0b1739]">
              <span className="sr-only">{i + 1}. </span>
              {s.title}
            </h3>
            <p className="mt-1 text-[14.5px] leading-relaxed text-slate-600">{s.body}</p>
          </div>
        </li>
      ))}
    </ol>
  );
}

export function AgreementDeclaration() {
  return (
    <div className="rounded-2xl border border-[#d6e3f8] bg-[#eef4ff]/80 p-5">
      <h3 className="text-[12.5px] font-bold uppercase tracking-[0.1em] text-[#1646c9]">Authorised representative declaration</h3>
      <p className="mt-2 text-[14.5px] leading-relaxed text-[#1b2a4e]">
        I confirm that I am authorised to provide this consent on behalf of the Subscriber. I have read, understood and
        accepted the above terms and agree to the applicable <PolicyLink href="/terms">Terms of Service</PolicyLink> and{" "}
        <PolicyLink href="/privacy">Privacy Policy</PolicyLink>.
      </p>
    </div>
  );
}

/** Intro, clauses and declaration, for places that just need to show the whole agreement (the profile's dialog). */
export function AgreementText() {
  return (
    <div className="space-y-5 text-[14.5px] leading-relaxed text-slate-600">
      <AgreementIntro />
      <AgreementClauses />
      <AgreementDeclaration />
    </div>
  );
}
