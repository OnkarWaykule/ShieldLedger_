export type CurrencySymbol = "$" | "₹" | "€" | "£";
export type ThemeMode = "light" | "dark";
export type TxKind = "Income" | "Expense";
export type PaymentMethod = "PAYMENT" | "TRANSFER" | "CASH_OUT" | "CASH_IN" | "DEBIT";
export type ReviewStatus = "pending" | "confirmed_fraud" | "false_positive";

export interface UserProfile {
  full_name: string;
  preferred_currency: CurrencySymbol;
  theme: ThemeMode;
  default_fraud_threshold: string;
  updated_at: string;
}

export interface User {
  id: string;
  email: string;
  is_active: boolean;
  role: string;
  created_at: string;
  profile: UserProfile | null;
}

export interface TokenResponse {
  access_token: string;
  token_type: "bearer";
  expires_in: number;
  user: User;
}

export interface Account {
  id: string;
  name: string;
  account_type: string;
  currency: CurrencySymbol;
  balance: string;
  is_archived: boolean;
  created_at: string;
  updated_at: string;
}

export interface Category {
  id: string;
  name: string;
  kind: TxKind;
  is_system: boolean;
}

export interface Transaction {
  id: string;
  account_id: string;
  category_id: string;
  tx_date: string;
  tx_kind: TxKind;
  amount: string;
  payment_method: PaymentMethod;
  description: string;
  created_at: string;
  updated_at: string;
}

export interface TransactionListResponse {
  items: Transaction[];
  total: number;
  limit: number;
  offset: number;
}

export interface BudgetProgress {
  category_id: string;
  category_name: string;
  period_month: string;
  monthly_limit: string;
  spent: string;
  remaining: string;
  utilization_pct: number;
  status: "ok" | "warning" | "exceeded";
}

export interface AnalyticsSummary {
  total_income: string;
  total_expenses: string;
  net_savings: string;
  savings_rate_pct: number;
  transaction_count: number;
}

export interface CashflowPoint {
  period: string;
  income: string;
  expenses: string;
  net: string;
}

export interface CategoryBreakdownPoint {
  category_id: string;
  category_name: string;
  total: string;
  share_pct: number;
}

export interface HealthScore {
  score: number;
  savings_rate_pct: number;
  budget_adherence_pct: number;
  status: "excellent" | "good" | "fair" | "needs_attention";
}

export interface FraudScorePayload {
  type: PaymentMethod;
  amount: number;
  oldbalanceOrg: number;
  newbalanceOrig: number;
  oldbalanceDest: number;
  newbalanceDest: number;
  threshold?: number;
}

export interface FraudSignals {
  balance_diff_orig: string;
  balance_diff_dest: string;
  orig_error: string;
  dest_error: string;
  is_orig_drained: boolean;
  amount_to_old_bal_orig: string;
}

export interface FraudPrediction {
  id: string;
  batch_file_id: string | null;
  tx_type: PaymentMethod;
  amount: string;
  oldbalance_org: string;
  newbalance_orig: string;
  oldbalance_dest: string;
  newbalance_dest: string;
  fraud_prob: string;
  threshold_used: string;
  is_flagged: boolean;
  review_status: ReviewStatus;
  model_version: string;
  warnings_json: string[];
  created_at: string;
  signals: FraudSignals | null;
}

export interface FraudPredictionListResponse {
  items: FraudPrediction[];
  total: number;
  limit: number;
  offset: number;
}

export interface FraudBatchResponse {
  batch_file_id: string;
  total_rows: number;
  flagged_count: number;
  avg_probability: number;
  model_version: string;
  preview: FraudPrediction[];
}

export interface FraudAuditLog {
  id: string;
  prediction_id: string;
  actor_user_id: string;
  action: string;
  previous_status: string | null;
  new_status: string | null;
  notes: string;
  created_at: string;
}

export interface NotificationItem {
  id: string;
  kind: "fraud_alert" | "budget_warning" | "system";
  title: string;
  body: string;
  is_read: boolean;
  created_at: string;
}
