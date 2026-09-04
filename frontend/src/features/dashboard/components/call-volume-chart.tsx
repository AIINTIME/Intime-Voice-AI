"use client";

import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from "recharts";
import type { CallVolumePoint } from "@/features/dashboard/api/dashboard";
import { useT } from "@/lib/i18n/language-provider";

export function CallVolumeChart({ data }: { data: CallVolumePoint[] }) {
  const t = useT();
  return (
    <ResponsiveContainer width="100%" height="100%">
      <AreaChart data={data} margin={{ top: 4, right: 4, left: -20, bottom: 0 }}>
        <defs>
          <linearGradient id="inboundFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#3B9EFF" stopOpacity={0.35} />
            <stop offset="100%" stopColor="#3B9EFF" stopOpacity={0} />
          </linearGradient>
          <linearGradient id="outboundFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#7C5CFC" stopOpacity={0.3} />
            <stop offset="100%" stopColor="#7C5CFC" stopOpacity={0} />
          </linearGradient>
        </defs>
        <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="currentColor" className="text-ink/5 dark:text-white/5" />
        <XAxis
          dataKey="time"
          tick={{ fontSize: 11, fill: "#9CA3AF" }}
          axisLine={false}
          tickLine={false}
        />
        <YAxis tick={{ fontSize: 11, fill: "#9CA3AF" }} axisLine={false} tickLine={false} width={28} />
        <Tooltip
          contentStyle={{
            borderRadius: 12,
            border: "1px solid rgba(124,92,252,0.15)",
            background: "rgba(255,255,255,0.92)",
            backdropFilter: "blur(8px)",
            fontSize: 12,
          }}
        />
        <Area
          type="monotone"
          dataKey="inbound"
          stroke="#3B9EFF"
          strokeWidth={2}
          fill="url(#inboundFill)"
          name={t("dashboard.callVolumeChart.inbound", "Inbound")}
        />
        <Area
          type="monotone"
          dataKey="outbound"
          stroke="#7C5CFC"
          strokeWidth={2}
          fill="url(#outboundFill)"
          name={t("dashboard.callVolumeChart.outbound", "Outbound")}
        />
      </AreaChart>
    </ResponsiveContainer>
  );
}
