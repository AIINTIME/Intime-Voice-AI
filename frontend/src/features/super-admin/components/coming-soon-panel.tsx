"use client";

import { Hourglass, ShieldCheck } from "lucide-react";
import { useT } from "@/lib/i18n/language-provider";

/** The empty state of the Super Admin dashboard: a small illustration, the title, a "Coming Soon" pill and one line of
 *  what is coming. Replace this with the real dashboard when it is built. */
export function ComingSoonPanel() {
  const t = useT();
  return (
    <section className="relative flex min-h-0 flex-1 flex-col items-center justify-center overflow-hidden px-6 py-10 text-center">
      {/* soft background waves */}
      <span aria-hidden="true" className="pointer-events-none absolute -left-24 -top-32 h-[420px] w-[620px] rounded-full bg-accent-blue-100/50 blur-3xl" />
      <span aria-hidden="true" className="pointer-events-none absolute -bottom-40 -right-24 h-[420px] w-[720px] rounded-full bg-accent-blue-100/60 blur-3xl" />

      {/* illustration: a window with an icon, a status tile and a few sparks */}
      <div className="relative h-[250px] w-[420px] max-w-full" aria-hidden="true">
        <span className="absolute right-[26px] top-0 h-[22px] w-[3px] -rotate-[8deg] rounded-full bg-accent-blue-500" />
        <span className="absolute right-[6px] top-[12px] h-[16px] w-[3px] rotate-[48deg] rounded-full bg-accent-blue-500" />
        <span className="absolute right-[-6px] top-[38px] h-[3px] w-[18px] rounded-full bg-accent-blue-500" />

        <div className="glass-card absolute left-0 top-[34px] h-[210px] w-[390px] max-w-[calc(100%-30px)] rounded-[28px] p-3">
          <div className="relative h-full w-full overflow-hidden rounded-[20px] bg-white/70 shadow-[inset_0_1px_0_#fff]">
            <div className="absolute left-4 top-3 flex gap-2">
              <i className="h-3 w-3 rounded-full bg-accent-blue-400" />
              <i className="h-3 w-3 rounded-full bg-accent-blue-400" />
              <i className="h-3 w-3 rounded-full bg-accent-blue-400" />
            </div>
            <div className="absolute left-4 top-[58px] flex w-[90px] flex-col gap-2.5">
              <i className="h-2 w-[80px] rounded-full bg-accent-blue-100" />
              <i className="h-2 w-[62px] rounded-full bg-accent-blue-100" />
              <i className="h-2 w-[70px] rounded-full bg-accent-blue-100" />
              <i className="h-2 w-[34px] rounded-full bg-accent-blue-100" />
            </div>
            <div className="absolute right-4 top-[48px] flex w-[92px] flex-col gap-3">
              <i className="h-[34px] rounded-xl bg-accent-blue-100/70" />
              <i className="h-[34px] rounded-xl bg-accent-blue-100/70" />
            </div>
            <div className="absolute left-1/2 top-[34px] flex -translate-x-1/2 flex-col items-center gap-3">
              <ShieldCheck size={62} strokeWidth={1.5} className="text-accent-blue-400" />
              <span className="rounded-full bg-accent-blue-100/80 px-4 py-1.5 text-[15px] font-semibold text-accent-blue-700">
                {t("superAdmin.comingSoon.badge", "Super Admin")}
              </span>
            </div>
          </div>
        </div>

        <div className="glass-card absolute bottom-0 right-0 flex h-[76px] w-[76px] rotate-[6deg] items-center justify-center rounded-[22px]">
          <Hourglass size={38} strokeWidth={1.8} className="text-accent-blue-600" />
        </div>
      </div>

      <h1 className="relative mt-9 font-display text-[44px] font-bold leading-[1.05] tracking-[-0.03em] text-ink sm:text-[52px]">
        {t("superAdmin.comingSoon.title", "Super Admin Dashboard")}
      </h1>
      <span className="relative mt-5 rounded-full bg-gradient-to-b from-accent-blue-100 to-accent-blue-200/80 px-7 py-2.5 text-[22px] font-bold text-accent-blue-700 shadow-[inset_0_1px_0_rgba(255,255,255,0.8)]">
        {t("superAdmin.comingSoon.pill", "Coming Soon")}
      </span>
      <p className="relative mt-6 max-w-[480px] text-[19px] leading-[1.55] text-ink-muted">
        {t(
          "superAdmin.comingSoon.description",
          "A central workspace to manage all admins and their activity across the platform. Launching soon!"
        )}
      </p>
    </section>
  );
}
