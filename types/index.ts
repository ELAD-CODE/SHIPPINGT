/**
 * Type definitions for Shipment Tracking System
 */

export type ShipmentType =
  | 'container'
  | 'ocean_bl'
  | 'awb'
  | 'parcel'
  | 'israel_post'
  | 'unknown';

export type CarrierCategory = 'ocean' | 'air' | 'parcel' | 'post';

export interface TrackingEvent {
  time: string;
  status: string;
  location?: string;
  description?: string;
}

export interface LocationInfo {
  country?: string;
  city?: string;
  code?: string;
}

export interface CarrierInfo {
  code: string;
  name: string;
  nameHebrew?: string;
  logo?: string;
  category?: CarrierCategory;
}

export interface TrackingStatus {
  code: string;
  text: string;
  emoji?: string;
  color?: string;
  lastUpdate?: string;
}

export interface ContainerDetails {
  number: string;
  isValidCheckDigit: boolean;
}

export interface TrackingResult {
  success: true;
  tracking_number: string;
  carrier: CarrierInfo;
  status: TrackingStatus;
  shipment_type?: ShipmentType;
  shipment_type_label?: string;
  origin?: LocationInfo;
  destination?: LocationInfo;
  transit_time?: number;
  days_after_shipping?: number;
  events: TrackingEvent[];
  estimated_delivery?: string;
  tracking_url?: string;
  container?: ContainerDetails;
  source?: 'trackingmore' | 'carrier_direct';
  note?: string;
  raw_data?: unknown;
}

export interface TrackingError {
  success: false;
  error: string;
  trackingNumber?: string;
  details?: string;
  code?: 'MISSING_INPUT' | 'MISSING_API_KEY' | 'UNSUPPORTED_IN_API' | 'NOT_FOUND' | 'UNKNOWN_CARRIER' | 'API_ERROR';
  carrier?: CarrierInfo;
  shipment_type?: ShipmentType;
  shipment_type_label?: string;
  tracking_url?: string;
  container?: ContainerDetails;
}

export interface CarrierPattern {
  code: string;
  name: string;
  nameHebrew: string;
  category: CarrierCategory;
  patterns: RegExp[];
  blPatterns?: RegExp[];
  /** Matching courier_code in TrackingMore v4, or null if not supported there. */
  trackingMoreCode: string | null;
  buildTrackingUrl?: (trackingNumber: string) => string;
}

export interface RecentSearch {
  trackingNumber: string;
  carrier: string;
  timestamp: number;
  status?: string;
}

export interface CarrierListItem {
  code: string;
  name: string;
  nameHebrew?: string;
  category: CarrierCategory;
  supportedByApi: boolean;
}

export interface CarrierListResponse {
  success: boolean;
  data: CarrierListItem[];
  error?: string;
}

export type TrackingResponse = TrackingResult | TrackingError;
