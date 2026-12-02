'use client';

import { useCallback, useState } from 'react';
import { supabase } from '@/lib/supabase';

export interface UploadedBucketImage {
  provider_id: string;
  image_id: string;
  path: string;
  url: string;
  original_name: string;
  content_type: string;
  size: number;
}

function isUploadedImage(value: unknown): value is UploadedBucketImage {
  if (typeof value !== 'object' || value === null) return false;
  return (
    'provider_id' in value &&
    typeof value.provider_id === 'string' &&
    'image_id' in value &&
    typeof value.image_id === 'string' &&
    'path' in value &&
    typeof value.path === 'string' &&
    'url' in value &&
    typeof value.url === 'string' &&
    'original_name' in value &&
    typeof value.original_name === 'string' &&
    'content_type' in value &&
    typeof value.content_type === 'string' &&
    'size' in value &&
    typeof value.size === 'number'
  );
}

function getErrorMessage(value: unknown): string | null {
  if (typeof value !== 'object' || value === null || !('error' in value)) return null;
  return typeof value.error === 'string' ? value.error : null;
}

export function useBucketImages(providerId: string) {
  const [images, setImages] = useState<UploadedBucketImage[]>([]);
  const [isUploading, setIsUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const uploadImages = useCallback(
    async (files: File[]): Promise<UploadedBucketImage[]> => {
      setIsUploading(true);
      setError(null);

      try {
        const { data: { session }, error: sessionError } = await supabase.auth.getSession();
        if (sessionError) throw new Error(sessionError.message);
        if (!session) throw new Error('Inicia sesión para subir imágenes.');
        if (!files.length) throw new Error('Selecciona al menos una imagen.');

        const formData = new FormData();
        files.forEach((file) => formData.append('files', file));

        const response = await fetch(
          `/api/providers/${encodeURIComponent(providerId)}/images`,
          {
            method: 'POST',
            headers: { Authorization: `Bearer ${session.access_token}` },
            body: formData,
          },
        );
        const body: unknown = await response.json();
        const message = getErrorMessage(body);
        if (!response.ok) throw new Error(message ?? 'No se pudieron subir las imágenes.');

        if (
          typeof body !== 'object' ||
          body === null ||
          !('images' in body) ||
          !Array.isArray(body.images) ||
          !body.images.every(isUploadedImage)
        ) {
          throw new Error('La respuesta de carga no tiene el formato esperado.');
        }

        const uploaded = body.images;
        setImages((current) => [...current, ...uploaded]);
        return uploaded;
      } catch (caughtError) {
        setError(caughtError instanceof Error ? caughtError.message : 'No se pudieron subir las imágenes.');
        throw caughtError;
      } finally {
        setIsUploading(false);
      }
    },
    [providerId],
  );

  return { uploadImages, images, isUploading, error };
}
