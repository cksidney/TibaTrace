import type { CatalogueIntakeOptions, GovernmentCatalogueMedicine, LegacySetupReview } from './api.js';

const normalise = (value?: string) => (value ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
const perUnitStrength = /^(\d+(?:\.\d{1,4})?)\s*(mg|mcg|g|iu)$/i;

function uniqueOption<T extends { readonly id: string }>(options: readonly T[], matches: (option: T) => boolean) {
  const candidates = options.filter(matches);
  return candidates.length === 1 ? candidates[0]!.id : undefined;
}

export function prepareOpeningMedicineSku(
  review: LegacySetupReview,
  records: readonly GovernmentCatalogueMedicine[],
  options: CatalogueIntakeOptions,
) {
  const code = review.master_catalogue_code?.trim();
  const registration = normalise(review.ppb_registration_number);
  const reference = code && registration ? records.find((record) =>
    record.code === code && normalise(record.licence_identifier) === registration && ['ACTIVE', 'INACTIVE'].includes(record.status),
  ) : undefined;
  const unit = review.sales_unit?.trim().toLowerCase();
  const pack = normalise(review.pack_description);
  const packageId = unit && pack ? uniqueOption(options.packages, (option) =>
    option.unit_of_measure.trim().toLowerCase() === unit && normalise(option.description) === pack,
  ) : undefined;
  const packageFields = packageId ? { package_definition_id: packageId } : {};
  const doseForm = normalise(reference?.dosage_form);
  const solidUnit = ['tablet', 'capsule'].includes(doseForm);
  const strength = perUnitStrength.exec(reference?.strength.trim() ?? '');
  const packStrength = perUnitStrength.exec(pack.replace(/\s+1s?$/i, ''));
  const sameStrengthUnit = packStrength && strength && normalise(packStrength[2]) === normalise(strength[2]);
  const strengthConflict = Boolean(solidUnit && packStrength && (!strength ||
    (sameStrengthUnit && Number(packStrength[1]) !== Number(strength[1]))));
  if (!reference || strengthConflict) {
    return { strengthConflict, reference: undefined, missingManufacturer: false, fields: packageFields };
  }

  const manufacturer = normalise(reference.manufacturer_name);
  const manufacturerId = manufacturer ? uniqueOption(options.manufacturers, (option) =>
    option.is_active && [option.legal_name, option.trading_name].some((name) => normalise(name) === manufacturer),
  ) : undefined;
  const doseFormId = doseForm ? uniqueOption(options.dose_forms, (option) => normalise(option.name) === doseForm) : undefined;
  const generic = normalise(reference.generic_name);
  const substanceId = generic ? uniqueOption(options.substances, (option) =>
    option.status === 'ACTIVE' && [option.canonical_name, option.display_name].some((name) => normalise(name) === generic),
  ) : undefined;
  // The existing draft intake represents strength per unit. Leave liquid concentrations and
  // combination strengths for explicit review, even when the national reference is exact.
  const unitStrength = solidUnit && strength && Number(strength[1]) > 0 && (!packStrength || sameStrengthUnit);
  return {
    strengthConflict,
    reference,
    missingManufacturer: Boolean(manufacturer && !manufacturerId),
    fields: {
      ...packageFields,
      ...(reference.generic_name.trim() ? { canonical_name: reference.generic_name.trim() } : {}),
      ...(reference.brand_name.trim() ? { brand_name: reference.brand_name.trim() } : {}),
      ...(manufacturerId ? { manufacturer_id: manufacturerId } : {}),
      ...(doseFormId ? { dose_form_id: doseFormId } : {}),
      ...(substanceId && unitStrength && strength ? {
        active_substance_id: substanceId, strength_value: strength[1]!, strength_unit: strength[2]!,
      } : {}),
    },
  };
}
