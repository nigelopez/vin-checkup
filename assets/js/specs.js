/**
 * Turns vPIC's flat list of ~150 fields into the grouped, human-readable
 * specification cards on the report, plus the headline facts on the cover.
 */

import { formatMake, formatPlant, titleCase } from './nhtsa.js';
import { formatNumber, sentenceCase } from './ui.js';

const toNumber = (value) => {
  const n = parseFloat(String(value ?? '').replace(/,/g, ''));
  return Number.isFinite(n) ? n : null;
};
const trimZeros = (n, digits = 1) => String(Number(n.toFixed(digits)));

const SMALL_WORDS = new Set(['of', 'and', 'the', 'a', 'an', 'for', 'de', 'in', 'on', 'at', 'by']);
const KEEP_UPPER = new Set(['LLC', 'USA', 'US', 'GM', 'BMW', 'FCA', 'AG', 'NA', 'II', 'III', 'LP', 'GMBH', 'MFG', 'SA', 'KIA', 'TMMK', 'CAMI', 'NUMMI']);

/** "HONDA OF CANADA MFG., A DIVISION…" → "Honda of Canada MFG., a Division…". Mixed-case text is left alone. */
export function prettyCaps(text) {
  const value = String(text || '').trim();
  if (!value || /[a-z]/.test(value)) return value;
  return value.split(/(\s+)/).map((word, index) => {
    const bare = word.replace(/[^A-Z0-9]/g, '');
    if (!bare) return word;
    if (KEEP_UPPER.has(bare)) return word;
    if (index > 0 && SMALL_WORDS.has(bare.toLowerCase())) return word.toLowerCase();
    return titleCase(word);
  }).join('');
}

/* ───────────────────────────── Headline summaries ───────────────────────────── */

const CONFIG_LETTER = [
  [/in-?line|straight/i, 'I'], [/v-?shaped|^v$/i, 'V'], [/horizontally|boxer|flat/i, 'Flat-'], [/w-?shaped/i, 'W'], [/rotary/i, 'Rotary'],
];

const isElectricOnly = (f) => /electric/i.test(f.FuelTypePrimary || '') && !f.FuelTypeSecondary && !/hybrid|hev/i.test(f.ElectrificationLevel || '');

export function engineSummary(f) {
  if (isElectricOnly(f) || /BEV/i.test(f.ElectrificationLevel || '')) {
    const motor = f.OtherEngineInfo && /motor/i.test(f.OtherEngineInfo) ? sentenceCase(f.OtherEngineInfo.split(/[-–(]/)[0]) : 'Electric motor';
    return motor.trim() || 'Electric motor';
  }
  const litres = toNumber(f.DisplacementL);
  const cylinders = toNumber(f.EngineCylinders);
  const letter = (CONFIG_LETTER.find(([re]) => re.test(f.EngineConfiguration || '')) || [])[1] || '';
  const parts = [];
  if (litres) parts.push(`${litres.toFixed(1)}L`);
  if (cylinders) parts.push(letter === 'Rotary' ? 'Rotary' : letter ? `${letter}${cylinders}` : `${cylinders}-cylinder`);
  if (/^yes$/i.test(f.Turbo || '')) parts.push('Turbo');
  return parts.join(' ');
}

export function powerSummary(f) {
  const hp = toNumber(f.EngineHP);
  const hpTo = toNumber(f.EngineHP_to);
  if (hp) return hpTo && hpTo !== hp ? `${Math.round(Math.min(hp, hpTo))}–${Math.round(Math.max(hp, hpTo))} hp` : `${Math.round(hp)} hp`;
  const kw = toNumber(f.EngineKW);
  return kw ? `${Math.round(kw)} kW` : '';
}

export function transmissionSummary(f) {
  const style = f.TransmissionStyle || '';
  const speeds = toNumber(f.TransmissionSpeeds);
  if (!style && !speeds) return '';
  if (/continuously|cvt/i.test(style)) return 'CVT automatic';
  if (/dual-?clutch|dct/i.test(style)) return speeds ? `${speeds}-speed dual-clutch` : 'Dual-clutch automatic';
  if (/automated manual/i.test(style)) return speeds ? `${speeds}-speed automated manual` : 'Automated manual';
  if (/manual/i.test(style)) return speeds ? `${speeds}-speed manual` : 'Manual';
  if (/auto/i.test(style)) return speeds && speeds > 1 ? `${speeds}-speed automatic` : speeds === 1 ? 'Single-speed automatic' : 'Automatic';
  return speeds ? `${speeds}-speed ${style.toLowerCase()}`.trim() : style;
}

export function driveSummary(f) {
  const drive = f.DriveType || '';
  if (!drive) return '';
  if (/2WD\/4WD/i.test(drive)) return '2WD or 4WD';
  if (/AWD|all-?wheel/i.test(drive)) return 'All-wheel drive';
  if (/4WD|4x4|4-wheel/i.test(drive)) return 'Four-wheel drive';
  if (/FWD|front-?wheel/i.test(drive)) return 'Front-wheel drive';
  if (/RWD|rear-?wheel/i.test(drive)) return 'Rear-wheel drive';
  if (/4x2/i.test(drive)) return 'Two-wheel drive (4x2)';
  if (/6x4|6x2|6x6|8x4/i.test(drive)) return drive;
  return drive;
}

export function driveShort(f) {
  const drive = f.DriveType || '';
  if (/2WD\/4WD/i.test(drive)) return '';
  if (/AWD|all-?wheel/i.test(drive)) return 'AWD';
  if (/4WD|4x4|4-wheel/i.test(drive)) return '4WD';
  if (/FWD|front-?wheel/i.test(drive)) return 'FWD';
  if (/RWD|rear-?wheel/i.test(drive)) return 'RWD';
  if (/4x2/i.test(drive)) return '2WD';
  return '';
}

export function electrificationSummary(f) {
  const level = f.ElectrificationLevel || '';
  if (/BEV/i.test(level)) return 'Battery electric';
  if (/PHEV|plug-?in/i.test(level)) return 'Plug-in hybrid';
  if (/mild/i.test(level)) return 'Mild hybrid';
  if (/FCEV|fuel cell/i.test(level)) return 'Fuel-cell electric';
  if (/HEV|hybrid/i.test(level)) return 'Hybrid';
  return '';
}

export function fuelSummary(f) {
  const ev = electrificationSummary(f);
  const primary = f.FuelTypePrimary || '';
  if (ev === 'Battery electric') return 'Electric';
  if (ev) return primary && !/electric/i.test(primary) ? `${ev} · ${primary.toLowerCase()}` : ev;
  const secondary = f.FuelTypeSecondary || '';
  if (primary && secondary && secondary !== primary) return `${primary} / ${secondary.toLowerCase()}`;
  if (/flexible|ffv|e85/i.test(primary)) return 'Flex fuel (E85)';
  return primary;
}

const BODY_NAMES = [
  [/sport utility|suv|multipurpose/i, 'SUV'], [/crossover/i, 'Crossover'], [/sedan|saloon/i, 'Sedan'],
  [/hatchback|liftback/i, 'Hatchback'], [/convertible|cabriolet/i, 'Convertible'], [/roadster/i, 'Roadster'],
  [/coupe/i, 'Coupe'], [/wagon/i, 'Wagon'], [/minivan/i, 'Minivan'], [/cargo van/i, 'Cargo van'], [/van/i, 'Van'],
  [/pickup/i, 'Pickup'], [/motorcycle/i, 'Motorcycle'], [/bus/i, 'Bus'], [/trailer/i, 'Trailer'],
  [/incomplete/i, 'Incomplete vehicle'], [/truck-?tractor/i, 'Truck tractor'], [/truck/i, 'Truck'],
];

export function bodyName(f) {
  const body = f.BodyClass || '';
  const match = BODY_NAMES.find(([re]) => re.test(body));
  if (match) return match[1];
  return body ? sentenceCase(body.split('/')[0]) : '';
}

export function cabName(f) {
  const cab = f.BodyCabType || '';
  if (/crew/i.test(cab)) return 'Crew cab';
  if (/extended|super cab|king|access|quad/i.test(cab)) return 'Extended cab';
  if (/regular|standard/i.test(cab)) return 'Regular cab';
  return '';
}

export function bodySummary(f) {
  const name = bodyName(f);
  const doors = toNumber(f.Doors);
  const cab = cabName(f);
  if (name === 'Pickup' && cab) return `Pickup · ${cab.toLowerCase()}`;
  if (name && doors) return `${name} · ${doors} doors`;
  return name;
}

/** The line under the vehicle name: trim, body, drive. */
export function vehicleSubtitle(vehicle) {
  const f = vehicle.fields;
  const parts = [];
  const trim = (vehicle.trim || '').trim();
  if (trim && trim.length <= 34) parts.push(trim);
  else if (vehicle.series && vehicle.series.length <= 24 && !/[\/]/.test(vehicle.series)) parts.push(vehicle.series);
  const body = bodyName(f);
  const said = parts.join(' ').toLowerCase();
  // "I4 Coupe" already says coupe: don't repeat the body style after it.
  if (body && !said.includes(body.toLowerCase())) parts.push(body === 'Pickup' && cabName(f) ? `${cabName(f)} pickup` : body);
  const drive = driveShort(f);
  if (drive) parts.push(drive);
  const ev = electrificationSummary(f);
  if (ev) parts.push(ev);
  return parts;
}

/** Up to six headline facts for the report cover. */
export function coverFacts(vehicle) {
  const f = vehicle.fields;
  const electric = electrificationSummary(f) === 'Battery electric';
  const battery = toNumber(f.BatteryKWh);
  const seats = toNumber(f.Seats);
  const facts = [
    { icon: electric ? 'bolt' : 'gauge', label: electric ? 'Motor' : 'Engine', value: engineSummary(f) },
    { icon: 'bolt', label: 'Power', value: powerSummary(f) },
    { icon: 'gearbox', label: 'Transmission', value: transmissionSummary(f) },
    { icon: 'drive', label: 'Drivetrain', value: driveSummary(f) },
    { icon: electric ? 'bolt' : 'fuel', label: electric && battery ? 'Battery' : 'Fuel', value: electric && battery ? `${trimZeros(battery)} kWh` : fuelSummary(f) },
    { icon: 'car', label: 'Body', value: bodySummary(f) },
    { icon: 'person', label: 'Seating', value: seats ? `${seats} seats` : '' },
  ];
  return facts.filter((fact) => fact.value).slice(0, 6);
}

/* ─────────────────────────────── Specification groups ───────────────────────── */

const inches = (v) => { const n = toNumber(v); return n ? `${trimZeros(n)} in` : ''; };
const yesNo = (v) => (/^(yes|y|true)$/i.test(v) ? 'Yes' : /^(no|n|false)$/i.test(v) ? 'No' : v);
const range = (a, b, unit) => {
  const from = toNumber(a); const to = toNumber(b);
  if (!from) return '';
  return to && to !== from ? `${trimZeros(Math.min(from, to))}–${trimZeros(Math.max(from, to))} ${unit}` : `${trimZeros(from)} ${unit}`;
};

/** "Class 1C: 4,001 - 5,000 lb (1,814 - 2,268 kg)" → "4,001–5,000 lb (Class 1C)". */
function weightClass(value) {
  const m = /^Class\s+([0-9A-Z]+):\s*(.+?)\s*(?:\((.*?kg.*?)\))?$/i.exec(value || '');
  if (!m) return value || '';
  return `${m[2].replace(/\s*-\s*/g, '–')} (Class ${m[1]})`;
}

/**
 * Row definitions: `keys` are the vPIC fields a row consumes; `value(f, vehicle)`
 * builds the display text ('' hides the row).
 */
const GROUPS = [
  {
    key: 'vehicle', title: 'Vehicle', icon: 'car',
    rows: [
      { label: 'Model year', keys: ['ModelYear'], value: (f) => f.ModelYear },
      { label: 'Make', keys: ['Make'], value: (f) => formatMake(f.Make) },
      { label: 'Model', keys: ['Model'], value: (f) => f.Model },
      { label: 'Series', keys: ['Series', 'Series2'], value: (f) => [f.Series, f.Series2].filter(Boolean).join(' · ') },
      { label: 'Trim', keys: ['Trim', 'Trim2'], value: (f) => [f.Trim, f.Trim2].filter(Boolean).join(' · ') },
      { label: 'Body style', keys: ['BodyClass'], value: (f) => (f.BodyClass || '').replace(/\s*\[(.*?)\]/g, ' ($1)').replace(/\s*\/\s*/g, ' / ') },
      { label: 'Vehicle type', keys: ['VehicleType'], value: (f) => sentenceCase(f.VehicleType).replace(/\(mpv\)/i, '(MPV)') },
      { label: 'Cab type', keys: ['BodyCabType'], value: (f) => f.BodyCabType },
      { label: 'Doors', keys: ['Doors'], value: (f) => f.Doors },
      { label: 'Seating', keys: ['Seats', 'SeatRows'], value: (f) => [f.Seats && `${f.Seats} seats`, f.SeatRows && `${f.SeatRows} ${f.SeatRows === '1' ? 'row' : 'rows'}`].filter(Boolean).join(' · ') },
      { label: 'Bed', keys: ['BedType', 'BedLengthIN'], value: (f) => [f.BedType, inches(f.BedLengthIN)].filter(Boolean).join(' · ') },
      { label: 'Base price when new', keys: ['BasePrice'], value: (f) => { const n = toNumber(f.BasePrice); return n ? `$${formatNumber(Math.round(n))}` : ''; } },
      { label: 'Steering', keys: ['SteeringLocation'], value: (f) => f.SteeringLocation },
      { label: 'Destination market', keys: ['DestinationMarket'], value: (f) => f.DestinationMarket },
    ],
  },
  {
    key: 'engine', title: 'Engine & performance', icon: 'gauge',
    rows: [
      { label: 'Engine', keys: [], value: (f) => engineSummary(f) },
      { label: 'Horsepower', keys: ['EngineHP', 'EngineHP_to'], value: (f) => powerSummary({ ...f, EngineKW: '' }) },
      { label: 'Power output', keys: ['EngineKW'], value: (f) => { const n = toNumber(f.EngineKW); return n ? `${trimZeros(n)} kW` : ''; } },
      { label: 'Displacement', keys: ['DisplacementL', 'DisplacementCC', 'DisplacementCI'], value: (f) => {
        const l = toNumber(f.DisplacementL); const cc = toNumber(f.DisplacementCC); const ci = toNumber(f.DisplacementCI);
        return [l && `${l.toFixed(1)} L`, cc && `${formatNumber(Math.round(cc))} cc`, ci && `${Math.round(ci)} cu in`].filter(Boolean).join(' · ');
      } },
      { label: 'Cylinders', keys: ['EngineCylinders'], value: (f) => f.EngineCylinders },
      { label: 'Layout', keys: ['EngineConfiguration'], value: (f) => f.EngineConfiguration },
      { label: 'Turbocharged', keys: ['Turbo'], value: (f) => yesNo(f.Turbo || '') },
      { label: 'Valve train', keys: ['ValveTrainDesign'], value: (f) => f.ValveTrainDesign },
      { label: 'Fuel injection', keys: ['FuelInjectionType'], value: (f) => f.FuelInjectionType },
      { label: 'Fuel', keys: ['FuelTypePrimary'], value: (f) => f.FuelTypePrimary },
      { label: 'Secondary fuel', keys: ['FuelTypeSecondary'], value: (f) => f.FuelTypeSecondary },
      { label: 'Electrification', keys: ['ElectrificationLevel'], value: (f) => f.ElectrificationLevel },
      { label: 'Engine code', keys: ['EngineModel'], value: (f) => f.EngineModel },
      { label: 'Engine maker', keys: ['EngineManufacturer'], value: (f) => prettyCaps(f.EngineManufacturer) },
      { label: 'Cooling', keys: ['CoolingType'], value: (f) => f.CoolingType },
      { label: 'Stroke cycle', keys: ['EngineCycles'], value: (f) => (f.EngineCycles ? `${f.EngineCycles}-stroke` : '') },
      { label: 'Top speed', keys: ['TopSpeedMPH'], value: (f) => (f.TopSpeedMPH ? `${f.TopSpeedMPH} mph` : '') },
      { label: 'Engine notes', keys: ['OtherEngineInfo'], value: (f) => f.OtherEngineInfo },
    ],
  },
  {
    key: 'battery', title: 'Battery & charging', icon: 'bolt',
    rows: [
      { label: 'Battery type', keys: ['BatteryType'], value: (f) => f.BatteryType },
      { label: 'Capacity', keys: ['BatteryKWh', 'BatteryKWh_to'], value: (f) => range(f.BatteryKWh, f.BatteryKWh_to, 'kWh') },
      { label: 'Voltage', keys: ['BatteryV', 'BatteryV_to'], value: (f) => range(f.BatteryV, f.BatteryV_to, 'V') },
      { label: 'Current', keys: ['BatteryA', 'BatteryA_to'], value: (f) => range(f.BatteryA, f.BatteryA_to, 'A') },
      { label: 'Cells', keys: ['BatteryCells'], value: (f) => f.BatteryCells },
      { label: 'Modules', keys: ['BatteryModules'], value: (f) => f.BatteryModules },
      { label: 'Packs', keys: ['BatteryPacks'], value: (f) => f.BatteryPacks },
      { label: 'Charger level', keys: ['ChargerLevel'], value: (f) => f.ChargerLevel },
      { label: 'Onboard charger', keys: ['ChargerPowerKW'], value: (f) => (f.ChargerPowerKW ? `${f.ChargerPowerKW} kW` : '') },
      { label: 'Drive unit', keys: ['EVDriveUnit'], value: (f) => f.EVDriveUnit },
      { label: 'Battery notes', keys: ['BatteryInfo'], value: (f) => f.BatteryInfo },
    ],
  },
  {
    key: 'drivetrain', title: 'Drivetrain & chassis', icon: 'drive',
    rows: [
      { label: 'Drive type', keys: ['DriveType'], value: (f) => driveSummary(f) },
      { label: 'Transmission', keys: ['TransmissionStyle', 'TransmissionSpeeds'], value: (f) => transmissionSummary(f) },
      { label: 'Axles', keys: ['Axles', 'AxleConfiguration'], value: (f) => [f.Axles, f.AxleConfiguration].filter(Boolean).join(' · ') },
      { label: 'Brake system', keys: ['BrakeSystemType', 'BrakeSystemDesc'], value: (f) => [f.BrakeSystemType, f.BrakeSystemDesc].filter(Boolean).join(' · ') },
      { label: 'Wheels', keys: ['Wheels'], value: (f) => f.Wheels },
      { label: 'Wheel size', keys: ['WheelSizeFront', 'WheelSizeRear'], value: (f) => {
        const front = toNumber(f.WheelSizeFront); const rear = toNumber(f.WheelSizeRear);
        if (front && rear && front !== rear) return `${front} in front · ${rear} in rear`;
        return front || rear ? `${front || rear} in` : '';
      } },
      { label: 'Wheelbase', keys: ['WheelBaseShort', 'WheelBaseLong', 'WheelBaseType'], value: (f) => [range(f.WheelBaseShort || f.WheelBaseLong, f.WheelBaseShort ? f.WheelBaseLong : '', 'in'), f.WheelBaseType].filter(Boolean).join(' · ') },
      { label: 'Track width', keys: ['TrackWidth'], value: (f) => inches(f.TrackWidth) },
    ],
  },
  {
    key: 'weight', title: 'Weight & capacity', icon: 'layers',
    rows: [
      { label: 'Gross vehicle weight rating', keys: ['GVWR', 'GVWR_to'], value: (f) => {
        const from = weightClass(f.GVWR); const to = weightClass(f.GVWR_to);
        return to && to !== from ? `${from} to ${to}` : from;
      } },
      { label: 'Gross combination weight rating', keys: ['GCWR', 'GCWR_to'], value: (f) => [weightClass(f.GCWR), f.GCWR_to && f.GCWR_to !== f.GCWR ? weightClass(f.GCWR_to) : ''].filter(Boolean).join(' to ') },
      { label: 'Curb weight', keys: ['CurbWeightLB'], value: (f) => { const n = toNumber(f.CurbWeightLB); return n ? `${formatNumber(Math.round(n))} lb` : ''; } },
      { label: 'Trailer type', keys: ['TrailerType', 'TrailerBodyType'], value: (f) => [f.TrailerType, f.TrailerBodyType].filter(Boolean).join(' · ') },
      { label: 'Trailer length', keys: ['TrailerLength'], value: (f) => (f.TrailerLength ? `${f.TrailerLength} ft` : '') },
      { label: 'Bus type', keys: ['BusType', 'BusFloorConfigType'], value: (f) => [f.BusType, f.BusFloorConfigType].filter(Boolean).join(' · ') },
      { label: 'Bus length', keys: ['BusLength'], value: (f) => (f.BusLength ? `${f.BusLength} ft` : '') },
      { label: 'Motorcycle chassis', keys: ['MotorcycleChassisType', 'MotorcycleSuspensionType', 'CustomMotorcycleType'], value: (f) => [f.MotorcycleChassisType, f.MotorcycleSuspensionType, f.CustomMotorcycleType].filter(Boolean).join(' · ') },
    ],
  },
  {
    key: 'restraints', title: 'Airbags & restraints', icon: 'shield-check',
    rows: [
      { label: 'Front airbags', keys: ['AirBagLocFront'], value: (f) => f.AirBagLocFront },
      { label: 'Side airbags', keys: ['AirBagLocSide'], value: (f) => f.AirBagLocSide },
      { label: 'Curtain airbags', keys: ['AirBagLocCurtain'], value: (f) => f.AirBagLocCurtain },
      { label: 'Knee airbags', keys: ['AirBagLocKnee'], value: (f) => f.AirBagLocKnee },
      { label: 'Seat-cushion airbags', keys: ['AirBagLocSeatCushion'], value: (f) => f.AirBagLocSeatCushion },
      { label: 'Seat belts', keys: ['SeatBeltsAll'], value: (f) => f.SeatBeltsAll },
      { label: 'Belt pretensioners', keys: ['Pretensioner'], value: (f) => yesNo(f.Pretensioner || '') },
      { label: 'Other restraints', keys: ['OtherRestraintSystemInfo'], value: (f) => f.OtherRestraintSystemInfo },
    ],
  },
  {
    key: 'origin', title: 'Where it was built', icon: 'factory',
    rows: [
      { label: 'Manufacturer', keys: ['Manufacturer'], value: (f) => prettyCaps(f.Manufacturer) },
      { label: 'Assembly plant', keys: ['PlantCity', 'PlantState', 'PlantCountry'], value: (f) => formatPlant(f) },
      { label: 'Plant operator', keys: ['PlantCompanyName'], value: (f) => prettyCaps(f.PlantCompanyName) },
      { label: 'VIN pattern', keys: ['VehicleDescriptor'], value: (f) => f.VehicleDescriptor, mono: true },
      { label: 'NHTSA note', keys: ['Note'], value: (f) => f.Note },
    ],
  },
];

/** Equipment that vPIC reports as Standard / Optional rather than as a value. */
const FEATURES = [
  ['ABS', 'Anti-lock brakes (ABS)'], ['ESC', 'Electronic stability control'], ['TractionControl', 'Traction control'],
  ['TPMS', 'Tire-pressure monitoring'], ['CIB', 'Automatic emergency braking'], ['ForwardCollisionWarning', 'Forward collision warning'],
  ['DynamicBrakeSupport', 'Dynamic brake support'], ['PedestrianAutomaticEmergencyBraking', 'Pedestrian emergency braking'],
  ['RearAutomaticEmergencyBraking', 'Rear emergency braking'], ['AdaptiveCruiseControl', 'Adaptive cruise control'],
  ['LaneDepartureWarning', 'Lane-departure warning'], ['LaneKeepSystem', 'Lane-keeping assist'], ['LaneCenteringAssistance', 'Lane centering'],
  ['BlindSpotMon', 'Blind-spot warning'], ['BlindSpotIntervention', 'Blind-spot intervention'], ['RearCrossTrafficAlert', 'Rear cross-traffic alert'],
  ['RearVisibilitySystem', 'Backup camera'], ['ParkAssist', 'Park assist'], ['DaytimeRunningLight', 'Daytime running lights'],
  ['SemiautomaticHeadlampBeamSwitching', 'Automatic high beams'], ['AdaptiveDrivingBeam', 'Adaptive driving beam'], ['AdaptiveHeadlights', 'Adaptive headlights'],
  ['LowerBeamHeadlampLightSource', 'Headlamp type'], ['KeylessIgnition', 'Keyless ignition'], ['AutoReverseSystem', 'Auto-reverse windows'],
  ['AutomaticPedestrianAlertingSound', 'Pedestrian alert sound'], ['EDR', 'Event data recorder'], ['CAN_AACN', 'Automatic crash notification'],
  ['DriverAssist', 'Driver assist'], ['SAEAutomationLevel', 'SAE automation level'], ['WheelieMitigation', 'Wheelie mitigation'],
  ['CombinedBrakingSystem', 'Combined braking system'],
];

/** Fields that are bookkeeping, not specifications. */
const HIDDEN = new Set([
  'VIN', 'ErrorCode', 'ErrorText', 'AdditionalErrorText', 'SuggestedVIN', 'PossibleValues', 'MakeID', 'ManufacturerId', 'ModelID',
  'NCSABodyType', 'NCSAMake', 'NCSAModel', 'NCSANote', 'NCSAMapExcApprovedBy', 'NCSAMapExcApprovedOn', 'NCSAMappingException',
  'CashForClunkers', 'SAEAutomationLevel_to', 'ActiveSafetySysNote',
]);

const labelFromKey = (key) => sentenceCase(key.replace(/_/g, ' ').replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/\b(IN|LB|MPH|KW|CC|CI)$/, ' ($1)'));

function featureStatus(value) {
  if (/^standard$/i.test(value)) return { status: 'standard', text: 'Standard' };
  if (/^optional$/i.test(value)) return { status: 'optional', text: 'Optional' };
  if (/^(yes)$/i.test(value)) return { status: 'standard', text: 'Yes' };
  if (/^(no|not available|none)$/i.test(value)) return { status: 'none', text: 'Not fitted' };
  return { status: 'value', text: value };
}

/**
 * @returns {{groups: Array<{key,title,icon,rows:Array<{label,value,mono?}>}>,
 *            features: Array<{label,status,text}>, featureNote: string,
 *            other: Array<{label,value}>, count: number}}
 */
export function buildSpecs(vehicle) {
  const f = vehicle.fields;
  const used = new Set(HIDDEN);
  const groups = [];
  let count = 0;

  for (const group of GROUPS) {
    const rows = [];
    for (const row of group.rows) {
      row.keys.forEach((key) => used.add(key));
      const value = String(row.value(f, vehicle) || '').trim();
      if (!value) continue;
      if (row.keys.length === 0 && !rows.length && group.key === 'engine' && !f.DisplacementL && !f.EngineCylinders && !/electric/i.test(f.FuelTypePrimary || '')) continue;
      rows.push({ label: row.label, value, mono: row.mono === true });
      count += Math.max(1, row.keys.filter((key) => f[key]).length);
    }
    if (rows.length) groups.push({ key: group.key, title: group.title, icon: group.icon, rows });
  }

  const features = [];
  for (const [key, label] of FEATURES) {
    used.add(key);
    if (!f[key]) continue;
    features.push({ label, ...featureStatus(f[key]) });
    count += 1;
  }
  const order = { standard: 0, value: 1, optional: 2, none: 3 };
  features.sort((a, b) => order[a.status] - order[b.status]);

  const other = Object.keys(f).filter((key) => !used.has(key)).sort()
    .map((key) => ({ label: labelFromKey(key), value: f[key] }));
  count += other.length;

  return { groups, features, featureNote: f.ActiveSafetySysNote || '', other, count };
}
