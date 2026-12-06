from rest_framework import serializers, status
from rest_framework.decorators import api_view
from rest_framework.response import Response
from .services import (
    LIVE_SITE_AUDIT_FINDINGS,
    compute_amortization_exact,
    evaluate_bright_builder_guardrail,
    evaluate_loan_prequal,
)


class BuilderGuardSerializer(serializers.Serializer):
    credit_limit_cents = serializers.IntegerField(min_value=1000, max_value=500000, default=5000)
    current_balance_cents = serializers.IntegerField(min_value=0, max_value=500000, default=1800)
    pending_draws_cents = serializers.IntegerField(min_value=0, max_value=500000, default=0)
    days_to_statement_close = serializers.IntegerField(min_value=0, max_value=31, default=3)
    ach_settlement_days = serializers.IntegerField(min_value=1, max_value=5, default=2)
    target_utilization_pct = serializers.FloatField(min_value=1.0, max_value=30.0, default=9.0)


class CardItemSerializer(serializers.Serializer):
    name = serializers.CharField(max_length=64, required=False, default="Credit Card")
    balance_cents = serializers.IntegerField(min_value=0)
    apr_pct = serializers.FloatField(min_value=0.0, max_value=60.0)


class PreQualSerializer(serializers.Serializer):
    monthly_income_cents = serializers.IntegerField(min_value=50000, default=420000)
    monthly_debt_payments_cents = serializers.IntegerField(min_value=0, default=145000)
    rolling_30d_net_cents = serializers.IntegerField(default=8000)
    nsf_count_90d = serializers.IntegerField(min_value=0, max_value=20, default=0)
    credit_score_est = serializers.IntegerField(min_value=300, max_value=850, default=655)
    cards = CardItemSerializer(many=True, required=False, default=list)


class CalculatorSerializer(serializers.Serializer):
    principal_dollars = serializers.FloatField(min_value=0.0, max_value=500000.0, default=10000.0)
    annual_rate_pct = serializers.FloatField(min_value=0.0, max_value=48.0, default=0.0)
    tenure_years = serializers.FloatField(min_value=0.25, max_value=30.0, default=2.0)


@api_view(["POST"])
def builder_guard(request):
    s = BuilderGuardSerializer(data=request.data)
    s.is_valid(raise_exception=True)
    return Response(evaluate_bright_builder_guardrail(**s.validated_data), status=status.HTTP_200_OK)


@api_view(["POST"])
def prequal_evaluate(request):
    s = PreQualSerializer(data=request.data)
    s.is_valid(raise_exception=True)
    return Response(evaluate_loan_prequal(**s.validated_data), status=status.HTTP_200_OK)


@api_view(["POST"])
def fixed_calculator(request):
    s = CalculatorSerializer(data=request.data)
    s.is_valid(raise_exception=True)
    return Response(compute_amortization_exact(**s.validated_data), status=status.HTTP_200_OK)


@api_view(["GET"])
def audit_report(request):
    return Response(
        {
            "audited_at": "2026-11-30",
            "target_domain": "www.brightmoney.co",
            "findings_count": len(LIVE_SITE_AUDIT_FINDINGS),
            "findings": LIVE_SITE_AUDIT_FINDINGS,
        },
        status=status.HTTP_200_OK,
    )
