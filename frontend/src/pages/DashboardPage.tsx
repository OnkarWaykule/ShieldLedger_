import { useEffect, useMemo, useState } from "react";
import { ArrowDownRight, ArrowUpRight, Bell, PiggyBank, Wallet } from "lucide-react";
import { Link } from "react-router-dom";
import type { EChartsOption } from "echarts";
import { apiRequest } from "../api/client";
import { EChart } from "../components/charts/EChart";
import { CountUpINR } from "../components/motion/CountUpINR";
import { Reveal } from "../components/motion/Reveal";
import { StaggerGrid, StaggerItem } from "../components/motion/StaggerGrid";
import { Badge } from "../components/ui/Badge";
import { BudgetProgressBar } from "../components/ui/BudgetProgressBar";
import { Button } from "../components/ui/Button";
import { Card, CardContent, CardHeader, CardTitle } from "../components/ui/Card";
import { MetricCard } from "../components/ui/MetricCard";
import { useTheme } from "../context/ThemeContext";
import { formatINR, formatINRCompact, formatSignedINR } from "../lib/currency";
import type {
  Account,
  AnalyticsSummary,
  BudgetProgress,
  CashflowPoint,
  CategoryBreakdownPoint,
  NotificationItem,
  TransactionListResponse,
} from "../types/api";

export function DashboardPage() {
  const { theme } = useTheme();

  const [summary, setSummary] = useState<AnalyticsSummary | null>(null);
  const [cashflow, setCashflow] = useState<CashflowPoint[]>([]);
  const [categories, setCategories] = useState<CategoryBreakdownPoint[]>([]);
  const [budgets, setBudgets] = useState<BudgetProgress[]>([]);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [recentTx, setRecentTx] = useState<TransactionListResponse["items"]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const [sum, cf, cats, bdg, accs, txs, notifs] = await Promise.all([
          apiRequest<AnalyticsSummary>("/analytics/summary"),
          apiRequest<CashflowPoint[]>("/analytics/cashflow?granularity=month"),
          apiRequest<CategoryBreakdownPoint[]>("/analytics/categories?tx_kind=Expense"),
          apiRequest<BudgetProgress[]>("/budgets/progress"),
          apiRequest<Account[]>("/accounts"),
          apiRequest<TransactionListResponse>("/transactions?limit=5"),
          apiRequest<NotificationItem[]>("/notifications?unread_only=true"),
        ]);
        if (!active) return;
        setSummary(sum);
        setCashflow(cf);
        setCategories(cats);
        setBudgets(bdg);
        setAccounts(accs);
        setRecentTx(txs.items);
        setNotifications(notifs);
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, []);

  const totalBalance = useMemo(
    () => accounts.reduce((acc, a) => acc + Number(a.balance), 0),
    [accounts],
  );

  const successColor = theme === "dark" ? "#46B872" : "#1E6B3D";
  const dangerColor = theme === "dark" ? "#F16B65" : "#C43838";
  const goldColor = theme === "dark" ? "#BBD8F2" : "#0C5459";
  const splitLineColor = theme === "dark" ? "rgba(187, 216, 242, 0.14)" : "#D5DFDA";

  const cashflowOption: EChartsOption = useMemo(
    () => ({
      tooltip: {
        trigger: "axis",
        valueFormatter: (val) => formatINR(Number(val)),
      },
      legend: { data: ["Income", "Expenses"], bottom: 0 },
      grid: { top: 20, left: 12, right: 16, bottom: 52, containLabel: true },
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
      ],
    }),
    [cashflow, successColor, dangerColor, splitLineColor],
  );

  const categoryOption: EChartsOption = useMemo(
    () => ({
      tooltip: {
        trigger: "item",
        valueFormatter: (val) => formatINR(Number(val)),
      },
      legend: {
        bottom: 0,
        left: "center",
        width: "92%",
        type: "plain",
        itemWidth: 10,
        itemHeight: 10,
        textStyle: { fontSize: 11 },
      },
      color: [
        theme === "dark" ? "#0C5459" : "#0C5459",
        successColor,
        "#BBD8F2",
        theme === "dark" ? "#E59D35" : "#B87514",
        dangerColor,
        "#AAB7BC",
      ],
      series: [
        {
          type: "pie",
          center: ["50%", "38%"],
          radius: ["38%", "60%"],
          label: { show: false },
          itemStyle: { borderWidth: 2, borderColor: theme === "dark" ? "#1B252D" : "#FFFFFF" },
          data: categories.map((c) => ({
            name: c.category_name,
            value: Number(c.total),
          })),
        },
      ],
    }),
    [categories, goldColor, successColor, dangerColor, theme],
  );

  if (loading) {
    return <p className="text-sm text-ink-secondary">Loading financial dashboard...</p>;
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="type-page-title text-ink">Financial Dashboard</h1>
          <p className="text-sm text-ink-secondary mt-1">
            Overview of your INR cash flow, account balances, budgets, and risk alerts.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Link to="/transactions">
            <Button variant="secondary" size="sm">Add Transaction</Button>
          </Link>
          <Link to="/fraud">
            <Button size="sm">Screen Transaction</Button>
          </Link>
        </div>
      </div>

      <StaggerGrid className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <StaggerItem>
          <MetricCard
            label="Total Income"
            value={<CountUpINR value={summary?.total_income ?? 0} />}
            icon={<ArrowUpRight className="w-5 h-5" />}
          />
        </StaggerItem>
        <StaggerItem>
          <MetricCard
            label="Total Expenses"
            value={<CountUpINR value={summary?.total_expenses ?? 0} />}
            icon={<ArrowDownRight className="w-5 h-5" />}
          />
        </StaggerItem>
        <StaggerItem>
          <MetricCard
            label="Net Savings"
            value={<CountUpINR value={summary?.net_savings ?? 0} />}
            sublabel={`${summary?.savings_rate_pct ?? 0}% savings rate`}
            icon={<PiggyBank className="w-5 h-5" />}
          />
        </StaggerItem>
        <StaggerItem>
          <MetricCard
            label="Account Balance"
            value={<CountUpINR value={totalBalance} />}
            sublabel={`${accounts.length} active account(s)`}
            icon={<Wallet className="w-5 h-5" />}
          />
        </StaggerItem>
      </StaggerGrid>

      <div className="grid lg:grid-cols-3 gap-6">
        <Reveal className="lg:col-span-2">
          <Card>
            <CardHeader>
              <CardTitle>Monthly Cash Flow</CardTitle>
            </CardHeader>
            <CardContent>
              {cashflow.length === 0 ? (
                <p className="text-sm text-ink-muted">No cash flow data yet.</p>
              ) : (
                <EChart option={cashflowOption} />
              )}
            </CardContent>
          </Card>
        </Reveal>

        <Reveal delay={0.08}>
          <Card>
            <CardHeader>
              <CardTitle>Expense Distribution</CardTitle>
            </CardHeader>
            <CardContent>
              {categories.length === 0 ? (
                <p className="text-sm text-ink-muted">No expenses recorded yet.</p>
              ) : (
                <EChart option={categoryOption} />
              )}
            </CardContent>
          </Card>
        </Reveal>
      </div>

      <div className="grid lg:grid-cols-2 gap-6">
        <Reveal>
          <Card>
            <CardHeader>
              <CardTitle>Budget Progress</CardTitle>
              <Link to="/budgets" className="text-xs text-gold hover:underline">
                Manage budgets
              </Link>
            </CardHeader>
            <CardContent className="space-y-4">
              {budgets.length === 0 ? (
                <p className="text-sm text-ink-muted">No monthly budgets configured yet.</p>
              ) : (
                budgets.map((b) => (
                  <div key={b.category_id} className="space-y-1.5">
                    <div className="flex items-center justify-between text-sm">
                      <span className="font-medium text-ink">{b.category_name}</span>
                      <div className="flex items-center gap-2">
                        <span className="text-xs text-ink-secondary financial-num">
                          {formatINR(b.spent)} / {formatINR(b.monthly_limit)}
                        </span>
                        <Badge
                          tone={
                            b.status === "exceeded"
                              ? "danger"
                              : b.status === "warning"
                                ? "warning"
                                : "success"
                          }
                        >
                          {b.utilization_pct}%
                        </Badge>
                      </div>
                    </div>
                    <BudgetProgressBar percentage={b.utilization_pct} status={b.status} />
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        </Reveal>

        <Reveal delay={0.08}>
          <Card>
            <CardHeader>
              <CardTitle>Recent Activity & Alerts</CardTitle>
              <Bell className="w-4 h-4 text-ink-muted" />
            </CardHeader>
            <CardContent className="space-y-3">
              {notifications.slice(0, 3).map((n) => (
                <div
                  key={n.id}
                  className="rounded-btn border border-semantic-warning/40 bg-semantic-warning/10 px-3 py-2 text-xs"
                >
                  <p className="font-semibold text-ink">{n.title}</p>
                  <p className="text-ink-secondary">{n.body}</p>
                </div>
              ))}
              {recentTx.length === 0 ? (
                <p className="text-sm text-ink-muted">No recent transactions.</p>
              ) : (
                recentTx.map((tx) => (
                  <div
                    key={tx.id}
                    className="flex items-center justify-between py-2 border-b last:border-b-0 border-line text-sm"
                  >
                    <div>
                      <p className="font-medium text-ink">{tx.description || tx.payment_method}</p>
                      <p className="text-xs text-ink-muted">{tx.tx_date}</p>
                    </div>
                    <span
                      className={`financial-num ${
                        tx.tx_kind === "Income" ? "text-semantic-success" : "text-ink"
                      }`}
                    >
                      {formatSignedINR(tx.amount, tx.tx_kind)}
                    </span>
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        </Reveal>
      </div>
    </div>
  );
}
