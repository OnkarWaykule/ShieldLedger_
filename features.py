import numpy as np
import pandas as pd


REQUIRED_COLUMNS = [
    "type",
    "amount",
    "oldbalanceOrg",
    "newbalanceOrig",
    "oldbalanceDest",
    "newbalanceDest",
]


def add_engineered_features(df: pd.DataFrame) -> pd.DataFrame:
    """Add balance discrepancy and account-drain features for fraud detection."""
    out = df[REQUIRED_COLUMNS].copy()
    out["balanceDiffOrig"] = out["oldbalanceOrg"] - out["newbalanceOrig"]
    out["balanceDiffDest"] = out["newbalanceDest"] - out["oldbalanceDest"]
    out["origError"] = out["balanceDiffOrig"] - out["amount"]
    out["destError"] = out["balanceDiffDest"] - out["amount"]
    out["isOrigDrained"] = (
        (out["oldbalanceOrg"] > 0) & (out["newbalanceOrig"] == 0)
    ).astype(np.int8)
    out["amountToOldBalOrig"] = np.where(
        out["oldbalanceOrg"] > 0,
        out["amount"] / out["oldbalanceOrg"],
        0.0,
    )
    return out
