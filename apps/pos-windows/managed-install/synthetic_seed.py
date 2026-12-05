"""Fixtures for a throwaway local Windows POS release rehearsal."""
from datetime import timedelta
from decimal import Decimal
from django.utils import timezone
from apps.cds.models import ClinicalKnowledgeRelease
from apps.identity.models import User
from apps.medicines.models import ActiveSubstance, IngredientComposition
from apps.pos_shift.models import PosRegister
from apps.sales.models import SalesOrder, SalesOrderLine
from tests.test_pos_enterprise_dispensing import PHARMACIST_CAPS, grant, setup_domain

d = setup_domain.__wrapped__(None)
# Keep the actors, stock and shift fixtures. The walkthrough creates its own
# prescription, and the queue should show only that new case.
bootstrap_episode = d['episode']
allocation = d['line'].inventory_allocation
reservation = allocation.reservation
stock_reservation = reservation.inventory_reservation
d['line'].delete()
allocation.delete()
reservation.delete()
stock_reservation.delete()
bootstrap_episode.delete()
d['rx'].delete()
d['sales_order'].delete()
tenant = d['tenant']
tenant.name = "TibaTrace DHA Rehearsal"
tenant.save()
ClinicalKnowledgeRelease.all_objects.create(
    tenant=tenant, code='DHA-REHEARSAL', version='1',
    source='Synthetic rehearsal only', source_version='1',
    licence='Internal synthetic test', effective_date=timezone.localdate(),
    is_active=True, content_classification='DEMONSTRATION', checksum_sha256='0' * 64,
)
branch = d['branch']
branch.name = 'Synthetic Demo Pharmacy'
branch.save()
d['wh'].location_type = 'PHARMACY'
d['wh'].save(update_fields=['location_type'])
demo_caps = ['prescriptions.intake', 'prescriptions.legal_validate', 'prescriptions.clinical_review',
             'dispensing.reserve', 'dispensing.read', 'documents.read', 'documents.write',
             'identity.manage', 'cds.review', 'cds.screen', 'pos.retail.read']
for user, username, caps in (
    (d['pharmacist'], 'demo.intake', PHARMACIST_CAPS + demo_caps),
    (d['witness'], 'demo.checker', PHARMACIST_CAPS + demo_caps),
    (d['cashier'], 'demo.cashier', ['dispensing.read', 'prescriptions.record_payment', 'pos.shift.manage']),
):
    user.username = username
    user.set_password('SyntheticDemo2026.')
    user.save()
    grant(user, tenant, caps)

User.objects.create_user(username='demo.platform', is_platform_admin=True, password='SyntheticDemo2026.')
prescriber = d['practitioner']
prescriber.first_name = 'Demo Prescriber'
prescriber.last_name = 'Synthetic'
prescriber.verification_state = 'VERIFIED'
prescriber.licence_status = 'VALID'
prescriber.licence_issue_date = timezone.localdate() - timedelta(days=100)
prescriber.licence_expiry_date = timezone.localdate() + timedelta(days=100)
prescriber.save()
patient = d['patient']
patient.first_name = 'Demo Patient'
patient.last_name = 'Synthetic'
patient.save()
sku = d['sku']
sku.display_name = 'Demo Paracetamol 500 mg Tablet'
sku.is_dispensable = True
sku.status = sku.STATUS_ACTIVE
sku.save()
cmp = sku.manufactured_product.clinical_product
IngredientComposition.objects.create(clinical_product=cmp, active_substance=ActiveSubstance.all_objects.get(tenant=tenant),
                                     numerator_value=Decimal('500'), numerator_unit='mg')
order = SalesOrder.all_objects.create(tenant=tenant, branch=branch, customer=d['sales_order'].customer,
                                      order_number='SO-DHA-DEMO-01', subtotal=Decimal('150'), total=Decimal('150'), status='APPROVED')
SalesOrderLine.all_objects.create(tenant=tenant, sales_order=order, sku=sku, requested_quantity=Decimal('2'),
                                  approved_quantity=Decimal('2'), unit='TABLET', line_total=Decimal('150'), status='APPROVED')
PosRegister.all_objects.create(tenant=tenant, location=branch, code='DHA02', name='DHA Demo Till', state='AVAILABLE')
print('Synthetic branch, actors, prescriber, patient, medicine, stock, priced order and till created.')
