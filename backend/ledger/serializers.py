from rest_framework import serializers


class SweepRequestSerializer(serializers.Serializer):
    customer_ref = serializers.SlugField(max_length=64)
    amount_cents = serializers.IntegerField(min_value=100, max_value=500000)
    bypass_guardrail = serializers.BooleanField(required=False, default=False)
    settle_immediately = serializers.BooleanField(required=False, default=False)


class WebhookSimulateSerializer(serializers.Serializer):
    event_id = serializers.CharField(max_length=128)
    event_type = serializers.ChoiceField(
        choices=[
            "ACH.SETTLED",
            "ACH.RETURN_R01",
            "ACH.RETURN_R09",
            "PLAID.ITEM_LOGIN_REQUIRED",
            "PLAID.SYNC_COMPLETE",
        ]
    )
    transfer_id = serializers.UUIDField(required=False, allow_null=True)
    customer_ref = serializers.SlugField(required=False, allow_null=True, allow_blank=True)
    simulate_transient_failure = serializers.BooleanField(required=False, default=False)
