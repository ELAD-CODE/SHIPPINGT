/**
 * Smart Shipment Identifier & Carrier Detection
 *
 * Supports:
 * - ISO 6346 Ocean Containers (with check-digit validation)
 * - Master Bills of Lading (SCAC / ocean carrier prefixes)
 * - IATA Air Waybills / AWB (11 digits, mod-7 check digit, airline prefix map)
 * - Israel Post (international & domestic formats)
 * - Express Parcel Couriers (UPS, FedEx, DHL, TNT, DPD, GLS, Aramex)
 */

import type {
  CarrierCategory,
  CarrierPattern,
  ContainerDetails,
  ShipmentType,
} from '@/types/index';

export const SHIPMENT_TYPE_LABELS: Record<ShipmentType, string> = {
  container: 'מכולה ימית',
  ocean_bl: 'שטר מטען ימי (B/L)',
  awb: 'שטר מטען אווירי (AWB)',
  israel_post: 'דואר ישראל',
  parcel: 'חבילת בלדרות',
  unknown: 'משלוח בינלאומי',
};

export interface AnalyzedShipment {
  normalized: string;
  compact: string;
  shipmentType: ShipmentType;
  shipmentTypeLabel: string;
  carrier: CarrierPattern | null;
  airlineName?: string;
  airlineNameHebrew?: string;
  container?: ContainerDetails;
  trackingUrl?: string;
  isAwbCheckDigitValid?: boolean;
}

/**
 * Normalize raw user input (uppercase, collapse whitespace).
 */
export function normalizeTrackingNumber(raw: string): string {
  return raw.trim().toUpperCase().replace(/\s+/g, ' ');
}

/**
 * Compact tracking number (strip spaces and hyphens for regex matching & API calls).
 */
export function compactTrackingNumber(raw: string): string {
  return raw.trim().toUpperCase().replace(/[\s-]+/g, '');
}

const ISO_6346_LETTER_VALUES: Record<string, number> = {
  A: 10, B: 12, C: 13, D: 14, E: 15, F: 16, G: 17, H: 18, I: 19,
  J: 20, K: 21, L: 23, M: 24, N: 25, O: 26, P: 27, Q: 28, R: 29,
  S: 30, T: 31, U: 32, V: 34, W: 35, X: 36, Y: 37, Z: 38,
};

/**
 * Validate ISO 6346 container check digit.
 * Standard: 4 letters (owner code + category U/J/Z) + 6 serial digits + 1 check digit.
 */
export function validateIso6346(containerNumber: string): boolean {
  const clean = compactTrackingNumber(containerNumber);
  if (!/^[A-Z]{3}[UJZ]\d{7}$/.test(clean)) {
    return false;
  }

  let sum = 0;
  for (let i = 0; i < 10; i++) {
    const ch = clean[i];
    const value = i < 4 ? ISO_6346_LETTER_VALUES[ch] : ch.charCodeAt(0) - 48;
    sum += value * Math.pow(2, i);
  }

  const checkDigit = (sum % 11) % 10;
  return checkDigit === clean.charCodeAt(10) - 48;
}

/**
 * Validate IATA AWB (Air Waybill) check digit.
 * Format: 3-digit airline prefix + 7-digit serial + 1 check digit (serial % 7).
 */
export function validateAwbCheckDigit(awbNumber: string): boolean {
  const digits = compactTrackingNumber(awbNumber);
  if (!/^\d{11}$/.test(digits)) {
    return false;
  }
  const serial = Number(digits.slice(3, 10));
  const check = Number(digits[10]);
  return serial % 7 === check;
}

interface AirlineInfo {
  name: string;
  nameHebrew: string;
  buildUrl?: (awb: string) => string;
}

function formatAwb(raw: string): string {
  const d = compactTrackingNumber(raw);
  return d.length === 11 ? `${d.slice(0, 3)}-${d.slice(3)}` : raw;
}

const AIRLINE_PREFIXES: Record<string, AirlineInfo> = {
  '114': {
    name: 'EL AL Cargo',
    nameHebrew: 'אל על קרגו',
    buildUrl: (awb) =>
      `https://www.elal.com/en/Cargo/Pages/Track-Your-Shipment.aspx?awb=${encodeURIComponent(formatAwb(awb))}`,
  },
  '020': {
    name: 'Lufthansa Cargo',
    nameHebrew: 'לופטהנזה קרגו',
    buildUrl: () => 'https://www.lufthansa-cargo.com/en/eservices/etracking',
  },
  '057': {
    name: 'Air France KLM Cargo',
    nameHebrew: 'אייר פראנס קרגו',
    buildUrl: () => 'https://www.afklcargo.com/WW/en/local/app/index.jsp#/myCargo/trackAndTrace',
  },
  '074': {
    name: 'KLM Cargo',
    nameHebrew: 'KLM קרגו',
    buildUrl: () => 'https://www.afklcargo.com/WW/en/local/app/index.jsp#/myCargo/trackAndTrace',
  },
  '125': {
    name: 'IAG Cargo (British Airways)',
    nameHebrew: 'בריטיש איירווייס קרגו',
    buildUrl: () => 'https://www.iagcargo.com/en/track-and-trace/',
  },
  '176': {
    name: 'Emirates SkyCargo',
    nameHebrew: 'אמירייטס סקיי קרגו',
    buildUrl: () => 'https://www.skycargo.com/track-shipment/',
  },
  '235': {
    name: 'Turkish Cargo',
    nameHebrew: 'טורקיש קרגו',
    buildUrl: () => 'https://www.turkishcargo.com/en/online-services/shipment-tracking',
  },
  '071': {
    name: 'Ethiopian Cargo',
    nameHebrew: 'אתיופיאן קרגו',
    buildUrl: () => 'https://cargo.ethiopianairlines.com/track-shipment',
  },
  '006': {
    name: 'Delta Cargo',
    nameHebrew: 'דלתא קרגו',
    buildUrl: () => 'https://www.deltacargo.com/Cargo/trackShipment',
  },
  '016': {
    name: 'United Cargo',
    nameHebrew: 'יונייטד קרגו',
    buildUrl: () => 'https://www.unitedcargo.com/en/us/track/awb.html',
  },
  '001': {
    name: 'American Airlines Cargo',
    nameHebrew: 'אמריקן איירליינס קרגו',
    buildUrl: () => 'https://www.aacargo.com/AACargo/tracking',
  },
  '055': {
    name: 'ITA Airways Cargo',
    nameHebrew: 'ITA איירווייס קרגו',
    buildUrl: () => 'https://www.itacargo.com/tracking',
  },
  '082': {
    name: 'Brussels Airlines Cargo',
    nameHebrew: 'בראסלס איירליינס קרגו',
    buildUrl: () => 'https://www.lufthansa-cargo.com/en/eservices/etracking',
  },
  '160': {
    name: 'Cathay Cargo',
    nameHebrew: 'קתאי קרגו',
    buildUrl: () => 'https://www.cathaycargo.com/en-us/track-and-trace.html',
  },
  '180': {
    name: 'Korean Air Cargo',
    nameHebrew: 'קוריאן אייר קרגו',
    buildUrl: () => 'https://cargo.koreanair.com/en/tracking',
  },
  '257': {
    name: 'Austrian Cargo',
    nameHebrew: 'אוסטריאן קרגו',
    buildUrl: () => 'https://www.lufthansa-cargo.com/en/eservices/etracking',
  },
  '618': {
    name: 'Singapore Airlines Cargo',
    nameHebrew: 'סינגפור איירליינס קרגו',
    buildUrl: () => 'https://www.siacargo.com/e-services/quicksearch/',
  },
  '724': {
    name: 'SWISS WorldCargo',
    nameHebrew: 'סוויס קרגו',
    buildUrl: () => 'https://www.swissworldcargo.com/en/tracking',
  },
  '157': {
    name: 'Qatar Airways Cargo',
    nameHebrew: 'קטאר איירווייס קרגו',
    buildUrl: () => 'https://www.qrcargo.com/s/track-your-shipment',
  },
  '607': {
    name: 'Etihad Cargo',
    nameHebrew: 'איתיחאד קרגו',
    buildUrl: () => 'https://www.etihadcargo.com/en/track-and-trace',
  },
  '098': {
    name: 'Air India Cargo',
    nameHebrew: 'אייר אינדיה קרגו',
    buildUrl: () => 'https://www.airindia.com/in/en/cargo.html',
  },
  '406': {
    name: 'UPS Air Cargo',
    nameHebrew: 'UPS מטען אווירי',
    buildUrl: () => 'https://aircargo.ups.com/',
  },
  '023': {
    name: 'FedEx Air Cargo',
    nameHebrew: 'FedEx מטען אווירי',
    buildUrl: () => 'https://www.fedex.com/en-us/shipping/freight.html',
  },
  '774': {
    name: 'DHL Global Forwarding (Air)',
    nameHebrew: 'DHL שילוח אווירי',
    buildUrl: () => 'https://www.dhl.com/il-en/home/tracking.html',
  },
};

export const CARRIER_PATTERNS: CarrierPattern[] = [
  // Ocean Carriers (Israel-relevant & global top lines)
  {
    code: 'zim',
    name: 'ZIM Integrated Shipping',
    nameHebrew: 'צים (ZIM)',
    category: 'ocean',
    patterns: [/^ZIM[UJZ]\d{7}$/, /^ZCSU\d{7}$/, /^ZCLU\d{7}$/],
    blPatterns: [/^ZIM[A-Z]{3,4}\d{7,10}$/, /^ZIMU[A-Z0-9]{6,12}$/],
    trackingMoreCode: 'zim',
    buildTrackingUrl: (num) =>
      `https://www.zim.com/tools/track-a-shipment?consnumber=${encodeURIComponent(num)}`,
  },
  {
    code: 'maersk',
    name: 'Maersk',
    nameHebrew: 'מארסק (Maersk)',
    category: 'ocean',
    patterns: [/^(MAEU|MSKU|MRKU|SUDU|SEAU|PONU|MCKU)\d{7}$/],
    blPatterns: [/^MAEU[A-Z0-9]{6,12}$/, /^2\d{8}$/],
    trackingMoreCode: 'maersk',
    buildTrackingUrl: (num) =>
      `https://www.maersk.com/tracking/${encodeURIComponent(num)}`,
  },
  {
    code: 'msc',
    name: 'MSC (Mediterranean Shipping Company)',
    nameHebrew: 'MSC',
    category: 'ocean',
    patterns: [/^(MSCU|MEDU|MSMU|CAIU|TRHU)\d{7}$/],
    blPatterns: [/^MEDU[A-Z0-9]{6,12}$/, /^MSC[A-Z]{2,4}\d{6,12}$/],
    trackingMoreCode: null,
    buildTrackingUrl: (num) =>
      `https://www.msc.com/en/track-a-shipment?trackingNumber=${encodeURIComponent(num)}`,
  },
  {
    code: 'cma-cgm',
    name: 'CMA CGM',
    nameHebrew: 'CMA CGM',
    category: 'ocean',
    patterns: [/^(CMAU|CMDU|APLU|ANNU|CGMU|ECMU)\d{7}$/],
    blPatterns: [/^(CMA|CMD|APLU)[A-Z0-9]{6,14}$/],
    trackingMoreCode: null,
    buildTrackingUrl: (num) =>
      `https://www.cma-cgm.com/ebusiness/tracking/search?Reference=${encodeURIComponent(num)}`,
  },
  {
    code: 'hapag-lloyd',
    name: 'Hapag-Lloyd',
    nameHebrew: 'האפאג-לויד (Hapag-Lloyd)',
    category: 'ocean',
    patterns: [/^(HLCU|HLXU|UASU|HLBU)\d{7}$/],
    blPatterns: [/^HLCU[A-Z0-9]{6,14}$/],
    trackingMoreCode: null,
    buildTrackingUrl: (num) =>
      `https://www.hapag-lloyd.com/en/online-business/track/track-by-booking-solution.html?blno=${encodeURIComponent(num)}`,
  },
  {
    code: 'cosco',
    name: 'COSCO Shipping',
    nameHebrew: 'קוסקו (COSCO)',
    category: 'ocean',
    patterns: [/^(COSU|CSNU|CCLU|CBHU)\d{7}$/],
    blPatterns: [/^COSU\d{8,12}$/],
    trackingMoreCode: 'cosco',
    buildTrackingUrl: (num) =>
      `https://elines.coscoshipping.com/ebusiness/cargoTracking?trackingType=CONTAINER&number=${encodeURIComponent(num)}`,
  },
  {
    code: 'evergreen',
    name: 'Evergreen Marine',
    nameHebrew: 'אוורגרין (Evergreen)',
    category: 'ocean',
    patterns: [/^(EGLV|EGHU|EMCU|EGSU|EISU)\d{7}$/],
    blPatterns: [/^EGLV\d{8,14}$/],
    trackingMoreCode: null,
    buildTrackingUrl: () => 'https://ct.shipmentlink.com/servlet/TDB1_CargoTracking.do',
  },
  {
    code: 'one',
    name: 'ONE (Ocean Network Express)',
    nameHebrew: 'ONE',
    category: 'ocean',
    patterns: [/^(ONEY|NYKU|MOLU|KKFU)\d{7}$/],
    blPatterns: [/^ONEY[A-Z0-9]{8,14}$/],
    trackingMoreCode: null,
    buildTrackingUrl: (num) =>
      `https://ecomm.one-line.com/one-ecom/manage-shipment/cargo-tracking?trakNoParam=${encodeURIComponent(num)}`,
  },
  {
    code: 'oocl',
    name: 'OOCL',
    nameHebrew: 'OOCL',
    category: 'ocean',
    patterns: [/^OOLU\d{7}$/],
    blPatterns: [/^OOLU\d{8,12}$/],
    trackingMoreCode: null,
    buildTrackingUrl: () => 'https://www.oocl.com/eng/ourservices/eservices/cargotracking/Pages/cargotracking.aspx',
  },
  {
    code: 'yang-ming',
    name: 'Yang Ming',
    nameHebrew: 'יאנג מינג (Yang Ming)',
    category: 'ocean',
    patterns: [/^YMLU\d{7}$/],
    blPatterns: [/^YMLU[A-Z0-9]{7,12}$/],
    trackingMoreCode: null,
    buildTrackingUrl: () => 'https://www.yangming.com/e-service/Track_Trace/track_trace_cargo_tracking.aspx',
  },
  {
    code: 'hmm',
    name: 'HMM',
    nameHebrew: 'HMM',
    category: 'ocean',
    patterns: [/^(HDMU|HMMU)\d{7}$/],
    blPatterns: [/^(HDMU|HMMU)[A-Z0-9]{7,12}$/],
    trackingMoreCode: null,
    buildTrackingUrl: () => 'https://www.hmm21.com/e-service/general/trackNTrace/TrackNTrace.do',
  },

  // Air Cargo (AWB)
  {
    code: 'air-cargo',
    name: 'Air Cargo (AWB)',
    nameHebrew: 'מטען אווירי (AWB)',
    category: 'air',
    patterns: [/^\d{3}-?\d{8}$/],
    trackingMoreCode: null,
    buildTrackingUrl: (num) => {
      const prefix = compactTrackingNumber(num).slice(0, 3);
      const airline = AIRLINE_PREFIXES[prefix];
      if (airline?.buildUrl) {
        return airline.buildUrl(num);
      }
      return `https://www.track-trace.com/aircargo?number=${encodeURIComponent(formatAwb(num))}`;
    },
  },

  // Israel Post
  {
    code: 'israel-post',
    name: 'Israel Post',
    nameHebrew: 'דואר ישראל',
    category: 'post',
    patterns: [/^[A-Z]{2}\d{9}IL$/],
    trackingMoreCode: 'israel-post',
    buildTrackingUrl: (num) =>
      `https://israelpost.co.il/itemtrace/?itemcode=${encodeURIComponent(num)}`,
  },

  // Express Parcel Couriers
  {
    code: 'ups',
    name: 'UPS',
    nameHebrew: 'UPS',
    category: 'parcel',
    patterns: [/^1Z[A-Z0-9]{16}$/],
    trackingMoreCode: 'ups',
    buildTrackingUrl: (num) =>
      `https://www.ups.com/track?loc=he_IL&tracknum=${encodeURIComponent(num)}`,
  },
  {
    code: 'fedex',
    name: 'FedEx',
    nameHebrew: 'FedEx (פדקס)',
    category: 'parcel',
    patterns: [/^\d{12}$/, /^\d{14}$/, /^\d{15}$/, /^\d{20}$/, /^\d{22}$/],
    trackingMoreCode: 'fedex',
    buildTrackingUrl: (num) =>
      `https://www.fedex.com/fedextrack/?trknbr=${encodeURIComponent(num)}`,
  },
  {
    code: 'dhl',
    name: 'DHL Express',
    nameHebrew: 'DHL אקספרס',
    category: 'parcel',
    patterns: [/^\d{10}$/, /^(JJD|JD)\d{10,18}$/, /^0034\d{16}$/],
    trackingMoreCode: 'dhl',
    buildTrackingUrl: (num) =>
      `https://www.dhl.com/il-en/home/tracking/tracking-express.html?submit=1&tracking-id=${encodeURIComponent(num)}`,
  },
  {
    code: 'tnt',
    name: 'TNT',
    nameHebrew: 'TNT',
    category: 'parcel',
    patterns: [/^GE\d{9}WW$/],
    trackingMoreCode: 'tnt',
    buildTrackingUrl: (num) =>
      `https://www.tnt.com/express/he_il/site/shipping-tools/tracking.html?searchType=con&cons=${encodeURIComponent(num)}`,
  },
  {
    code: 'aramex',
    name: 'Aramex',
    nameHebrew: 'Aramex (ארמקס)',
    category: 'parcel',
    patterns: [],
    trackingMoreCode: 'aramex',
    buildTrackingUrl: (num) =>
      `https://www.aramex.com/il/en/track/results?ShipmentNumber=${encodeURIComponent(num)}`,
  },
  {
    code: 'dpd',
    name: 'DPD',
    nameHebrew: 'DPD',
    category: 'parcel',
    patterns: [],
    trackingMoreCode: 'dpd',
    buildTrackingUrl: (num) =>
      `https://tracking.dpd.de/status/en_US/parcel/${encodeURIComponent(num)}`,
  },
  {
    code: 'gls',
    name: 'GLS',
    nameHebrew: 'GLS',
    category: 'parcel',
    patterns: [],
    trackingMoreCode: 'gls',
    buildTrackingUrl: (num) =>
      `https://gls-group.com/GROUP/en/parcel-tracking?match=${encodeURIComponent(num)}`,
  },
];

/**
 * Fully analyze a tracking number before calling any external API.
 */
export function analyzeTrackingNumber(
  rawNumber: string,
  explicitCarrierCode?: string
): AnalyzedShipment {
  const normalized = normalizeTrackingNumber(rawNumber);
  const compact = compactTrackingNumber(rawNumber);

  // Explicit carrier override from dropdown
  if (explicitCarrierCode && explicitCarrierCode !== 'auto') {
    const carrier = getCarrierByCode(explicitCarrierCode);
    if (carrier) {
      let shipmentType: ShipmentType = 'unknown';
      let container: ContainerDetails | undefined;
      let isAwbCheckDigitValid: boolean | undefined;
      let airlineName: string | undefined;
      let airlineNameHebrew: string | undefined;

      if (carrier.category === 'ocean') {
        if (/^[A-Z]{3}[UJZ]\d{7}$/.test(compact)) {
          shipmentType = 'container';
          container = {
            number: compact,
            isValidCheckDigit: validateIso6346(compact),
          };
        } else {
          shipmentType = 'ocean_bl';
        }
      } else if (carrier.category === 'air') {
        shipmentType = 'awb';
        isAwbCheckDigitValid = validateAwbCheckDigit(compact);
        const airline = AIRLINE_PREFIXES[compact.slice(0, 3)];
        airlineName = airline?.name;
        airlineNameHebrew = airline?.nameHebrew;
      } else if (carrier.category === 'post') {
        shipmentType = 'israel_post';
      } else {
        shipmentType = 'parcel';
      }

      return {
        normalized,
        compact,
        shipmentType,
        shipmentTypeLabel: SHIPMENT_TYPE_LABELS[shipmentType],
        carrier,
        airlineName,
        airlineNameHebrew,
        container,
        isAwbCheckDigitValid,
        trackingUrl: carrier.buildTrackingUrl?.(compact),
      };
    }
  }

  // 1. Exact known ocean container format (4 letters with U/J/Z + 7 digits)
  if (/^[A-Z]{3}[UJZ]\d{7}$/.test(compact)) {
    const isValidCheckDigit = validateIso6346(compact);
    const oceanCarriers = CARRIER_PATTERNS.filter((c) => c.category === 'ocean');
    const matched = oceanCarriers.find((c) => c.patterns.some((r) => r.test(compact))) || null;

    return {
      normalized,
      compact,
      shipmentType: 'container',
      shipmentTypeLabel: SHIPMENT_TYPE_LABELS.container,
      carrier: matched,
      container: { number: compact, isValidCheckDigit },
      trackingUrl:
        matched?.buildTrackingUrl?.(compact) ||
        `https://www.track-trace.com/container?number=${encodeURIComponent(compact)}`,
    };
  }

  // 2. Known ocean Master B/L prefixes
  const oceanCarriers = CARRIER_PATTERNS.filter((c) => c.category === 'ocean');
  for (const carrier of oceanCarriers) {
    if (carrier.blPatterns?.some((r) => r.test(compact))) {
      return {
        normalized,
        compact,
        shipmentType: 'ocean_bl',
        shipmentTypeLabel: SHIPMENT_TYPE_LABELS.ocean_bl,
        carrier,
        trackingUrl: carrier.buildTrackingUrl?.(compact),
      };
    }
  }

  // 3. Air Waybill (AWB): XXX-XXXXXXXX or 11 digits with valid IATA mod-7 check digit
  // Checked BEFORE DHL/FedEx so 11-digit AWBs are never misrouted as parcel shipments.
  const isHyphenatedAwb = /^\d{3}-\d{8}$/.test(normalized);
  const isElevenDigits = /^\d{11}$/.test(compact);
  if (isHyphenatedAwb || (isElevenDigits && validateAwbCheckDigit(compact))) {
    const prefix = compact.slice(0, 3);
    const airline = AIRLINE_PREFIXES[prefix];
    const airCarrier = getCarrierByCode('air-cargo');
    return {
      normalized,
      compact,
      shipmentType: 'awb',
      shipmentTypeLabel: SHIPMENT_TYPE_LABELS.awb,
      carrier: airCarrier,
      airlineName: airline?.name,
      airlineNameHebrew: airline?.nameHebrew,
      isAwbCheckDigitValid: validateAwbCheckDigit(compact),
      trackingUrl: airCarrier?.buildTrackingUrl?.(compact),
    };
  }

  // 4. Israel Post international format (e.g. RR123456789IL)
  if (/^[A-Z]{2}\d{9}IL$/.test(compact)) {
    const ilPost = getCarrierByCode('israel-post');
    return {
      normalized,
      compact,
      shipmentType: 'israel_post',
      shipmentTypeLabel: SHIPMENT_TYPE_LABELS.israel_post,
      carrier: ilPost,
      trackingUrl: ilPost?.buildTrackingUrl?.(compact),
    };
  }

  // 5. Known Express Parcel formats
  const parcelCarriers = CARRIER_PATTERNS.filter((c) => c.category === 'parcel');
  for (const carrier of parcelCarriers) {
    if (carrier.patterns.some((r) => r.test(compact))) {
      return {
        normalized,
        compact,
        shipmentType: 'parcel',
        shipmentTypeLabel: SHIPMENT_TYPE_LABELS.parcel,
        carrier,
        trackingUrl: carrier.buildTrackingUrl?.(compact),
      };
    }
  }

  // 6. Unknown format — let TrackingMore v4 courier detect handle it
  return {
    normalized,
    compact,
    shipmentType: 'unknown',
    shipmentTypeLabel: SHIPMENT_TYPE_LABELS.unknown,
    carrier: null,
  };
}

/**
 * Legacy helper kept for compatibility.
 */
export function detectCarrier(trackingNumber: string): CarrierPattern | null {
  return analyzeTrackingNumber(trackingNumber).carrier;
}

/**
 * Get carrier by code (handles common aliases too).
 */
export function getCarrierByCode(code: string): CarrierPattern | null {
  const normalized = code.trim().toLowerCase();
  const aliases: Record<string, string> = {
    israelpost: 'israel-post',
    hapag: 'hapag-lloyd',
    cmacgm: 'cma-cgm',
    awb: 'air-cargo',
    yangming: 'yang-ming',
  };
  const target = aliases[normalized] || normalized;
  return CARRIER_PATTERNS.find((p) => p.code === target) || null;
}

/**
 * Get all carriers ordered by category for dropdowns.
 */
export function getAllCarriers(): CarrierPattern[] {
  return CARRIER_PATTERNS;
}

export function getCategoryLabelHebrew(category: CarrierCategory): string {
  const labels: Record<CarrierCategory, string> = {
    ocean: 'הובלה ימית ומכולות',
    air: 'מטען אווירי (AWB)',
    post: 'דואר',
    parcel: 'בלדרות ואקספרס',
  };
  return labels[category];
}
