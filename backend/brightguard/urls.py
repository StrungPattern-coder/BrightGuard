from django.contrib import admin
from django.urls import include, path

urlpatterns = [
    path("admin/", admin.site.urls),
    path("api/ledger/", include("ledger.urls")),
    path("api/risk/", include("risk_engine.urls")),
    path("api/credit/", include("credit_guard.urls")),
]
