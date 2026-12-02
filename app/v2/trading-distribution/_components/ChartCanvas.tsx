"use client";

import { useEffect, useRef } from "react";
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

type ChartInstance = { destroy: () => void };

export function ChartCanvas({ type, data, options, pctTooltip, tall, height }: ChartCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const instanceRef = useRef<ChartInstance | null>(null);

  useEffect(() => {
    const el = canvasRef.current;
    if (!el) return;
    if (instanceRef.current) {
      instanceRef.current.destroy();
      instanceRef.current = null;
    }

    const datasets = (data.datasets as Array<Record<string, unknown>> | undefined) ?? [];
    const baseOptions: Record<string, unknown> = {
      responsive: true,
      maintainAspectRatio: false,
      animation: false,
      plugins: {
        legend: {
          display: datasets.length > 1,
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

    const mergedOptions = options ? { ...baseOptions, ...options } : baseOptions;
    const ChartCtor = Chart as unknown as new (
      target: HTMLCanvasElement,
      config: { type: string; data: Record<string, unknown>; options: Record<string, unknown> },
    ) => ChartInstance;

    instanceRef.current = new ChartCtor(el, { type, data, options: mergedOptions });

    return () => {
      if (instanceRef.current) {
        instanceRef.current.destroy();
        instanceRef.current = null;
      }
    };
  }, [type, data, options, pctTooltip]);

  return (
    <div className={tall ? "ch tall" : "ch"} style={height ? { height } : undefined}>
      <canvas ref={canvasRef} />
    </div>
  );
}
