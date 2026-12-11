from django.urls import path
from rest_framework.routers import DefaultRouter

from apps.medicines.api.onboarding import (
    LegacyItemAdd,
    LegacyItemCatalogueLock,
    LegacyItemList,
    LegacyItemRelease,
    LegacyItemRename,
    LegacyItemReview,
    LegacyItemStage,
    LegacyItemUpload,
    LegacyOpeningStocktakeTemplate,
    OpeningCountConfirmation,
    OpeningStockFile,
    OpeningStockFileRelease,
    OpeningStockFileTemplate,
    StarterItemCatalogueDownload,
    TenantItemCatalogueDownload,
)
from apps.medicines.api.views import (
    ActiveSubstanceViewSet,
    AdministrationRouteViewSet,
    BranchAssortmentViewSet,
    ClinicalMedicinalProductViewSet,
    CommercialSKUViewSet,
    DoseFormViewSet,
    GovernmentCatalogueBulkSelectionView,
    GovernmentCatalogueSelectionView,
    GovernmentCatalogueView,
    IngredientCompositionViewSet,
    ManufacturedMedicinalProductViewSet,
    ManufacturerViewSet,
    MedicineViewSet,
    PackageDefinitionViewSet,
    ProductIdentifierViewSet,
    SubstitutionGroupViewSet,
    SubstitutionPolicyViewSet,
    TherapeuticClassificationViewSet,
)

from .onboarding import LegacyImportDiscard, LegacyOpeningCountUpload

router = DefaultRouter()
router.register("dose-forms", DoseFormViewSet, basename="dose-forms")
router.register("routes", AdministrationRouteViewSet, basename="routes")
router.register("manufacturers", ManufacturerViewSet, basename="manufacturers")
router.register("classifications", TherapeuticClassificationViewSet, basename="classifications")
router.register("substances", ActiveSubstanceViewSet, basename="substances")
router.register("clinical-products", ClinicalMedicinalProductViewSet, basename="clinical-products")
router.register("ingredients", IngredientCompositionViewSet, basename="ingredients")
router.register("manufactured-products", ManufacturedMedicinalProductViewSet, basename="manufactured-products")
router.register("packages", PackageDefinitionViewSet, basename="packages")
router.register("skus", CommercialSKUViewSet, basename="skus")
router.register("identifiers", ProductIdentifierViewSet, basename="identifiers")
router.register("substitution-groups", SubstitutionGroupViewSet, basename="substitution-groups")
router.register("substitution-policies", SubstitutionPolicyViewSet, basename="substitution-policies")
router.register("branch-assortments", BranchAssortmentViewSet, basename="branch-assortments")
router.register("catalog", MedicineViewSet, basename="catalog")


urlpatterns = [
    path("initial-setup/opening-file/", OpeningStockFile.as_view(), name="opening-stock-file"),
    path("initial-setup/confirm-count/", OpeningCountConfirmation.as_view(), name="confirm-opening-count"),
    path("initial-setup/opening-file/release/", OpeningStockFileRelease.as_view(), name="opening-stock-file-release"),
    path("initial-setup/opening-file/template/", OpeningStockFileTemplate.as_view(), name="opening-stock-file-template"),
    path("initial-setup/stocktake-upload/", LegacyOpeningCountUpload.as_view(), name="legacy-opening-count-upload"),
    path("initial-setup/catalogue-lock/", LegacyItemCatalogueLock.as_view(), name="legacy-item-catalogue-lock"),
    path("initial-setup/imports/<uuid:pk>/discard/", LegacyImportDiscard.as_view(), name="legacy-import-discard"),
    path("initial-setup/", LegacyItemList.as_view(), name="legacy-item-setup"),
    path("initial-setup/add/", LegacyItemAdd.as_view(), name="legacy-item-add"),
    path("initial-setup/import/", LegacyItemUpload.as_view(), name="legacy-item-upload"),
    path("initial-setup/starter-item-template/", StarterItemCatalogueDownload.as_view(), name="starter-item-catalogue-download"),
    path("initial-setup/item-list/", TenantItemCatalogueDownload.as_view(), name="tenant-item-catalogue-download"),
    path("initial-setup/stocktake-template/", LegacyOpeningStocktakeTemplate.as_view(), name="legacy-opening-stocktake-template"),
    path("initial-setup/<uuid:pk>/review/", LegacyItemReview.as_view(), name="legacy-item-review"),
    path("initial-setup/<uuid:pk>/display-name/", LegacyItemRename.as_view(), name="legacy-item-rename"),
    path("initial-setup/<uuid:pk>/stage/", LegacyItemStage.as_view(), name="legacy-item-stage"),
    path("initial-setup/<uuid:pk>/release/", LegacyItemRelease.as_view(), name="legacy-item-release"),
    path(
        "government-catalogue/",
        GovernmentCatalogueView.as_view(),
        name="government-catalogue",
    ),
    path(
        "government-catalogue/<uuid:pk>/selection/",
        GovernmentCatalogueSelectionView.as_view(),
        name="government-catalogue-selection",
    ),
    path(
        "government-catalogue/bulk-selection/",
        GovernmentCatalogueBulkSelectionView.as_view(),
        name="government-catalogue-bulk-selection",
    ),
    *router.urls,
]
