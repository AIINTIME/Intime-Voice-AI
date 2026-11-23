import { redirect } from "next/navigation";

// Webhooks live in one place: Integrations → Connect External → Webhook (the real, signed, retried
// delivery engine). This route stays only so old links and bookmarks still land somewhere useful.
export default function DevelopersWebhooksRedirect() {
  redirect("/integrations");
}
