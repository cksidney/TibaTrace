"""Payment facts shared by executive metrics and collection reports."""
from django.db.models import Exists, OuterRef

from apps.pos_transactions.models import RetailCashReceipt
from apps.prescription.payment_models import PaymentSettlement


def legacy_retail_receipts():
    """Use the receipt only when the same sale has no canonical settlement."""
    settlements = PaymentSettlement.all_objects.filter(
        tenant_id=OuterRef("tenant_id"),
        payment_tender__payment_intent__retail_transaction_id=OuterRef("transaction_id"),
    )
    return RetailCashReceipt.all_objects.filter(~Exists(settlements))
