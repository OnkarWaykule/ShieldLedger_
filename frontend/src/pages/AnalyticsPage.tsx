import { useCallback, useEffect, useMemo, useState } from "react";
import type { EChartsOption } from "echarts";
import { apiRequest } from "../api/client";
import { EChart } from "../components/charts/EChart";
import { CountUpINR } from "../components/motion/CountUpINR";
import { Reveal } from "../components/motion/Reveal";
import { Badge } from "../components/ui/Badge";
import { Card, CardContent, CardHeader, CardTitle } from "../components/ui/Card";
import { MetricCard } from "../components/ui/MetricCard";
import { useTheme } from "../context/ThemeContext";
import { formatINR, formatINRCompact } from "../lib/currency";
import type {
  AnalyticsSummary,
  CashflowPoint,
  CategoryBreakdownPoint,
  HealthScore,
} from "../types/api";

type Granularity = "day" | "week" | "month" | "year";

export function AnalyticsPage() {
  const { theme } = useTheme();
  const [granularity, setGranularity] = useState<Granularity>("month");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");

  const [summary, setSummary] = useState<AnalyticsSummary | null>(null);
  const [cashflow, setCashflow] = useState<CashflowPoint[]>([]);
  const [expCats, setExpCats] = useState<CategoryBreakdownPoint[]>([]);
  const [incCats, setIncCats] = useState<CategoryBreakdownPoint[]>([]);
  const [health, setHealth] = useState<HealthScore | null>(null);

  const load = useCallback(async () => {
    const range = new URLSearchParams();
    if (startDate) range.set("start_date", startDate);
    if (endDate) range.set("end_date", endDate);
    const rangeQs = range.toString() ? `?${range.toString()}` : "";

    const cfParams = new URLSearchParams(range);
    cfParams.set("granularity", granularity);

    const [sum, cf, exp, inc, hlth] = await Promise.all([
      apiRequest<AnalyticsSummary>(`/analytics/summary${rangeQs}`),
      apiRequest<CashflowPoint[]>(`/analytics/cashflow?${cfParams.toString()}`),
      apiRequest<CategoryBreakdownPoint[]>(
        `/analytics/categories?tx_kind=Expense${range.toString() ? `&${range.toString()}` : ""}`,
      ),
      apiRequest<CategoryBreakdownPoint[]>(
        `/analytics/categories?tx_kind=Income${range.toString() ? `&${range.toString()}` : ""}`,
      ),
      apiRequest<HealthScore>("/analytics/health-score"),
    ]);
    setSummary(sum);
    setCashflow(cf);
    setExpCats(exp);
    setIncCats(inc);
    setHealth(hlth);
  }, [granularity, startDate, endDate]);

  useEffect(() => {
    void load();
  }, [load]);

  const successColor = theme === "dark" ? "#46B872" : "#1E6B3D";
  const dangerColor = theme === "dark" ? "#F16B65" : "#C43838";
  const goldColor = theme === "dark" ? "#BBD8F2" : "#0C5459";
  const splitLineColor = theme === "dark" ? "rgba(187, 216, 242, 0.14)" : "#D5DFDA";

  const trendOption: EChartsOption = useMemo(
    () => ({
      tooltip: {
        trigger: "axis",
        valueFormatter: (val) => formatINR(Number(val)),
      },
      legend: { data: ["Income", "Expenses", "Net"], bottom: 0 },
      grid: { top: 20, left: 12, right: 16, bottom: 54, containLabel: true },
      xAxis: { type: "category", data: cashflow.map((c) => c.period) },
      yAxis: {
        type: "value",
        splitLine: { lineStyle: { color: splitLineColor } },
        axisLabel: { formatter: (val: number) => formatINRCompact(val) },
      },
      series: [
        {
          name: "Income",
          type: "bar",
          data: cashflow.map((c) => Number(c.income)),
          itemStyle: { color: successColor, borderRadius: [4, 4, 0, 0] },
        },
        {
          name: "Expenses",
          type: "bar",
          data: cashflow.map((c) => Number(c.expenses)),
          itemStyle: { color: dangerColor, borderRadius: [4, 4, 0, 0] },
        },
        {
          name: "Net",
          type: "line",
          smooth: true,
          data: cashflow.map((c) => Number(c.net)),
          itemStyle: { color: goldColor },
        },
      ],
    }),
    [cashflow, successColor, dangerColor, goldColor, splitLineColor],
  );

  const buildBarOption = (items: CategoryBreakdownPoint[], color: string): EChartsOption => ({
    tooltip: {
      trigger: "axis",
      valueFormatter: (val) => formatINR(Number(val)),
    },
    grid: { top: 12, left: 8, right: 16, bottom: 24, containLabel: true },
    xAxis: {
      type: "value",
      splitNumber: 3,
      splitLine: { lineStyle: { color: splitLineColor } },
      axisLabel: { hideOverlap: true, formatter: (val: number) => formatINRCompact(val) },
    },
    yAxis: {
      type: "category",
      data: items.map((i) => i.category_name).reverse(),
    },
    series: [
      {
        type: "bar",
        data: items.map((i) => Number(i.total)).reverse(),
        itemStyle: { color, borderRadius: [0, 4, 4, 0] },
      },
    ],
  });

  const healthTone =
    health?.status === "excellent" || health?.status === "good"
      ? "success"
      : health?.status === "fair"
        ? "warning"
        : "danger";

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="type-page-title text-ink">Financial Analytics</h1>
          <p className="text-sm text-ink-secondary mt-1">
            Analyze daily, weekly, monthly, and yearly INR cash flow, category trends, and financial health.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
          <select
            value={granularity}
            onChange={(e) => setGranularity(e.target.value as Granularity)}
            className="min-h-[44px] sm:min-h-0 rounded-btn border px-3 py-1.5 text-sm bg-elevated border-line text-ink"
          >
            <option value="day">Daily</option>
            <option value="week">Weekly</option>
            <option value="month">Monthly</option>
            <option value="year">Yearly</option>
          </select>
          <input
            type="date"
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
            className="min-h-[44px] sm:min-h-0 rounded-btn border px-3 py-1.5 text-sm bg-elevated border-line text-ink"
            aria-label="Start date"
          />
          <input
            type="date"
            value={endDate}
            onChange={(e) => setEndDate(e.target.value)}
            className="min-h-[44px] sm:min-h-0 rounded-btn border px-3 py-1.5 text-sm bg-elevated border-line text-ink"
            aria-label="End date"
          />
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <MetricCard
          label="Financial Health"
          value={`${health?.score ?? 0} / 100`}
          sublabel={`Budget adherence: ${health?.budget_adherence_pct ?? 100}%`}
          icon={health ? <Badge tone={healthTone}>{health.status}</Badge> : undefined}
        />
        <MetricCard
          label="Total Income"
          value={<CountUpINR value={summary?.total_income ?? 0} />}
        />
        <MetricCard
          label="Total Expenses"
          value={<CountUpINR value={summary?.total_expenses ?? 0} />}
        />
        <MetricCard
          label="Net Savings"
          value={<CountUpINR value={summary?.net_savings ?? 0} />}
          sublabel={`${summary?.savings_rate_pct ?? 0}% savings rate`}
        />
      </div>

      <Reveal>
        <Card>
          <CardHeader>
            <CardTitle>Income vs. Expenses & Net Cash Flow ({granularity})</CardTitle>
          </CardHeader>
          <CardContent>
            {cashflow.length === 0 ? (
              <p className="text-sm text-ink-muted">No transactions in the selected range.</p>
            ) : (
              <EChart option={trendOption} height={320} />
            )}
          </CardContent>
        </Card>
      </Reveal>

      <div className="grid lg:grid-cols-2 gap-6">
        <Reveal className="min-w-0">
          <Card>
            <CardHeader>
              <CardTitle>Expenses by Category</CardTitle>
            </CardHeader>
            <CardContent>
              {expCats.length === 0 ? (
                <p className="text-sm text-ink-muted">No expense data.</p>
              ) : (
                <EChart option={buildBarOption(expCats, dangerColor)} height={280} />
              )}
            </CardContent>
          </Card>
        </Reveal>

        <Reveal delay={0.08} className="min-w-0">
          <Card>
            <CardHeader>
              <CardTitle>Income by Category</CardTitle>
            </CardHeader>
            <CardContent>
              {incCats.length === 0 ? (
                <p className="text-sm text-ink-muted">No income data.</p>
              ) : (
                <EChart option={buildBarOption(incCats, successColor)} height={280} />
              )}
            </CardContent>
          </Card>
        </Reveal>
      </div>
    </div>
  );
}
