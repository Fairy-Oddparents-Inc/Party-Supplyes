'use client';

import { useEffect, useRef, useState } from 'react';
import { MapPin, X } from 'lucide-react';
import { loadGooglePlaces, type GooglePlaceAutocompleteElement, type GooglePlacePrediction } from '@/lib/google-maps';
import { esCoordenadaValida, type PuntoUbicacion } from '@/lib/distance';

interface Props {
  value: PuntoUbicacion | null;
  onChange(value: PuntoUbicacion | null): void;
  placeholder?: string;
  className?: string;
}

export default function SelectorUbicacion({
  value,
  onChange,
  placeholder = 'Ciudad, colonia o dirección',
  className = '',
}: Props) {
  const apiKey = process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY;
  const autocompleteContainer = useRef<HTMLDivElement>(null);
  const [isEditing, setIsEditing] = useState(!value);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!apiKey || !isEditing || !autocompleteContainer.current) return;

    let active = true;
    let autocompleteElement: GooglePlaceAutocompleteElement | undefined;

    const handlePlaceSelection = async (event: Event) => {
      const prediction = (event as Event & { placePrediction?: GooglePlacePrediction }).placePrediction;
      if (!prediction) return;

      try {
        const place = prediction.toPlace();
        await place.fetchFields({ fields: ['formattedAddress', 'location'] });
        const location = place.location;
        const address = place.formattedAddress;
        if (!address || !location) {
          setError('Google Maps no devolvió la ubicación completa. Elige otra sugerencia.');
          return;
        }

        const lat = location.lat();
        const lng = location.lng();
        if (!esCoordenadaValida(lat, lng)) {
          setError('Google Maps devolvió coordenadas inválidas. Elige otra sugerencia.');
          return;
        }

        setError('');
        onChange({ lat, lng, address });
        setIsEditing(false);
      } catch {
        setError('No se pudo obtener la ubicación. Intenta seleccionarla de nuevo.');
      }
    };

    void loadGooglePlaces(apiKey)
      .then((places) => {
        if (!active || !autocompleteContainer.current) return;
        autocompleteElement = new places.PlaceAutocompleteElement();
        autocompleteElement.includedRegionCodes = ['mx'];
        autocompleteElement.placeholder = placeholder;
        autocompleteElement.style.width = '100%';
        autocompleteElement.addEventListener('gmp-select', handlePlaceSelection);
        autocompleteContainer.current.replaceChildren(autocompleteElement);
      })
      .catch(() => {
        if (active) setError('No se pudo conectar con Google Maps. Verifica la clave y las APIs habilitadas.');
      });

    return () => {
      active = false;
      autocompleteElement?.removeEventListener('gmp-select', handlePlaceSelection);
      autocompleteElement?.remove();
    };
  }, [apiKey, isEditing, onChange, placeholder]);

  return (
    <div className={className}>
      {value && !isEditing ? (
        <div className="flex min-w-0 items-center gap-2 text-sm text-gray-700">
          <MapPin size={16} className="shrink-0 text-[#E91E63]" />
          <span className="min-w-0 flex-1 truncate">{value.address}</span>
          <button
            type="button"
            onClick={() => {
              setError('');
              onChange(null);
              setIsEditing(true);
            }}
            aria-label="Quitar ubicación"
            className="shrink-0"
          >
            <X size={15} className="text-gray-400 hover:text-gray-700" />
          </button>
        </div>
      ) : apiKey ? (
        <div ref={autocompleteContainer} className="min-h-10 w-full" />
      ) : (
        <p className="text-xs text-amber-800" role="status">
          Configura NEXT_PUBLIC_GOOGLE_MAPS_API_KEY para buscar una ubicación.
        </p>
      )}
      {error && <p role="alert" className="mt-1 text-xs text-red-600">{error}</p>}
    </div>
  );
}
