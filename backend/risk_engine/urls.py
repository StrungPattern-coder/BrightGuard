from django.urls import path
from . import views

urlpatterns = [
    path("evaluate/", views.evaluate_risk, name="risk-evaluate"),
    path("plaid-refresh/", views.refresh_plaid_snapshot, name="risk-plaid-refresh"),
    path("metrics/", views.model_metrics, name="risk-metrics"),
]
