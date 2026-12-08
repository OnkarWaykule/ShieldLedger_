import { useEffect, useRef } from "react";
import * as echarts from "echarts";
import type { EChartsOption } from "echarts";
import { useReducedMotion } from "framer-motion";
import { useTheme } from "../../context/ThemeContext";

interface EChartProps {
  option: EChartsOption;
  height?: number;
}

export function EChart({ option, height = 280 }: EChartProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<echarts.ECharts | null>(null);
  const { theme } = useTheme();
  const prefersReduced = useReducedMotion();

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const chart = echarts.init(el);
    chartRef.current = chart;

    let rafId = 0;
    const observer = new ResizeObserver(() => {
      if (rafId) window.cancelAnimationFrame(rafId);
      rafId = window.requestAnimationFrame(() => {
        chart.resize();
      });
    });
    observer.observe(el);

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      observer.disconnect();
      chart.dispose();
      chartRef.current = null;
    };
  }, []);

  useEffect(() => {
    const chart = chartRef.current;
    if (!chart) return;

    const textColor = theme === "dark" ? "#BBD8F2" : "#43545A";
    const splitLineColor = theme === "dark" ? "rgba(187, 216, 242, 0.14)" : "#D5DFDA";
    const tooltipBg = theme === "dark" ? "#1B252D" : "#F2F4F3";
    const tooltipText = theme === "dark" ? "#F2F4F3" : "#12181F";

    const mergedOption: EChartsOption = {
      animation: !prefersReduced,
      animationDuration: prefersReduced ? 0 : 1000,
      animationDurationUpdate: prefersReduced ? 0 : 500,
      animationEasing: "cubicOut",
      textStyle: {
        fontFamily: '"Geist", system-ui, sans-serif',
        color: textColor,
      },
      ...option,
      tooltip: {
        backgroundColor: tooltipBg,
        borderColor: splitLineColor,
        textStyle: { color: tooltipText, fontFamily: '"Geist", system-ui, sans-serif' },
        ...(Array.isArray(option.tooltip) ? {} : option.tooltip),
      },
      ...(option.legend && !Array.isArray(option.legend)
        ? {
            legend: {
              ...option.legend,
              textStyle: {
                color: textColor,
                fontFamily: '"Geist", system-ui, sans-serif',
                ...option.legend.textStyle,
              },
            },
          }
        : {}),
    };

    chart.setOption(mergedOption, { notMerge: true });
  }, [option, theme, prefersReduced]);

  return <div ref={containerRef} style={{ height }} className="w-full overflow-hidden" />;
}
