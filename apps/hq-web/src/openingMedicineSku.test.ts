import { expect, it } from 'vitest';
import type { CatalogueIntakeOptions, GovernmentCatalogueMedicine } from './api.js';
import { prepareOpeningMedicineSku } from './openingMedicineSku.js';

const review = { master_catalogue_code: 'PH-15', ppb_registration_number: 'PPB-1', sales_unit: 'tablet', pack_description: 'Single tablet' };
const reference: GovernmentCatalogueMedicine = {
  id: 'catalogue-15', code: 'PH-15', generic_name: 'Example ingredient', brand_name: 'Example brand',
  active_component_code: '',
  dosage_form: 'Tablet', strength: '10 mg', route: '', licence_identifier: 'PPB-1', manufacturer_name: 'Example maker',
  keml_status: '', level_of_use: '', status: 'INACTIVE', catalogue_standard: 'KE-ETCD', source_updated_at: '',
  selected: true, selection_status: 'SELECTED', tenant_code: 'PH-15',
};
const options: CatalogueIntakeOptions = {
  dose_forms: [{ id: 'tablet', code: 'TAB', name: 'Tablet' }],
  manufacturers: [{ id: 'maker', legal_name: 'Example maker', trading_name: '', code: 'EX', regulator_identifier: '', country: '', is_active: true }],
  substances: [{ id: 'ingredient', code: 'ING', canonical_name: 'Example ingredient', display_name: 'Example ingredient',
    substance_type: 'CHEMICAL', controlled_classification: 'NONE', status: 'ACTIVE', is_global: true }],
  packages: [{ id: 'single', code: 'ONE', description: 'Single tablet', unit_of_measure: 'tablet' },
    { id: 'whole-pack', code: 'PACK', description: '100 tablets', unit_of_measure: 'tablet' }],
};

it('copies suggestions from an exact eTCD and PPB match and keeps the saved selling pack', () => {
  const result = prepareOpeningMedicineSku(review, [{ ...reference, code: 'PH-150' }, reference], options);
  expect(result.fields).toEqual({ canonical_name: 'Example ingredient', brand_name: 'Example brand', dose_form_id: 'tablet',
    manufacturer_id: 'maker', active_substance_id: 'ingredient', strength_value: '10', strength_unit: 'mg', package_definition_id: 'single' });
});

it('does not suggest a product for a conflicting PPB number or a discontinued reference', () => {
  for (const record of [{ ...reference, licence_identifier: 'PPB-2' }, { ...reference, status: 'DISCONTINUED' }]) {
    const result = prepareOpeningMedicineSku(review, [record], options);
    expect(result.reference).toBeUndefined();
    expect(result.fields).toEqual({ package_definition_id: 'single' });
  }
});

it('leaves combination strength and unresolved manufacturer and package choices blank', () => {
  const result = prepareOpeningMedicineSku({ ...review, pack_description: 'Unmatched tablet pack' },
    [{ ...reference, strength: '10/20 mg', manufacturer_name: 'Missing maker' }], options);
  expect(result.fields).not.toHaveProperty('manufacturer_id');
  expect(result.fields).not.toHaveProperty('active_substance_id');
  expect(result.fields).not.toHaveProperty('strength_value');
  expect(result.fields).not.toHaveProperty('package_definition_id');
  expect(result.missingManufacturer).toBe(true);
});

it('flags an exact code and PPB match whose strength conflicts with the saved pack', () => {
  const result = prepareOpeningMedicineSku({ ...review, pack_description: '100 mg 1s' }, [reference], options);
  expect(result.strengthConflict).toBe(true);
  expect(result.fields).not.toHaveProperty('brand_name');
  expect(result.fields).not.toHaveProperty('strength_value');
});

it('resolves the active ingredient by the authoritative DHA code when the display name differs', () => {
  const codedReference = { ...reference, generic_name: 'Azithromycin 500 mg Oral Tablet', active_component_code: 'AC10746' };
  const codedOptions = { ...options, substances: [
    { ...options.substances[0]!, id: 'wrong-name', code: 'AC00001', canonical_name: 'Not the ingredient',
      display_name: 'Not the ingredient', substance_type: 'ACTIVE_COMPONENT' },
    { ...options.substances[0]!, id: 'azithromycin', code: 'AC10746', canonical_name: 'Azithromycin',
      display_name: 'Azithromycin', substance_type: 'ACTIVE_COMPONENT' },
  ] };
  const result = prepareOpeningMedicineSku(review, [codedReference], codedOptions);
  expect(result.fields).toHaveProperty('active_substance_id', 'azithromycin');
  expect(result.missingActiveSubstance).toBe(false);
});

it('does not fall back to a different ingredient when a DHA code cannot be resolved', () => {
  const codedReference = { ...reference, active_component_code: 'AC99999' };
  const result = prepareOpeningMedicineSku(review, [codedReference], options);
  expect(result.fields).not.toHaveProperty('active_substance_id');
  expect(result.missingActiveSubstance).toBe(true);
});

it('keeps DHA combination codes out of the single-ingredient intake', () => {
  const codedReference = { ...reference, active_component_code: 'AC12345' };
  const combinationOptions = { ...options, substances: [
    { ...options.substances[0]!, id: 'combo', code: 'AC12345', canonical_name: 'Example A/Example B',
      display_name: 'Example A/Example B', substance_type: 'COMBINATION' },
  ] };
  const result = prepareOpeningMedicineSku(review, [codedReference], combinationOptions);
  expect(result.fields).not.toHaveProperty('active_substance_id');
  expect(result.combinationNeedsReview).toBe(true);
  expect(result.missingActiveSubstance).toBe(true);
});
