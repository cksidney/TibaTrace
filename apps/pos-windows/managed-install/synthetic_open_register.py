from decimal import Decimal
from uuid import UUID
from apps.identity.models import User
from apps.pos_shift.models import PosRegister
from apps.pos_shift.operations import RegisterOpeningService

cashier = User.objects.get(username='demo.cashier')
register = PosRegister.all_objects.get(tenant=cashier.tenant, code='DHA02')
assert UUID(register.device_id).version == 4
if register.state != 'OPEN':
    RegisterOpeningService.open(tenant=cashier.tenant, register_id=register.id, actor=cashier,
                                device_id=register.device_id, opening_amount=Decimal('0.00'))
print('Synthetic cashier shift is open on the enrolled Android installation.')
