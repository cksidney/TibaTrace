from __future__ import annotations

import json
import os
from pathlib import Path
from urllib.parse import unquote, urlparse

BASE_DIR = Path(__file__).resolve().parents[2]
ROOT_DIR = BASE_DIR.parent


def _read_version() -> str:
    version_file = ROOT_DIR / "VERSION"
    try:
        return version_file.read_text(encoding="utf-8").strip() or "0.0.0-unknown"
    except OSError:
        return "0.0.0-unknown"


def env(name: str, default: str = "") -> str:
    return os.getenv(name, default)


def env_bool(name: str, default: bool = False) -> bool:
    return env(name, "true" if default else "false").strip().lower() in {"1", "true", "yes", "on"}


def env_list(name: str, default: str = "") -> list[str]:
    return [value.strip() for value in env(name, default).split(",") if value.strip()]


def database_config(url: str) -> dict:
    parsed = urlparse(url)
    if parsed.scheme == "sqlite":
        path = unquote(parsed.path or "")
        if path in {"", "/:memory:"}:
            name = ":memory:"
        elif len(path) >= 3 and path[0] == "/" and path[2] == ":":
            # sqlite:///D:/path -> "/D:/path" on Windows
            name = path[1:]
        elif path.startswith("/"):
            name = path
        else:
            name = str(ROOT_DIR / path)
        return {"ENGINE": "django.db.backends.sqlite3", "NAME": name}
    if parsed.scheme not in {"postgres", "postgresql"}:
        raise RuntimeError("DAWATRACE_DATABASE_URL must use sqlite or postgresql.")
    return {
        "ENGINE": "django.db.backends.postgresql",
        "NAME": unquote(parsed.path.lstrip("/")),
        "USER": unquote(parsed.username or ""),
        "PASSWORD": unquote(parsed.password or ""),
        "HOST": parsed.hostname or "localhost",
        "PORT": parsed.port or 5432,
        "CONN_MAX_AGE": 60,
        "OPTIONS": {"sslmode": env("DAWATRACE_DATABASE_SSLMODE", "prefer")},
    }


SECRET_KEY = env("DAWATRACE_SECRET_KEY", "unsafe-development-key")
DEBUG = env_bool("DAWATRACE_DEBUG", False)
DAWATRACE_ENV = env("DAWATRACE_ENV", "development")
ALLOWED_HOSTS = env_list("DAWATRACE_ALLOWED_HOSTS", "localhost,127.0.0.1")

INSTALLED_APPS = [
    "apps.core.admin_site.GovernedAdminConfig",
    "django.contrib.auth",
    "django.contrib.contenttypes",
    "django.contrib.sessions",
    "django.contrib.messages",
    "django.contrib.staticfiles",
    "corsheaders",
    "rest_framework",
    "rest_framework_simplejwt",
    "drf_spectacular",
    "django_filters",
    "apps.core",
    "apps.platform",
    "apps.tenancy",
    "apps.pharmacy_network",
    "apps.identity",
    "apps.pos_shift",
    "apps.pos_transactions",
    "apps.pricing",
    "apps.organizations",
    "apps.medicines",
    "apps.procurement",
    "apps.inventory",
    "apps.patients",
    "apps.practitioners",
    "apps.prescription",
    "apps.clinical",
    "apps.cds",
    "apps.terminology",
    "apps.audit",
    "apps.workflows",
    "apps.notifications",
    "apps.crosswalks",
    "apps.documents",
    "apps.fhir",
    "apps.customers",
    "apps.sales",
    "apps.insurance",
    "apps.integrations",
    "apps.inventory.recalls",
    "apps.taxation",
]

MIDDLEWARE = [
    "django.middleware.security.SecurityMiddleware",
    "whitenoise.middleware.WhiteNoiseMiddleware",
    "corsheaders.middleware.CorsMiddleware",
    "django.contrib.sessions.middleware.SessionMiddleware",
    "django.middleware.common.CommonMiddleware",
    "django.middleware.csrf.CsrfViewMiddleware",
    "django.contrib.auth.middleware.AuthenticationMiddleware",
    "apps.core.middleware.CorrelationIdMiddleware",
    "apps.core.middleware.TenantContextMiddleware",
    "django.contrib.messages.middleware.MessageMiddleware",
    "django.middleware.clickjacking.XFrameOptionsMiddleware",
]

ROOT_URLCONF = "dawatrace.urls"
LOGIN_URL = "/admin/login/"
WSGI_APPLICATION = "dawatrace.wsgi.application"
ASGI_APPLICATION = "dawatrace.asgi.application"

TEMPLATES = [
    {
        "BACKEND": "django.template.backends.django.DjangoTemplates",
        "DIRS": [BASE_DIR / "templates"],
        "APP_DIRS": True,
        "OPTIONS": {
            "context_processors": [
                "django.template.context_processors.request",
                "django.contrib.auth.context_processors.auth",
                "django.contrib.messages.context_processors.messages",
            ]
        },
    }
]

DATABASES = {
    "default": database_config(
        env("DAWATRACE_DATABASE_URL", f"sqlite:///{BASE_DIR / 'dawatrace.sqlite3'}")
    )
}

AUTH_USER_MODEL = "identity.User"
AUTH_PASSWORD_VALIDATORS = [
    {"NAME": "django.contrib.auth.password_validation.UserAttributeSimilarityValidator"},
    {"NAME": "django.contrib.auth.password_validation.MinimumLengthValidator", "OPTIONS": {"min_length": 12}},
    {"NAME": "django.contrib.auth.password_validation.CommonPasswordValidator"},
    {"NAME": "django.contrib.auth.password_validation.NumericPasswordValidator"},
]

LANGUAGE_CODE = "en-us"
TIME_ZONE = env("DAWATRACE_TIME_ZONE", "Africa/Nairobi")

# Where POS installers are stored.
#
# backend=local writes under MEDIA_ROOT/pos-releases and streams through the API.
# backend=s3 (or auto-detected when credentials are set) uses MinIO/AWS and
# returns a short-lived signed URL. Local is the default so a fresh checkout
# can download the seeded Windows and Android kits without MinIO.
POS_RELEASE_STORAGE = {
    # Default local so Windows/Android kits download without MinIO in dev.
    "backend": env("TIBATRACE_RELEASE_BACKEND", "local"),
    "local_root": env(
        "TIBATRACE_RELEASE_LOCAL_ROOT",
        str(Path(env("DAWATRACE_OBJECT_STORAGE_ROOT", str(ROOT_DIR / "media"))) / "pos-releases"),
    ),
    "bucket": env("TIBATRACE_RELEASE_BUCKET", ""),
    "endpoint_url": env("TIBATRACE_RELEASE_ENDPOINT_URL", ""),
    "access_key": env("TIBATRACE_RELEASE_ACCESS_KEY", ""),
    "secret_key": env("TIBATRACE_RELEASE_SECRET_KEY", ""),
    "region": env("TIBATRACE_RELEASE_REGION", "us-east-1"),
}


USE_I18N = True
USE_TZ = True

STATIC_URL = "/static/"
STATIC_ROOT = ROOT_DIR / "staticfiles"
STATICFILES_DIRS = [BASE_DIR / "static"]
MEDIA_ROOT = Path(env("DAWATRACE_OBJECT_STORAGE_ROOT", str(ROOT_DIR / "media")))
MEDIA_URL = "/media/"
DEFAULT_AUTO_FIELD = "django.db.models.BigAutoField"

REST_FRAMEWORK = {
    "DEFAULT_AUTHENTICATION_CLASSES": [
        "apps.identity.authentication.MfaJWTAuthentication",
        "rest_framework.authentication.SessionAuthentication",
    ],
    "DEFAULT_PERMISSION_CLASSES": ["rest_framework.permissions.IsAuthenticated"],
    "DEFAULT_SCHEMA_CLASS": "drf_spectacular.openapi.AutoSchema",
    "DEFAULT_FILTER_BACKENDS": ["django_filters.rest_framework.DjangoFilterBackend"],
    "EXCEPTION_HANDLER": "apps.core.api.exception_handler.dawatrace_exception_handler",
    "DEFAULT_THROTTLE_RATES": {
        # Bounds password guessing on the sign-in form. A password field with
        # no throttle is an offline attack conducted online.
        "signin": "10/min",
        "password_reset": "10/min",
        "mfa": "20/min",
    },
}

SPECTACULAR_SETTINGS = {
    "TITLE": "DawaTrace API",
    "DESCRIPTION": "Independent pharmacy and healthcare clinical-core API",
    "VERSION": _read_version(),
    "SERVE_INCLUDE_SCHEMA": False,
    "ENUM_NAME_OVERRIDES": {
        "QualityStatusEnum": "apps.procurement.models.ReceivedBatch.QualityStatus",
        "InventoryBatchQualityStatusEnum": "apps.inventory.models.InventoryBatch.QualityStatus",
        "PatientIdentifierVerificationStatusEnum": "apps.patients.models.PatientIdentifier.VERIFICATION_STATUSES",
        "ClinicalRecordVerificationStatusEnum": "apps.patients.models.PatientAllergy.VERIFICATION_CHOICES",
    },
}

SIMPLE_JWT = {
    "CHECK_REVOKE_TOKEN": True,
    "AUTH_HEADER_TYPES": ("Bearer",),
    "USER_ID_FIELD": "id",
    "USER_ID_CLAIM": "user_id",
}

# Enforce only after operators enroll, verify recovery, and approve rollout.
TIBATRACE_PRIVILEGED_MFA_REQUIRED = env_bool('TIBATRACE_PRIVILEGED_MFA_REQUIRED', False)
TIBATRACE_MFA_ACTIVE_KEY_ID = env('TIBATRACE_MFA_ACTIVE_KEY_ID', '')
try:
    TIBATRACE_MFA_ENCRYPTION_KEYS = json.loads(env('TIBATRACE_MFA_ENCRYPTION_KEYS', '{}'))
except ValueError:
    raise ValueError('TIBATRACE_MFA_ENCRYPTION_KEYS must contain a JSON keyring.') from None

CORS_ALLOWED_ORIGINS = env_list("DAWATRACE_CORS_ALLOWED_ORIGINS")
CORS_ALLOW_CREDENTIALS = True

REDIS_URL = env("DAWATRACE_REDIS_URL", "redis://localhost:6380/0")
if REDIS_URL.startswith("locmem://"):
    CACHES = {"default": {"BACKEND": "django.core.cache.backends.locmem.LocMemCache"}}
else:
    CACHES = {
        "default": {
            "BACKEND": "django_redis.cache.RedisCache",
            "LOCATION": REDIS_URL,
            "OPTIONS": {"CLIENT_CLASS": "django_redis.client.DefaultClient"},
        }
    }

CELERY_BROKER_URL = env("DAWATRACE_CELERY_BROKER_URL", "redis://localhost:6380/1")
CELERY_RESULT_BACKEND = env("DAWATRACE_CELERY_RESULT_BACKEND", "redis://localhost:6380/2")
CELERY_TASK_ALWAYS_EAGER = env_bool("DAWATRACE_CELERY_TASK_ALWAYS_EAGER", False)
CELERY_TASK_EAGER_PROPAGATES = True
CELERY_BEAT_SCHEDULE = {
    "dha-exchange-retries": {"task": "apps.integrations.tasks.process_dha_exchanges", "schedule": 60.0},
    "inventory-replenishment-hourly": {"task": "apps.inventory.tasks.dispatch_replenishment_planning", "schedule": 3600.0},
    "checkout-provider-reconciliation": {"task": "apps.prescription.tasks.reconcile_checkout_providers", "schedule": 60.0},
    "checkout-fiscal-outbox": {"task": "apps.prescription.tasks.process_fiscal_outbox", "schedule": 60.0},
    "inventory-expiry-maintenance-hourly": {
        "task": "apps.inventory.tasks.dispatch_expiry_maintenance",
        "schedule": 3600.0,
    },
    "national-catalogue-matching": {
        "task": "apps.medicines.tasks.dispatch_national_catalogue_matching",
        "schedule": 900.0,
    },
}
CELERY_TASK_ROUTES = {"apps.*": {"queue": "dawatrace-clinical"}}

#: The product version, in one place. The POS shell renders this rather than a
#: hardcoded badge -- it read "ENTERPRISE DISPENSING v2.5" on the busiest screen
#: in the product while every app in the repository was 0.1.0-alpha.1.
#:
#: Read from the repository VERSION file, which is canonical: CI derives the
#: image tags and OCI version label from it, and release directories are named
#: after it. Hardcoding it here let the running application disagree with the
#: artefact it was built from. The literal is only a fallback for installs that
#: ship without the file.
DAWATRACE_VERSION = _read_version()

FHIR_VERSION = "4.0.1"
FHIR_IMPLEMENTATION_NAME = "DawaTrace FHIR Gateway"
FHIR_PUBLIC_BASE_URL = env("DAWATRACE_FHIR_PUBLIC_BASE_URL", "http://localhost:8000/api/fhir/r4/")
FHIR_WRITE_INTERACTIONS_ENABLED = env_bool("DAWATRACE_FHIR_WRITE_INTERACTIONS_ENABLED", False)
FHIR_SEARCH_MAX_COUNT = int(env("DAWATRACE_FHIR_SEARCH_MAX_COUNT", "100"))
FHIR_BUNDLE_MAX_ENTRIES = int(env("DAWATRACE_FHIR_BUNDLE_MAX_ENTRIES", "100"))
FHIR_TERMINOLOGY_EXPANSION_MAX = int(env("DAWATRACE_FHIR_TERMINOLOGY_EXPANSION_MAX", "200"))
FHIR_TERMINOLOGY_EXPANSION_ABSOLUTE_MAX = int(
    env("DAWATRACE_FHIR_TERMINOLOGY_EXPANSION_ABSOLUTE_MAX", "10000")
)
FHIR_TERMINOLOGY_EXPANSION_TIMEOUT_SECONDS = float(
    env("DAWATRACE_FHIR_TERMINOLOGY_EXPANSION_TIMEOUT_SECONDS", "5")
)
FHIR_TERMINOLOGY_EXPANSION_CACHE_SECONDS = int(
    env("DAWATRACE_FHIR_TERMINOLOGY_EXPANSION_CACHE_SECONDS", "300")
)
FHIR_ALLOWED_ABSOLUTE_REFERENCE_HOSTS = env_list(
    "DAWATRACE_FHIR_ALLOWED_ABSOLUTE_REFERENCE_HOSTS",
    "localhost,127.0.0.1,cr.kenya-hie.health,shr.kenya-hie.health,"
    "fr.kenya-hie.health,hwr.kenya-hie.health,nshr-uat.sha.go.ke,nshr.sha.go.ke,"
    "fhir.dha.go.ke,kps.dha.go.ke",
)
# SMART on FHIR / OAuth discovery (wire to AfyaLink / Kenya HIE IdP — Bearer JWT).
FHIR_SMART_ISSUER = env("DAWATRACE_FHIR_SMART_ISSUER", "")
FHIR_SMART_AUTHORIZATION_ENDPOINT = env("DAWATRACE_FHIR_SMART_AUTHORIZATION_ENDPOINT", "")
FHIR_SMART_TOKEN_ENDPOINT = env("DAWATRACE_FHIR_SMART_TOKEN_ENDPOINT", "")
FHIR_SMART_JWKS_URI = env("DAWATRACE_FHIR_SMART_JWKS_URI", "")
FHIR_SMART_REGISTRATION_ENDPOINT = env("DAWATRACE_FHIR_SMART_REGISTRATION_ENDPOINT", "")
FHIR_SMART_MANAGEMENT_ENDPOINT = env("DAWATRACE_FHIR_SMART_MANAGEMENT_ENDPOINT", "")
FHIR_SMART_INTROSPECTION_ENDPOINT = env("DAWATRACE_FHIR_SMART_INTROSPECTION_ENDPOINT", "")
FHIR_SMART_REVOCATION_ENDPOINT = env("DAWATRACE_FHIR_SMART_REVOCATION_ENDPOINT", "")
FHIR_SMART_CONFIGURATION_URL = env("DAWATRACE_FHIR_SMART_CONFIGURATION_URL", "")
# Live DHA registry bases (resolve national IDs; do not invent local-only substitutes).
FHIR_CLIENT_REGISTRY_BASE = env("DAWATRACE_FHIR_CLIENT_REGISTRY_BASE", "https://cr.kenya-hie.health")
FHIR_FACILITY_REGISTRY_BASE = env("DAWATRACE_FHIR_FACILITY_REGISTRY_BASE", "https://fr.kenya-hie.health")
FHIR_HEALTH_WORKER_REGISTRY_BASE = env(
    "DAWATRACE_FHIR_HEALTH_WORKER_REGISTRY_BASE", "https://hwr.kenya-hie.health"
)
FHIR_AFYALINK_TOKEN_URL = env("DAWATRACE_FHIR_AFYALINK_TOKEN_URL", "")
FHIR_DEFAULT_CURRENCY = env("DAWATRACE_FHIR_DEFAULT_CURRENCY", "KES")

DAWATRACE_PRODUCT_NAME = "DawaTrace"
DAWATRACE_VENDOR = "Esenai Group Ltd"
DAWATRACE_CDS_SERVICE_NAME = "DawaTrace Clinical Decision Support"
DAWATRACE_OBJECT_STORAGE_BACKEND = env("DAWATRACE_OBJECT_STORAGE_BACKEND", "local")
DAWATRACE_OBJECT_SIGNING_KEY = env("DAWATRACE_OBJECT_SIGNING_KEY", "")
try:
    DAWATRACE_DOCUMENT_ENCRYPTION_KEYS = json.loads(env("DAWATRACE_DOCUMENT_ENCRYPTION_KEYS", "{}"))
except (json.JSONDecodeError, TypeError) as exc:
    raise RuntimeError("DAWATRACE_DOCUMENT_ENCRYPTION_KEYS must be a JSON object.") from exc
DAWATRACE_DOCUMENT_ENCRYPTION_ACTIVE_KEY_ID = env("DAWATRACE_DOCUMENT_ENCRYPTION_ACTIVE_KEY_ID", "")
try:
    DAWATRACE_PATIENT_IDENTIFIER_KEYS = json.loads(env("DAWATRACE_PATIENT_IDENTIFIER_KEYS", "{}"))
    DAWATRACE_PATIENT_IDENTIFIER_LOOKUP_KEYS = json.loads(env("DAWATRACE_PATIENT_IDENTIFIER_LOOKUP_KEYS", "{}"))
    DAWATRACE_PATIENT_IDENTIFIER_LEGACY_SECRET_KEYS = json.loads(env("DAWATRACE_PATIENT_IDENTIFIER_LEGACY_SECRET_KEYS", "[]"))
except (json.JSONDecodeError, TypeError) as exc:
    raise RuntimeError("Patient identifier key configuration must be valid JSON.") from exc
DAWATRACE_PATIENT_IDENTIFIER_ACTIVE_KEY_ID = env("DAWATRACE_PATIENT_IDENTIFIER_ACTIVE_KEY_ID", "")
DAWATRACE_PATIENT_IDENTIFIER_ACTIVE_LOOKUP_KEY_ID = env("DAWATRACE_PATIENT_IDENTIFIER_ACTIVE_LOOKUP_KEY_ID", "")
DAWATRACE_DOCUMENT_MAX_BYTES = int(env("DAWATRACE_DOCUMENT_MAX_BYTES", str(20 * 1024 * 1024)))
DAWATRACE_MALWARE_SCANNER_HOST = env("DAWATRACE_MALWARE_SCANNER_HOST", "")
DAWATRACE_MALWARE_SCANNER_PORT = int(env("DAWATRACE_MALWARE_SCANNER_PORT", "3310"))
DAWATRACE_DOCUMENT_MALWARE_SCAN_REQUIRED = env_bool("DAWATRACE_DOCUMENT_MALWARE_SCAN_REQUIRED", True)
DAWATRACE_RX_SOURCE_UPLOADS_ENABLED = env_bool("DAWATRACE_RX_SOURCE_UPLOADS_ENABLED", DAWATRACE_ENV != "production")
# Native RX uploads use bounded base64 JSON across the authenticated Electron bridge.
DATA_UPLOAD_MAX_MEMORY_SIZE = 12 * 1024 * 1024
DAWATRACE_DOCUMENT_ALLOWED_CONTENT_TYPES = env_list(
    "DAWATRACE_DOCUMENT_ALLOWED_CONTENT_TYPES",
    "application/pdf,image/jpeg,image/png,text/plain",
)

SESSION_COOKIE_SECURE = env_bool("DAWATRACE_SESSION_COOKIE_SECURE", False)
CSRF_COOKIE_SECURE = env_bool("DAWATRACE_CSRF_COOKIE_SECURE", False)
SECURE_SSL_REDIRECT = env_bool("DAWATRACE_SECURE_SSL_REDIRECT", False)
SECURE_HSTS_SECONDS = int(env("DAWATRACE_SECURE_HSTS_SECONDS", "0"))
SECURE_HSTS_INCLUDE_SUBDOMAINS = env_bool("DAWATRACE_SECURE_HSTS_INCLUDE_SUBDOMAINS", False)
SECURE_HSTS_PRELOAD = env_bool("DAWATRACE_SECURE_HSTS_PRELOAD", False)
SECURE_CONTENT_TYPE_NOSNIFF = True
X_FRAME_OPTIONS = "DENY"

LOGGING = {
    "version": 1,
    "disable_existing_loggers": False,
    "formatters": {
        "json": {
            "format": '{{"level":"{levelname}","logger":"{name}","message":"{message}"}}',
            "style": "{",
        }
    },
    "handlers": {"console": {"class": "logging.StreamHandler", "formatter": "json"}},
    "root": {"handlers": ["console"], "level": env("DAWATRACE_LOG_LEVEL", "INFO")},
}
