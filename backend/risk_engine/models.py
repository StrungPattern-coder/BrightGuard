import uuid
from django.db import models
from ledger.models import CustomerProfile


class RiskEvaluationLog(models.Model):
    """Audit log of every Safe-to-Pull ML inference and SHAP explanation."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    customer = models.ForeignKey(
        CustomerProfile,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="risk_logs",
    )
    requested_amount_cents = models.PositiveBigIntegerField()
    safe_to_sweep_max_cents = models.PositiveBigIntegerField()
    overdraft_probability = models.FloatField()
    decision = models.CharField(max_length=32)
    selective_plaid_refresh_needed = models.BooleanField(default=False)
    shap_attributions = models.JSONField(default=list)
    reason_codes = models.JSONField(default=list)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]
