"use client";

import ReactECharts from "echarts-for-react";
import type { CampaignZipCell } from "@/types/dashboard";

function shorten(value: string, length: number): string {
  return value.length > length ? `${value.slice(0, length - 1)}…` : value;
}

export function CampaignZipHeatmap({
  cells,
  selectedZip,
  onCellSelect,
}: {
  cells: CampaignZipCell[];
  selectedZip: string | null;
  onCellSelect: (campaign: string, zipCode: string) => void;
}) {
  const campaignTotals = new Map<string, number>();
  const zipTotals = new Map<string, number>();
  const lookup = new Map<string, number>();
  for (const cell of cells) {
    campaignTotals.set(cell.campaign, (campaignTotals.get(cell.campaign) ?? 0) + cell.uniqueLeads);
    zipTotals.set(cell.zipCode, (zipTotals.get(cell.zipCode) ?? 0) + cell.uniqueLeads);
    lookup.set(`${cell.campaign}\u0000${cell.zipCode}`, cell.uniqueLeads);
  }
  const campaigns = [...campaignTotals].sort((left, right) => right[1] - left[1] || left[0].localeCompare(right[0])).map(([campaign]) => campaign);
  const zipCodes = [...zipTotals].sort((left, right) => right[1] - left[1] || left[0].localeCompare(right[0])).map(([zipCode]) => zipCode);
  const values = campaigns.flatMap((campaign, campaignIndex) => zipCodes.map((zipCode, zipIndex) => [
    zipIndex,
    campaignIndex,
    lookup.get(`${campaign}\u0000${zipCode}`) ?? 0,
  ]));
  const maximum = Math.max(...cells.map((cell) => cell.uniqueLeads), 1);
  const height = Math.min(Math.max(420, 130 + campaigns.length * 31), 820);

  const option = {
    animationDuration: 350,
    tooltip: {
      position: "top",
      backgroundColor: "#14213a",
      borderWidth: 0,
      textStyle: { color: "#fff", fontSize: 12 },
      formatter: (params: { value: [number, number, number] }) => {
        const [zipIndex, campaignIndex, leads] = params.value;
        return `<strong>${campaigns[campaignIndex]}</strong><br/>ZIP ${zipCodes[zipIndex]} · ${leads} CRM lead${leads === 1 ? "" : "s"}`;
      },
    },
    grid: { left: 205, right: 28, top: 24, bottom: 90 },
    xAxis: {
      type: "category",
      data: zipCodes,
      splitArea: { show: true, areaStyle: { color: ["#fafbfc", "#f5f7fa"] } },
      axisLabel: {
        rotate: 48,
        color: (value: string) => value === selectedZip ? "#2855d9" : "#657188",
        fontWeight: (value: string) => value === selectedZip ? 800 : 500,
        fontSize: 10,
      },
      axisLine: { lineStyle: { color: "#dfe5ed" } },
      axisTick: { show: false },
    },
    yAxis: {
      type: "category",
      data: campaigns.map((campaign) => shorten(campaign, 29)),
      splitArea: { show: true, areaStyle: { color: ["#fafbfc", "#f5f7fa"] } },
      axisLabel: { color: "#526078", fontSize: 10, width: 180, overflow: "truncate" },
      axisLine: { lineStyle: { color: "#dfe5ed" } },
      axisTick: { show: false },
    },
    visualMap: {
      min: 0,
      max: maximum,
      calculable: false,
      orient: "horizontal",
      left: "center",
      bottom: 12,
      text: ["More leads", "No leads"],
      textStyle: { color: "#657188", fontSize: 10 },
      inRange: { color: ["#eef2f7", "#cbd9ff", "#6e91f0", "#193d9b"] },
    },
    series: [{
      name: "CRM leads",
      type: "heatmap",
      data: values,
      label: {
        show: true,
        color: "#203554",
        fontSize: 9,
        formatter: (params: { value: [number, number, number] }) => params.value[2] > 0 ? String(params.value[2]) : "",
      },
      emphasis: { itemStyle: { shadowBlur: 10, shadowColor: "rgba(20,33,58,0.28)", borderColor: "#14213a", borderWidth: 1 } },
    }],
  };

  if (!campaigns.length || !zipCodes.length) {
    return <div className="grid min-h-72 place-items-center rounded-2xl bg-[#f7f9fc] text-sm font-semibold text-[#748096]">No campaign and ZIP combinations match these filters.</div>;
  }

  return (
    <div role="img" aria-label="Campaign by ZIP CRM lead heatmap">
      <ReactECharts
        option={option}
        style={{ height }}
        opts={{ renderer: "svg" }}
        notMerge
        onEvents={{
          click: (params: { value?: [number, number, number] }) => {
            if (!params.value) return;
            onCellSelect(campaigns[params.value[1]], zipCodes[params.value[0]]);
          },
        }}
      />
    </div>
  );
}
