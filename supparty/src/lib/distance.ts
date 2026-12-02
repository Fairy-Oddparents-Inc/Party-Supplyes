export interface PuntoUbicacion {
  lat: number;
  lng: number;
  address: string;
}

export interface UbicacionCatalogo extends PuntoUbicacion {
  radiusKm: number;
}

export const RADIO_BUSQUEDA_DEFAULT_KM = 8;

export function esCoordenadaValida(lat: number, lng: number): boolean {
  return Number.isFinite(lat) && lat >= -90 && lat <= 90 &&
    Number.isFinite(lng) && lng >= -180 && lng <= 180;
}