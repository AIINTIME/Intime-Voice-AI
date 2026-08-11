import { WidgetsPageHeader, ContentRegion } from "@/components/widgets/widgets-shell";

export default function WidgetMarketplacePage() {
  return (
    <>
      <WidgetsPageHeader title="Widget Marketplace" subtitle="Widgets" />
      <ContentRegion className="flex items-center justify-center px-6 py-5">
        <p className="text-sm text-ink-muted dark:text-ink-dark-muted">
          Third-party widgets aren&apos;t available yet.
        </p>
      </ContentRegion>
    </>
  );
}
