import { supabase } from '@/lib/supabase';
import type { UbicacionCatalogo } from '@/lib/distance';

export type ItemOrden = 'recientes' | 'precio_asc' | 'precio_desc' | 'calificacion';

export interface FiltrosItems {
  q?: string;
  categoria?: string;
  min?: number;
  max?: number;
  orden?: ItemOrden;
  ubicacion?: UbicacionCatalogo;
}

export interface ItemResultado {
  id: string;
  title: string;
  description: string | null;
  category: string | null;
  price_per_day: number;
  stock: number | null;
  imagen: string | null;
  totalImagenes: number;
  proveedor: string | null;
  proveedorVerificado: boolean;
  calificacion: number | null;
  totalReviews: number;
}

interface FilaItem {
  id: string;
  title: string;
  description: string | null;
  category: string | null;
  price_per_day: number;
  stock: number | null;
  created_at: string;
  item_images: { image_url: string; is_primary: boolean | null }[] | null;
  providers: { business_name: string | null; is_verified: boolean | null } | null;
  reviews: { rating: number }[] | null;
}

const SELECT =
  'id,title,description,category,price_per_day,stock,created_at,' +
  'item_images(image_url,is_primary),providers(business_name,is_verified),reviews(rating)';

// Escapa caracteres que rompen el filtro .or() de PostgREST
const limpiar = (t: string) => t.replace(/[,()%*\\]/g, ' ').trim();


function mapear(r: FilaItem): ItemResultado {
  const ratings = r.reviews ?? [];
  const imgs = r.item_images ?? [];
  const principal = imgs.find((i) => i.is_primary) ?? imgs[0];
  return {
    id: r.id,
    title: r.title,
    description: r.description,
    category: r.category,
    price_per_day: Number(r.price_per_day),
    stock: r.stock,
    imagen: principal?.image_url ?? null,
    totalImagenes: imgs.length,
    proveedor: r.providers?.business_name ?? null,
    proveedorVerificado: !!r.providers?.is_verified,
    calificacion: ratings.length
      ? ratings.reduce((s, x) => s + x.rating, 0) / ratings.length
      : null,
    totalReviews: ratings.length,
  };
}

export async function buscarItems(f: FiltrosItems): Promise<ItemResultado[]> {
  if (f.ubicacion) {
    const resultado = await buscarCatalogoCercano({ ...f, pagina: 1, porPagina: 50 });
    return resultado.items;
  }

  const dev = process.env.NODE_ENV !== 'production';
  if (dev) console.log('[items] 1/3 buscando con filtros', f);
  let query = supabase.from('items').select(SELECT);

  const q = f.q ? limpiar(f.q) : '';
  if (q) query = query.or(`title.ilike.%${q}%,description.ilike.%${q}%`);
  if (f.categoria) query = query.eq('category', f.categoria);
  if (f.min !== undefined) query = query.gte('price_per_day', f.min);
  if (f.max !== undefined) query = query.lte('price_per_day', f.max);

  if (f.orden === 'precio_asc') query = query.order('price_per_day', { ascending: true });
  else if (f.orden === 'precio_desc') query = query.order('price_per_day', { ascending: false });
  else query = query.order('created_at', { ascending: false });

  console.log('[buscarItems 1/3] filtros:', f);
  const { data, error, status, count } = await query.limit(60).returns<FilaItem[]>();
  console.log(`[buscarItems 2/3] HTTP ${status}, filas=${data?.length ?? 0}, count=${count}`, error ?? '');
  if (error) {
    if (dev) console.error('[items] ✖ error de Supabase', error);
    throw new Error(error.message);
  }
  if (dev) console.log(`[items] 2/3 filas recibidas: ${data?.length ?? 0}`, data);
  console.log('[buscarItems 3/3] filas crudas:', data);

  const items = (data ?? []).map(mapear);

  if (dev) console.log('[items] 3/3 resultados mapeados', items);

  if (f.orden === 'calificacion') {
    items.sort((a, b) => (b.calificacion ?? -1) - (a.calificacion ?? -1));
  }
  return items;
}

export async function listarCategorias(): Promise<string[]> {
  const { data } = await supabase.from('items').select('category');
  const set = new Set((data ?? []).map((r) => r.category).filter(Boolean) as string[]);
  return [...set].sort();
}

// ───────── Catálogo: filtros laterales + paginación ─────────

export interface FiltrosCatalogo extends FiltrosItems {
  /** Términos de tipo de mobiliario (ej. "mesa", "silla"): coinciden con categoría o título */
  tipos?: string[];
  pagina?: number;
  porPagina?: number;
  ubicacion?: UbicacionCatalogo;
}

export interface PaginaCatalogo {
  items: ItemResultado[];
  total: number;
}

interface ResultadoIdsCercanos {
  ids: string[];
  total: number;
}

async function buscarCatalogoCercano(f: FiltrosCatalogo): Promise<PaginaCatalogo> {
  const ubicacion = f.ubicacion;
  if (!ubicacion) return { items: [], total: 0 };

  const tipos = (f.tipos ?? []).map(limpiar).filter(Boolean);
  const { data: resultado, error: errorUbicacion } = await supabase.rpc('search_catalog_items_nearby', {
    p_lat: ubicacion.lat,
    p_lng: ubicacion.lng,
    p_radius_km: ubicacion.radiusKm,
    p_q: f.q?.trim() || null,
    p_category: f.categoria ?? null,
    p_min_price: f.min ?? null,
    p_max_price: f.max ?? null,
    p_types: tipos,
    p_order: f.orden ?? 'recientes',
    p_page: Math.max(1, f.pagina ?? 1),
    p_page_size: f.porPagina ?? 9,
  }).returns<ResultadoIdsCercanos[]>().single();

  if (errorUbicacion) throw new Error(errorUbicacion.message);
  if (!resultado || !resultado.ids.length) return { items: [], total: resultado?.total ?? 0 };

  const { data, error } = await supabase
    .from('items')
    .select(SELECT)
    .in('id', resultado.ids)
    .returns<FilaItem[]>();
  if (error) throw new Error(error.message);

  const ordenIds = new Map(resultado.ids.map((id, index) => [id, index]));
  const items = (data ?? [])
    .sort((a, b) => (ordenIds.get(a.id) ?? 0) - (ordenIds.get(b.id) ?? 0))
    .map(mapear);

  return { items, total: resultado.total };
}

export async function buscarCatalogo(f: FiltrosCatalogo): Promise<PaginaCatalogo> {
  if (f.ubicacion) return buscarCatalogoCercano(f);

  const dev = process.env.NODE_ENV !== 'production';
  const porPagina = f.porPagina ?? 9;
  const pagina = Math.max(1, f.pagina ?? 1);
  const porCalificacion = f.orden === 'calificacion';
  if (dev) console.log('[catalogo] 1/3 filtros', f);

  let query = supabase.from('items').select(SELECT, { count: 'exact' });

  const q = f.q ? limpiar(f.q) : '';
  if (q) query = query.or(`title.ilike.%${q}%,description.ilike.%${q}%`);
  const tipos = (f.tipos ?? []).map(limpiar).filter(Boolean);
  if (tipos.length) {
    query = query.or(tipos.flatMap((t) => [`category.ilike.%${t}%`, `title.ilike.%${t}%`]).join(','));
  }
  if (f.categoria) query = query.eq('category', f.categoria);
  if (f.min !== undefined) query = query.gte('price_per_day', f.min);
  if (f.max !== undefined) query = query.lte('price_per_day', f.max);

  if (f.orden === 'precio_asc') query = query.order('price_per_day', { ascending: true });
  else if (f.orden === 'precio_desc') query = query.order('price_per_day', { ascending: false });
  else query = query.order('created_at', { ascending: false });

  // La calificación se promedia en el cliente, así que ese orden no se puede paginar en el servidor
  query = porCalificacion ? query.limit(200) : query.range((pagina - 1) * porPagina, pagina * porPagina - 1);

  const { data, error, count, status } = await query.returns<FilaItem[]>();
  if (dev) console.log(`[catalogo] 2/3 HTTP ${status}, filas=${data?.length ?? 0}, total=${count}`, error ?? '');
  if (error) throw new Error(error.message);

  let items = (data ?? []).map(mapear);
  if (porCalificacion) {
    items.sort((a, b) => (b.calificacion ?? -1) - (a.calificacion ?? -1));
    items = items.slice((pagina - 1) * porPagina, pagina * porPagina);
  }
  if (dev) console.log('[catalogo] 3/3 resultados', items);
  return { items, total: count ?? items.length };
}

// ───────── Detalle de producto ─────────

export interface ResenaDetalle {
  id: string;
  rating: number;
  comment: string | null;
  created_at: string;
  autor: string;
  avatar: string | null;
}

export interface ItemDetalle extends Omit<ItemResultado, 'imagen'> {
  imagenes: string[];
  proveedorDescripcion: string | null;
  resenas: ResenaDetalle[];
  /** Rangos [inicio, fin] (YYYY-MM-DD) ya reservados */
  ocupado: { start: string; end: string }[];
}

export async function obtenerItem(id: string): Promise<ItemDetalle | null> {
  const { data, error } = await supabase
    .from('items')
    .select(
      'id,title,description,category,price_per_day,stock,created_at,' +
        'item_images(image_url,is_primary),providers(business_name,is_verified,description),' +
        'reviews(id,user_id,rating,comment,created_at)',
    )
    .eq('id', id)
    .maybeSingle<
      Omit<FilaItem, 'providers' | 'reviews'> & {
        providers: { business_name: string | null; is_verified: boolean | null; description: string | null } | null;
        reviews: { id: string; user_id: string; rating: number; comment: string | null; created_at: string }[] | null;
      }
    >();
  if (error) throw new Error(error.message);
  if (!data) return null;

  const imgs = [...(data.item_images ?? [])].sort((a, b) => Number(!!b.is_primary) - Number(!!a.is_primary));
  const reviews = [...(data.reviews ?? [])].sort((a, b) => b.created_at.localeCompare(a.created_at));

  const ids = [...new Set(reviews.map((r) => r.user_id))];
  const [perfiles, reservas] = await Promise.all([
    ids.length
      ? supabase.from('profiles').select('id,full_name,avatar_url').in('id', ids)
      : Promise.resolve({ data: [] as { id: string; full_name: string | null; avatar_url: string | null }[] }),
    supabase.from('bookings').select('start_date,end_date').eq('item_id', id).neq('status', 'cancelled'),
  ]);
  const porId = new Map((perfiles.data ?? []).map((p) => [p.id, p]));

  return {
    id: data.id,
    title: data.title,
    description: data.description,
    category: data.category,
    price_per_day: Number(data.price_per_day),
    stock: data.stock,
    imagenes: imgs.map((i) => i.image_url),
    totalImagenes: imgs.length,
    proveedor: data.providers?.business_name ?? null,
    proveedorVerificado: !!data.providers?.is_verified,
    proveedorDescripcion: data.providers?.description ?? null,
    calificacion: reviews.length ? reviews.reduce((s, r) => s + r.rating, 0) / reviews.length : null,
    totalReviews: reviews.length,
    resenas: reviews.map((r) => ({
      id: r.id,
      rating: r.rating,
      comment: r.comment,
      created_at: r.created_at,
      autor: porId.get(r.user_id)?.full_name ?? 'Cliente',
      avatar: porId.get(r.user_id)?.avatar_url ?? null,
    })),
    ocupado: (reservas.data ?? []).map((b) => ({ start: b.start_date, end: b.end_date })),
  };
}

export async function obtenerRelacionados(id: string, categoria: string | null): Promise<ItemResultado[]> {
  let query = supabase.from('items').select(SELECT).neq('id', id);
  if (categoria) query = query.eq('category', categoria);
  const { data } = await query.order('created_at', { ascending: false }).limit(4).returns<FilaItem[]>();
  return (data ?? []).map(mapear);
}
