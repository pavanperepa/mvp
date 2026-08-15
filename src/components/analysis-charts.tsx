"use client";

import ReactECharts from "echarts-for-react";
import { formatMonth } from "@/lib/analytics";
import type { CampaignMetric, MonthlyMetric } from "@/types/dashboard";

const STAGES = ["Joined", "Trial", "Interested", "Unreachable / pending", "Negative / disqualified", "Miscellaneous", "Status missing"];
const COLORS: Record<string, string> = {
  Joined: "#0b8f72", Trial: "#43b89b", Interested: "#5b8def", "Unreachable / pending": "#e7a23b",
  "Negative / disqualified": "#d76162", Miscellaneous: "#9aa6b8", "Status missing": "#c8d0dc",
};

export function MonthlyChart({ data }: { data: MonthlyMetric[] }) {
  const option = {
    animationDuration: 500,
    color: ["#2855d9", "#0b8f72", "#7357c6"],
    tooltip: { trigger: "axis", backgroundColor: "#14213a", borderWidth: 0, textStyle: { color: "#fff", fontSize: 12 } },
    legend: { top: 0, right: 0, textStyle: { color: "#657188", fontSize: 11 } },
    grid: { left: 44, right: 18, top: 48, bottom: 34 },
    xAxis: { type: "category", data: data.map((item) => formatMonth(item.month)), axisLine: { lineStyle: { color: "#dfe5ed" } }, axisLabel: { color: "#758196", fontSize: 10, hideOverlap: true } },
    yAxis: { type: "value", minInterval: 1, splitLine: { lineStyle: { color: "#edf0f4" } }, axisLabel: { color: "#758196", fontSize: 10 } },
    series: [
      { name: "Unique leads", type: "line", smooth: 0.3, symbolSize: 7, lineStyle: { width: 3 }, areaStyle: { opacity: 0.06 }, data: data.map((item) => item.uniqueLeads) },
      { name: "Positive intent", type: "line", smooth: 0.3, symbolSize: 6, lineStyle: { width: 2.5 }, data: data.map((item) => item.positiveLeads) },
      { name: "Join signals", type: "line", smooth: 0.3, symbolSize: 5, lineStyle: { width: 2 }, data: data.map((item) => item.joinedSignals) },
    ],
  };
  return <ReactECharts option={option} style={{ height: 330 }} opts={{ renderer: "svg" }} notMerge />;
}

export function CampaignChart({ data }: { data: CampaignMetric[] }) {
  const top = data.slice(0, 10).reverse();
  const option = {
    animationDuration: 500,
    color: STAGES.map((stage) => COLORS[stage]),
    tooltip: { trigger: "axis", axisPointer: { type: "shadow" }, backgroundColor: "#14213a", borderWidth: 0, textStyle: { color: "#fff", fontSize: 11 } },
    legend: { type: "scroll", top: 0, textStyle: { color: "#657188", fontSize: 10 } },
    grid: { left: 154, right: 20, top: 56, bottom: 30 },
    xAxis: { type: "value", minInterval: 1, splitLine: { lineStyle: { color: "#edf0f4" } }, axisLabel: { color: "#758196", fontSize: 10 } },
    yAxis: { type: "category", data: top.map((item) => item.campaign.length > 24 ? `${item.campaign.slice(0, 23)}…` : item.campaign), axisLabel: { color: "#526078", fontSize: 10 } },
    series: STAGES.map((stage) => ({
      name: stage,
      type: "bar",
      stack: "contacts",
      barMaxWidth: 24,
      emphasis: { focus: "series" },
      itemStyle: { borderRadius: stage === "Status missing" ? [0, 4, 4, 0] : 0 },
      data: top.map((item) => item.stageCounts[stage] ?? 0),
    })),
  };
  return <ReactECharts option={option} style={{ height: 410 }} opts={{ renderer: "svg" }} notMerge />;
}

export function CampaignScorecard({ data }: { data: CampaignMetric[] }) {
  return (
    <div className="mt-4 max-h-[390px] overflow-auto rounded-xl border border-[#e3e8f0]">
      <table className="data-table" aria-label="Campaign quality scorecard"><thead><tr><th>Campaign</th><th>Contacts</th><th>Positive</th><th>Join signals</th><th>Unreachable</th><th>Positive rate</th><th>Data confidence</th></tr></thead>
        <tbody>{data.map((campaign) => {
          const confidence = campaign.leadEvents >= 20 && campaign.statusCompleteness >= 0.9 ? "High" : campaign.leadEvents >= 10 && campaign.statusCompleteness >= 0.7 ? "Medium" : "Low";
          return <tr key={campaign.campaign} className="!cursor-default"><td><div className="max-w-60 font-bold text-[#243958]">{campaign.campaign}</div><div className="text-[0.67rem] text-[#7a869a]">{campaign.offer} · {campaign.location}</div></td><td>{campaign.uniqueLeads}</td><td>{campaign.positiveLeads}</td><td>{campaign.joinedSignals}</td><td>{campaign.unreachableOnly}</td><td>{(100 * campaign.positiveRate).toFixed(1)}%</td><td><span className={`rounded-full px-2 py-1 text-[0.66rem] font-bold ${confidence === "High" ? "bg-[#e2f5ef] text-[#08765f]" : confidence === "Medium" ? "bg-[#fff0dc] text-[#a8610c]" : "bg-[#eef1f5] text-[#68758a]"}`}>{confidence}</span></td></tr>;
        })}</tbody>
      </table>
    </div>
  );
}
