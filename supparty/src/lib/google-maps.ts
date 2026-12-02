export interface GooglePlace {
  fetchFields(options: { fields: string[] }): Promise<void>;
  formattedAddress?: string;
  location?: {
    lat(): number;
    lng(): number;
  } | null;
}

export interface GooglePlacePrediction {
  toPlace(): GooglePlace;
}

export interface GooglePlaceAutocompleteElement extends HTMLElement {
  includedRegionCodes: string[];
  placeholder: string;
}

export interface GooglePlacesLibrary {
  PlaceAutocompleteElement: new () => GooglePlaceAutocompleteElement;
}

declare global {
  interface Window {
    google?: {
      maps: {
        importLibrary(library: 'places'): Promise<GooglePlacesLibrary>;
      };
    };
  }
}

let googleMapsApiPromise: Promise<void> | undefined;

export function loadGoogleMapsApi(apiKey: string): Promise<void> {
  if (window.google?.maps) return Promise.resolve();
  if (googleMapsApiPromise) return googleMapsApiPromise;

  googleMapsApiPromise = new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(apiKey)}&v=weekly&loading=async`;
    script.async = true;
    script.dataset.googleMapsApi = 'true';
    script.onload = () => resolve();
    script.onerror = () => {
      googleMapsApiPromise = undefined;
      reject(new Error('No se pudo cargar Google Maps.'));
    };
    document.head.appendChild(script);
  });

  return googleMapsApiPromise;
}

export async function loadGooglePlaces(apiKey: string): Promise<GooglePlacesLibrary> {
  await loadGoogleMapsApi(apiKey);
  const places = await window.google?.maps.importLibrary('places');
  if (!places) throw new Error('No se pudo cargar Google Places.');
  return places;
}