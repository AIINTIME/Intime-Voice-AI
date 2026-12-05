"use client";

import { useState } from "react";
import { SettingsSection } from "@/features/settings/components/settings-section";
import { Toggle } from "@/features/settings/components/form-field";
import {
  notificationEvents,
  type NotificationChannel,
  type NotificationEvent,
} from "@mock/settings/settings";
import { useT } from "@/lib/i18n/language-provider";

const channels: { key: NotificationChannel; labelKey: string; label: string }[] = [
  { key: "email", labelKey: "settings.notifications.channels.email", label: "Email" },
  { key: "inApp", labelKey: "settings.notifications.channels.inApp", label: "In-app" },
  { key: "slack", labelKey: "settings.notifications.channels.slack", label: "Slack" },
];

const groups = ["Calls", "Agent Studio", "Evaluations", "Campaigns"] as const;

export function NotificationsTab() {
  const t = useT();
  const [events, setEvents] = useState<NotificationEvent[]>(notificationEvents);

  const toggle = (eventType: string, channel: NotificationChannel) => {
    setEvents((prev) =>
      prev.map((e) =>
        e.eventType === eventType
          ? { ...e, channels: { ...e.channels, [channel]: !e.channels[channel] } }
          : e
      )
    );
  };

  const bulkSet = (channel: NotificationChannel, value: boolean) => {
    setEvents((prev) => prev.map((e) => ({ ...e, channels: { ...e.channels, [channel]: value } })));
  };

  return (
    <SettingsSection
      title={t("settings.notifications.title", "Notification preferences")}
      description={t(
        "settings.notifications.description",
        "Event types reuse the same taxonomy as Webhooks — this is the human-facing counterpart."
      )}
      bodyClassName="flex min-h-0 flex-col overflow-y-auto scrollbar-thin"
    >
      <div className="flex shrink-0 flex-col items-stretch justify-end gap-0.5 pb-3 sm:flex-row sm:items-center sm:gap-4">
        {channels.map((c) => (
          <div key={c.key} className="flex items-center gap-2 text-xs text-ink-muted max-sm:gap-3">
            <span className="w-12 text-right font-medium max-sm:w-auto max-sm:flex-1 max-sm:text-left max-sm:text-sm">{t(c.labelKey, c.label)}</span>
            <button
              onClick={() => bulkSet(c.key, true)}
              className="font-medium text-accent-deepblue-600 hover:underline max-sm:px-2 max-sm:py-2.5"
            >
              {t("settings.notifications.all", "All")}
            </button>
            <span>/</span>
            <button
              onClick={() => bulkSet(c.key, false)}
              className="font-medium hover:underline max-sm:px-2 max-sm:py-2.5"
            >
              {t("settings.notifications.none", "None")}
            </button>
          </div>
        ))}
      </div>

      <div className="flex flex-col gap-5">
        {groups.map((group) => {
          const groupEvents = events.filter((e) => e.group === group);
          if (!groupEvents.length) return null;
          return (
            <div key={group}>
              <h4 className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-ink-muted">
                {t(`settings.notifications.groups.${group}`, group)}
              </h4>
              <div className="flex flex-col divide-y divide-ink/5 rounded-xl bg-base shadow-neu-pressed">
                {groupEvents.map((e) => (
                  <div key={e.eventType} className="flex items-center justify-between px-4 py-3 max-sm:flex-col max-sm:items-stretch max-sm:gap-3">
                    <span className="min-w-0 break-words text-sm text-ink">{e.eventType}</span>
                    <div className="flex items-center gap-6 max-sm:flex-wrap max-sm:justify-between max-sm:gap-x-4 max-sm:gap-y-2">
                      {channels.map((c) => (
                        <div key={c.key} className="flex items-center justify-end gap-2 sm:w-12">
                          <span className="text-xs text-ink-muted sm:hidden">{t(c.labelKey, c.label)}</span>
                          <Toggle
                            checked={e.channels[c.key]}
                            onChange={() => toggle(e.eventType, c.key)}
                          />
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </SettingsSection>
  );
}
