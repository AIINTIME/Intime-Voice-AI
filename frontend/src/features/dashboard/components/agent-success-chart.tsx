"use client";

import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Cell,
} from "recharts";
import { agentSuccessData } from "@/features/dashboard/data/dashboard";
import { useT } from "@/lib/i18n/language-provider";

const colors = ["#3B9EFF", "#5EA9F5", "#7C5CFC", "#9C87FA", "#5EEAD4"];

export function AgentSuccessChart() {
  const t = useT();
  return (
    <ResponsiveContainer width="100%" height="100%">
      <BarChart
        data={agentSuccessData}
        layout="vertical"
        margin={{ top: 4, right: 16, left: 4, bottom: 0 }}
      >
        <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="currentColor" className="text-ink/5 dark:text-white/5" />
        <XAxis type="number" domain={[0, 100]} tick={{ fontSize: 11, fill: "#9CA3AF" }} axisLine={false} tickLine={false} />
        <YAxis
          type="category"
          dataKey="agent"
          tick={{ fontSize: 11, fill: "#6B7280" }}
          axisLine={false}
          tickLine={false}
          width={150}
        />
        <Tooltip
          cursor={{ fill: "rgba(124,92,252,0.06)" }}
          contentStyle={{
            borderRadius: 12,
            border: "1px solid rgba(124,92,252,0.15)",
            background: "rgba(255,255,255,0.92)",
            backdropFilter: "blur(8px)",
            fontSize: 12,
          }}
        />
        <Bar dataKey="rate" radius={[0, 8, 8, 0]} barSize={16} name={t("dashboard.agentSuccessChart.successRate", "Success Rate %")}>
          {agentSuccessData.map((entry, i) => (
            <Cell key={entry.agent} fill={colors[i % colors.length]} />
          ))}
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}
