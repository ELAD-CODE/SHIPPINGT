'use client';

import { useState, useEffect, useMemo } from 'react';
import { Search, Loader2 } from 'lucide-react';
import { analyzeTrackingNumber, getCategoryLabelHebrew } from '@/lib/carriers';
import type { CarrierCategory, CarrierListItem, CarrierListResponse } from '@/types/index';

interface SearchFormProps {
  onSearch: (trackingNumber: string, carrier?: string) => void;
  isLoading: boolean;
}

const CATEGORY_ORDER: CarrierCategory[] = ['ocean', 'air', 'post', 'parcel'];

export default function SearchForm({ onSearch, isLoading }: SearchFormProps) {
  const [trackingNumber, setTrackingNumber] = useState('');
  const [carrier, setCarrier] = useState('auto');
  const [carriers, setCarriers] = useState<CarrierListItem[]>([]);

  useEffect(() => {
    const loadCarriers = async () => {
      try {
        const response = await fetch('/api/carriers');
        const data: CarrierListResponse = await response.json();
        if (data.success && Array.isArray(data.data)) {
          setCarriers(data.data);
        }
      } catch (error) {
        console.error('Error loading carriers:', error);
      }
    };

    loadCarriers();
  }, []);

  const groupedCarriers = useMemo(() => {
    return CATEGORY_ORDER.map((category) => ({
      category,
      label: getCategoryLabelHebrew(category),
      items: carriers.filter((c) => c.category === category),
    })).filter((g) => g.items.length > 0);
  }, [carriers]);

  const livePreview = useMemo(() => {
    const trimmed = trackingNumber.trim();
    if (trimmed.length < 6) return null;
    const analysis = analyzeTrackingNumber(trimmed, carrier === 'auto' ? undefined : carrier);
    if (analysis.shipmentType === 'unknown' && !analysis.carrier) return null;
    return analysis;
  }, [trackingNumber, carrier]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = trackingNumber.trim();
    if (trimmed) {
      onSearch(trimmed, carrier === 'auto' ? undefined : carrier);
    }
  };

  return (
    <div className="w-full max-w-4xl mx-auto px-4">
      <form onSubmit={handleSubmit} className="space-y-6">
        <div className="bg-white rounded-2xl shadow-xl p-6 md:p-8 border border-gray-100">
          <div className="space-y-6">
            {/* Tracking Number Input */}
            <div>
              <label
                htmlFor="trackingNumber"
                className="block text-sm font-semibold text-gray-700 mb-2"
              >
                מספר מעקב / מכולה / שטר מטען (B/L או AWB):
              </label>
              <div className="relative">
                <input
                  type="text"
                  id="trackingNumber"
                  dir="ltr"
                  value={trackingNumber}
                  onChange={(e) => setTrackingNumber(e.target.value)}
                  placeholder="לדוגמה: ZIMU1234567, 114-12345675 או 1Z999AA10123456784"
                  className="w-full px-4 py-3 pl-12 text-lg text-left font-mono border border-gray-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-all input-field"
                  disabled={isLoading}
                  required
                />
                <Search className="absolute left-4 top-1/2 transform -translate-y-1/2 text-gray-400 w-5 h-5" />
              </div>

              {livePreview ? (
                <p className="mt-2 text-xs text-blue-700 bg-blue-50 border border-blue-200 rounded-lg px-3 py-1.5 inline-flex flex-wrap items-center gap-2">
                  <span className="font-semibold">זוהה: {livePreview.shipmentTypeLabel}</span>
                  {(livePreview.airlineNameHebrew || livePreview.carrier?.nameHebrew) && (
                    <span>• {livePreview.airlineNameHebrew || livePreview.carrier?.nameHebrew}</span>
                  )}
                  {livePreview.container && (
                    <span
                      className={
                        livePreview.container.isValidCheckDigit
                          ? 'text-green-700'
                          : 'text-amber-700'
                      }
                    >
                      {livePreview.container.isValidCheckDigit
                        ? '• תקן ISO 6346 תקין'
                        : '• בדוק ספרת ביקורת'}
                    </span>
                  )}
                  {typeof livePreview.isAwbCheckDigitValid === 'boolean' && (
                    <span
                      className={
                        livePreview.isAwbCheckDigitValid ? 'text-green-700' : 'text-amber-700'
                      }
                    >
                      {livePreview.isAwbCheckDigitValid
                        ? '• תקן IATA תקין'
                        : '• בדוק ספרת ביקורת'}
                    </span>
                  )}
                </p>
              ) : (
                <p className="mt-2 text-xs text-gray-500">
                  תומך במספרי מכולות, שטרי מטען ימיים (MBL), שטרי מטען אוויריים (AWB), דואר ישראל ובלדרות
                </p>
              )}
            </div>

            {/* Carrier Selection */}
            <div>
              <label
                htmlFor="carrier"
                className="block text-sm font-semibold text-gray-700 mb-2"
              >
                ספק שילוח (אופציונלי):
              </label>
              <select
                id="carrier"
                value={carrier}
                onChange={(e) => setCarrier(e.target.value)}
                className="w-full px-4 py-3 text-lg border border-gray-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-all input-field"
                disabled={isLoading}
              >
                <option value="auto">זיהוי אוטומטי חכם</option>
                {groupedCarriers.map((group) => (
                  <optgroup key={group.category} label={group.label}>
                    {group.items.map((c) => (
                      <option key={c.code} value={c.code}>
                        {c.nameHebrew || c.name}
                        {!c.supportedByApi ? ' (קישור ישיר)' : ''}
                      </option>
                    ))}
                  </optgroup>
                ))}
              </select>
              <p className="mt-2 text-xs text-gray-500">
                המערכת תנסה לזהות את סוג המשלוח והספק אוטומטית אם לא תבחר
              </p>
            </div>

            {/* Submit Button */}
            <button
              type="submit"
              disabled={isLoading || !trackingNumber.trim()}
              className="w-full btn-primary justify-center gap-2 py-4 text-lg font-semibold disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {isLoading ? (
                <>
                  <Loader2 className="w-5 h-5 animate-spin" />
                  מחפש...
                </>
              ) : (
                <>
                  <Search className="w-5 h-5" />
                  חפש משלוח
                </>
              )}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}
