'use client';

import {
  CheckCircle,
  Clock,
  AlertCircle,
  MapPin,
  Truck,
  ExternalLink,
  Info,
  Ship,
  Plane,
  Package,
} from 'lucide-react';
import type { LocationInfo, TrackingResult, TrackingError } from '@/types/index';

interface TrackingResultsProps {
  result: TrackingResult | TrackingError | null;
}

function formatDateHebrew(value?: string): string {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat('he-IL', {
    dateStyle: 'medium',
    timeStyle: value.includes('T') || value.includes(':') ? 'short' : undefined,
  }).format(date);
}

function formatLocation(loc?: LocationInfo): string | null {
  if (!loc) return null;
  const parts = [loc.city, loc.country].filter(Boolean);
  return parts.length > 0 ? parts.join(', ') : null;
}

function ShipmentTypeIcon({ type }: { type?: string }) {
  if (type === 'container' || type === 'ocean_bl') {
    return <Ship className="w-4 h-4" />;
  }
  if (type === 'awb') {
    return <Plane className="w-4 h-4" />;
  }
  return <Package className="w-4 h-4" />;
}

export default function TrackingResults({ result }: TrackingResultsProps) {
  if (!result) {
    return null;
  }

  if (!result.success) {
    const error = result as TrackingError;
    const isDirectLinkInfo = error.code === 'UNSUPPORTED_IN_API' && Boolean(error.tracking_url);

    return (
      <div id="results" className="w-full max-w-4xl mx-auto px-4 mt-8">
        <div
          className={`${
            isDirectLinkInfo
              ? 'bg-blue-50 border-r-4 border-blue-500'
              : 'bg-red-50 border-r-4 border-red-500'
          } rounded-lg p-6`}
        >
          <div className="flex items-center gap-3 mb-2">
            {isDirectLinkInfo ? (
              <Info className="w-6 h-6 text-blue-600" />
            ) : (
              <AlertCircle className="w-6 h-6 text-red-600" />
            )}
            <h3
              className={`text-lg font-bold ${
                isDirectLinkInfo ? 'text-blue-900' : 'text-red-800'
              }`}
            >
              {error.error}
            </h3>
          </div>

          {error.shipment_type_label && (
            <div className="flex flex-wrap items-center gap-2 mb-3">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold px-2.5 py-1 rounded-full bg-white text-gray-700 border border-gray-200">
                <ShipmentTypeIcon type={error.shipment_type} />
                {error.shipment_type_label}
              </span>
              {error.trackingNumber && (
                <span className="font-mono text-xs px-2.5 py-1 rounded-full bg-white text-gray-700 border border-gray-200" dir="ltr">
                  {error.trackingNumber}
                </span>
              )}
              {error.container && (
                <span
                  className={`text-xs font-semibold px-2.5 py-1 rounded-full ${
                    error.container.isValidCheckDigit
                      ? 'bg-green-100 text-green-800'
                      : 'bg-amber-100 text-amber-800'
                  }`}
                >
                  {error.container.isValidCheckDigit
                    ? 'ISO 6346 תקין'
                    : 'ספרת ביקורת שגויה'}
                </span>
              )}
            </div>
          )}

          {error.details && (
            <p
              className={`text-sm mb-4 ${
                isDirectLinkInfo ? 'text-blue-800' : 'text-red-700'
              }`}
            >
              {error.details}
            </p>
          )}

          {error.tracking_url && (
            <a
              href={error.tracking_url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold transition-colors"
            >
              <ExternalLink className="w-4 h-4" />
              פתח מעקב ישיר באתר {error.carrier?.nameHebrew || error.carrier?.name || 'הספק'}
            </a>
          )}
        </div>
      </div>
    );
  }

  const data = result as TrackingResult;
  const statusColors: Record<string, { bg: string; text: string; border: string }> = {
    delivered: { bg: 'bg-green-50', text: 'text-green-800', border: 'border-green-500' },
    transit: { bg: 'bg-blue-50', text: 'text-blue-800', border: 'border-blue-500' },
    in_transit: { bg: 'bg-blue-50', text: 'text-blue-800', border: 'border-blue-500' },
    pickup: { bg: 'bg-indigo-50', text: 'text-indigo-800', border: 'border-indigo-500' },
    outfordelivery: { bg: 'bg-indigo-50', text: 'text-indigo-800', border: 'border-indigo-500' },
    inforeceived: { bg: 'bg-sky-50', text: 'text-sky-800', border: 'border-sky-500' },
    in_warehouse: { bg: 'bg-yellow-50', text: 'text-yellow-800', border: 'border-yellow-500' },
    pending: { bg: 'bg-amber-50', text: 'text-amber-800', border: 'border-amber-500' },
    notfound: { bg: 'bg-gray-50', text: 'text-gray-800', border: 'border-gray-400' },
    undelivered: { bg: 'bg-orange-50', text: 'text-orange-800', border: 'border-orange-500' },
    exception: { bg: 'bg-red-50', text: 'text-red-800', border: 'border-red-500' },
    default: { bg: 'bg-gray-50', text: 'text-gray-800', border: 'border-gray-500' },
  };

  const statusColor =
    statusColors[data.status.code.toLowerCase()] || statusColors.default;

  const originText = formatLocation(data.origin);
  const destinationText = formatLocation(data.destination);

  return (
    <div id="results" className="w-full max-w-4xl mx-auto px-4 mt-8 space-y-6">
      {/* Status Card */}
      <div className={`${statusColor.bg} border-r-4 ${statusColor.border} rounded-lg p-6`}>
        <div className="flex flex-col md:flex-row md:items-start md:justify-between gap-4">
          <div className="flex-1">
            <div className="flex flex-wrap items-center gap-3 mb-3">
              {data.status.code.toLowerCase() === 'delivered' ? (
                <CheckCircle className="w-6 h-6 text-green-600" />
              ) : (
                <Truck className="w-6 h-6 text-blue-600" />
              )}
              <h2 className={`text-2xl font-bold ${statusColor.text}`}>
                {data.status.text}
              </h2>
              {data.shipment_type_label && (
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold px-2.5 py-1 rounded-full bg-white text-gray-700 border border-gray-200">
                  <ShipmentTypeIcon type={data.shipment_type} />
                  {data.shipment_type_label}
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <p className="text-sm text-gray-600">מספר מעקב:</p>
                <p className="font-mono text-lg font-semibold" dir="ltr">
                  {data.tracking_number}
                </p>
              </div>
              <div>
                <p className="text-sm text-gray-600">ספק:</p>
                <p className="text-lg font-semibold">
                  {data.carrier.nameHebrew || data.carrier.name}
                </p>
              </div>
              {originText && (
                <div>
                  <p className="text-sm text-gray-600">מקור:</p>
                  <p className="text-lg font-semibold">{originText}</p>
                </div>
              )}
              {destinationText && (
                <div>
                  <p className="text-sm text-gray-600">יעד:</p>
                  <p className="text-lg font-semibold">{destinationText}</p>
                </div>
              )}
            </div>

            {data.estimated_delivery && (
              <div className="mt-4 flex items-center gap-2 text-sm font-medium text-gray-800">
                <Clock className="w-4 h-4 text-blue-600" />
                <p>זמן הגעה משוער (ETA): {formatDateHebrew(data.estimated_delivery)}</p>
              </div>
            )}

            {data.note && (
              <div className="mt-4 flex items-start gap-2 text-sm text-gray-700 bg-white bg-opacity-70 rounded-lg p-3 border border-gray-200">
                <Info className="w-4 h-4 mt-0.5 text-blue-600 shrink-0" />
                <p>{data.note}</p>
              </div>
            )}
          </div>

          {data.tracking_url && (
            <a
              href={data.tracking_url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-white hover:bg-gray-50 text-blue-700 border border-blue-200 text-sm font-semibold transition-colors shrink-0"
            >
              <ExternalLink className="w-4 h-4" />
              מעקב ישיר באתר הספק
            </a>
          )}
        </div>
      </div>

      {/* Events Timeline */}
      {data.events && data.events.length > 0 && (
        <div className="bg-white rounded-lg shadow-lg p-6">
          <h3 className="text-lg font-bold text-gray-900 mb-6 flex items-center gap-2">
            <MapPin className="w-5 h-5" />
            היסטוריית מעקב
          </h3>

          <div className="space-y-4">
            {data.events.map((event, index) => (
              <div key={index} className="flex gap-4">
                <div className="flex flex-col items-center">
                  <div className="w-4 h-4 rounded-full bg-blue-600 mb-2 shrink-0"></div>
                  {index < data.events.length - 1 && (
                    <div className="w-0.5 h-full min-h-[2rem] bg-gray-200"></div>
                  )}
                </div>
                <div className="pb-6">
                  <p className="font-semibold text-gray-900">{event.status}</p>
                  {event.description && event.description !== event.status && (
                    <p className="text-sm text-gray-600">{event.description}</p>
                  )}
                  {event.location && (
                    <p className="text-sm text-gray-500 mt-1">📍 {event.location}</p>
                  )}
                  {event.time && (
                    <p className="text-xs text-gray-400 mt-2">
                      {formatDateHebrew(event.time)}
                    </p>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
