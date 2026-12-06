from django.urls import path
from . import views

urlpatterns = [
    path("health/", views.health_check, name="ledger-health"),
    path("customers/", views.list_customers, name="ledger-customers"),
    path("customers/random/", views.create_random_customer, name="ledger-customers-random"),
    path("customers/<str:customer_ref>/", views.delete_custom_customer, name="ledger-customers-delete"),
    path("transfers/sweep/", views.create_ach_sweep, name="ledger-sweep"),
    path("overview/", views.ledger_overview, name="ledger-overview"),
    path("webhooks/", views.ingest_webhook, name="ledger-webhook"),
    path("dlq/<uuid:dlq_id>/replay/", views.replay_dlq_event, name="ledger-dlq-replay"),
    path("track/", views.track_visit_event, name="ledger-track"),
    path("telemetry/", views.telemetry_summary, name="ledger-telemetry"),
]
