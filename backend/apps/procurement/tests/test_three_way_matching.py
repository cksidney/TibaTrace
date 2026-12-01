import decimal
from concurrent.futures import ThreadPoolExecutor
from threading import Barrier

import pytest
from django.db import connection, connections
from django.test import TestCase
from django.utils import timezone

from apps.core.tenant_context import set_current_tenant_id
from apps.identity.models import User
from apps.medicines.models import (
    ClinicalMedicinalProduct,
    CommercialSKU,
    DoseForm,
    ManufacturedMedicinalProduct,
    PackageDefinition,
)
from apps.organizations.models import Location, Organization
from apps.procurement.models import (
    GoodsReceipt,
    GoodsReceiptLine,
    PurchaseOrder,
    PurchaseOrderLine,
    Supplier,
    ThreeWayMatch,
)
from apps.procurement.services import ProcurementMatchingService, ThreeWayMatchService
from apps.procurement.services.three_way_match_service import DuplicateInvoiceMatch
from apps.tenancy.models import Tenant


class ThreeWayMatchingTest(TestCase):
    def setUp(self):
        self.tenant = Tenant.objects.create(name="Test Tenant", slug="test-tenant")
        set_current_tenant_id(str(self.tenant.pk))
        
        self.user = User.objects.create_user(username="tw_user", email="tw@test.com", password="pwd", tenant=self.tenant)  # nosec B106
        
        self.org = Organization.objects.create(tenant=self.tenant, code="ORG", name="Org")
        self.branch = Location.objects.create(tenant=self.tenant, organization=self.org, code="LOC", name="Loc")
        
        self.supplier = Supplier.objects.create(tenant=self.tenant, supplier_code="SUP-TW", legal_name="Supplier", status=Supplier.Status.APPROVED)
        
        form = DoseForm.objects.create(code="TAB", name="Tablet")
        clin = ClinicalMedicinalProduct.objects.create(tenant=self.tenant, code="CLIN", canonical_name="Clin", dose_form=form)
        man = ManufacturedMedicinalProduct.objects.create(tenant=self.tenant, code="MAN", brand_name="Man", clinical_product=clin)
        pkg = PackageDefinition.objects.create(code="BOX", description="Box", unit_of_measure="box")
        self.sku = CommercialSKU.objects.create(tenant=self.tenant, sku_code="SKU-1", display_name="SKU 1", manufactured_product=man, package_definition=pkg)
        
        self.po = PurchaseOrder.objects.create(tenant=self.tenant, po_number="PO-TW", supplier=self.supplier, ordering_branch=self.branch, order_date=timezone.localdate(), expected_delivery_date=timezone.localdate(), status=PurchaseOrder.Status.SENT)
        self.po_line = PurchaseOrderLine.objects.create(tenant=self.tenant, purchase_order=self.po, sku=self.sku, ordered_quantity=100, unit_price=10.0, total_price=1000.0)
        self.grn = GoodsReceipt.objects.create(tenant=self.tenant, grn_number="GRN-TW", purchase_order=self.po, supplier=self.supplier, receiving_branch=self.branch, received_by=self.user, delivery_note_number="DN-TW", arrival_time=timezone.now(), status=GoodsReceipt.Status.ACCEPTED)
        self.grn_line = GoodsReceiptLine.objects.create(tenant=self.tenant, goods_receipt=self.grn, po_line=self.po_line, sku=self.sku, delivered_quantity=100, accepted_quantity=100)

    def test_reconcile_exact_match(self):
        match = ProcurementMatchingService.reconcile_three_way_match(
            tenant=self.tenant,
            purchase_order=self.po,
            goods_receipt=self.grn,
            invoice_reference="INV-123"
        )
        self.assertEqual(match.matching_status, ThreeWayMatch.MatchingStatus.MATCHED)
        self.assertEqual(match.invoice_reference, "INV-123")
        self.assertEqual(match.quantity_variance, 0)
        self.assertEqual(match.price_variance, decimal.Decimal("0.00"))


@pytest.mark.django_db(transaction=True)
def test_concurrent_matches_allow_one_invoice_per_supplier():
    if connection.vendor != "postgresql":
        pytest.skip("Verifies PostgreSQL row locks")

    tenant = Tenant.objects.create(name="Invoice Scope", slug="invoice-scope")
    receiver = User.objects.create_user(username="invoice-receiver", tenant=tenant)
    organization = Organization.all_objects.create(tenant=tenant, code="ORG", name="Org")
    branch = Location.all_objects.create(tenant=tenant, organization=organization, code="BR", name="Branch")
    supplier = Supplier.all_objects.create(tenant=tenant, supplier_code="A", legal_name="Supplier A")
    other_supplier = Supplier.all_objects.create(tenant=tenant, supplier_code="B", legal_name="Supplier B")

    def documents(counterparty, reference):
        order = PurchaseOrder.all_objects.create(
            tenant=tenant, po_number=f"PO-{reference}", supplier=counterparty, ordering_branch=branch,
            order_date=timezone.localdate(), expected_delivery_date=timezone.localdate(),
        )
        receipt = GoodsReceipt.all_objects.create(
            tenant=tenant, purchase_order=order, supplier=counterparty, receiving_branch=branch,
            received_by=receiver, grn_number=f"GRN-{reference}", delivery_note_number=f"DN-{reference}",
            arrival_time=timezone.now(), status=GoodsReceipt.Status.ACCEPTED,
        )
        return order, receipt

    start = Barrier(2, timeout=10)

    def submit(order, receipt):
        try:
            start.wait()
            ThreeWayMatchService.perform_three_way_match(
                purchase_order=order, goods_receipt=receipt, invoice_reference="INV-101", invoice_amount="0.00",
            )
            return "matched"
        except DuplicateInvoiceMatch:
            return "duplicate"
        finally:
            connections.close_all()

    with ThreadPoolExecutor(max_workers=2) as pool:
        first = pool.submit(submit, *documents(supplier, "1"))
        second = pool.submit(submit, *documents(supplier, "2"))
        assert {first.result(timeout=15), second.result(timeout=15)} == {"matched", "duplicate"}

    order, receipt = documents(other_supplier, "3")
    ThreeWayMatchService.perform_three_way_match(
        purchase_order=order, goods_receipt=receipt, invoice_reference="INV-101", invoice_amount="0.00",
    )
    assert ThreeWayMatch.all_objects.filter(tenant=tenant, invoice_reference="INV-101").count() == 2
