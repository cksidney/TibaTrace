from decimal import Decimal
from apps.inventory.models import InventoryLedgerEntry
from apps.prescription.models import DispensingCheck, DispensingEpisode, MedicineSupply, PatientCounselling, Prescription, PrescriptionItem
from apps.prescription.payment_models import PaymentSettlement
from apps.prescription.rx_intake_models import PrescriptionIntakeReceipt

rx = Prescription.all_objects.get(prescription_number='RX-DHA-WINDOWS-PAPER')
episode = DispensingEpisode.all_objects.get(prescription=rx)
intake = PrescriptionIntakeReceipt.all_objects.get(prescription=rx)
checker = DispensingCheck.all_objects.get(episode=episode, outcome='PASSED')
settlement = PaymentSettlement.all_objects.get(payment_tender__payment_intent__dispensing_episode=episode)
supply = MedicineSupply.all_objects.get(episode=episode)
stock = InventoryLedgerEntry.all_objects.get(source_document_type='MEDICINE_SUPPLY',source_document_id=str(supply.pk))
assert rx.legal_validation_state == 'PASSED' and rx.pharmacist_verification_state == 'VERIFIED'
assert rx.metadata['signature_evidence'] == 'PHYSICAL_ORIGINAL_INSPECTED'
assert PrescriptionItem.all_objects.get(prescription=rx).route == 'Oral'
assert intake.actor.username == 'demo.intake' and checker.checked_by.username == 'demo.checker'
assert settlement.amount == Decimal('150') and settlement.source == 'CASH'
assert settlement.recorded_by.username == 'demo.cashier'
assert episode.payment_state == 'PAID' and episode.collected_at is not None
assert PatientCounselling.all_objects.get(episode=episode).counselling_completed
assert stock.quantity_delta == Decimal('-2')
print('One intake receipt, one independent check, one KES 150 cash settlement, one collection and exactly two units deducted.')
