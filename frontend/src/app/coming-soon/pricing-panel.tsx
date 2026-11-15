import { Check } from "lucide-react";
import pricing from "@mockdata/landing/pricing.json";

/** Pricing details (read-only). The plans and copy live in "Mockup Data/landing/pricing.json", shared with the website's pricing page. */
export function PricingPanel() {
  const { hero, plans } = pricing;
  return (
    <section aria-labelledby="pricing-title" className="mt-10">
      <div className="text-center">
        <h2 id="pricing-title" className="text-[32px] font-normal leading-[1.08] tracking-tight text-[#101010] sm:text-[44px]">
          {hero.title}
        </h2>
        <p className="mx-auto mt-3 max-w-[560px] text-[16.5px] leading-snug text-slate-500">{hero.sub}</p>
      </div>

      <div className="mt-10 grid grid-cols-1 items-start gap-5 sm:grid-cols-2 lg:grid-cols-4">
        {plans.map((plan) => {
          const featured = "featured" in plan && plan.featured;
          const badge = "badge" in plan ? plan.badge : undefined;
          return (
            <article
              key={plan.id}
              className={
                featured
                  ? "relative rounded-[24px] border-[1.5px] border-[#4189f5] bg-gradient-to-b from-[#f7faff] to-[#eef4ff] px-6 pb-7 pt-8 shadow-[0_22px_50px_-26px_rgba(65,137,245,0.55)]"
                  : "relative rounded-[24px] border border-[#e5e7eb] bg-white px-6 pb-7 pt-8"
              }
            >
              {badge && (
                <span className="absolute -top-3.5 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full bg-gradient-to-br from-[#10408f] to-[#0a2557] px-3.5 py-1 text-[13px] font-semibold text-white shadow-[0_4px_10px_rgba(10,37,87,0.25)]">
                  {badge}
                </span>
              )}
              <h3 className="text-[22px] font-medium tracking-tight text-[#101010]">{plan.name}</h3>
              <p className="mt-2 whitespace-pre-line text-[14.5px] leading-snug text-slate-500">{plan.blurb}</p>
              <ul className="mt-5 grid gap-2.5">
                {plan.features.map((item) => (
                  <li key={item} className="flex gap-2.5 whitespace-pre-line text-[14.5px] leading-snug text-[#101010]">
                    <Check className="mt-0.5 h-4 w-4 shrink-0 text-[#4189f5]" strokeWidth={3} aria-hidden="true" />
                    {item}
                  </li>
                ))}
              </ul>
              <a
                href={plan.ctaHref}
                className="mt-6 inline-flex h-11 w-full items-center justify-center rounded-full border border-[#4189f5] text-[14.5px] font-semibold text-[#1d4ed8] transition hover:bg-[#eef4ff]"
              >
                {plan.cta}
              </a>
            </article>
          );
        })}
      </div>
    </section>
  );
}
