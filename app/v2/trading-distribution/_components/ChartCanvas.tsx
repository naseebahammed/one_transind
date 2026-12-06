"use client";

import { memo, useEffect, useRef } from "react";
import Chart from "../_lib/chart.min.js";
import { formatCompact, formatNumber } from "../_lib/format";

export interface ChartCanvasProps {
  type: "bar" | "line" | "doughnut" | "pie" | "scatter";
  data: Record<string, unknown>;
  options?: Record<string, unknown>;
  pctTooltip?: boolean;
  tall?: boolean;
  height?: number;
}

type ChartInstance = {
  data: Record<string, unknown>;
  update: (mode?: string) => void;
  destroy: () => void;
};

type ChartMeta = {
  type: ChartCanvasProps["type"];
  data: Record<string, unknown>;
  options: Record<string, unknown> | undefined;
  pctTooltip: boolean;
  multiDataset: boolean;
};

function buildChartOptions(
  type: ChartCanvasProps["type"],
  multiDataset: boolean,
  pctTooltip: boolean,
  options?: Record<string, unknown>,
): Record<string, unknown> {
  const baseOptions: Record<string, unknown> = {
    responsive: true,
    maintainAspectRatio: false,
    animation: false,
    plugins: {
      legend: {
        display: multiDataset,
        labels: { boxWidth: 10, font: { size: 11 } },
      },
      tooltip: {
        callbacks: {
          label: (ctx: { dataset: { label?: string; yAxisID?: string }; raw: unknown }) =>
            ` ${ctx.dataset.label ?? ""}: ${
              ctx.dataset.yAxisID === "y1" || pctTooltip
                ? `${Number(ctx.raw).toFixed(2)}%`
                : formatNumber(Number(ctx.raw))
            }`,
        },
      },
    },
    scales:
      type === "doughnut" || type === "pie"
        ? {}
        : {
            y: { ticks: { callback: (v: number) => formatCompact(v) }, grid: { color: "#eef1f6" } },
            x: { grid: { display: false } },
          },
  };
  return options ? { ...baseOptions, ...options } : baseOptions;
}

export const ChartCanvas = memo(function ChartCanvas({
  type,
  data,
  options,
  pctTooltip = false,
  tall,
  height,
}: ChartCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const instanceRef = useRef<ChartInstance | null>(null);
  const metaRef = useRef<ChartMeta | null>(null);

  useEffect(() => {
    return () => {
      if (instanceRef.current) {
        instanceRef.current.destroy();
        instanceRef.current = null;
        metaRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    const el = canvasRef.current;
    if (!el) return;

    const datasets = (data.datasets as Array<Record<string, unknown>> | undefined) ?? [];
    const multiDataset = datasets.length > 1;
    const prev = metaRef.current;

    if (
      instanceRef.current &&
      prev &&
      prev.type === type &&
      prev.options === options &&
      prev.pctTooltip === pctTooltip &&
      prev.multiDataset === multiDataset
    ) {
      if (prev.data !== data) {
        instanceRef.current.data = data;
        instanceRef.current.update("none");
        prev.data = data;
      }
      return;
    }

    if (instanceRef.current) {
      instanceRef.current.destroy();
      instanceRef.current = null;
    }

    const mergedOptions = buildChartOptions(type, multiDataset, pctTooltip, options);
    const ChartCtor = Chart as unknown as new (
      target: HTMLCanvasElement,
      config: { type: string; data: Record<string, unknown>; options: Record<string, unknown> },
    ) => ChartInstance;

    instanceRef.current = new ChartCtor(el, { type, data, options: mergedOptions });
    metaRef.current = { type, data, options, pctTooltip, multiDataset };
  }, [type, data, options, pctTooltip]);

  return (
    <div className={tall ? "ch tall" : "ch"} style={height ? { height } : undefined}>
      <canvas ref={canvasRef} />
    </div>
  );
});
