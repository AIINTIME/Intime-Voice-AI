import type { AuthUser } from "@/lib/auth/types";

function initials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] ?? "") + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase() || "?";
}

function fmtDate(iso: string | null, withTime = false) {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString(undefined, withTime
    ? { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" }
    : { day: "numeric", month: "short", year: "numeric" });
}

const PROVIDER_LABEL: Record<string, string> = { google: "Google", microsoft: "Microsoft", github: "GitHub" };

function signInMethods(user: AuthUser) {
  const out = user.providers.map((p) => PROVIDER_LABEL[p] ?? p);
  if (user.hasPassword) out.unshift("Email & password");
  return out.length ? out.join(", ") : "—";
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-[12px] font-semibold uppercase tracking-[0.08em] text-slate-400">{label}</dt>
      <dd className="mt-1 truncate text-[15.5px] font-medium text-[#0b1739]">{children}</dd>
    </div>
  );
}

/** The signed-in person's profile: who they are and how their account is set up. */
export function ProfileCard({ user }: { user: AuthUser }) {
  return (
    <section aria-labelledby="profile-title" className="rounded-[28px] border border-white/90 bg-white/65 p-6 shadow-[0_24px_60px_-28px_rgba(37,99,235,0.4),inset_0_1px_0_#fff] backdrop-blur-2xl sm:p-8">
      <div className="flex flex-col gap-6 sm:flex-row sm:items-center">
        {user.avatarUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={user.avatarUrl} alt="" className="h-20 w-20 shrink-0 rounded-full object-cover shadow-[0_10px_24px_rgba(10,37,87,0.25)]" />
        ) : (
          <div
            aria-hidden="true"
            className="flex h-20 w-20 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#4189f5] to-[#10408f] text-[28px] font-bold text-white shadow-[0_10px_24px_rgba(10,37,87,0.25)]"
          >
            {initials(user.name)}
          </div>
        )}
        <div className="min-w-0">
          <p className="inline-flex items-center gap-2 rounded-full border border-white bg-white/80 px-3 py-1 text-[12.5px] font-semibold text-[#1646c9] shadow-[0_4px_14px_rgba(37,99,235,0.1)]">
            <span className={`h-2 w-2 rounded-full ${user.isActive ? "bg-emerald-500" : "bg-slate-400"}`} aria-hidden="true" />
            {user.roleLabel} · {user.isActive ? "Active" : "Inactive"}
          </p>
          <h1 id="profile-title" className="mt-2 truncate text-[28px] font-bold leading-tight tracking-tight text-[#0b1739] sm:text-[32px]">
            {user.name}
          </h1>
          <p className="truncate text-[15.5px] text-slate-500">{user.email}</p>
        </div>
      </div>

      <dl className="mt-7 grid grid-cols-1 gap-x-8 gap-y-5 border-t border-[#d6e3f8] pt-6 sm:grid-cols-2 lg:grid-cols-3">
        <Field label="Full name">{user.name}</Field>
        <Field label="Email">{user.email}</Field>
        <Field label="Email status">{user.emailVerified ? "Verified" : "Not verified"}</Field>
        <Field label="Sign-in method">{signInMethods(user)}</Field>
        <Field label="Last sign-in">{fmtDate(user.lastLoginAt, true)}</Field>
        <Field label="Member since">{fmtDate(user.createdAt)}</Field>
        <Field label="Account ID">
          <span className="font-mono text-[13.5px]" title={user.id}>{user.id}</span>
        </Field>
      </dl>
    </section>
  );
}
