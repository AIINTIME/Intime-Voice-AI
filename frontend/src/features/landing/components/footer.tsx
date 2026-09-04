import Link from "next/link";
import {
  Github,
  Linkedin,
  Mail,
  MapPin,
  Phone,
  Twitter,
  Youtube,
} from "lucide-react";
import { LogoMark } from "@/features/landing/components/logo-mark";

const FOOTER_COLUMNS: { title: string; links: { label: string; href: string }[] }[] = [
  {
    title: "Product",
    links: [
      { label: "Features", href: "#features" },
      { label: "Solutions", href: "#solutions" },
      { label: "Pricing", href: "#pricing" },
      { label: "Integrations", href: "#integrations" },
      { label: "Changelog", href: "#changelog" },
    ],
  },
  {
    title: "Company",
    links: [
      { label: "About Us", href: "#about" },
      { label: "Careers", href: "#careers" },
      { label: "Blog", href: "#blog" },
      { label: "Press Kit", href: "#press" },
      { label: "Contact", href: "#contact" },
    ],
  },
  {
    title: "Resources",
    links: [
      { label: "Documentation", href: "#docs" },
      { label: "API Reference", href: "#api" },
      { label: "Case Studies", href: "#case-studies" },
      { label: "Community", href: "#community" },
      { label: "Support Center", href: "#support" },
    ],
  },
  {
    title: "Legal",
    links: [
      { label: "Privacy Policy", href: "#privacy" },
      { label: "Terms of Service", href: "#terms" },
      { label: "Security", href: "#security" },
      { label: "Compliance", href: "#compliance" },
      { label: "Cookie Policy", href: "#cookies" },
    ],
  },
];

const SOCIAL_LINKS = [
  { label: "Twitter", href: "https://twitter.com", icon: Twitter },
  { label: "LinkedIn", href: "https://linkedin.com", icon: Linkedin },
  { label: "GitHub", href: "https://github.com", icon: Github },
  { label: "YouTube", href: "https://youtube.com", icon: Youtube },
];

export function LandingFooter() {
  return (
    <footer className="relative z-10 border-t border-white/10 bg-[linear-gradient(160deg,#0B1740_0%,#151238_45%,#2A1458_100%)] text-ink-dark-muted">
      <div className="mx-auto max-w-6xl px-6 py-16">
        <div className="grid grid-cols-1 gap-12 lg:grid-cols-[1.5fr_repeat(4,1fr)]">
          {/* Brand column */}
          <div className="flex flex-col gap-4">
            <Link href="/" className="flex items-center gap-2.5">
              <LogoMark size={36} />
              <span className="font-display text-lg font-bold tracking-tight text-ink-dark">
                Omni Bound
              </span>
            </Link>
            <p className="max-w-xs text-sm leading-relaxed text-ink-dark-muted">
              Power and automate business calls with human-like, multilingual
              voice AI at zero lag. Built for teams who need reliable
              telephony operations at scale.
            </p>

            <ul className="mt-2 flex flex-col gap-2 text-sm">
              <li className="flex items-center gap-2">
                <Mail size={15} className="text-accent-teal-400" />
                <a
                  href="mailto:hello@omnibound.ai"
                  className="transition-colors duration-200 ease-soft hover:text-ink-dark"
                >
                  hello@omnibound.ai
                </a>
              </li>
              <li className="flex items-center gap-2">
                <Phone size={15} className="text-accent-teal-400" />
                <a
                  href="tel:+18005550142"
                  className="transition-colors duration-200 ease-soft hover:text-ink-dark"
                >
                  +1 (800) 555-0142
                </a>
              </li>
              <li className="flex items-center gap-2">
                <MapPin size={15} className="text-accent-teal-400" />
                <span>San Francisco, CA</span>
              </li>
            </ul>

            <div className="mt-2 flex items-center gap-3">
              {SOCIAL_LINKS.map(({ label, href, icon: Icon }) => (
                <a
                  key={label}
                  href={href}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={label}
                  className="flex h-9 w-9 items-center justify-center rounded-full border border-white/10 bg-white/5 text-ink-dark-muted transition-all duration-200 ease-soft hover:border-accent-teal-400/40 hover:text-accent-teal-400"
                >
                  <Icon size={16} />
                </a>
              ))}
            </div>
          </div>

          {/* Link columns */}
          {FOOTER_COLUMNS.map((column) => (
            <div key={column.title} className="flex flex-col gap-3">
              <h3 className="text-sm font-semibold text-ink-dark">
                {column.title}
              </h3>
              <ul className="flex flex-col gap-2.5">
                {column.links.map((link) => (
                  <li key={link.href}>
                    <Link
                      href={link.href}
                      className="text-sm text-ink-dark-muted transition-colors duration-200 ease-soft hover:text-accent-teal-400"
                    >
                      {link.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>

        {/* Bottom bar */}
        <div className="mt-14 flex flex-col items-center justify-between gap-4 border-t border-white/10 pt-6 text-xs text-ink-dark-muted sm:flex-row">
          <p>&copy; {new Date().getFullYear()} Omni Bound, Inc. All rights reserved.</p>
          <div className="flex items-center gap-6">
            <Link href="#privacy" className="transition-colors duration-200 ease-soft hover:text-ink-dark">
              Privacy
            </Link>
            <Link href="#terms" className="transition-colors duration-200 ease-soft hover:text-ink-dark">
              Terms
            </Link>
            <Link href="#status" className="flex items-center gap-1.5 transition-colors duration-200 ease-soft hover:text-ink-dark">
              <span className="h-1.5 w-1.5 rounded-full bg-status-success" />
              All systems operational
            </Link>
          </div>
        </div>
      </div>
    </footer>
  );
}
