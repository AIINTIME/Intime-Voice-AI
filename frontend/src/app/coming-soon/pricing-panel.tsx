import { Check } from "lucide-react";
import pricing from "@mockdata/landing/pricing.json";

/** Pricing details (read-only). The numbers and copy live in "Mockup Data/landing/pricing.json", shared with the website's pricing page. */
export function PricingPanel() {
  const { hero, plan, enterprise } = pricing;
  return (
    <section aria-labelledby="pricing-title" className="mt-10">
      <div className="text-center">
        <p className="inline-flex items-center gap-2 rounded-full border border-[#e5e7eb] bg-white px-3.5 py-1.5 text-[13px] font-medium text-[#101010]">
          <span className="h-[7px] w-[7px] rounded-full bg-emerald-500" aria-hidden="true" />
          {hero.pill}
        </p>
        <h2 id="pricing-title" className="mt-4 text-[32px] font-normal leading-[1.08] tracking-tight text-[#101010] sm:text-[44px]">
          {hero.title} <span className="text-[#4189f5]">{hero.titleAccent}</span>
        </h2>
        <p className="mx-auto mt-3 max-w-[560px] text-[16.5px] leading-snug text-slate-500">{hero.sub}</p>
      </div>

      <div className="mt-10 grid grid-cols-1 items-start gap-5 lg:grid-cols-[1.12fr_0.88fr]">
        <article className="relative rounded-[24px] border-[1.5px] border-[#4189f5] bg-gradient-to-b from-[#f7faff] to-[#eef4ff] px-6 pb-7 pt-8 shadow-[0_22px_50px_-26px_rgba(65,137,245,0.55)] sm:px-8">
          <span className="absolute -top-3.5 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full bg-gradient-to-br from-[#10408f] to-[#0a2557] px-3.5 py-1 text-[13px] font-semibold text-white shadow-[0_4px_10px_rgba(10,37,87,0.25)]">
            {plan.badge}
          </span>
          <p className="text-[13px] font-semibold tracking-[0.1em] text-slate-600">{plan.label}</p>
          <p className="mt-3 flex items-baseline gap-1.5">
            <span className="text-[48px] font-medium leading-none tracking-tight text-[#101010]">{plan.price}</span>
            <span className="text-[16px] text-slate-500">{plan.unit}</span>
          </p>
          <p className="mt-1.5 text-[14px] text-slate-500">{plan.priceNote}</p>
          <p className="mt-4 text-[15px] leading-snug text-slate-600">{plan.blurb}</p>
          <span className="mt-3 inline-block rounded-full bg-[#dbe8ff] px-3 py-1 text-[13px] font-semibold text-[#1d4ed8]">{plan.tag}</span>

          <div className="mt-6 grid gap-6 sm:grid-cols-3 lg:grid-cols-1">
            {plan.groups.map((g) => (
              <div key={g.title} className="border-t border-[#4189f5]/20 pt-5 first:border-t-0 first:pt-0 sm:first:border-t sm:first:pt-5 lg:first:border-t-0 lg:first:pt-0">
                <h3 className="mb-3 text-[12px] font-semibold tracking-[0.1em] text-[#4189f5]">{g.title}</h3>
                <ul className="grid gap-2.5">
                  {g.items.map((it) => (
                    <li key={it} className="flex gap-2.5 text-[15px] leading-snug text-[#101010]">
                      <Check className="mt-0.5 h-4 w-4 shrink-0 text-[#4189f5]" strokeWidth={3} aria-hidden="true" />
                      {it}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
          <p className="mt-6 rounded-[14px] border border-[#e5e7eb] bg-white px-4 py-3 text-center text-[14px] leading-snug text-slate-500">{plan.topup}</p>
        </article>

        <article className="rounded-[24px] border border-[#e5e7eb] bg-white p-6 sm:p-8">
          <p className="text-[13px] font-semibold tracking-[0.1em] text-slate-600">{enterprise.label}</p>
          <h3 className="mt-3.5 text-[24px] font-medium leading-tight tracking-tight text-[#101010]">{enterprise.title}</h3>
          <p className="mt-4 text-[15px] leading-relaxed text-slate-500">{enterprise.text}</p>
        </article>
      </div>
    </section>
  );
}
