import { randomInt } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { NextResponse } from 'next/server';

const BUCKET_NAME =
  process.env.NODE_ENV === 'production'
    ? 'Prod-proveedor-images'
    : 'QA-proveedor-images';
const MAX_FILES = 10;
const MAX_FILE_SIZE = 10 * 1024 * 1024;
const EXTENSIONS: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

interface UploadedImage {
  provider_id: string;
  image_id: string;
  path: string;
  url: string;
  original_name: string;
  content_type: string;
  size: number;
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ providerId: string }> },
) {
  const authorization = request.headers.get('authorization');
  const token = authorization?.match(/^Bearer\s+(.+)$/i)?.[1];
  if (!token) {
    return NextResponse.json({ error: 'Se requiere autenticación.' }, { status: 401 });
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!supabaseUrl || !supabaseAnonKey) {
    return NextResponse.json({ error: 'La configuración de Supabase está incompleta.' }, { status: 500 });
  }

  const supabase = createClient(supabaseUrl, supabaseAnonKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  });
  const { data: { user }, error: authError } = await supabase.auth.getUser(token);
  if (authError || !user) {
    return NextResponse.json({ error: 'La sesión no es válida.' }, { status: 401 });
  }

  const { providerId } = await params;
  if (!/^[a-zA-Z0-9_-]{1,128}$/.test(providerId)) {
    return NextResponse.json({ error: 'El identificador del proveedor no es válido.' }, { status: 400 });
  }

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return NextResponse.json({ error: 'El cuerpo debe ser multipart/form-data.' }, { status: 400 });
  }

  const fileValues = formData.getAll('files');
  const files = fileValues.filter((value): value is File => value instanceof File);
  if (!files.length || files.length !== fileValues.length) {
    return NextResponse.json({ error: 'Envía uno o más archivos en el campo "files".' }, { status: 400 });
  }
  if (files.length > MAX_FILES) {
    return NextResponse.json({ error: `Puedes subir hasta ${MAX_FILES} imágenes por solicitud.` }, { status: 400 });
  }

  for (const file of files) {
    if (!EXTENSIONS[file.type]) {
      return NextResponse.json(
        { error: `Formato no permitido para "${file.name}". Usa JPG, PNG o WebP.` },
        { status: 400 },
      );
    }
    if (file.size === 0 || file.size > MAX_FILE_SIZE) {
      return NextResponse.json(
        { error: `Cada imagen debe pesar entre 1 byte y 10 MB. Revisa "${file.name}".` },
        { status: 400 },
      );
    }
  }

  const storage = supabase.storage.from(BUCKET_NAME);
  const uploadedPaths: string[] = [];
  const images: UploadedImage[] = [];
  const usedImageIds = new Set<string>();

  for (const file of files) {
    let imageId: string;
    do {
      imageId = String(randomInt(100_000, 1_000_000));
    } while (usedImageIds.has(imageId));
    usedImageIds.add(imageId);

    const path = `${user.id}/${providerId}-${imageId}.${EXTENSIONS[file.type]}`;
    const { error: uploadError } = await storage.upload(path, file, {
      contentType: file.type,
      upsert: false,
    });

    if (uploadError) {
      const cleanup = uploadedPaths.length ? await storage.remove(uploadedPaths) : { error: null };
      return NextResponse.json(
        {
          error: `No se pudo subir "${file.name}": ${uploadError.message}`,
          ...(cleanup.error && { cleanup_error: cleanup.error.message }),
        },
        { status: 502 },
      );
    }

    uploadedPaths.push(path);
    const { data: { publicUrl } } = storage.getPublicUrl(path);
    images.push({
      provider_id: providerId,
      image_id: imageId,
      path,
      url: publicUrl,
      original_name: file.name,
      content_type: file.type,
      size: file.size,
    });
  }

  return NextResponse.json({ images }, { status: 201 });
}
