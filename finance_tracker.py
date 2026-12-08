from __future__ import annotations

from datetime import date, timedelta
from typing import Any

import altair as alt
import pandas as pd
import streamlit as st

import database as db


def _format_currency(value: float, currency: str) -> str:
    """Format a numeric amount with the selected currency symbol."""
    return f"{currency}{value:,.2f}"


def _filter_by_period(df: pd.DataFrame) -> pd.DataFrame:
    """Render period selector and return filtered transaction rows."""
    if df.empty:
        return df

    period = st.radio(
        "Time Period",
        ["This Month", "Last 30 Days", "All Time", "Custom"],
        horizontal=True,
        key="finance_period_filter",
    )

    today = date.today()
    if period == "This Month":
        start = today.replace(day=1)
        return df[df["tx_date"] >= start]
    if period == "Last 30 Days":
        start = today - timedelta(days=30)
        return df[df["tx_date"] >= start]
    if period == "Custom":
        min_d = df["tx_date"].min()
        max_d = df["tx_date"].max()
        c1, c2 = st.columns(2)
        start = c1.date_input("From", value=min_d, min_value=min_d, max_value=max_d)
        end = c2.date_input("To", value=max_d, min_value=min_d, max_value=max_d)
        return df[(df["tx_date"] >= start) & (df["tx_date"] <= end)]
    return df


def _render_overview(df: pd.DataFrame, budgets_df: pd.DataFrame, currency: str) -> None:
    """Render KPI metrics, spending charts, and budget utilization."""
    if df.empty:
        st.info(
            "No transactions recorded yet. Add a transaction in the **Transactions** tab "
            "or load sample data below to explore the dashboard."
        )
        if st.button("Load Sample Finance Data", type="primary", key="seed_demo_overview"):
            added = db.seed_demo_data()
            st.success(f"Loaded {added} sample transactions and default budgets.")
            st.rerun()
        return

    filtered = _filter_by_period(df)
    if filtered.empty:
        st.warning("No transactions found in the selected time period.")
        return

    income = float(filtered.loc[filtered["tx_kind"] == "Income", "amount"].sum())
    expenses = float(filtered.loc[filtered["tx_kind"] == "Expense", "amount"].sum())
    net = income - expenses
    savings_rate = (net / income * 100.0) if income > 0 else 0.0
    flagged_count = int(filtered["is_flagged"].sum())

    k1, k2, k3, k4 = st.columns(4)
    k1.metric("Total Income", _format_currency(income, currency))
    k2.metric("Total Expenses", _format_currency(expenses, currency))
    k3.metric("Net Savings", _format_currency(net, currency), delta=f"{savings_rate:.1f}% saved")
    k4.metric("Flagged Transactions", str(flagged_count))

    st.divider()

    chart_col1, chart_col2 = st.columns(2)
    with chart_col1:
        st.subheader("Cash Flow Over Time")
        cashflow = filtered.copy()
        cashflow["tx_date"] = pd.to_datetime(cashflow["tx_date"])
        daily = (
            cashflow.groupby(["tx_date", "tx_kind"], as_index=False)["amount"].sum()
        )
        bar = (
            alt.Chart(daily)
            .mark_bar(cornerRadiusTopLeft=4, cornerRadiusTopRight=4)
            .encode(
                x=alt.X("tx_date:T", title="Date"),
                y=alt.Y("amount:Q", title=f"Amount ({currency})"),
                color=alt.Color(
                    "tx_kind:N",
                    title="Type",
                    scale=alt.Scale(
                        domain=["Income", "Expense"],
                        range=["#16A34A", "#DC2626"],
                    ),
                ),
                tooltip=["tx_date:T", "tx_kind:N", alt.Tooltip("amount:Q", format=",.2f")],
            )
            .properties(height=300)
        )
        st.altair_chart(bar, use_container_width=True)

    with chart_col2:
        st.subheader("Expenses by Category")
        exp_df = filtered[filtered["tx_kind"] == "Expense"]
        if exp_df.empty:
            st.caption("No expenses in this period.")
        else:
            cat_sum = (
                exp_df.groupby("category", as_index=False)["amount"]
                .sum()
                .sort_values("amount", ascending=False)
            )
            cat_chart = (
                alt.Chart(cat_sum)
                .mark_bar(cornerRadiusTopRight=4, cornerRadiusBottomRight=4)
                .encode(
                    x=alt.X("amount:Q", title=f"Spent ({currency})"),
                    y=alt.Y("category:N", sort="-x", title="Category"),
                    color=alt.value("#2563EB"),
                    tooltip=["category:N", alt.Tooltip("amount:Q", format=",.2f")],
                )
                .properties(height=300)
            )
            st.altair_chart(cat_chart, use_container_width=True)

    if not budgets_df.empty:
        st.divider()
        st.subheader("Current Month Budget Progress")
        month_start = date.today().replace(day=1)
        month_exp = df[(df["tx_kind"] == "Expense") & (df["tx_date"] >= month_start)]
        spent_by_cat = month_exp.groupby("category")["amount"].sum().to_dict()

        cols = st.columns(2)
        for idx, row in budgets_df.iterrows():
            cat = row["category"]
            limit = float(row["monthly_limit"])
            spent = float(spent_by_cat.get(cat, 0.0))
            ratio = (spent / limit) if limit > 0 else 0.0
            with cols[idx % 2]:
                st.markdown(
                    f"**{cat}** — {_format_currency(spent, currency)} / {_format_currency(limit, currency)} ({ratio:.0%})"
                )
                st.progress(min(ratio, 1.0))
                if ratio >= 1.0:
                    st.caption("🔴 Over budget")
                elif ratio >= 0.8:
                    st.caption("🟠 Approaching budget limit")


def _render_transactions(
    df: pd.DataFrame,
    currency: str,
    model: Any | None = None,
    threshold: float = 0.50,
) -> None:
    """Render transaction entry form, optional fraud check, history table, and CSV tools."""
    st.subheader("Add New Transaction")
    with st.form("add_finance_tx_form", clear_on_submit=True):
        c1, c2, c3 = st.columns(3)
        tx_date = c1.date_input("Date", value=date.today())
        tx_kind = c2.selectbox("Kind", ["Expense", "Income"])
        categories = db.EXPENSE_CATEGORIES if tx_kind == "Expense" else db.INCOME_CATEGORIES
        category = c3.selectbox("Category", categories)

        c4, c5, c6 = st.columns(3)
        amount = c4.number_input(
            f"Amount ({currency})", min_value=0.01, value=50.0, step=10.0, format="%.2f"
        )
        payment_method = c5.selectbox("Payment Method", db.PAYMENT_METHODS)
        description = c6.text_input("Description", placeholder="e.g., Grocery run, Rent")

        run_fraud_check = st.checkbox(
            "Also score this transaction for fraud risk",
            value=False,
            help="Uses the trained ML model with optional account balance inputs below.",
        )
        with st.expander("Optional Account Balances (for Fraud Scoring)"):
            b1, b2, b3, b4 = st.columns(4)
            old_orig = b1.number_input(
                f"Sender Old Bal ({currency})", min_value=0.0, value=5000.0, step=100.0
            )
            new_orig = b2.number_input(
                f"Sender New Bal ({currency})", min_value=0.0, value=4950.0, step=100.0
            )
            old_dest = b3.number_input(
                f"Receiver Old Bal ({currency})", min_value=0.0, value=0.0, step=100.0
            )
            new_dest = b4.number_input(
                f"Receiver New Bal ({currency})", min_value=0.0, value=0.0, step=100.0
            )

        submitted = st.form_submit_button("Save Transaction", type="primary", use_container_width=True)
        if submitted:
            fraud_prob: float | None = None
            is_flagged = False
            if run_fraud_check and model is not None:
                input_df = pd.DataFrame(
                    [
                        {
                            "type": payment_method,
                            "amount": amount,
                            "oldbalanceOrg": old_orig,
                            "newbalanceOrig": new_orig,
                            "oldbalanceDest": old_dest,
                            "newbalanceDest": new_dest,
                        }
                    ]
                )
                fraud_prob = float(model.predict_proba(input_df)[0, 1])
                is_flagged = fraud_prob >= threshold
                db.add_fraud_log(
                    tx_type=payment_method,
                    amount=amount,
                    oldbalance_org=old_orig,
                    newbalance_orig=new_orig,
                    oldbalance_dest=old_dest,
                    newbalance_dest=new_dest,
                    fraud_prob=fraud_prob,
                    threshold=threshold,
                    is_fraud=is_flagged,
                )

            db.add_transaction(
                tx_date=tx_date.isoformat(),
                tx_kind=tx_kind,
                category=category,
                amount=amount,
                payment_method=payment_method,
                description=description,
                fraud_prob=fraud_prob,
                is_flagged=is_flagged,
            )
            if is_flagged and fraud_prob is not None:
                st.warning(
                    f"Transaction saved, but **flagged for fraud risk** ({fraud_prob:.1%} ≥ {threshold:.0%})."
                )
            else:
                st.success("Transaction saved.")
            st.rerun()

    st.divider()
    st.subheader("Transaction Ledger")

    if df.empty:
        st.info("No transactions yet.")
    else:
        f1, f2, f3 = st.columns(3)
        kind_filter = f1.multiselect("Filter Kind", ["Income", "Expense"], default=["Income", "Expense"])
        cat_options = sorted(df["category"].unique().tolist())
        cat_filter = f2.multiselect("Filter Category", cat_options, default=cat_options)
        only_flagged = f3.checkbox("Only Fraud-Flagged", value=False)

        view_df = df[df["tx_kind"].isin(kind_filter) & df["category"].isin(cat_filter)]
        if only_flagged:
            view_df = view_df[view_df["is_flagged"]]

        display_df = view_df.drop(columns=["created_at"]).copy()
        display_df["fraud_prob"] = display_df["fraud_prob"].apply(
            lambda x: f"{x * 100:.1f}%" if pd.notna(x) else "—"
        )
        st.dataframe(display_df, use_container_width=True, hide_index=True)

        dl_col, del_col = st.columns([1, 2])
        csv_bytes = view_df.to_csv(index=False).encode("utf-8")
        dl_col.download_button(
            "Export Filtered CSV",
            data=csv_bytes,
            file_name="finance_transactions.csv",
            mime="text/csv",
            use_container_width=True,
        )

        with del_col:
            ids_to_delete = st.multiselect(
                "Select Transaction IDs to Delete",
                options=view_df["id"].tolist(),
                placeholder="Choose IDs to remove...",
            )
            if ids_to_delete and st.button("Delete Selected", type="secondary"):
                db.delete_transactions(ids_to_delete)
                st.success(f"Deleted {len(ids_to_delete)} transaction(s).")
                st.rerun()

    with st.expander("Import Transactions from CSV or Load Sample Data"):
        st.caption(
            "CSV columns required: `tx_date`, `tx_kind` (`Income`/`Expense`), "
            "`category`, `amount`, `payment_method`, `description` (optional)."
        )
        uploaded = st.file_uploader("Upload Finance CSV", type=["csv"], key="finance_csv_upload")
        if uploaded is not None:
            try:
                imp_df = pd.read_csv(uploaded)
                required = {"tx_date", "tx_kind", "category", "amount", "payment_method"}
                missing = required - set(imp_df.columns)
                if missing:
                    st.error(f"Missing columns: {', '.join(sorted(missing))}")
                elif st.button("Import CSV Rows", type="primary"):
                    count = 0
                    for _, r in imp_df.iterrows():
                        db.add_transaction(
                            tx_date=str(pd.to_datetime(r["tx_date"]).date()),
                            tx_kind=str(r["tx_kind"]),
                            category=str(r["category"]),
                            amount=float(r["amount"]),
                            payment_method=str(r["payment_method"]),
                            description=str(r.get("description", "")),
                        )
                        count += 1
                    st.success(f"Imported {count} transactions.")
                    st.rerun()
            except Exception as exc:
                st.error(f"Could not parse CSV: {exc}")

        if st.button("Load Sample Finance Data", key="seed_demo_tx_tab"):
            added = db.seed_demo_data()
            if added == 0:
                st.info("Database already contains transactions.")
            else:
                st.success(f"Loaded {added} sample transactions.")
                st.rerun()


def _render_budgets(df: pd.DataFrame, budgets_df: pd.DataFrame, currency: str) -> None:
    """Render monthly category budget configuration and summary."""
    st.subheader("Configure Monthly Category Budgets")
    with st.form("budget_form"):
        b1, b2 = st.columns(2)
        category = b1.selectbox("Expense Category", db.EXPENSE_CATEGORIES)
        monthly_limit = b2.number_input(
            f"Monthly Limit ({currency})", min_value=0.0, value=500.0, step=50.0, format="%.2f"
        )
        if st.form_submit_button("Save Budget", type="primary", use_container_width=True):
            db.upsert_budget(category, monthly_limit)
            st.success(f"Saved monthly budget for **{category}**.")
            st.rerun()

    st.divider()
    st.subheader("Budget Utilization (Current Month)")
    if budgets_df.empty:
        st.info("No budgets configured yet. Add one above to track monthly spending.")
        return

    month_start = date.today().replace(day=1)
    month_exp = (
        df[(df["tx_kind"] == "Expense") & (df["tx_date"] >= month_start)]
        if not df.empty
        else pd.DataFrame(columns=["category", "amount"])
    )
    spent_map = month_exp.groupby("category")["amount"].sum().to_dict()

    summary = budgets_df.copy()
    summary["spent"] = summary["category"].map(lambda c: float(spent_map.get(c, 0.0)))
    summary["remaining"] = summary["monthly_limit"] - summary["spent"]
    summary["utilization"] = summary.apply(
        lambda r: f"{(r['spent'] / r['monthly_limit'] * 100):.1f}%"
        if r["monthly_limit"] > 0
        else "—",
        axis=1,
    )
    st.dataframe(summary, use_container_width=True, hide_index=True)


def render_finance_tracker(
    currency: str = "$",
    model: Any | None = None,
    threshold: float = 0.50,
) -> None:
    """Render the full Personal Finance Tracker module."""
    st.title("💰 Personal Finance Tracker")
    st.markdown(
        "Track income, expenses, monthly category budgets, and optionally screen "
        "transactions with the fraud detection model."
    )

    df = db.get_transactions()
    budgets_df = db.get_budgets()

    tab_overview, tab_tx, tab_budgets = st.tabs(
        ["📊 Overview & Analytics", "🧾 Transactions", "🎯 Budgets"]
    )
    with tab_overview:
        _render_overview(df, budgets_df, currency)
    with tab_tx:
        _render_transactions(df, currency, model=model, threshold=threshold)
    with tab_budgets:
        _render_budgets(df, budgets_df, currency)
