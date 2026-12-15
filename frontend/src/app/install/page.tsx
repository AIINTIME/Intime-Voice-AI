"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import Image from "next/image";
import Link from "next/link";
import { ArrowRight, Check, Download, EllipsisVertical, MonitorSmartphone, Share, SquarePlus } from "lucide-react";
import { LoginBackdrop } from "../login/login-backdrop";
import { initInstallPrompt, isStandalone, promptInstall, useInstallState } from "@/features/pwa/install-prompt";

/**
 * "Install the app" (PWA) for app.hiandhello.ai. Opened from the website footer's "Install app" button, which can't install anything
 * itself: a web app is installed from its own host. It needs no login. Where the browser offers a real install prompt we use it;
 * everywhere else (iPhone/iPad, Safari, Firefox) we show the steps that browser actually has.
 */
type Env = "ios" | "safari-mac" | "firefox-desktop" | "other";

function detectEnv(): Env {
  const ua = navigator.userAgent;
  const iOS = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  if (iOS) return "ios";
  if (/Firefox\//.test(ua) && !/Android|Mobile/.test(ua)) return "firefox-desktop";
  if (/Safari\//.test(ua) && !/Chrome|Chromium|Edg|OPR|Android/.test(ua)) return "safari-mac";
  return "other";
}

const noSubscribe = () => () => {};

const Step = ({ icon, children }: { icon: React.ReactNode; children: React.ReactNode }) => (
  <li className="flex items-start gap-3 text-[15px] leading-snug text-slate-600">
    <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#ddf4e9] text-[#1b4d35]">{icon}</span>
    <span className="pt-1">{children}</span>
  </li>
);

export default function InstallPage() {
  const { canPrompt, installed } = useInstallState();
  // Read from the browser without setState-in-effect; the server render (and hydration) sees null / false.
  const env = useSyncExternalStore<Env | null>(noSubscribe, detectEnv, () => null);
  const standalone = useSyncExternalStore(noSubscribe, isStandalone, () => false);
  const [done, setDone] = useState(false);

  useEffect(() => {
    initInstallPrompt();
  }, []);

  const isInstalled = standalone || installed || done;
  const btn = "inline-flex h-[52px] items-center justify-center gap-2.5 rounded-full px-8 text-[16px] font-bold transition";

  return (
    <main className="relative flex min-h-screen w-full items-center justify-center overflow-hidden px-4 py-10 font-sans">
      <div className="aurora" aria-hidden="true">
        <i />
        <i />
        <i />
        <i />
      </div>
      <LoginBackdrop />

      <section
        aria-labelledby="install-title"
        className="relative z-10 w-full max-w-[520px] rounded-[32px] border border-white/90 bg-white/70 px-7 py-9 shadow-[0_30px_80px_-20px_rgba(41,123,85,0.35),0_8px_24px_rgba(41,123,85,0.08),inset_0_1px_0_#fff] backdrop-blur-2xl sm:px-10"
      >
        <div className="relative mx-auto h-12 w-[170px]">
          <Image src="/brand/hi-hello-logo-nav.png" alt="Hi & Hello" fill sizes="170px" className="object-contain" priority />
        </div>

        <h1 id="install-title" className="mt-7 text-center text-[28px] font-semibold leading-tight tracking-tight text-[#0c1c15]">
          {isInstalled ? "Hi & Hello is installed" : "Install the Hi & Hello app"}
        </h1>
        <p className="mx-auto mt-3 max-w-[420px] text-center text-[16px] leading-snug text-slate-500">
          {isInstalled
            ? "You can open it from your desktop, taskbar or home screen, in its own window."
            : "Open Hi & Hello in its own window, straight from your desktop or home screen. It is the same app and the same account, just one tap away."}
        </p>

        {!isInstalled && canPrompt && (
          <div className="mt-8 flex flex-col items-center gap-3">
            <button
              type="button"
              onClick={async () => setDone(await promptInstall())}
              className={`${btn} bg-gradient-to-br from-[#1b4d35] to-[#102d1f] text-white shadow-[0_10px_24px_rgba(16,45,31,0.3)] hover:brightness-110`}
            >
              <Download className="h-[18px] w-[18px]" aria-hidden="true" />
              Install app
            </button>
          </div>
        )}

        {!isInstalled && !canPrompt && env && (
          <ol className="mx-auto mt-8 grid max-w-[420px] gap-4">
            {env === "ios" && (
              <>
                <Step icon={<Share className="h-4 w-4" aria-hidden="true" />}>In Safari, tap the <strong>Share</strong> button.</Step>
                <Step icon={<SquarePlus className="h-4 w-4" aria-hidden="true" />}>Choose <strong>Add to Home Screen</strong>, then tap <strong>Add</strong>.</Step>
              </>
            )}
            {env === "safari-mac" && (
              <Step icon={<SquarePlus className="h-4 w-4" aria-hidden="true" />}>In the menu bar choose <strong>File</strong>, then <strong>Add to Dock</strong>.</Step>
            )}
            {env === "firefox-desktop" && (
              <Step icon={<MonitorSmartphone className="h-4 w-4" aria-hidden="true" />}>
                Firefox on a computer can&apos;t install web apps. Open this page in <strong>Chrome</strong> or <strong>Edge</strong> to install it.
              </Step>
            )}
            {env === "other" && (
              <>
                <Step icon={<MonitorSmartphone className="h-4 w-4" aria-hidden="true" />}>
                  On a computer, click the <strong>install icon</strong> at the right end of the address bar.
                </Step>
                <Step icon={<EllipsisVertical className="h-4 w-4" aria-hidden="true" />}>
                  Or open the browser menu and choose <strong>Install Hi &amp; Hello</strong> (on a phone, <strong>Add to Home screen</strong>).
                </Step>
              </>
            )}
          </ol>
        )}

        {isInstalled && (
          <p className="mt-6 flex items-center justify-center gap-2 text-[15px] font-medium text-emerald-600">
            <Check className="h-5 w-5" aria-hidden="true" />
            Ready to use
          </p>
        )}

        <div className="mt-8 flex flex-col items-center gap-3">
          <Link
            href="/dashboard"
            className={`${btn} ${isInstalled || !canPrompt ? "bg-gradient-to-br from-[#1b4d35] to-[#102d1f] text-white shadow-[0_10px_24px_rgba(16,45,31,0.3)] hover:brightness-110" : "border border-slate-200 bg-white/80 text-[#0c1c15] hover:bg-white"} h-[48px] text-[15px]`}
          >
            {isInstalled ? "Open the app" : "Continue in the browser"}
            <ArrowRight className="h-[18px] w-[18px]" aria-hidden="true" />
          </Link>
        </div>
      </section>
    </main>
  );
}
