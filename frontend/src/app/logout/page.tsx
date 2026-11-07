"use client";

import { useEffect } from "react";
import { PageLoader } from "@/components/ui/loader";
import { logout } from "@/lib/auth/api";

/** Pages of the public site a person can be sent back to after signing out. Anything else (an app page, another site, no
 *  referrer) goes to the home page, so this can never bounce someone to a page that would just send them back to /login. */
const RETURN_TO = new Set(["/", "/pricing", "/contact-sales", "/privacy", "/terms", "/cookies", "/dpdp"]);

/**
 * "Log out" for the public site. Its navbar is static HTML (public/landing), which can't reach the backend by itself, so its
 * "Log out" button links here: the app's own logout runs (clears the saved session and revokes the refresh token on the
 * server), then the visitor lands back on the page they pressed it on, now signed out.
 */
export default function LogoutPage() {
  useEffect(() => {
    logout();
    let dest = "/";
    try {
      const ref = document.referrer ? new URL(document.referrer) : null;
      if (ref && ref.origin === window.location.origin && RETURN_TO.has(ref.pathname)) dest = ref.pathname;
    } catch {
      /* no usable referrer: home page */
    }
    // replace, not assign: the back button must not return to this page (which would just sign out again)
    window.location.replace(dest);
  }, []);

  return (
    <div className="flex h-screen w-screen items-center justify-center" role="status" aria-label="Signing out">
      <PageLoader />
    </div>
  );
}
