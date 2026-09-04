"use client";

import { useState } from "react";
import { SettingsSection } from "@/features/settings/components/settings-section";
import { Toggle } from "@/features/settings/components/form-field";
import {
  notificationEvents,
  type NotificationChannel,
  type NotificationEvent,
} from "@/features/settings/data/settings";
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
      <div className="flex shrink-0 items-center justify-end gap-4 pb-3">
        {channels.map((c) => (
          <div key={c.key} className="flex items-center gap-2 text-xs text-ink-muted dark:text-ink-dark-muted">
            <span className="w-12 text-right font-medium">{t(c.labelKey, c.label)}</span>
            <button
              onClick={() => bulkSet(c.key, true)}
              className="font-medium text-accent-deepblue-600 hover:underline dark:text-accent-deepblue-400"
            >
              {t("settings.notifications.all", "All")}
            </button>
            <span>/</span>
            <button
              onClick={() => bulkSet(c.key, false)}
              className="font-medium hover:underline"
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
              <h4 className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-ink-muted dark:text-ink-dark-muted">
                {t(`settings.notifications.groups.${group}`, group)}
              </h4>
              <div className="flex flex-col divide-y divide-ink/5 rounded-xl bg-base shadow-neu-pressed dark:divide-white/5 dark:bg-base-dark dark:shadow-neu-pressed-dark">
                {groupEvents.map((e) => (
                  <div key={e.eventType} className="flex items-center justify-between px-4 py-3">
                    <span className="text-sm text-ink dark:text-ink-dark">{e.eventType}</span>
                    <div className="flex items-center gap-6">
                      {channels.map((c) => (
                        <div key={c.key} className="flex w-12 justify-end">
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
