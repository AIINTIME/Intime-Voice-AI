"use client";

import { useState } from "react";
import { ArrowUpRight, Phone, Play } from "lucide-react";
import { cn } from "@/lib/utils";

interface AgentTemplate {
  name: string;
  description: string;
  language: string;
  phone: string;
}

interface Sector {
  id: string;
  label: string;
  agents: AgentTemplate[];
}

const SECTORS: Sector[] = [
  {
    id: "edtech",
    label: "EdTech",
    agents: [
      {
        name: "Admissions Inbound Agent",
        description: "Handles inbound admissions queries and counselling",
        language: "English",
        phone: "+91 8011 200301",
      },
      {
        name: "Admissions Outbound Counseling Agent",
        description: "Calls leads to counsel and nudge them through admissions",
        language: "Hindi",
        phone: "+91 8011 200302",
      },
      {
        name: "Fee Reminder Agent",
        description: "Reminds parents and students of upcoming fee due dates",
        language: "Bengali",
        phone: "+91 8011 200303",
      },
      {
        name: "Application Status & FAQ Agent",
        description: "Answers application status and common admission FAQs",
        language: "Arabic",
        phone: "+91 8011 200304",
      },
    ],
  },
  {
    id: "healthcare",
    label: "Healthcare",
    agents: [
      {
        name: "Appointment Booking Agent",
        description: "Books, reschedules, and confirms patient appointments",
        language: "English",
        phone: "+91 8011 200305",
      },
      {
        name: "Patient Reminder & Follow-up Agent",
        description: "Sends visit reminders and post-consultation follow-ups",
        language: "Hindi",
        phone: "+91 8011 200306",
      },
      {
        name: "Symptom Triage & Intake Agent",
        description: "Collects symptoms and routes patients to the right care",
        language: "Bengali",
        phone: "+91 8011 200307",
      },
      {
        name: "Insurance & Billing Query Agent",
        description: "Resolves insurance coverage and billing questions",
        language: "Arabic",
        phone: "+91 8011 200308",
      },
    ],
  },
  {
    id: "real-estate",
    label: "Real Estate",
    agents: [
      {
        name: "Lead Qualification Agent",
        description: "Qualifies inbound property leads by intent and budget",
        language: "English",
        phone: "+91 8011 200309",
      },
      {
        name: "Site Visit Scheduling Agent",
        description: "Coordinates and confirms property site visit slots",
        language: "Hindi",
        phone: "+91 8011 200310",
      },
      {
        name: "Property Inquiry & FAQ Agent",
        description: "Answers property, pricing, and amenity questions",
        language: "Bengali",
        phone: "+91 8011 200311",
      },
      {
        name: "Post-Sale & Possession Update Agent",
        description: "Shares construction and possession status updates",
        language: "Arabic",
        phone: "+91 8011 200312",
      },
    ],
  },
  {
    id: "bfsi",
    label: "BFSI",
    agents: [
      {
        name: "Loan & Credit Card Sales Agent",
        description: "Pitches pre-approved loan and credit card offers",
        language: "English",
        phone: "+91 8011 200313",
      },
      {
        name: "KYC Verification Agent",
        description: "Guides customers through KYC document verification",
        language: "Hindi",
        phone: "+91 8011 200314",
      },
      {
        name: "Account & Balance Query Agent",
        description: "Answers account balance and transaction queries",
        language: "Bengali",
        phone: "+91 8011 200315",
      },
      {
        name: "Fraud Alert & Verification Agent",
        description: "Verifies suspicious transactions with the cardholder",
        language: "Arabic",
        phone: "+91 8011 200316",
      },
    ],
  },
  {
    id: "retail",
    label: "Retail",
    agents: [
      {
        name: "Order Status & Tracking Agent",
        description: "Shares live order status and delivery tracking",
        language: "English",
        phone: "+91 8011 200317",
      },
      {
        name: "Abandoned Cart Recovery Agent",
        description: "Calls shoppers to recover abandoned carts",
        language: "Hindi",
        phone: "+91 8011 200318",
      },
      {
        name: "Customer Support & Returns Agent",
        description: "Handles support queries and return/refund requests",
        language: "Bengali",
        phone: "+91 8011 200319",
      },
      {
        name: "Upsell & Cross-sell Agent",
        description: "Recommends complementary products post-purchase",
        language: "Arabic",
        phone: "+91 8011 200320",
      },
    ],
  },
];

function AgentTemplateCard({
  sectorLabel,
  agent,
}: {
  sectorLabel: string;
  agent: AgentTemplate;
}) {
  const telHref = `tel:${agent.phone.replace(/\s+/g, "")}`;

  return (
    <div className="group relative flex flex-col gap-3 rounded-2xl border border-accent-teal-500/25 bg-white/55 p-5 shadow-glass backdrop-blur-md transition-all duration-200 ease-soft hover:border-accent-teal-500/50 dark:border-accent-teal-400/20 dark:bg-base-dark/60 dark:shadow-glass-dark dark:hover:border-accent-teal-400/40">
      <div className="flex items-start justify-between gap-3">
        <div className="flex flex-col gap-2">
          <h3 className="text-sm font-semibold text-ink sm:text-base dark:text-ink-dark">
            {agent.name}
          </h3>
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="rounded-full bg-accent-teal-500/10 px-2.5 py-0.5 text-[11px] font-medium text-accent-teal-700 dark:bg-accent-teal-400/15 dark:text-accent-teal-300">
              {sectorLabel}
            </span>
            <span className="rounded-full bg-accent-teal-500/10 px-2.5 py-0.5 text-[11px] font-medium text-accent-teal-700 dark:bg-accent-teal-400/15 dark:text-accent-teal-300">
              {agent.language}
            </span>
          </div>
        </div>

        <div className="flex shrink-0 flex-col items-end gap-1.5">
          <button
            type="button"
            aria-label={`Play demo for ${agent.name}`}
            className="flex h-8 w-8 items-center justify-center rounded-lg bg-accent-teal-500 shadow-neu-raised-sm transition-all duration-200 ease-soft hover:shadow-neu-raised active:shadow-neu-pressed dark:shadow-none dark:hover:shadow-none"
          >
            <Play className="h-3.5 w-3.5 fill-base-dark text-base-dark" />
          </button>
          <button
            type="button"
            aria-label={`Expand details for ${agent.name}`}
            className="flex h-6 w-6 items-center justify-center rounded-lg border border-ink/10 bg-white/40 transition-all duration-200 ease-soft hover:border-accent-teal-500/40 dark:border-white/10 dark:bg-white/5 dark:hover:border-accent-teal-400/40"
          >
            <ArrowUpRight className="h-3 w-3 text-ink-muted dark:text-ink-dark-muted" />
          </button>
        </div>
      </div>

      <p className="text-xs leading-snug text-ink-muted sm:text-sm dark:text-ink-dark-muted">
        {agent.description}
      </p>

      <a
        href={telHref}
        className="mt-1 flex w-full items-center justify-center gap-2 rounded-xl border border-accent-teal-500/40 bg-transparent px-4 py-2.5 text-sm font-bold text-accent-teal-700 transition-all duration-200 ease-soft hover:border-accent-teal-500 hover:shadow-[0_0_18px_rgba(20,184,166,0.35)] dark:border-accent-teal-400/40 dark:text-accent-teal-300 dark:hover:border-accent-teal-400 dark:hover:shadow-[0_0_18px_rgba(45,212,191,0.35)]"
      >
        <Phone className="h-3.5 w-3.5" />
        {agent.phone}
      </a>
    </div>
  );
}

export function AgentTemplates() {
  const [active, setActive] = useState(0);
  const sector = SECTORS[active];

  return (
    <section className="relative flex w-full flex-col items-center gap-6 overflow-hidden px-6 py-16">
      <div className="pointer-events-none absolute inset-0 bg-grid-pattern-faint bg-grid-lg [mask-image:linear-gradient(to_bottom,transparent,black_20%,black_80%,transparent)] dark:bg-grid-pattern-faint-dark" />

      <div className="relative flex w-full max-w-6xl flex-col items-center gap-6">
        <div className="flex shrink-0 flex-col items-center gap-1.5 rounded-[2rem] px-8 py-5 text-center">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-ink [filter:drop-shadow(0_1px_2px_rgba(255,255,255,0.9))_drop-shadow(0_0_10px_rgba(255,255,255,0.6))] sm:text-sm dark:text-ink-dark dark:[filter:drop-shadow(0_1px_2px_rgba(0,0,0,0.9))_drop-shadow(0_0_10px_rgba(0,0,0,0.6))]">
            Agent Templates
          </p>
          <h2 className="font-display text-2xl font-semibold text-ink [filter:drop-shadow(0_1px_2px_rgba(255,255,255,0.9))_drop-shadow(0_0_10px_rgba(255,255,255,0.6))] sm:text-3xl dark:text-ink-dark dark:[filter:drop-shadow(0_1px_2px_rgba(0,0,0,0.9))_drop-shadow(0_0_10px_rgba(0,0,0,0.6))]">
            Ready-made voice agents, by industry
          </h2>
        </div>

        <div className="flex shrink-0 flex-wrap justify-center gap-1 rounded-xl bg-base p-1 shadow-neu-pressed dark:bg-base-dark dark:shadow-neu-pressed-dark">
          {SECTORS.map((s, i) => (
            <button
              key={s.id}
              type="button"
              onClick={() => setActive(i)}
              className={cn(
                "rounded-lg px-4 py-2 text-sm font-medium transition-all duration-200 ease-soft",
                active === i
                  ? "bg-gradient-accent text-white shadow-neu-raised-sm dark:shadow-none"
                  : "text-ink-muted hover:text-ink dark:text-ink-dark-muted dark:hover:text-ink-dark"
              )}
            >
              {s.label}
            </button>
          ))}
        </div>

        <div
          key={sector.id}
          className="grid w-full grid-cols-1 gap-4 animate-fade-slide-in sm:grid-cols-2"
        >
          {sector.agents.map((agent) => (
            <AgentTemplateCard
              key={agent.name}
              sectorLabel={sector.label}
              agent={agent}
            />
          ))}
        </div>
      </div>
    </section>
  );
}
