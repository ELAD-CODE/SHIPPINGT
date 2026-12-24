/**
 * TrackingMore API v4 Client + Smart Multi-Modal Routing
 *
 * Key fixes over the previous v3 client:
 * - Uses official v4 endpoints:
 *   - POST /v4/couriers/detect (NOT /v3/trackings/detect or /v4/carriers/detect)
 *   - GET  /v4/trackings/get?tracking_numbers=... (NOT POST)
 *   - POST /v4/trackings/create (gracefully handles 4101 "already exists")
 * - Parses v4 `meta.code` envelope and both `origin_info.trackinfo` / `destination_info.trackinfo`
 * - Runs local ISO 6346 / SCAC / B/L / IATA AWB / Israel Post detection BEFORE TrackingMore
 *   so ocean containers & AWBs are never misidentified as parcel couriers (e.g. packeta / dhlparcel-nl)
 * - Returns direct official carrier tracking links for ocean/air shipments not covered by TrackingMore
 */

import axios, { AxiosError, AxiosRequestConfig } from 'axios';
import type {
  CarrierInfo,
  TrackingError,
  TrackingEvent,
  TrackingResult,
} from '@/types/index';
import {
  analyzeTrackingNumber,
  AnalyzedShipment,
  getCarrierByCode,
} from '@/lib/carriers';

const TRACKINGMORE_V4_BASE = 'https://api.trackingmore.com/v4';
const API_TIMEOUT = 12000;

interface TrackingMoreMeta {
  code: number;
  type?: string;
  message?: string;
}

interface TrackingMoreCheckpoint {
  checkpoint_date?: string;
  date?: string;
  checkpoint_delivery_status?: string;
  tracking_detail?: string;
  status_description?: string;
  location?: string;
  details?: string;
  city?: string;
  state?: string;
  country_iso2?: string;
}

interface TrackingMoreTrackingItem {
  id?: string;
  tracking_number: string;
  courier_code?: string;
  carrier_code?: string;
  courier_name?: string;
  delivery_status?: string;
  status?: string;
  status_info?: string;
  latest_event?: string;
  latest_checkpoint_time?: string;
  updated_at?: string;
  transit_time?: number;
  scheduled_delivery_date?: string | null;
  origin_country?: string | null;
  origin_city?: string | null;
  destination_country?: string | null;
  destination_city?: string | null;
  origin_info?: {
    courier_code?: string;
    weblink?: string | null;
    trackinfo?: TrackingMoreCheckpoint[] | null;
  } | null;
  destination_info?: {
    courier_code?: string;
    weblink?: string | null;
    trackinfo?: TrackingMoreCheckpoint[] | null;
  } | null;
}

interface TrackingMoreEnvelope<T> {
  meta?: TrackingMoreMeta;
  data?: T;
}

interface TrackingMoreDetectedCourier {
  courier_code: string;
  courier_name: string;
  courier_url?: string;
}

/**
 * Build axios request config using the server-side environment variable.
 */
function getAxiosConfig(): AxiosRequestConfig {
  const apiKey = process.env.TRACKINGMORE_API_KEY;

  if (!apiKey) {
    throw new Error('MISSING_API_KEY');
  }

  return {
    headers: {
      'Tracking-Api-Key': apiKey,
      'Content-Type': 'application/json',
    },
    timeout: API_TIMEOUT,
  };
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Detect parcel courier via TrackingMore v4 (`POST /v4/couriers/detect`).
 */
export async function detectCarrierFromAPI(
  trackingNumber: string
): Promise<{ code: string; name: string; url?: string } | null> {
  try {
    const response = await axios.post<TrackingMoreEnvelope<TrackingMoreDetectedCourier[]>>(
      `${TRACKINGMORE_V4_BASE}/couriers/detect`,
      { tracking_number: trackingNumber },
      getAxiosConfig()
    );

    const list = response.data?.data;
    if (response.data?.meta?.code === 200 && Array.isArray(list) && list.length > 0) {
      const first = list[0];
      return {
        code: first.courier_code,
        name: first.courier_name,
        url: first.courier_url,
      };
    }

    return null;
  } catch (error) {
    console.error('[TrackingMore] Courier detection error:', error instanceof Error ? error.message : error);
    return null;
  }
}

/**
 * Fetch an existing tracking entry via `GET /v4/trackings/get`.
 * Returns `null` when TrackingMore reports 4102 (tracking does not exist yet).
 */
async function fetchTrackingFromV4(
  trackingNumber: string,
  courierCode?: string
): Promise<TrackingMoreTrackingItem | null> {
  try {
    const params: Record<string, string> = {
      tracking_numbers: trackingNumber,
    };
    if (courierCode) {
      params.courier_code = courierCode;
    }

    const response = await axios.get<TrackingMoreEnvelope<TrackingMoreTrackingItem[]>>(
      `${TRACKINGMORE_V4_BASE}/trackings/get`,
      {
        ...getAxiosConfig(),
        params,
      }
    );

    const items = response.data?.data;
    if (response.data?.meta?.code === 200 && Array.isArray(items) && items.length > 0) {
      return items[0];
    }

    return null;
  } catch (error) {
    if (axios.isAxiosError(error)) {
      const axiosErr = error as AxiosError<TrackingMoreEnvelope<unknown>>;
      const metaCode = axiosErr.response?.data?.meta?.code;
      if (metaCode === 4102 || axiosErr.response?.status === 404) {
        return null;
      }
    }
    throw error;
  }
}

/**
 * Create a tracking entry in TrackingMore v4.
 * Gracefully ignores 4101 ("Tracking No. already exists").
 */
async function createTrackingInV4(
  trackingNumber: string,
  courierCode: string
): Promise<TrackingMoreTrackingItem | null> {
  try {
    const response = await axios.post<TrackingMoreEnvelope<TrackingMoreTrackingItem>>(
      `${TRACKINGMORE_V4_BASE}/trackings/create`,
      {
        tracking_number: trackingNumber,
        courier_code: courierCode,
      },
      getAxiosConfig()
    );

    if (response.data?.meta?.code === 200 && response.data.data) {
      return response.data.data;
    }

    return null;
  } catch (error) {
    if (axios.isAxiosError(error)) {
      const axiosErr = error as AxiosError<TrackingMoreEnvelope<unknown>>;
      const metaCode = axiosErr.response?.data?.meta?.code;
      // 4101 = already exists in TrackingMore account -> caller should fetch via GET
      if (metaCode === 4101) {
        return null;
      }
    }
    throw error;
  }
}

/**
 * Build a helpful response when a shipment is validly identified (e.g. MSC/CMA CGM/Hapag-Lloyd
 * container or IATA AWB) but the carrier is not supported by TrackingMore's parcel API.
 */
function buildUnsupportedCarrierError(analysis: AnalyzedShipment): TrackingError {
  const carrierInfo: CarrierInfo | undefined = analysis.carrier
    ? {
        code: analysis.carrier.code,
        name: analysis.airlineName || analysis.carrier.name,
        nameHebrew: analysis.airlineNameHebrew || analysis.carrier.nameHebrew,
        category: analysis.carrier.category,
      }
    : undefined;

  let errorMsg: string;
  let details: string | undefined;

  if (analysis.shipmentType === 'awb') {
    const airlineLabel = analysis.airlineNameHebrew || analysis.airlineName || 'חברת התעופה';
    errorMsg = `זוהה שטר מטען אווירי (AWB) של ${airlineLabel}`;
    details =
      analysis.isAwbCheckDigitValid === false
        ? 'שים לב: ספרת הביקורת של מספר ה-AWB לא תואמת לתקן IATA — ודא שהמספר הוקלד נכון. מעקב אווירי מלא אינו נתמך ב-TrackingMore הרגיל; ניתן לבדוק ישירות באתר חברת התעופה.'
        : 'מעקב אווירי בזמן אמת (AWB) אינו זמין כרגע דרך TrackingMore בחשבון זה. לחץ על הקישור למעקב ישיר באתר חברת התעופה.';
  } else {
    const carrierName = analysis.carrier?.nameHebrew || analysis.carrier?.name || 'חברת הספנות';
    errorMsg =
      analysis.shipmentType === 'container'
        ? `זוהתה מכולה ימית של ${carrierName}`
        : `זוהה ${analysis.shipmentTypeLabel} של ${carrierName}`;
    details =
      analysis.container && !analysis.container.isValidCheckDigit
        ? 'שים לב: ספרת הביקורת של מספר המכולה לא תואמת לתקן ISO 6346 — ודא שהמספר הוקלד נכון. חברת ספנות זו אינה נתמכת ב-TrackingMore; ניתן לבדוק ישירות באתר חברת הספנות.'
        : `חברת ${carrierName} אינה נתמכת ישירות ב-TrackingMore. לחץ על הכפתור למטה למעקב חי ו-ETA ישירות באתר הרשמי של חברת הספנות.`;
  }

  return {
    success: false,
    code: 'UNSUPPORTED_IN_API',
    error: errorMsg,
    details,
    trackingNumber: analysis.compact,
    carrier: carrierInfo,
    shipment_type: analysis.shipmentType,
    shipment_type_label: analysis.shipmentTypeLabel,
    tracking_url: analysis.trackingUrl,
    container: analysis.container,
  };
}

/**
 * Main unified tracking function called by `/api/track`.
 */
export async function getTrackingDetails(
  trackingNumber: string,
  carrierCode?: string
): Promise<TrackingResult | TrackingError> {
  const analysis = analyzeTrackingNumber(trackingNumber, carrierCode);
  const cleanNumber = analysis.compact;

  if (!cleanNumber) {
    return {
      success: false,
      code: 'MISSING_INPUT',
      error: 'מספר מעקב חסר או לא תקין',
    };
  }

  // If the user explicitly picked a carrier OR we detected a known ocean/air carrier
  // that does NOT exist in TrackingMore v4, don't waste an API call or let TrackingMore
  // misidentify it as a random parcel courier (like packeta / dhlparcel-nl).
  if (analysis.carrier && analysis.carrier.trackingMoreCode === null) {
    return buildUnsupportedCarrierError(analysis);
  }

  // Also avoid letting TrackingMore misidentify unknown ISO containers (unknown owner prefix).
  if (analysis.shipmentType === 'container' && !analysis.carrier) {
    return {
      success: false,
      code: 'UNSUPPORTED_IN_API',
      error: 'זוהה מספר מכולה ימית (ISO 6346)',
      details: analysis.container?.isValidCheckDigit
        ? 'קידומת חברת הספנות לא זוהתה במאגר הפנימי ואינה נתמכת ב-TrackingMore. ניתן לבחור את חברת הספנות ידנית או לפתוח חיפוש מכולה ישיר.'
        : 'קידומת המכולה לא זוהתה וספרת הביקורת אינה תואמת לתקן ISO 6346. בדוק שהמספר הוקלד נכון.',
      trackingNumber: cleanNumber,
      shipment_type: analysis.shipmentType,
      shipment_type_label: analysis.shipmentTypeLabel,
      tracking_url: analysis.trackingUrl,
      container: analysis.container,
    };
  }

  if (!process.env.TRACKINGMORE_API_KEY) {
    return {
      success: false,
      code: 'MISSING_API_KEY',
      error: 'מפתח TRACKINGMORE_API_KEY לא מוגדר בשרת',
      details: 'יש להגדיר את משתנה הסביבה TRACKINGMORE_API_KEY בהגדרות הפרויקט ב-Vercel.',
      trackingNumber: cleanNumber,
      shipment_type: analysis.shipmentType,
      shipment_type_label: analysis.shipmentTypeLabel,
      tracking_url: analysis.trackingUrl,
      container: analysis.container,
    };
  }

  try {
    // Determine TrackingMore courier_code
    let resolvedCourierCode: string | null = null;

    if (analysis.carrier?.trackingMoreCode) {
      resolvedCourierCode = analysis.carrier.trackingMoreCode;
    } else if (carrierCode && carrierCode !== 'auto') {
      const explicit = getCarrierByCode(carrierCode);
      if (explicit) {
        if (explicit.trackingMoreCode === null) {
          return buildUnsupportedCarrierError(analysis);
        }
        resolvedCourierCode = explicit.trackingMoreCode;
      } else {
        // Allow passing a raw TrackingMore slug if the caller sent one directly
        resolvedCourierCode = carrierCode.trim().toLowerCase();
      }
    } else {
      // Unknown parcel format -> ask TrackingMore v4 courier detect
      const detected = await detectCarrierFromAPI(cleanNumber);
      if (detected) {
        resolvedCourierCode = detected.code;
      }
    }

    // Step 1: Try reading an existing tracking first (avoids duplicate create errors)
    let item = await fetchTrackingFromV4(cleanNumber, resolvedCourierCode || undefined);

    // Step 2: If it doesn't exist yet, we need a valid courier_code to create it
    if (!item) {
      if (!resolvedCourierCode) {
        return {
          success: false,
          code: 'UNKNOWN_CARRIER',
          error: 'לא הצלחנו לזהות אוטומטית את ספק השילוח למספר זה',
          details: 'נסה לבחור את ספק השילוח ידנית מהרשימה למעלה וודא שאין טעות הקלדה.',
          trackingNumber: cleanNumber,
          shipment_type: analysis.shipmentType,
          shipment_type_label: analysis.shipmentTypeLabel,
          tracking_url: analysis.trackingUrl,
        };
      }

      item = await createTrackingInV4(cleanNumber, resolvedCourierCode);

      // Step 3: Poll GET briefly so TrackingMore has time to return carrier milestones
      const retryDelays = [0, 1200, 1800];
      for (const delay of retryDelays) {
        if (item && extractEvents(item).length > 0) {
          break;
        }
        if (delay > 0) {
          await sleep(delay);
        }
        const refreshed = await fetchTrackingFromV4(cleanNumber, resolvedCourierCode);
        if (refreshed) {
          item = refreshed;
        }
      }
    }

    if (!item) {
      return {
        success: false,
        code: 'NOT_FOUND',
        error: 'לא נמצא מידע על משלוח זה',
        details: analysis.trackingUrl
          ? 'אפשר לנסות לבדוק ישירות באתר חברת השילוח בקישור למטה.'
          : 'ודא שמספר המעקב והספק שנבחרו נכונים.',
        trackingNumber: cleanNumber,
        carrier: analysis.carrier
          ? {
              code: analysis.carrier.code,
              name: analysis.carrier.name,
              nameHebrew: analysis.carrier.nameHebrew,
              category: analysis.carrier.category,
            }
          : undefined,
        shipment_type: analysis.shipmentType,
        shipment_type_label: analysis.shipmentTypeLabel,
        tracking_url: analysis.trackingUrl,
        container: analysis.container,
      };
    }

    const events = extractEvents(item);
    const statusCode = (item.delivery_status || item.status || 'pending').toLowerCase();
    const courierCodeFinal = item.courier_code || item.carrier_code || resolvedCourierCode || 'unknown';
    const knownCarrier = analysis.carrier || getCarrierByCode(courierCodeFinal);
    const directUrl =
      analysis.trackingUrl ||
      item.origin_info?.weblink ||
      item.destination_info?.weblink ||
      knownCarrier?.buildTrackingUrl?.(cleanNumber) ||
      undefined;

    // If TrackingMore created the tracking but still hasn't pulled any events yet
    if (events.length === 0 && (statusCode === 'notfound' || statusCode === 'pending')) {
      return {
        success: true,
        tracking_number: item.tracking_number || cleanNumber,
        carrier: {
          code: courierCodeFinal,
          name: item.courier_name || knownCarrier?.name || courierCodeFinal.toUpperCase(),
          nameHebrew: knownCarrier?.nameHebrew,
          category: knownCarrier?.category,
        },
        status: {
          code: statusCode,
          text: translateStatusToHebrew(statusCode),
          lastUpdate: item.latest_checkpoint_time || item.updated_at || undefined,
        },
        shipment_type: analysis.shipmentType,
        shipment_type_label: analysis.shipmentTypeLabel,
        events: [],
        estimated_delivery: item.scheduled_delivery_date || undefined,
        tracking_url: directUrl,
        container: analysis.container,
        source: 'trackingmore',
        note:
          statusCode === 'notfound'
            ? 'הספק עדיין לא החזיר נתונים למספר זה. בדוק שהמספר תקין או פתח מעקב ישיר באתר הספק.'
            : 'המשלוח נרשם למעקב ועדיין ממתין לעדכון ראשון מהספק. נסה שוב בעוד מספר דקות או פתח מעקב ישיר באתר הספק.',
      };
    }

    return {
      success: true,
      tracking_number: item.tracking_number || cleanNumber,
      carrier: {
        code: courierCodeFinal,
        name: item.courier_name || knownCarrier?.name || courierCodeFinal.toUpperCase(),
        nameHebrew: knownCarrier?.nameHebrew,
        category: knownCarrier?.category,
      },
      status: {
        code: statusCode,
        text: translateStatusToHebrew(statusCode),
        lastUpdate: item.latest_checkpoint_time || item.updated_at || events[0]?.time || undefined,
      },
      shipment_type: analysis.shipmentType,
      shipment_type_label: analysis.shipmentTypeLabel,
      origin:
        item.origin_country || item.origin_city
          ? {
              country: item.origin_country || undefined,
              city: item.origin_city || undefined,
            }
          : undefined,
      destination:
        item.destination_country || item.destination_city
          ? {
              country: item.destination_country || undefined,
              city: item.destination_city || undefined,
            }
          : undefined,
      transit_time: typeof item.transit_time === 'number' ? item.transit_time : undefined,
      events,
      estimated_delivery: item.scheduled_delivery_date || undefined,
      tracking_url: directUrl,
      container: analysis.container,
      source: 'trackingmore',
    };
  } catch (error) {
    if (error instanceof Error && error.message === 'MISSING_API_KEY') {
      return {
        success: false,
        code: 'MISSING_API_KEY',
        error: 'מפתח TRACKINGMORE_API_KEY לא מוגדר בשרת',
        trackingNumber: cleanNumber,
      };
    }

    let apiMessage = 'Unknown error';
    if (axios.isAxiosError(error)) {
      const axiosErr = error as AxiosError<TrackingMoreEnvelope<unknown>>;
      apiMessage =
        axiosErr.response?.data?.meta?.message ||
        axiosErr.message ||
        'HTTP error';
      console.error('[TrackingMore] API error:', axiosErr.response?.status, apiMessage);
    } else {
      console.error('[TrackingMore] Unexpected error:', error);
      apiMessage = error instanceof Error ? error.message : 'Unknown error';
    }

    return {
      success: false,
      code: 'API_ERROR',
      error: 'שגיאה בחיבור לשירות המעקב',
      details: apiMessage,
      trackingNumber: cleanNumber,
      carrier: analysis.carrier
        ? {
            code: analysis.carrier.code,
            name: analysis.carrier.name,
            nameHebrew: analysis.carrier.nameHebrew,
            category: analysis.carrier.category,
          }
        : undefined,
      shipment_type: analysis.shipmentType,
      shipment_type_label: analysis.shipmentTypeLabel,
      tracking_url: analysis.trackingUrl,
      container: analysis.container,
    };
  }
}

/**
 * Normalize, deduplicate, and sort TrackingMore v4 checkpoints newest-first.
 */
function extractEvents(item: TrackingMoreTrackingItem): TrackingEvent[] {
  const combined: TrackingMoreCheckpoint[] = [
    ...(item.origin_info?.trackinfo || []),
    ...(item.destination_info?.trackinfo || []),
  ];

  const seen = new Set<string>();
  const normalized: TrackingEvent[] = [];

  for (const ev of combined) {
    const time = ev.checkpoint_date || ev.date || '';
    const description = ev.tracking_detail || ev.status_description || '';
    const locationParts = [
      ev.location || ev.details || '',
      !ev.location && ev.city ? ev.city : '',
      !ev.location && ev.state ? ev.state : '',
    ].filter(Boolean);
    const location = locationParts.join(', ') || undefined;
    const rawStatus = ev.checkpoint_delivery_status || '';
    const status = rawStatus ? translateStatusToHebrew(rawStatus) : description || 'עדכון מעקב';

    const key = `${time}|${description}|${location || ''}`;
    if (seen.has(key)) continue;
    seen.add(key);

    normalized.push({
      time,
      status,
      location,
      description: description || undefined,
    });
  }

  return normalized.sort((a, b) => {
    const tA = a.time ? new Date(a.time).getTime() : 0;
    const tB = b.time ? new Date(b.time).getTime() : 0;
    return (Number.isNaN(tB) ? 0 : tB) - (Number.isNaN(tA) ? 0 : tA);
  });
}

/**
 * Translate TrackingMore v4 statuses into clear Hebrew.
 */
export function translateStatusToHebrew(status: string): string {
  const statusMap: Record<string, string> = {
    pending: 'ממתין לעדכון',
    notfound: 'טרם נמצאו עדכונים',
    inforeceived: 'התקבל מידע ראשוני',
    info_received: 'התקבל מידע ראשוני',
    transit: 'בדרך',
    in_transit: 'בדרך',
    in_warehouse: 'במחסן',
    pickup: 'מוכן לאיסוף / נאסף',
    outfordelivery: 'יצא לחלוקה',
    out_for_delivery: 'יצא לחלוקה',
    delivered: 'נמסר / הגיע ליעד',
    undelivered: 'ניסיון מסירה לא הצליח',
    exception: 'חריגה / עיכוב במסירה',
    expired: 'תוקף המעקב פג',
    returned: 'הוחזר לשולח',
  };

  return statusMap[status.toLowerCase()] || status;
}

/**
 * Fetch all supported couriers directly from TrackingMore v4.
 */
export async function getAllSupportedCarriers(): Promise<TrackingMoreDetectedCourier[]> {
  try {
    const response = await axios.get<TrackingMoreEnvelope<TrackingMoreDetectedCourier[]>>(
      `${TRACKINGMORE_V4_BASE}/couriers/all`,
      getAxiosConfig()
    );

    return Array.isArray(response.data?.data) ? response.data.data : [];
  } catch (error) {
    console.error('[TrackingMore] Error fetching couriers:', error instanceof Error ? error.message : error);
    return [];
  }
}
