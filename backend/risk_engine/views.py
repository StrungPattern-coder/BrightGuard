from django.shortcuts import get_object_or_404
from rest_framework import serializers, status
from rest_framework.decorators import api_view
from rest_framework.response import Response
from ledger.models import AchTransfer, CustomerProfile
from .services import evaluate_safe_to_pull, get_training_metrics


class EvaluateRiskSerializer(serializers.Serializer):
    customer_ref = serializers.SlugField(required=False, allow_null=True, allow_blank=True)
    requested_amount_cents = serializers.IntegerField(min_value=100, max_value=500000, default=4500)
    plaid_current_cents = serializers.IntegerField(required=False)
    plaid_available_cents = serializers.IntegerField(required=False)
    upcoming_fixed_bills_48h_cents = serializers.IntegerField(min_value=0, required=False)
    plaid_last_sync_hours_ago = serializers.FloatField(min_value=0.0, max_value=168.0, required=False)
    days_until_payday = serializers.IntegerField(min_value=0, max_value=31, required=False)
    pay_cadence_days = serializers.IntegerField(min_value=7, max_value=31, required=False)
    rolling_7d_net_cents = serializers.IntegerField(required=False)
    rolling_30d_net_cents = serializers.IntegerField(required=False)
    nsf_count_90d = serializers.IntegerField(min_value=0, max_value=20, required=False)
    plaid_item_status = serializers.ChoiceField(
        choices=["HEALTHY", "ITEM_LOGIN_REQUIRED"], required=False
    )


class PlaidRefreshSerializer(serializers.Serializer):
    customer_ref = serializers.SlugField(max_length=64)
    new_available_cents = serializers.IntegerField(required=False)


@api_view(["POST"])
def evaluate_risk(request):
    serializer = EvaluateRiskSerializer(data=request.data)
    serializer.is_valid(raise_exception=True)
    v = serializer.validated_data

    customer = None
    if v.get("customer_ref"):
        customer = get_object_or_404(CustomerProfile, external_ref=v["customer_ref"])

    overrides = {
        k: val
        for k, val in v.items()
        if k not in ("customer_ref", "requested_amount_cents")
    }
    res = evaluate_safe_to_pull(
        customer=customer,
        requested_amount_cents=v["requested_amount_cents"],
        overrides=overrides,
        persist_log=True,
    )
    return Response(res, status=status.HTTP_200_OK)


@api_view(["POST"])
def refresh_plaid_snapshot(request):
    serializer = PlaidRefreshSerializer(data=request.data)
    serializer.is_valid(raise_exception=True)
    v = serializer.validated_data
    customer = get_object_or_404(CustomerProfile, external_ref=v["customer_ref"])

    customer.plaid_item_status = CustomerProfile.PlaidStatus.HEALTHY
    customer.plaid_last_sync_hours_ago = 0.0
    if "new_available_cents" in v:
        customer.plaid_available_cents = v["new_available_cents"]
    elif customer.plaid_current_cents > customer.plaid_available_cents:
        # Simulate pending deposit clearing during live refresh if positive, or hold settling
        customer.plaid_available_cents = max(customer.plaid_available_cents, customer.plaid_current_cents - 1500)
    customer.save()

    resumed_count = AchTransfer.objects.filter(
        customer=customer,
        state=AchTransfer.State.PAUSED_TOKEN_EXPIRED,
    ).update(state=AchTransfer.State.PENDING_EXTERNAL_CONFIRMATION)

    return Response(
        {
            "customer_ref": customer.external_ref,
            "plaid_item_status": customer.plaid_item_status,
            "plaid_last_sync_hours_ago": customer.plaid_last_sync_hours_ago,
            "plaid_current_cents": customer.plaid_current_cents,
            "plaid_available_cents": customer.plaid_available_cents,
            "resumed_paused_transfers": resumed_count,
        },
        status=status.HTTP_200_OK,
    )


@api_view(["GET"])
def model_metrics(request):
    return Response(get_training_metrics(), status=status.HTTP_200_OK)
