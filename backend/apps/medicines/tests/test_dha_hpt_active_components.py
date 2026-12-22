from types import SimpleNamespace

from apps.medicines.api.serializers import GovernmentCatalogueMedicineSerializer
from apps.medicines.management.commands.import_dha_active_components import (
    DEFAULT_SNAPSHOT,
    _load_snapshot,
)


def test_dha_hpt_active_component_snapshot_is_complete_and_versioned():
    snapshot, concepts, snapshot_hash = _load_snapshot(DEFAULT_SNAPSHOT)

    assert snapshot["source"]["version"] == "2026-10-14"
    assert snapshot["chapter_member_count"] == 2632
    assert len(concepts) == 2631
    assert len({row["code"] for row in concepts}) == 2631
    assert snapshot_hash == "35e2be11da84f77c60a91d4fb74d960c3034d9b064d195486c92ceafda8efd05"
    assert sum(row["substance_type"] == "COMBINATION" for row in concepts) == 515
    assert snapshot["retired_crosswalks"] == [{
        "code": "AC11098",
        "reason": "duplicate; Acetylsalicylic Acid survives as AC10262",
        "replacement_code": "AC10262",
    }]


def test_government_catalogue_active_component_retires_to_dha_survivor():
    serializer = GovernmentCatalogueMedicineSerializer()

    assert serializer.get_active_component_code(SimpleNamespace(metadata={
        "active_component": {"code": "AC11098"},
    })) == "AC10262"
    assert serializer.get_active_component_code(SimpleNamespace(metadata={
        "active_component": {"code": "AC10262"},
    })) == "AC10262"
