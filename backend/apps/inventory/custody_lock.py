"""Coordinate ledger writers with the final stocktake check at each location."""

from hashlib import blake2b

from django.core.exceptions import ValidationError
from django.db import connection


def lock_custody(location_ids, *, posting_stocktake=False):
    # SQLite serializes writes. PostgreSQL needs to cover new balance identities
    # too, including batches without an existing row that can be locked.
    if connection.vendor != "postgresql":
        return
    with connection.cursor() as cursor:
        for location_id in sorted({str(value) for value in location_ids}):
            key = int.from_bytes(blake2b(location_id.encode(), digest_size=8, person=b"tt-stocktake").digest(), "big", signed=True)
            if posting_stocktake:
                cursor.execute("SELECT pg_try_advisory_xact_lock(%s)", [key])
            else:
                cursor.execute("SELECT pg_try_advisory_xact_lock_shared(%s)", [key])
            if not cursor.fetchone()[0]:
                message = ("Stock movement is in progress at a counted location. Retry the approval shortly."
                           if posting_stocktake else "A stocktake is posting at this location. Retry the stock movement shortly.")
                raise ValidationError(message)
