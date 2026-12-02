ALTER TABLE public.providers
  ADD COLUMN IF NOT EXISTS latitude double precision,
  ADD COLUMN IF NOT EXISTS longitude double precision;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'providers_location_coordinates_valid'
      AND conrelid = 'public.providers'::regclass
  ) THEN
    ALTER TABLE public.providers
      ADD CONSTRAINT providers_location_coordinates_valid
      CHECK (
        (latitude IS NULL AND longitude IS NULL)
        OR (
          latitude IS NOT NULL
          AND longitude IS NOT NULL
          AND latitude BETWEEN -90 AND 90
          AND longitude BETWEEN -180 AND 180
        )
      );
  END IF;
END;
$$;

CREATE INDEX IF NOT EXISTS providers_location_coordinates_idx
  ON public.providers (latitude, longitude)
  WHERE latitude IS NOT NULL AND longitude IS NOT NULL;

CREATE OR REPLACE FUNCTION public.search_catalog_items_nearby(
  p_lat double precision,
  p_lng double precision,
  p_radius_km double precision,
  p_q text,
  p_category text,
  p_min_price numeric,
  p_max_price numeric,
  p_types text[],
  p_order text,
  p_page integer,
  p_page_size integer
)
RETURNS TABLE(total bigint, ids uuid[])
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
BEGIN
  IF p_lat IS NULL OR p_lat NOT BETWEEN -90 AND 90
    OR p_lng IS NULL OR p_lng NOT BETWEEN -180 AND 180
    OR p_radius_km IS NULL OR p_radius_km NOT BETWEEN 1 AND 50 THEN
    RAISE EXCEPTION 'Invalid location or radius'
      USING ERRCODE = '22023';
  END IF;

  RETURN QUERY
  WITH candidates AS (
    SELECT
      i.id,
      i.created_at,
      i.price_per_day,
      COALESCE(AVG(r.rating), 0)::double precision AS rating,
      6371.0 * acos(
        LEAST(
          1.0,
          GREATEST(
            -1.0,
            sin(radians(p_lat)) * sin(radians(p.latitude))
              + cos(radians(p_lat)) * cos(radians(p.latitude))
              * cos(radians(p.longitude - p_lng))
          )
        )
      ) AS distance_km
    FROM public.items AS i
    JOIN public.providers AS p ON p.id = i.provider_id
    LEFT JOIN public.reviews AS r ON r.item_id = i.id
    WHERE p.latitude IS NOT NULL
      AND p.longitude IS NOT NULL
      AND p.latitude BETWEEN GREATEST(-90.0, p_lat - p_radius_km / 110.0)
        AND LEAST(90.0, p_lat + p_radius_km / 110.0)
      AND (p_q IS NULL OR btrim(p_q) = ''
        OR strpos(lower(concat_ws(' ', i.title, i.description)), lower(btrim(p_q))) > 0)
      AND (p_category IS NULL OR i.category = p_category)
      AND (p_min_price IS NULL OR i.price_per_day >= p_min_price)
      AND (p_max_price IS NULL OR i.price_per_day <= p_max_price)
      AND (
        COALESCE(cardinality(p_types), 0) = 0
        OR EXISTS (
          SELECT 1
          FROM unnest(p_types) AS term
          WHERE btrim(term) <> ''
            AND strpos(lower(concat_ws(' ', i.category, i.title)), lower(btrim(term))) > 0
        )
      )
    GROUP BY i.id, p.latitude, p.longitude
  ),
  filtered AS (
    SELECT id, created_at, price_per_day, rating, distance_km
    FROM candidates
    WHERE distance_km <= p_radius_km
  ),
  paged AS (
    SELECT id
    FROM filtered
    ORDER BY
      CASE WHEN p_order = 'precio_asc' THEN price_per_day END ASC NULLS LAST,
      CASE WHEN p_order = 'precio_desc' THEN price_per_day END DESC NULLS LAST,
      CASE WHEN p_order = 'calificacion' THEN rating END DESC NULLS LAST,
      created_at DESC,
      id
    LIMIT LEAST(GREATEST(COALESCE(p_page_size, 9), 1), 50)
    OFFSET (LEAST(GREATEST(COALESCE(p_page, 1), 1), 1000000) - 1)
      * LEAST(GREATEST(COALESCE(p_page_size, 9), 1), 50)
  )
  SELECT
    (SELECT count(*) FROM filtered),
    (SELECT COALESCE(array_agg(paged.id), ARRAY[]::uuid[]) FROM paged);
END;
$$;

GRANT EXECUTE ON FUNCTION public.search_catalog_items_nearby(
  double precision, double precision, double precision, text, text, numeric, numeric, text[], text, integer, integer
) TO anon, authenticated;