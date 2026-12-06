from django.urls import path
from . import views

urlpatterns = [
    path("builder-guard/", views.builder_guard, name="credit-builder-guard"),
    path("prequal/", views.prequal_evaluate, name="credit-prequal"),
    path("calculator/", views.fixed_calculator, name="credit-calculator"),
    path("audit-report/", views.audit_report, name="credit-audit"),
]
