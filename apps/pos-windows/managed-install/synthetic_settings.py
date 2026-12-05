from dawatrace.settings.test import *  # noqa: F403
import os

class NoMigrations(dict):
    def __contains__(self, item):
        return True

    def __getitem__(self, item):
        return None

MIGRATION_MODULES = NoMigrations()
MEDIA_ROOT = os.path.join(os.environ['DEMO_SESSION'], 'media')
DAWATRACE_OBJECT_STORAGE_ROOT = MEDIA_ROOT
DAWATRACE_RX_SOURCE_UPLOADS_ENABLED = False
DAWATRACE_DOCUMENT_MALWARE_SCAN_REQUIRED = True
ALLOWED_HOSTS = ['127.0.0.1', 'localhost', 'testserver']

# Isolated fixture keys and no external connection or storage overrides.
SECRET_KEY = "synthetic-rehearsal-window-release-testing-key"
