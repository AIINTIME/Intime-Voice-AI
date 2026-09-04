"use client";

import { WidgetsPageHeader, ContentRegion } from "@/features/widgets/components/widgets-shell";
import { useT } from "@/lib/i18n/language-provider";

export default function WidgetMarketplacePage() {
  const t = useT();
  return (
    <>
      <WidgetsPageHeader title={t("widgets.marketplace.title", "Widget Marketplace")} subtitle={t("widgets.title", "Widgets")} />
      <ContentRegion className="flex items-center justify-center px-6 py-5">
        <p className="text-sm text-ink-muted dark:text-ink-dark-muted">
          {t("widgets.marketplace.notAvailable", "Third-party widgets aren't available yet.")}
        </p>
      </ContentRegion>
    </>
  );
}
