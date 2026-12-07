"""Run the receipt reconciliation migration and rollback regression in disposable PostgreSQL only."""
# This fixture intentionally uses synthetic records and never touches production.
# The dedicated receipt workflow filters out membership-only changes.
import os
import pathlib
import psycopg

url=os.environ["DATABASE_URL"]
assert "localhost" in url and "disposable_receipts" in url, "Refusing non-fixture database"
root=pathlib.Path(__file__).resolve().parents[1]
with psycopg.connect(url,autocommit=True) as db:
    db.execute((root/"tests/postmark-receipt-disposable-schema.sql").read_text())
    db.execute((root/"supabase/migrations/20261207210500_reconcile_postmark_course_receipt_state.sql").read_text())
    db.execute((root/"supabase/tests/postmark-purchase-confirmation-rollback.sql").read_text())
print("ALL DISPOSABLE POSTMARK RECEIPT DATABASE TESTS PASSED",flush=True)
