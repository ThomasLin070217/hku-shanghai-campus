/** Amap native satellite ruler, 2026-11-14. Practical uncertainty, not a survey.
 * See references/scale-calibration/REPORT.md and measurements.json.
 * North pair measured directly; shared tower column alignment is inferred.
 * Do not use this horizontal check to validate height or underground levels. */
export const SCALE_CALIBRATION = {
 id: 'amap-2026-11-14',
 appliesTo: 'default layout; edited parameters require rechecking against measurements.json',
 horizontalStatus: 'satellite-ruler-checked-local-layout-adjusted',
 verticalStatus: 'estimated-not-measured',
 source: 'references/scale-calibration/REPORT.md',
 imageryDate: 'unknown',
 worldUnits: 'metres',
 globalScaleFactor: 1,
 // SM04 is the east pair. The west pair reads ~285 px on the same
 // image, consistent with that pitch. No surveyed ground coordinates.
 towerCentreSpacing: 73,
 // M03 entrance directory and M02 footprint proportions. No survey or
 // satellite ground endpoints for the north lane. See docs/GROUND-2026-12-13.md.
 northFacadeGapEstimate: 13,
 towerSpacingUncertainty: 3,
 columnCentreSpacing: 116,
 columnSpacingUncertainty: 3,
};
export const NORTH_ROW_Z=-70;
export const NORTH_DEPTH=30;
export const CDS1_DEPTH=45;
export const MID_TOWER_Z=NORTH_ROW_Z+NORTH_DEPTH/2+SCALE_CALIBRATION.northFacadeGapEstimate+CDS1_DEPTH/2;
// Metres relative to the south face of CDS-1, positive towards CDS-2.
export const cds1Z=(offset:number)=>MID_TOWER_Z+CDS1_DEPTH/2+offset;
export const SOUTH_TOWER_Z=MID_TOWER_Z+SCALE_CALIBRATION.towerCentreSpacing;
export const COLUMN_X = SCALE_CALIBRATION.columnCentreSpacing / 2;
// Retain each facade-relative feature's prior offset. These positions are inferred,
// not individually measured from the satellite image.
export const COLUMN_SHIFT = COLUMN_X - 52;
export const CALIBRATED_LAYOUT = {
 westWalkX: -20 - COLUMN_SHIFT,
 eastLampX: 15.3 + COLUMN_SHIFT,
 eastKerbX: [14.6 + COLUMN_SHIFT, 22.65 + COLUMN_SHIFT],
};
