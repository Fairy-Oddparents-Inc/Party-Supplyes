'use client';

import { useCallback, useRef, useState } from 'react';
import SelectorUbicacion from '@/components/ubicacion/SelectorUbicacion';
import { RADIO_BUSQUEDA_DEFAULT_KM, type UbicacionCatalogo } from '@/lib/distance';

interface Props {
  value: UbicacionCatalogo | null;
  onChange(value: UbicacionCatalogo | null): void;
}

export default function FiltroUbicacion({ value, onChange }: Props) {
  const [radiusKm, setRadiusKm] = useState(value?.radiusKm ?? RADIO_BUSQUEDA_DEFAULT_KM);
  const radiusKmRef = useRef(radiusKm);
  const setLugar = useCallback(
    (place: { lat: number; lng: number; address: string } | null) =>
      onChange(place ? { ...place, radiusKm: radiusKmRef.current } : null),
    [onChange],
  );

  return (
    <div className="space-y-3">
      <SelectorUbicacion
        value={value}
        onChange={setLugar}
        className="rounded-md border border-gray-200 bg-white px-2.5 py-2"
      />

      <label className="block">
        <span className="mb-1 block text-sm font-bold text-gray-900">Radio: {radiusKm} km</span>
        <input
          type="range"
          min={1}
          max={50}
          step={1}
          value={radiusKm}
          onChange={(event) => {
            const nextRadius = Number(event.target.value);
            radiusKmRef.current = nextRadius;
            setRadiusKm(nextRadius);
            if (value) onChange({ ...value, radiusKm: nextRadius });
          }}
          className="w-full accent-[#E91E63]"
          aria-label="Radio de búsqueda en kilómetros"
        />
        <span className="flex justify-between text-[10px] text-gray-400"><span>1 km</span><span>50 km</span></span>
      </label>
    </div>
  );
}