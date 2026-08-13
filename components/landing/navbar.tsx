import Link from "next/link";
import { ThemeToggle } from "@/components/theme-toggle";
import { LogoMark } from "@/components/landing/logo-mark";

const NAV_ITEMS = [
  { label: "Features", href: "#features" },
  { label: "Solutions", href: "#solutions" },
  { label: "Pricing", href: "#pricing" },
  { label: "Contact", href: "#contact" },
];

export function LandingNavbar() {
  return (
    <header className="fixed inset-x-0 top-6 z-50 flex justify-center px-4">
      <div className="flex w-full max-w-4xl items-center justify-between rounded-2xl border border-white/60 bg-white/40 px-5 py-3 shadow-glass backdrop-blur-xl dark:border-white/10 dark:bg-surface-dark/40 dark:shadow-glass-dark">
        <Link href="/" className="flex items-center gap-2.5">
          <LogoMark size={36} />
          <span className="font-display text-lg font-bold tracking-tight text-ink dark:text-ink-dark">
            Omni Bound
          </span>
        </Link>

        <ul className="hidden items-center gap-7 md:flex">
          {NAV_ITEMS.map((item) => (
            <li key={item.href}>
              <Link
                href={item.href}
                className="text-sm font-medium text-ink-muted transition-colors duration-200 ease-soft hover:text-ink dark:text-ink-dark-muted dark:hover:text-ink-dark"
              >
                {item.label}
              </Link>
            </li>
          ))}
        </ul>

        <div className="flex items-center gap-3">
          <ThemeToggle />
          <Link
            href="/dashboard"
            className="rounded-xl bg-base px-5 py-2.5 text-sm font-semibold text-ink shadow-neu-raised-sm transition-all duration-200 ease-soft hover:shadow-neu-raised active:shadow-neu-pressed dark:bg-base-dark dark:text-ink-dark dark:shadow-neu-raised-dark dark:hover:shadow-neu-raised-dark dark:active:shadow-neu-pressed-dark"
          >
            Get Started
          </Link>
        </div>
      </div>
    </header>
  );
}
