import os
from celery import Celery

os.environ.setdefault("DJANGO_SETTINGS_MODULE", "brightguard.settings")

app = Celery("brightguard")
app.config_from_object("django.conf:settings", namespace="CELERY")
app.autodiscover_tasks()
