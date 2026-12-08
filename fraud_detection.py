from __future__ import annotations

from datetime import date
from pathlib import Path

import joblib
import pandas as pd
import streamlit as st

import database as db
import features  # noqa: F401 - required for joblib to resolve add_engineered_features
from finance_tracker import render_finance_tracker

TRANSACTION_TYPES = ["CASH_OUT", "TRANSFER", "PAYMENT", "CASH_IN", "DEBIT"]
MODEL_PATH = Path(__file__).resolve().parent / "fraud_detection_pipeline.pkl"

PRESETS: dict[str, dict[str, float | str]] = {
    "Custom": {
        "type": "CASH_OUT",
        "amount": 1000.0,
        "oldbalanceOrg": 10000.0,
        "newbalanceOrig": 9000.0,
        "oldbalanceDest": 0.0,
        "newbalanceDest": 0.0,
    },
    "Legitimate Payment": {
        "type": "PAYMENT",
        "amount": 9839.64,
        "oldbalanceOrg": 170136.0,
        "newbalanceOrig": 160296.36,
        "oldbalanceDest": 0.0,
        "newbalanceDest": 0.0,
    },
    "Suspicious Transfer (Account Drain)": {
        "type": "TRANSFER",
        "amount": 181000.0,
        "oldbalanceOrg": 181000.0,
        "newbalanceOrig": 0.0,
        "oldbalanceDest": 0.0,
        "newbalanceDest": 0.0,
    },
}


@st.cache_resource
def load_model(path: Path = MODEL_PATH):
    """Load and cache the trained fraud detection pipeline."""
    return joblib.load(path)


def _init_fraud_session_state() -> None:
    """Initialize session state keys for the fraud detection form."""
    defaults = PRESETS["Custom"]
    state_defaults = {
        "fd_preset": "Custom",
        "fd_type": defaults["type"],
        "fd_amount": float(defaults["amount"]),
        "fd_oldbalanceOrg": float(defaults["oldbalanceOrg"]),
        "fd_newbalanceOrig": float(defaults["newbalanceOrig"]),
        "fd_oldbalanceDest": float(defaults["oldbalanceDest"]),
        "fd_newbalanceDest": float(defaults["newbalanceDest"]),
    }
    for key, value in state_defaults.items():
        if key not in st.session_state:
            st.session_state[key] = value


def _apply_preset() -> None:
    """Update form session state values when the user selects a preset."""
    preset_name = st.session_state.get("fd_preset", "Custom")
    values = PRESETS.get(preset_name, PRESETS["Custom"])
    st.session_state["fd_type"] = values["type"]
    st.session_state["fd_amount"] = float(values["amount"])
    st.session_state["fd_oldbalanceOrg"] = float(values["oldbalanceOrg"])
    st.session_state["fd_newbalanceOrig"] = float(values["newbalanceOrig"])
    st.session_state["fd_oldbalanceDest"] = float(values["oldbalanceDest"])
    st.session_state["fd_newbalanceDest"] = float(values["newbalanceDest"])


def _get_balance_warnings(
    tx_type: str,
    amount: float,
    old_orig: float,
    new_orig: float,
    old_dest: float,
    new_dest: float,
) -> list[str]:
    """Return non-blocking sanity warnings for inconsistent account balances."""
    warnings: list[str] = []
    if tx_type in ("CASH_OUT", "TRANSFER", "PAYMENT", "DEBIT"):
        if amount > old_orig:
            warnings.append(
                f"Amount exceeds Sender Old Balance ({amount:,.2f} > {old_orig:,.2f})."
            )
        if new_orig > old_orig:
            warnings.append(
                "Sender New Balance is higher than Old Balance for an outgoing transaction."
            )
    elif tx_type == "CASH_IN" and new_orig < old_orig:
        warnings.append("Sender New Balance decreased during a CASH_IN transaction.")

    if tx_type == "TRANSFER" and new_dest < old_dest:
        warnings.append("Receiver New Balance is lower than Old Balance on a TRANSFER.")
    return warnings


def _render_single_transaction(model, threshold: float, currency: str) -> None:
    """Render single-transaction fraud prediction form, signals, and result."""
    with st.form("transaction_form"):
        col_top1, col_top2 = st.columns(2)
        with col_top1:
            transaction_type = st.selectbox(
                "Transaction Type",
                TRANSACTION_TYPES,
                key="fd_type",
            )
        with col_top2:
            amount = st.number_input(
                f"Amount ({currency})",
                min_value=0.0,
                step=100.0,
                format="%.2f",
                key="fd_amount",
            )

        col_orig, col_dest = st.columns(2)
        with col_orig:
            st.markdown("**Sender Account**")
            oldbalanceOrg = st.number_input(
                f"Old Balance (Sender, {currency})",
                min_value=0.0,
                step=100.0,
                format="%.2f",
                key="fd_oldbalanceOrg",
            )
            newbalanceOrig = st.number_input(
                f"New Balance (Sender, {currency})",
                min_value=0.0,
                step=100.0,
                format="%.2f",
                key="fd_newbalanceOrig",
            )

        with col_dest:
            st.markdown("**Receiver Account**")
            oldbalanceDest = st.number_input(
                f"Old Balance (Receiver, {currency})",
                min_value=0.0,
                step=100.0,
                format="%.2f",
                key="fd_oldbalanceDest",
            )
            newbalanceDest = st.number_input(
                f"New Balance (Receiver, {currency})",
                min_value=0.0,
                step=100.0,
                format="%.2f",
                key="fd_newbalanceDest",
            )

        submitted = st.form_submit_button(
            "Predict Fraud Risk", type="primary", use_container_width=True
        )

    if submitted:
        input_data = pd.DataFrame(
            [
                {
                    "type": transaction_type,
                    "amount": amount,
                    "oldbalanceOrg": oldbalanceOrg,
                    "newbalanceOrig": newbalanceOrig,
                    "oldbalanceDest": oldbalanceDest,
                    "newbalanceDest": newbalanceDest,
                }
            ]
        )
        fraud_prob = float(model.predict_proba(input_data)[0, 1])
        is_fraud = fraud_prob >= threshold
        engineered = features.add_engineered_features(input_data).iloc[0].to_dict()

        db.add_fraud_log(
            tx_type=transaction_type,
            amount=amount,
            oldbalance_org=oldbalanceOrg,
            newbalance_orig=newbalanceOrig,
            oldbalance_dest=oldbalanceDest,
            newbalance_dest=newbalanceDest,
            fraud_prob=fraud_prob,
            threshold=threshold,
            is_fraud=is_fraud,
        )

        st.session_state["last_fraud_result"] = {
            "type": transaction_type,
            "amount": amount,
            "oldbalanceOrg": oldbalanceOrg,
            "newbalanceOrig": newbalanceOrig,
            "oldbalanceDest": oldbalanceDest,
            "newbalanceDest": newbalanceDest,
            "fraud_prob": fraud_prob,
            "engineered": engineered,
        }

    result = st.session_state.get("last_fraud_result")
    if not result:
        return

    fraud_prob = float(result["fraud_prob"])
    is_fraud = fraud_prob >= threshold
    eng = result["engineered"]

    warnings = _get_balance_warnings(
        str(result["type"]),
        float(result["amount"]),
        float(result["oldbalanceOrg"]),
        float(result["newbalanceOrig"]),
        float(result["oldbalanceDest"]),
        float(result["newbalanceDest"]),
    )
    for warn in warnings:
        st.warning(f"⚠️ Balance check: {warn}")

    st.divider()
    m1, m2, m3 = st.columns(3)
    m1.metric("Fraud Probability", f"{fraud_prob * 100:.2f}%")
    m2.metric("Alert Threshold", f"{threshold * 100:.0f}%")
    m3.metric(
        "Sender Balance Change",
        f"{currency}{float(eng['balanceDiffOrig']):,.2f}",
    )

    st.progress(min(max(fraud_prob, 0.0), 1.0))

    if is_fraud:
        st.error(
            f"🚨 **Flagged as Fraud** (probability {fraud_prob:.2%} ≥ {threshold:.0%} threshold)"
        )
    else:
        st.success(
            f"✅ **Not Fraud** (probability {fraud_prob:.2%} < {threshold:.0%} threshold)"
        )

    with st.expander("Derived Risk Signals"):
        s1, s2, s3 = st.columns(3)
        s1.metric("Sender Diff (`balanceDiffOrig`)", f"{currency}{eng['balanceDiffOrig']:,.2f}")
        s2.metric("Receiver Diff (`balanceDiffDest`)", f"{currency}{eng['balanceDiffDest']:,.2f}")
        s3.metric("Account Drained (`isOrigDrained`)", "Yes" if eng["isOrigDrained"] else "No")

        s4, s5, s6 = st.columns(3)
        s4.metric("Sender Error (`origError`)", f"{currency}{eng['origError']:,.2f}")
        s5.metric("Receiver Error (`destError`)", f"{currency}{eng['destError']:,.2f}")
        s6.metric("Amount / Old Bal (`amountToOldBalOrig`)", f"{eng['amountToOldBalOrig']:.2%}")

    if st.button("Log to Finance Tracker", key="log_to_finance_btn"):
        tx_kind = "Income" if result["type"] == "CASH_IN" else "Expense"
        category = "Other Income" if tx_kind == "Income" else "Transfers & Remittance"
        db.add_transaction(
            tx_date=date.today().isoformat(),
            tx_kind=tx_kind,
            category=category,
            amount=float(result["amount"]),
            payment_method=str(result["type"]),
            description="Logged from Fraud Detection",
            fraud_prob=fraud_prob,
            is_flagged=is_fraud,
        )
        st.success("Transaction saved to your Finance Tracker ledger.")


def _render_batch_scoring(model, threshold: float) -> None:
    """Render batch CSV upload, scoring, and download."""
    st.markdown(
        "Upload a CSV containing the 6 required columns: "
        "`type`, `amount`, `oldbalanceOrg`, `newbalanceOrig`, `oldbalanceDest`, `newbalanceDest`."
    )
    uploaded = st.file_uploader("Upload Transactions CSV", type=["csv"], key="batch_fraud_csv")
    if uploaded is None:
        return

    try:
        df = pd.read_csv(uploaded)
    except Exception as exc:
        st.error(f"Could not read CSV file: {exc}")
        return

    missing = set(features.REQUIRED_COLUMNS) - set(df.columns)
    if missing:
        st.error(f"Missing required columns: {', '.join(sorted(missing))}")
        return

    probs = model.predict_proba(df[features.REQUIRED_COLUMNS])[:, 1]
    scored = df.copy()
    scored["fraud_probability"] = probs
    scored["is_fraud"] = scored["fraud_probability"] >= threshold

    total = len(scored)
    flagged = int(scored["is_fraud"].sum())
    avg_prob = float(scored["fraud_probability"].mean()) if total > 0 else 0.0

    c1, c2, c3 = st.columns(3)
    c1.metric("Rows Scored", f"{total:,}")
    c2.metric("Flagged as Fraud", f"{flagged:,}")
    c3.metric("Average Risk", f"{avg_prob * 100:.2f}%")

    st.dataframe(scored.head(200), use_container_width=True, hide_index=True)
    if total > 200:
        st.caption(f"Showing first 200 of {total:,} rows. Download the full scored CSV below.")

    st.download_button(
        "Download Scored CSV",
        data=scored.to_csv(index=False).encode("utf-8"),
        file_name="fraud_scored_results.csv",
        mime="text/csv",
        type="primary",
    )


def _render_audit_history(currency: str) -> None:
    """Render persisted fraud prediction audit logs."""
    logs_df = db.get_fraud_logs(limit=200)
    if logs_df.empty:
        st.info("No fraud predictions logged yet. Run a prediction to populate the audit log.")
        return

    display_df = logs_df.copy()
    display_df["amount"] = display_df["amount"].map(lambda x: f"{currency}{x:,.2f}")
    display_df["fraud_prob"] = display_df["fraud_prob"].map(lambda x: f"{x * 100:.2f}%")
    display_df["threshold"] = display_df["threshold"].map(lambda x: f"{x * 100:.0f}%")
    st.dataframe(display_df, use_container_width=True, hide_index=True)

    st.download_button(
        "Export Audit Log CSV",
        data=logs_df.to_csv(index=False).encode("utf-8"),
        file_name="fraud_audit_history.csv",
        mime="text/csv",
    )


def main() -> None:
    st.set_page_config(
        page_title="ShieldLedger — Fraud Detection & Finance Tracker",
        page_icon="🛡️",
        layout="wide",
    )

    db.init_db()
    _init_fraud_session_state()
    model = load_model()

    with st.sidebar:
        st.title("🛡️ ShieldLedger")
        page = st.radio(
            "Workspace",
            ["🛡️ Fraud Detection", "💰 Finance Tracker"],
            key="app_navigation",
        )
        st.divider()
        st.header("Settings")
        currency = st.selectbox("Currency Symbol", ["$", "₹", "€", "£"], index=0)
        threshold = st.slider(
            "Fraud Alert Threshold",
            min_value=0.05,
            max_value=0.95,
            value=0.50,
            step=0.05,
            help=(
                "Transactions with predicted fraud probability >= this threshold "
                "are flagged as Fraud."
            ),
        )

        if page == "🛡️ Fraud Detection":
            st.divider()
            st.subheader("Quick Presets")
            st.radio(
                "Load sample transaction",
                list(PRESETS.keys()),
                key="fd_preset",
                on_change=_apply_preset,
            )

    if page == "🛡️ Fraud Detection":
        st.title("🛡️ Fraud Detection & Risk Analysis")
        st.markdown(
            "Score single transactions or batch CSVs using the trained "
            "`HistGradientBoostingClassifier` pipeline, inspect derived risk signals, "
            "and log flagged transactions directly to your finance ledger."
        )
        tab_single, tab_batch, tab_history = st.tabs(
            ["🔍 Single Transaction", "📂 Batch CSV Scoring", "📜 Audit History"]
        )
        with tab_single:
            _render_single_transaction(model, threshold, currency)
        with tab_batch:
            _render_batch_scoring(model, threshold)
        with tab_history:
            _render_audit_history(currency)
    else:
        render_finance_tracker(currency=currency, model=model, threshold=threshold)


if __name__ == "__main__":
    main()
