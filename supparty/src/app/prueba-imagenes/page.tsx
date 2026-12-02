'use client';

import { useEffect, useState } from 'react';
import { useBucketImages } from '@/hooks/useBucketImages';
import { supabase } from '@/lib/supabase';

export default function PruebaImagenesPage() {
  const [providerId, setProviderId] = useState('');
  const [sessionError, setSessionError] = useState<string | null>(null);
  const [requestError, setRequestError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const { uploadImages, images, isUploading, error } = useBucketImages(providerId);

  useEffect(() => {
    let active = true;

    supabase.auth.getSession().then(({ data: { session }, error: authError }) => {
      if (!active) return;
      if (authError) {
        setSessionError(authError.message);
      } else if (session) {
        setProviderId(session.user.id);
      } else {
        setSessionError('Inicia sesión para probar la carga de imágenes.');
      }
    });

    return () => {
      active = false;
    };
  }, []);

  const handleFiles = async (files: File[]) => {
    if (!files.length) return;
    setRequestError(null);
    setSuccessMessage(null);

    try {
      const uploaded = await uploadImages(files);
      setSuccessMessage(`${uploaded.length} imagen${uploaded.length === 1 ? '' : 'es'} subida${uploaded.length === 1 ? '' : 's'} correctamente.`);
    } catch (uploadError) {
      setRequestError(uploadError instanceof Error ? uploadError.message : 'No se pudieron subir las imágenes.');
    }
  };

  const disabled = !providerId || isUploading;

  return (
    <main className="mx-auto flex min-h-[70vh] w-full max-w-3xl flex-col justify-center px-6 py-12">
      <h1 className="mb-2 text-2xl font-bold text-slate-900">Prueba de carga de imágenes</h1>
      <p className="mb-6 text-sm text-slate-600">
        Arrastra imágenes aquí o selecciónalas. Se permiten JPG, PNG y WebP de hasta 10 MB.
      </p>

      <div
        onDragEnter={(event) => {
          event.preventDefault();
          setIsDragging(true);
        }}
        onDragOver={(event) => event.preventDefault()}
        onDragLeave={(event) => {
          event.preventDefault();
          if (!(event.relatedTarget instanceof Node) || !event.currentTarget.contains(event.relatedTarget)) {
            setIsDragging(false);
          }
        }}
        onDrop={(event) => {
          event.preventDefault();
          setIsDragging(false);
          if (!disabled) void handleFiles(Array.from(event.dataTransfer.files));
        }}
        className={`rounded-2xl border-2 border-dashed p-10 text-center transition-colors ${
          isDragging ? 'border-pink-500 bg-pink-50' : 'border-slate-300 bg-white'
        } ${disabled ? 'opacity-60' : ''}`}
      >
        <p className="mb-4 text-sm font-medium text-slate-700">
          {isUploading ? 'Subiendo imágenes...' : 'Suelta tus imágenes en esta área'}
        </p>
        <label
          htmlFor="bucket-image-files"
          className={`inline-flex cursor-pointer items-center rounded-lg bg-pink-600 px-4 py-2 text-sm font-semibold text-white hover:bg-pink-700 ${
            disabled ? 'pointer-events-none opacity-60' : ''
          }`}
        >
          Elegir imágenes
        </label>
        <input
          id="bucket-image-files"
          type="file"
          accept="image/jpeg,image/png,image/webp"
          multiple
          disabled={disabled}
          className="sr-only"
          onChange={(event) => {
            void handleFiles(Array.from(event.target.files ?? []));
            event.currentTarget.value = '';
          }}
        />
      </div>

      <p className="mt-3 break-all text-xs text-slate-500">
        ID de proveedor de prueba: {providerId || 'obteniendo sesión...'}
      </p>

      {(sessionError || requestError || error) && (
        <p role="alert" className="mt-4 rounded-lg bg-red-50 p-3 text-sm text-red-700">
          {requestError ?? error ?? sessionError}
        </p>
      )}
      {successMessage && (
        <p role="status" className="mt-4 rounded-lg bg-emerald-50 p-3 text-sm text-emerald-700">
          {successMessage}
        </p>
      )}

      {images.length > 0 && (
        <ul className="mt-6 divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white">
          {images.map((image) => (
            <li key={image.path} className="flex flex-wrap items-center justify-between gap-2 p-3 text-sm">
              <span className="break-all text-slate-700">{image.provider_id}-{image.image_id}</span>
              <a
                href={image.url}
                target="_blank"
                rel="noreferrer"
                className="font-medium text-pink-700 underline"
              >
                Abrir imagen
              </a>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
