"use client";

import { useEffect } from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { ArrowRight, LogOut } from "lucide-react";
import pricing from "@mockdata/landing/pricing.json";
import { PageLoader } from "@/components/ui/loader";
import { ConsentGate } from "@/features/consent/consent-gate";
import { ConsentPanel } from "@/features/consent/consent-panel";
import { useAuth } from "@/lib/auth/auth-context";
import { COMING_SOON_PATH, homePathFor } from "@/lib/auth/roles";
import { LoginBackdrop } from "../login/login-backdrop";
import { PricingPanel } from "./pricing-panel";
import { ProfileCard } from "./profile-card";

/**
 * Where User accounts land after signing in, until the app is opened to their role (see lib/auth/roles.ts):
 * their profile details, the pricing, and a way to reach the sales team.
 */
/** The "Talk to our team" button follows the Enterprise plan's call to action in pricing.json. */
const contactPlan = pricing.plans.find((p) => p.id === "enterprise") ?? pricing.plans[pricing.plans.length - 1];

export default function ComingSoonPage() {
  const router = useRouter();
  const { status, user, logout } = useAuth();

  useEffect(() => {
    if (status === "unauthenticated") router.replace("/login");
    else if (status === "authenticated" && homePathFor(user) !== COMING_SOON_PATH) router.replace(homePathFor(user));
  }, [status, user, router]);

  if (status !== "authenticated" || !user || homePathFor(user) !== COMING_SOON_PATH) {
    return (
      <div className="flex h-screen w-screen items-center justify-center">
        <PageLoader />
      </div>
    );
  }

  return (
    <ConsentGate>
      <main className="relative min-h-screen w-full overflow-hidden px-4 pb-16 pt-6 font-sans sm:px-6">
        <div className="aurora" aria-hidden="true">
          <i />
          <i />
          <i />
          <i />
        </div>
        <LoginBackdrop />

        <div className="relative z-10 mx-auto w-full max-w-[1040px]">
          <header className="flex items-center justify-between gap-4">
            <div className="relative h-11 w-[160px]">
              <Image src="/brand/hi-hello-logo.png" alt="Hi & Hello" fill sizes="160px" className="object-contain object-left" priority />
            </div>
            <button
              type="button"
              onClick={logout}
              className="inline-flex h-11 items-center justify-center gap-2 rounded-full bg-gradient-to-br from-[#1b4d35] to-[#102d1f] px-6 text-[14.5px] font-bold text-white shadow-[0_10px_24px_rgba(16,45,31,0.3)] transition hover:brightness-110"
            >
              <LogOut className="h-[17px] w-[17px]" aria-hidden="true" />
              Log out
            </button>
          </header>

          <div className="mt-6">
            <ProfileCard user={user} />
          </div>

          <div className="mt-6">
            <ConsentPanel variant="glass" />
          </div>

          <PricingPanel />

          {/* below the pricing: on to the contact page (a full page load, as that page is served by the landing site) */}
          <section aria-labelledby="contact-title" className="mt-12 rounded-[28px] border border-white/90 bg-white/65 px-6 py-10 text-center shadow-[0_24px_60px_-28px_rgba(41,123,85,0.4),inset_0_1px_0_#fff] backdrop-blur-2xl sm:px-10">
            <h2 id="contact-title" className="text-[26px] font-medium leading-tight tracking-tight text-[#101010] sm:text-[32px]">
              Ready to get started? <span className="text-[#2f9d68]">Talk to our team.</span>
            </h2>
            <p className="mx-auto mt-3 max-w-[520px] text-[16px] leading-snug text-slate-500">
              Tell us about your use case and call volume and we&apos;ll connect you with the right person or plan.
            </p>
            <a
              href={contactPlan.ctaHref}
              className="mt-7 inline-flex h-[52px] items-center justify-center gap-2.5 rounded-full bg-gradient-to-br from-[#1b4d35] to-[#102d1f] px-9 text-[16px] font-bold text-white shadow-[0_10px_24px_rgba(16,45,31,0.3)] transition hover:brightness-110"
            >
              {contactPlan.cta}
              <ArrowRight className="h-[18px] w-[18px]" aria-hidden="true" />
            </a>
          </section>
        </div>
      </main>
    </ConsentGate>
  );
}
