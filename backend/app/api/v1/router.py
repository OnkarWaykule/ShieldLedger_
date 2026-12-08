from fastapi import APIRouter

from app.api.v1 import (
    accounts,
    analytics,
    auth,
    budgets,
    categories,
    fraud,
    health,
    media,
    notifications,
    transactions,
    users,
)

api_v1_router = APIRouter()
api_v1_router.include_router(health.router)
api_v1_router.include_router(auth.router)
api_v1_router.include_router(users.router)
api_v1_router.include_router(accounts.router)
api_v1_router.include_router(categories.router)
api_v1_router.include_router(transactions.router)
api_v1_router.include_router(budgets.router)
api_v1_router.include_router(analytics.router)
api_v1_router.include_router(fraud.router)
api_v1_router.include_router(notifications.router)
api_v1_router.include_router(media.router)
