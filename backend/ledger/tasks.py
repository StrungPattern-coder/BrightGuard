from celery import shared_task
from .services import replay_dead_letter


@shared_task(bind=True, max_retries=3)
def replay_dlq_task(self, dlq_id: str):
    """Async Celery worker task for replaying failed Plaid/ACH webhooks."""
    return replay_dead_letter(dlq_id=dlq_id)
