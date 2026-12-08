import React, { useCallback, useEffect, useState } from "react";
import { Download, Plus, Trash2, Upload } from "lucide-react";
import { ApiError, apiRequest } from "../api/client";
import { Reveal } from "../components/motion/Reveal";
import { Badge } from "../components/ui/Badge";
import { Button } from "../components/ui/Button";
import { Card, CardContent, CardHeader, CardTitle } from "../components/ui/Card";
import { Input } from "../components/ui/Input";
import { formatINR, formatSignedINR } from "../lib/currency";
import type {
  Account,
  Category,
  PaymentMethod,
  Transaction,
  TransactionListResponse,
  TxKind,
} from "../types/api";

const PAYMENT_METHODS: PaymentMethod[] = ["PAYMENT", "TRANSFER", "CASH_OUT", "CASH_IN", "DEBIT"];

export function TransactionsPage() {
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [total, setTotal] = useState(0);
  const [search, setSearch] = useState("");
  const [kindFilter, setKindFilter] = useState<string>("");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [txKind, setTxKind] = useState<TxKind>("Expense");
  const [accountId, setAccountId] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [txDate, setTxDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [amount, setAmount] = useState("50.00");
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("PAYMENT");
  const [description, setDescription] = useState("");

  const loadData = useCallback(async () => {
    const params = new URLSearchParams({ limit: "50", offset: "0" });
    if (search.trim()) params.set("search", search.trim());
    if (kindFilter) params.set("tx_kind", kindFilter);

    const [accs, cats, txs] = await Promise.all([
      apiRequest<Account[]>("/accounts"),
      apiRequest<Category[]>("/categories"),
      apiRequest<TransactionListResponse>(`/transactions?${params.toString()}`),
    ]);
    setAccounts(accs);
    setCategories(cats);
    setTransactions(txs.items);
    setTotal(txs.total);

    if (!accountId && accs.length > 0) {
      setAccountId(accs[0].id);
    }
  }, [search, kindFilter, accountId]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const filteredCategories = categories.filter((c) => c.kind === txKind);

  useEffect(() => {
    if (filteredCategories.length > 0 && !filteredCategories.some((c) => c.id === categoryId)) {
      setCategoryId(filteredCategories[0].id);
    }
  }, [txKind, filteredCategories, categoryId]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    try {
      await apiRequest<Transaction>("/transactions", {
        method: "POST",
        body: JSON.stringify({
          account_id: accountId,
          category_id: categoryId,
          tx_date: txDate,
          tx_kind: txKind,
          amount,
          payment_method: paymentMethod,
          description,
        }),
      });
      setDescription("");
      setNotice("Transaction recorded.");
      await loadData();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to save transaction.");
    }
  };

  const handleDelete = async (id: string) => {
    setError(null);
    try {
      await apiRequest<void>(`/transactions/${id}`, { method: "DELETE" });
      await loadData();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to delete transaction.");
    }
  };

  const handleCsvImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !accountId) return;
    setError(null);
    setNotice(null);
    const formData = new FormData();
    formData.append("account_id", accountId);
    formData.append("file", file);
    try {
      const res = await apiRequest<{ imported_count: number }>("/transactions/import-csv", {
        method: "POST",
        body: formData,
      });
      setNotice(`Imported ${res.imported_count} transaction(s).`);
      await loadData();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "CSV import failed.");
    } finally {
      e.target.value = "";
    }
  };

  const handleCsvExport = async () => {
    const csvText = await apiRequest<string>("/transactions/export-csv");
    const blob = new Blob([csvText], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "shieldledger_transactions.csv";
    a.click();
    URL.revokeObjectURL(url);
  };

  const catName = (id: string) => categories.find((c) => c.id === id)?.name ?? "—";

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="type-page-title text-ink">Transactions</h1>
          <p className="text-sm text-ink-secondary mt-1">
            Manage INR income, expenses, CSV imports, and account balances.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <label className="cursor-pointer inline-flex items-center gap-2 rounded-btn border border-line bg-elevated hover:bg-hover px-3 py-1.5 text-xs font-medium text-ink transition-colors">
            <Upload className="w-3.5 h-3.5 text-gold" />
            <span>Import CSV</span>
            <input type="file" accept=".csv" className="hidden" onChange={handleCsvImport} />
          </label>
          <Button variant="secondary" size="sm" onClick={handleCsvExport}>
            <Download className="w-3.5 h-3.5" />
            Export CSV
          </Button>
        </div>
      </div>

      {error && (
        <div className="rounded-btn bg-semantic-danger/15 border border-semantic-danger/40 px-4 py-2.5 text-sm text-semantic-danger">
          {error}
        </div>
      )}
      {notice && (
        <div className="rounded-btn bg-semantic-success/15 border border-semantic-success/40 px-4 py-2.5 text-sm text-semantic-success">
          {notice}
        </div>
      )}

      <Reveal>
        <Card>
          <CardHeader>
            <CardTitle>Add Transaction</CardTitle>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleCreate} className="grid sm:grid-cols-3 lg:grid-cols-6 gap-3 items-end">
              <div className="space-y-1.5">
                <label className="block text-[0.875rem] font-medium text-ink-secondary">
                  Account
                </label>
                <select
                  value={accountId}
                  onChange={(e) => setAccountId(e.target.value)}
                  className="w-full rounded-btn border px-3 py-2 text-sm bg-elevated border-line text-ink"
                >
                  {accounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name} ({formatINR(a.balance)})
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1.5">
                <label className="block text-[0.875rem] font-medium text-ink-secondary">
                  Kind
                </label>
                <select
                  value={txKind}
                  onChange={(e) => setTxKind(e.target.value as TxKind)}
                  className="w-full rounded-btn border px-3 py-2 text-sm bg-elevated border-line text-ink"
                >
                  <option value="Expense">Expense</option>
                  <option value="Income">Income</option>
                </select>
              </div>
              <div className="space-y-1.5">
                <label className="block text-[0.875rem] font-medium text-ink-secondary">
                  Category
                </label>
                <select
                  value={categoryId}
                  onChange={(e) => setCategoryId(e.target.value)}
                  className="w-full rounded-btn border px-3 py-2 text-sm bg-elevated border-line text-ink"
                >
                  {filteredCategories.map((c) => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
                </select>
              </div>
              <Input label="Date" type="date" value={txDate} onChange={(e) => setTxDate(e.target.value)} required />
              <Input
                label="Amount (₹ INR)"
                type="number"
                step="0.01"
                min="0"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                required
              />
              <div className="space-y-1.5">
                <label className="block text-[0.875rem] font-medium text-ink-secondary">
                  Method
                </label>
                <select
                  value={paymentMethod}
                  onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
                  className="w-full rounded-btn border px-3 py-2 text-sm bg-elevated border-line text-ink"
                >
                  {PAYMENT_METHODS.map((m) => (
                    <option key={m} value={m}>{m}</option>
                  ))}
                </select>
              </div>
              <div className="sm:col-span-2 lg:col-span-5">
                <Input
                  label="Description"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Groceries, Rent..."
                />
              </div>
              <div className="flex justify-end">
                <Button type="submit" className="w-full">
                  <Plus className="w-4 h-4" /> Save
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      </Reveal>

      <Reveal delay={0.06}>
        <Card>
          <CardHeader className="flex-wrap gap-3">
            <CardTitle>Ledger ({total})</CardTitle>
            <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
              <input
                type="search"
                placeholder="Search description..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="flex-1 sm:flex-initial min-w-0 min-h-[44px] sm:min-h-0 rounded-btn border px-3 py-1.5 text-sm bg-elevated border-line text-ink placeholder:text-ink-muted"
              />
              <select
                value={kindFilter}
                onChange={(e) => setKindFilter(e.target.value)}
                className="min-h-[44px] sm:min-h-0 rounded-btn border px-3 py-1.5 text-sm bg-elevated border-line text-ink"
              >
                <option value="">All Kinds</option>
                <option value="Income">Income</option>
                <option value="Expense">Expense</option>
              </select>
            </div>
          </CardHeader>
          <CardContent className="p-0">
            {/* Mobile & Tablet Card Rows (< 1024px) */}
            <div className="lg:hidden divide-y divide-line">
              {transactions.length === 0 ? (
                <p className="px-4 py-6 text-center text-sm text-ink-muted">
                  No transactions match your filters.
                </p>
              ) : (
                transactions.map((tx) => (
                  <div key={tx.id} className="p-4 flex items-start justify-between gap-3">
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge tone={tx.tx_kind === "Income" ? "success" : "neutral"}>
                          {tx.tx_kind}
                        </Badge>
                        <span className="text-sm font-medium text-ink truncate">
                          {catName(tx.category_id)}
                        </span>
                      </div>
                      <p className="text-xs text-ink-secondary truncate">
                        {tx.description || "—"}
                      </p>
                      <p className="text-xs text-ink-muted">
                        {tx.tx_date} · {tx.payment_method}
                      </p>
                    </div>
                    <div className="flex flex-col items-end gap-1 shrink-0">
                      <span
                        className={`text-sm font-semibold financial-num ${
                          tx.tx_kind === "Income" ? "text-semantic-success" : "text-ink"
                        }`}
                      >
                        {formatSignedINR(tx.amount, tx.tx_kind)}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleDelete(tx.id)}
                        className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-btn text-ink-muted hover:text-semantic-danger"
                        aria-label="Delete transaction"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>

            {/* Desktop Table (>= 1024px) */}
            <div className="hidden lg:block overflow-x-auto">
              <table className="w-full text-sm text-left">
              <thead className="bg-elevated text-xs uppercase text-ink-muted">
                <tr>
                  <th className="px-4 py-3">Date</th>
                  <th className="px-4 py-3">Kind</th>
                  <th className="px-4 py-3">Category</th>
                  <th className="px-4 py-3">Method</th>
                  <th className="px-4 py-3">Description</th>
                  <th className="px-4 py-3 text-right">Amount</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {transactions.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-6 text-center text-ink-muted">
                      No transactions match your filters.
                    </td>
                  </tr>
                ) : (
                  transactions.map((tx) => (
                    <tr key={tx.id} className="hover:bg-hover/60 transition-colors">
                      <td className="px-4 py-3 whitespace-nowrap text-ink-secondary">{tx.tx_date}</td>
                      <td className="px-4 py-3">
                        <Badge tone={tx.tx_kind === "Income" ? "success" : "neutral"}>
                          {tx.tx_kind}
                        </Badge>
                      </td>
                      <td className="px-4 py-3 text-ink">{catName(tx.category_id)}</td>
                      <td className="px-4 py-3 text-xs text-ink-muted">{tx.payment_method}</td>
                      <td className="px-4 py-3 text-ink">{tx.description || "—"}</td>
                      <td
                        className={`px-4 py-3 text-right financial-num whitespace-nowrap ${
                          tx.tx_kind === "Income" ? "text-semantic-success" : "text-ink"
                        }`}
                      >
                        {formatSignedINR(tx.amount, tx.tx_kind)}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => handleDelete(tx.id)}
                          className="p-1.5 rounded-btn text-ink-muted hover:text-semantic-danger"
                          aria-label="Delete transaction"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      </Reveal>
    </div>
  );
}
