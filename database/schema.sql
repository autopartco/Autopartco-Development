-- GENERADO por tools/local/dump-schema.sh desde Supabase Production. No editar: el esquema se cambia en Supabase.
--
-- PostgreSQL database dump
--



SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET transaction_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

--
-- Name: analytics; Type: SCHEMA; Schema: -; Owner: -
--

CREATE SCHEMA analytics;


--
-- Name: SCHEMA analytics; Type: COMMENT; Schema: -; Owner: -
--

COMMENT ON SCHEMA analytics IS 'Dimensiones y hechos agregados sin PII. Poblado por funciones idempotentes.';


--
-- Name: autopartco_quality; Type: SCHEMA; Schema: -; Owner: -
--

CREATE SCHEMA autopartco_quality;


--
-- Name: ml; Type: SCHEMA; Schema: -; Owner: -
--

CREATE SCHEMA ml;


--
-- Name: SCHEMA ml; Type: COMMENT; Schema: -; Owner: -
--

COMMENT ON SCHEMA ml IS 'Registro de modelos, datasets, features, predicciones y resultados.';


--
-- Name: privacy; Type: SCHEMA; Schema: -; Owner: -
--

CREATE SCHEMA privacy;


--
-- Name: SCHEMA privacy; Type: COMMENT; Schema: -; Owner: -
--

COMMENT ON SCHEMA privacy IS 'Seudónimos person_id -> subject_key. Solo backend (core.identity).';


--
-- Name: public; Type: SCHEMA; Schema: -; Owner: -
--



--
-- Name: tracking; Type: SCHEMA; Schema: -; Owner: -
--

CREATE SCHEMA tracking;


--
-- Name: SCHEMA tracking; Type: COMMENT; Schema: -; Owner: -
--

COMMENT ON SCHEMA tracking IS 'Eventos de comportamiento crudos (sin PII directa; solo subject_key). Retención 25 meses.';


--
-- Name: co_national_holidays(integer); Type: FUNCTION; Schema: analytics; Owner: -
--

CREATE FUNCTION analytics.co_national_holidays(p_year integer) RETURNS TABLE(holiday_date date, name text, is_moved boolean)
    LANGUAGE sql IMMUTABLE PARALLEL SAFE
    SET search_path TO 'analytics', 'public', 'extensions', 'pg_temp'
    AS $$
    WITH easter AS (SELECT analytics.easter_sunday(p_year) AS p),
    fixed(original, name) AS (
        VALUES (make_date(p_year, 1, 1),   'Año Nuevo'),
               (make_date(p_year, 5, 1),   'Día del Trabajo'),
               (make_date(p_year, 7, 20),  'Día de la Independencia'),
               (make_date(p_year, 8, 7),   'Batalla de Boyacá'),
               (make_date(p_year, 12, 8),  'Inmaculada Concepción'),
               (make_date(p_year, 12, 25), 'Navidad')
    ),
    movable(original, name) AS (
        VALUES (make_date(p_year, 1, 6),   'Día de los Reyes Magos'),
               (make_date(p_year, 3, 19),  'Día de San José'),
               (make_date(p_year, 6, 29),  'San Pedro y San Pablo'),
               (make_date(p_year, 8, 15),  'Asunción de la Virgen'),
               (make_date(p_year, 10, 12), 'Día de la Raza'),
               (make_date(p_year, 11, 1),  'Todos los Santos'),
               (make_date(p_year, 11, 11), 'Independencia de Cartagena')
    ),
    easter_fixed(original, name) AS (
        SELECT p - 3, 'Jueves Santo' FROM easter
        UNION ALL SELECT p - 2, 'Viernes Santo' FROM easter
    ),
    easter_movable(original, name) AS (
        SELECT p + 39, 'Ascensión del Señor' FROM easter
        UNION ALL SELECT p + 60, 'Corpus Christi' FROM easter
        UNION ALL SELECT p + 68, 'Sagrado Corazón de Jesús' FROM easter
    )
    SELECT original, name, false FROM fixed
    UNION ALL SELECT original, name, false FROM easter_fixed
    UNION ALL SELECT analytics.next_monday(original), name, analytics.next_monday(original) <> original FROM movable
    UNION ALL SELECT analytics.next_monday(original), name, true FROM easter_movable
$$;


--
-- Name: easter_sunday(integer); Type: FUNCTION; Schema: analytics; Owner: -
--

CREATE FUNCTION analytics.easter_sunday(p_year integer) RETURNS date
    LANGUAGE plpgsql IMMUTABLE PARALLEL SAFE
    SET search_path TO 'analytics', 'public', 'extensions', 'pg_temp'
    AS $$
DECLARE
    a INT := p_year % 19;
    b INT := p_year / 100;
    c INT := p_year % 100;
    d INT := b / 4;
    e INT := b % 4;
    f INT := (b + 8) / 25;
    g INT := (b - f + 1) / 3;
    h INT := (19 * a + b - d - g + 15) % 30;
    i INT := c / 4;
    k INT := c % 4;
    l INT := (32 + 2 * e + 2 * i - h - k) % 7;
    m INT := (a + 11 * h + 22 * l) / 451;
BEGIN
    RETURN make_date(p_year, (h + l - 7 * m + 114) / 31, ((h + l - 7 * m + 114) % 31) + 1);
END;
$$;


--
-- Name: next_monday(date); Type: FUNCTION; Schema: analytics; Owner: -
--

CREATE FUNCTION analytics.next_monday(p_date date) RETURNS date
    LANGUAGE sql IMMUTABLE PARALLEL SAFE
    SET search_path TO 'analytics', 'public', 'extensions', 'pg_temp'
    AS $$ SELECT p_date + ((8 - extract(isodow FROM p_date)::int) % 7) $$;


--
-- Name: populate_dim_date(date, date); Type: FUNCTION; Schema: analytics; Owner: -
--

CREATE FUNCTION analytics.populate_dim_date(p_from date, p_to date) RETURNS integer
    LANGUAGE plpgsql
    SET search_path TO 'analytics', 'public', 'pg_temp'
    AS $$
DECLARE
    written INT;
BEGIN
    IF p_to < p_from THEN
        RAISE EXCEPTION 'Rango inválido: % > %', p_from, p_to;
    END IF;

    WITH days AS (
        SELECT d::date AS dt
        FROM generate_series(date_trunc('month', p_from), date_trunc('month', p_to) + interval '1 month - 1 day',
                             interval '1 day') AS d
    ),
    hol AS (
        SELECT h.holiday_date, string_agg(h.name, ' / ' ORDER BY h.name) AS name
        FROM analytics.holidays h
        WHERE h.country_code = 'CO' AND h.region_code IS NULL
          AND h.holiday_type = 'NATIONAL' AND h.is_non_working
        GROUP BY h.holiday_date
    ),
    com AS (
        SELECT h.holiday_date, string_agg(h.name, ' / ' ORDER BY h.name) AS name
        FROM analytics.holidays h
        WHERE h.country_code = 'CO' AND h.holiday_type = 'COMMERCIAL'
        GROUP BY h.holiday_date
    ),
    base AS (
        SELECT d.dt,
               extract(isodow FROM d.dt)::smallint AS dow,
               extract(day FROM d.dt)::smallint AS dom,
               (date_trunc('month', d.dt) + interval '1 month - 1 day')::date AS last_dom,
               hol.name AS holiday_name,
               hol.holiday_date IS NOT NULL AS is_hol,
               com.name AS commercial_event
        FROM days d
        LEFT JOIN hol ON hol.holiday_date = d.dt
        LEFT JOIN com ON com.holiday_date = d.dt
    ),
    calc AS (
        SELECT b.*,
               (b.dow BETWEEN 1 AND 6 AND NOT b.is_hol) AS is_bd
        FROM base b
    ),
    final AS (
        SELECT c.*,
               CASE WHEN c.is_bd THEN
                   count(*) FILTER (WHERE c.is_bd) OVER (PARTITION BY date_trunc('month', c.dt) ORDER BY c.dt)
               END AS bd_of_month
        FROM calc c
    )
    INSERT INTO analytics.dim_date AS t (
        "date", date_key, year, quarter, month, month_name_es, iso_year, iso_week, day_of_month,
        day_of_week, day_name_es, day_of_year, week_of_month, is_weekend, is_holiday_co, holiday_name,
        is_business_day_co, business_day_of_month, is_long_weekend, days_to_next_holiday,
        days_from_prev_holiday, is_payday_quincena, days_from_last_payday, is_prima_period, commercial_event
    )
    SELECT f.dt,
           to_char(f.dt, 'YYYYMMDD')::int,
           extract(year FROM f.dt)::smallint,
           extract(quarter FROM f.dt)::smallint,
           extract(month FROM f.dt)::smallint,
           (ARRAY['enero','febrero','marzo','abril','mayo','junio','julio','agosto',
                  'septiembre','octubre','noviembre','diciembre'])[extract(month FROM f.dt)::int],
           extract(isoyear FROM f.dt)::smallint,
           extract(week FROM f.dt)::smallint,
           f.dom,
           f.dow,
           (ARRAY['lunes','martes','miércoles','jueves','viernes','sábado','domingo'])[f.dow],
           extract(doy FROM f.dt)::smallint,
           ((f.dom - 1) / 7 + 1)::smallint,
           f.dow IN (6, 7),
           f.is_hol,
           f.holiday_name,
           f.is_bd,
           f.bd_of_month::smallint,
           (f.dow IN (1, 5) AND f.is_hol)
             OR (f.dow = 6 AND EXISTS (SELECT 1 FROM hol WHERE hol.holiday_date IN (f.dt + 2, f.dt - 1)))
             OR (f.dow = 7 AND EXISTS (SELECT 1 FROM hol WHERE hol.holiday_date IN (f.dt + 1, f.dt - 2))),
           (SELECT min(hol.holiday_date) FROM hol WHERE hol.holiday_date > f.dt) - f.dt,
           f.dt - (SELECT max(hol.holiday_date) FROM hol WHERE hol.holiday_date < f.dt),
           f.dom = 15 OR f.dt = f.last_dom,
           CASE WHEN f.dom = 15 OR f.dt = f.last_dom THEN 0
                WHEN f.dom > 15 THEN f.dom - 15
                ELSE f.dom END,
           (extract(month FROM f.dt) = 6 AND f.dom >= 15) OR (extract(month FROM f.dt) = 12 AND f.dom <= 20),
           f.commercial_event
    FROM final f
    WHERE f.dt BETWEEN date_trunc('month', p_from) AND (date_trunc('month', p_to) + interval '1 month - 1 day')
    ON CONFLICT ("date") DO UPDATE SET
        is_holiday_co          = EXCLUDED.is_holiday_co,
        holiday_name           = EXCLUDED.holiday_name,
        is_business_day_co     = EXCLUDED.is_business_day_co,
        business_day_of_month  = EXCLUDED.business_day_of_month,
        is_long_weekend        = EXCLUDED.is_long_weekend,
        days_to_next_holiday   = EXCLUDED.days_to_next_holiday,
        days_from_prev_holiday = EXCLUDED.days_from_prev_holiday,
        commercial_event       = EXCLUDED.commercial_event;

    GET DIAGNOSTICS written = ROW_COUNT;
    RETURN written;
END;
$$;


--
-- Name: FUNCTION populate_dim_date(p_from date, p_to date); Type: COMMENT; Schema: analytics; Owner: -
--

COMMENT ON FUNCTION analytics.populate_dim_date(p_from date, p_to date) IS 'Upsert de dim_date para los meses completos del rango. Idempotente. Ejecútelo de nuevo tras cambiar analytics.holidays.';


--
-- Name: refresh_fact_order_fulfillment(timestamp with time zone); Type: FUNCTION; Schema: analytics; Owner: -
--

CREATE FUNCTION analytics.refresh_fact_order_fulfillment(p_since timestamp with time zone) RETURNS integer
    LANGUAGE plpgsql
    SET search_path TO 'analytics', 'public', 'pg_temp'
    AS $$
DECLARE
    written       INTEGER;
    s_sales       public.sales.updated_at%TYPE;      -- solo fijan el tipo del límite
    s_shipments   public.shipments.updated_at%TYPE;
    v_sales_since public.sales.updated_at%TYPE;
    v_ship_since  public.shipments.updated_at%TYPE;
BEGIN
    v_sales_since := public.legacy_bound(p_since, s_sales);
    v_ship_since  := public.legacy_bound(p_since, s_shipments);

    WITH target AS (
        SELECT s.id
        FROM public.sales s
        WHERE s.updated_at >= v_sales_since
        UNION
        SELECT h.sale_id FROM public.sale_status_history h WHERE h.changed_at >= p_since
        UNION
        SELECT sh.sale_id FROM public.shipments sh WHERE sh.updated_at >= v_ship_since
    ),
    base AS (
        SELECT s.id AS sale_id, s.order_id, b.store_id, s.branch_id,
               public.bogota_date(o.created_at)                      AS order_date,
               public.legacy_ts(o.created_at)                        AS order_created_at,
               coalesce(s.confirmed_at, hist.confirmed_at)           AS confirmed_at,
               s.ready_at,
               public.legacy_ts(sh.shipped_at)                       AS shipped_at,
               public.legacy_ts(sh.delivered_at)                     AS delivered_at,
               coalesce(s.cancelled_at, hist.cancelled_at)           AS cancelled_at,
               st.code                                               AS final_status,
               s.cancellation_reason_code,
               s.fulfillment_type,
               sh.carrier,
               sh.origin_municipality_code,
               sh.destination_municipality_code,
               sh.distance_km,
               s.promised_delivery_by,
               sh.estimated_delivery_at,
               coalesce((SELECT sum(od.units) FROM public.order_details od WHERE od.sale_id = s.id), 0) AS units,
               s.total AS net_total
        FROM target t
        JOIN public.sales s     ON s.id = t.id AND s.deleted_at IS NULL
        JOIN public.orders o    ON o.id = s.order_id
        JOIN public.branches b  ON b.id = s.branch_id
        JOIN public.store so    ON so.id = b.store_id
        JOIN public.states st   ON st.id = s.state_id
        LEFT JOIN public.shipments sh ON sh.sale_id = s.id
        LEFT JOIN LATERAL (
            SELECT min(h.changed_at) FILTER (WHERE h.to_status = 'CONFIRMED') AS confirmed_at,
                   min(h.changed_at) FILTER (WHERE h.to_status = 'CANCELLED') AS cancelled_at
            FROM public.sale_status_history h WHERE h.sale_id = s.id
        ) hist ON true
        WHERE o.data_origin = 'REAL' AND so.data_origin = 'REAL'
    )
    INSERT INTO analytics.fact_order_fulfillment AS f (
        sale_id, order_id, store_id, branch_id, order_date, order_created_at, confirmed_at, ready_at,
        shipped_at, delivered_at, cancelled_at, final_status, cancellation_reason_code, fulfillment_type,
        carrier, origin_municipality_code, destination_municipality_code, distance_km, hours_to_confirm,
        hours_to_ready, hours_to_ship, hours_in_transit, hours_total, business_days_total,
        promised_delivery_by, estimated_delivery_at, delivered_on_time, delivery_delay_hours, units,
        net_total, refreshed_at
    )
    SELECT b.sale_id, b.order_id, b.store_id, b.branch_id, b.order_date, b.order_created_at,
           b.confirmed_at, b.ready_at, b.shipped_at, b.delivered_at, b.cancelled_at, b.final_status,
           b.cancellation_reason_code, b.fulfillment_type, b.carrier, b.origin_municipality_code,
           b.destination_municipality_code, b.distance_km,
           round((extract(epoch FROM b.confirmed_at - b.order_created_at) / 3600)::numeric, 2),
           round((extract(epoch FROM b.ready_at - b.confirmed_at) / 3600)::numeric, 2),
           round((extract(epoch FROM b.shipped_at - coalesce(b.ready_at, b.confirmed_at)) / 3600)::numeric, 2),
           round((extract(epoch FROM b.delivered_at - b.shipped_at) / 3600)::numeric, 2),
           round((extract(epoch FROM b.delivered_at - b.order_created_at) / 3600)::numeric, 2),
           CASE WHEN b.delivered_at IS NOT NULL THEN (
               SELECT count(*) FROM analytics.dim_date d
               WHERE d."date" > b.order_date AND d."date" <= public.bogota_date(b.delivered_at)
                 AND d.is_business_day_co)::smallint END,
           b.promised_delivery_by, b.estimated_delivery_at,
           CASE WHEN b.delivered_at IS NOT NULL AND coalesce(b.promised_delivery_by, b.estimated_delivery_at) IS NOT NULL
                THEN b.delivered_at <= coalesce(b.promised_delivery_by, b.estimated_delivery_at) END,
           CASE WHEN b.delivered_at IS NOT NULL AND coalesce(b.promised_delivery_by, b.estimated_delivery_at) IS NOT NULL
                THEN round((greatest(extract(epoch FROM b.delivered_at
                                     - coalesce(b.promised_delivery_by, b.estimated_delivery_at)), 0) / 3600)::numeric, 2) END,
           b.units, b.net_total, now()
    FROM base b
    ON CONFLICT (sale_id) DO UPDATE SET
        confirmed_at = EXCLUDED.confirmed_at, ready_at = EXCLUDED.ready_at,
        shipped_at = EXCLUDED.shipped_at, delivered_at = EXCLUDED.delivered_at,
        cancelled_at = EXCLUDED.cancelled_at, final_status = EXCLUDED.final_status,
        cancellation_reason_code = EXCLUDED.cancellation_reason_code,
        fulfillment_type = EXCLUDED.fulfillment_type, carrier = EXCLUDED.carrier,
        origin_municipality_code = EXCLUDED.origin_municipality_code,
        destination_municipality_code = EXCLUDED.destination_municipality_code,
        distance_km = EXCLUDED.distance_km, hours_to_confirm = EXCLUDED.hours_to_confirm,
        hours_to_ready = EXCLUDED.hours_to_ready, hours_to_ship = EXCLUDED.hours_to_ship,
        hours_in_transit = EXCLUDED.hours_in_transit, hours_total = EXCLUDED.hours_total,
        business_days_total = EXCLUDED.business_days_total,
        promised_delivery_by = EXCLUDED.promised_delivery_by,
        estimated_delivery_at = EXCLUDED.estimated_delivery_at,
        delivered_on_time = EXCLUDED.delivered_on_time,
        delivery_delay_hours = EXCLUDED.delivery_delay_hours,
        units = EXCLUDED.units, net_total = EXCLUDED.net_total, refreshed_at = now();

    GET DIAGNOSTICS written = ROW_COUNT;
    RETURN written;
END;
$$;


--
-- Name: refresh_fact_returns_daily(date, date); Type: FUNCTION; Schema: analytics; Owner: -
--

CREATE FUNCTION analytics.refresh_fact_returns_daily(p_from date, p_to date) RETURNS integer
    LANGUAGE plpgsql
    SET search_path TO 'analytics', 'public', 'pg_temp'
    AS $$
DECLARE
    written INTEGER;
    ts_from TIMESTAMPTZ := p_from::timestamp AT TIME ZONE 'America/Bogota';
    ts_to   TIMESTAMPTZ := (p_to + 1)::timestamp AT TIME ZONE 'America/Bogota';
BEGIN
    DELETE FROM analytics.fact_returns_daily WHERE return_date BETWEEN p_from AND p_to;

    INSERT INTO analytics.fact_returns_daily (
        return_date, store_id, product_id, reason_code, fault_party, compatibility_status_shown,
        request_type, units, refund_amount
    )
    WITH items AS (
        -- El reembolso es por solicitud; se reparte entre sus líneas en proporción a las unidades.
        SELECT public.bogota_date(rr.requested_at) AS return_date, rr.store_id,
               coalesce(od.product_id, i.product_id) AS product_id,
               rr.reason_code, rs.fault_party, od.compatibility_status_shown, rr.request_type,
               ri.units,
               coalesce(rr.refund_amount, 0) * ri.units
                   / nullif(sum(ri.units) OVER (PARTITION BY rr.id), 0) AS refund_share
        FROM public.return_requests rr
        JOIN public.return_reasons rs       ON rs.code = rr.reason_code
        JOIN public.return_request_items ri ON ri.return_request_id = rr.id
        JOIN public.order_details od        ON od.id = ri.order_detail_id
        JOIN public.inventory i             ON i.id = od.inventory_id
        JOIN public.store so                ON so.id = rr.store_id AND so.data_origin = 'REAL'
        WHERE rr.deleted_at IS NULL
          AND rr.status <> 'CANCELLED'
          AND rr.requested_at >= ts_from AND rr.requested_at < ts_to
    )
    SELECT return_date, store_id, product_id, reason_code, fault_party, compatibility_status_shown,
           request_type, sum(units), round(coalesce(sum(refund_share), 0), 2)
    FROM items
    GROUP BY 1, 2, 3, 4, 5, 6, 7;

    GET DIAGNOSTICS written = ROW_COUNT;
    RETURN written;
END;
$$;


--
-- Name: refresh_fact_sales_daily(date, date); Type: FUNCTION; Schema: analytics; Owner: -
--

CREATE FUNCTION analytics.refresh_fact_sales_daily(p_from date, p_to date) RETURNS integer
    LANGUAGE plpgsql
    SET search_path TO 'analytics', 'public', 'pg_temp'
    AS $$
DECLARE
    written  INTEGER;
    s_orders public.orders.created_at%TYPE;   -- solo fija el tipo del límite
    v_from   public.orders.created_at%TYPE;
    v_to     public.orders.created_at%TYPE;
BEGIN
    -- Límites del mismo tipo que orders.created_at: filtro sargable sobre la columna desnuda.
    v_from := public.legacy_bound(p_from::timestamp AT TIME ZONE 'America/Bogota', s_orders);
    v_to   := public.legacy_bound((p_to + 1)::timestamp AT TIME ZONE 'America/Bogota', s_orders);

    DELETE FROM analytics.fact_sales_daily WHERE sale_date BETWEEN p_from AND p_to;

    INSERT INTO analytics.fact_sales_daily (
        sale_date, store_id, branch_id, product_id, category_id, orders_count, units_ordered,
        units_cancelled, units_delivered, units_returned, gross_revenue, discount_amount, net_revenue,
        cogs, avg_unit_price, min_unit_price, max_unit_price, list_price_eod, promo_active,
        available_eod, stockout_minutes
    )
    WITH lines AS (
        SELECT public.bogota_date(o.created_at)            AS sale_date,
               b.store_id,
               s.branch_id,
               coalesce(od.product_id, i.product_id)       AS product_id,
               coalesce(od.category_id_snapshot, p.category_id) AS category_id,
               o.id                                        AS order_id,
               od.units,
               od.unit_price,
               od.list_unit_price,
               od.discount_amount,
               od.unit_cost_snapshot,
               st.code                                     AS sale_status
        FROM public.order_details od
        JOIN public.sales s      ON s.id = od.sale_id AND s.deleted_at IS NULL
        JOIN public.orders o     ON o.id = od.order_id AND o.deleted_at IS NULL
        JOIN public.branches b   ON b.id = s.branch_id
        JOIN public.store so     ON so.id = b.store_id
        JOIN public.inventory i  ON i.id = od.inventory_id
        JOIN public.products p   ON p.id = coalesce(od.product_id, i.product_id)
        JOIN public.states st    ON st.id = s.state_id
        WHERE o.data_origin = 'REAL'
          AND so.data_origin = 'REAL'
          AND o.created_at >= v_from
          AND o.created_at <  v_to
    ),
    agg AS (
        SELECT sale_date, store_id, branch_id, product_id,
               (array_agg(category_id))[1]                                               AS category_id,
               count(DISTINCT order_id)                                                  AS orders_count,
               sum(units)                                                                AS units_ordered,
               coalesce(sum(units) FILTER (WHERE sale_status = 'CANCELLED'), 0)          AS units_cancelled,
               coalesce(sum(units) FILTER (WHERE sale_status = 'DELIVERED'), 0)          AS units_delivered,
               coalesce(sum(coalesce(list_unit_price, unit_price) * units)
                        FILTER (WHERE sale_status <> 'CANCELLED'), 0)                    AS gross_revenue,
               coalesce(sum(discount_amount) FILTER (WHERE sale_status <> 'CANCELLED'), 0) AS discount_amount,
               coalesce(sum(unit_price * units) FILTER (WHERE sale_status <> 'CANCELLED'), 0) AS net_revenue,
               CASE WHEN bool_and(unit_cost_snapshot IS NOT NULL) FILTER (WHERE sale_status <> 'CANCELLED')
                    THEN sum(unit_cost_snapshot * units) FILTER (WHERE sale_status <> 'CANCELLED') END AS cogs,
               round(avg(unit_price), 2)                                                 AS avg_unit_price,
               min(unit_price)                                                           AS min_unit_price,
               max(unit_price)                                                           AS max_unit_price
        FROM lines
        GROUP BY sale_date, store_id, branch_id, product_id
    )
    SELECT a.sale_date, a.store_id, a.branch_id, a.product_id, a.category_id, a.orders_count,
           a.units_ordered, a.units_cancelled, a.units_delivered, 0, a.gross_revenue, a.discount_amount,
           a.net_revenue, a.cogs, a.avg_unit_price, a.min_unit_price, a.max_unit_price,
           snap.list_price, snap.effective_price < snap.list_price, snap.available, snap.stockout_minutes
    FROM agg a
    LEFT JOIN LATERAL (
        SELECT ids.list_price, ids.effective_price, ids.available, ids.stockout_minutes
        FROM public.inventory_daily_snapshots ids
        WHERE ids.snapshot_date = a.sale_date AND ids.branch_id = a.branch_id AND ids.product_id = a.product_id
        LIMIT 1
    ) snap ON true;

    GET DIAGNOSTICS written = ROW_COUNT;
    RETURN written;
END;
$$;


--
-- Name: refresh_fact_search_funnel_daily(date, date); Type: FUNCTION; Schema: analytics; Owner: -
--

CREATE FUNCTION analytics.refresh_fact_search_funnel_daily(p_from date, p_to date) RETURNS integer
    LANGUAGE plpgsql
    SET search_path TO 'analytics', 'public', 'pg_temp'
    AS $$
DECLARE
    written INTEGER;
    ts_from TIMESTAMPTZ := p_from::timestamp AT TIME ZONE 'America/Bogota';
    ts_to   TIMESTAMPTZ := (p_to + 1)::timestamp AT TIME ZONE 'America/Bogota';
BEGIN
    DELETE FROM analytics.fact_search_funnel_daily WHERE funnel_date BETWEEN p_from AND p_to;

    INSERT INTO analytics.fact_search_funnel_daily (
        funnel_date, surface, search_type, device_type, searches, zero_results, clicks,
        add_to_carts, checkouts, orders
    )
    WITH s AS (
        SELECT public.bogota_date(e.occurred_at) AS d, e.surface, e.search_type,
               coalesce(ss.device_type, 'UNKNOWN') AS device_type,
               e.event_id, e.session_id, e.results_count
        FROM tracking.search_events e
        LEFT JOIN LATERAL (
            SELECT x.device_type, x.is_bot FROM tracking.sessions x WHERE x.session_id = e.session_id LIMIT 1
        ) ss ON true
        WHERE e.occurred_at >= ts_from AND e.occurred_at < ts_to
          AND coalesce(ss.is_bot, false) = false
    ),
    follow AS (
        SELECT pe.search_event_id,
               count(*) FILTER (WHERE pe.event_type = 'SEARCH_RESULT_CLICK') AS clicks,
               count(*) FILTER (WHERE pe.event_type = 'ADD_TO_CART')         AS carts
        FROM tracking.product_events pe
        WHERE pe.occurred_at >= ts_from AND pe.occurred_at < ts_to + interval '1 day'
          AND pe.search_event_id IS NOT NULL
        GROUP BY pe.search_event_id
    ),
    session_outcomes AS (
        SELECT ev.session_id,
               bool_or(ev.event_name = 'checkout_started')   AS checkout,
               bool_or(ev.event_name = 'checkout_completed') AS completed
        FROM tracking.events ev
        WHERE ev.occurred_at >= ts_from AND ev.occurred_at < ts_to + interval '1 day'
          AND ev.event_name IN ('checkout_started', 'checkout_completed')
        GROUP BY ev.session_id
    )
    SELECT s.d, s.surface, s.search_type, s.device_type,
           count(*),
           count(*) FILTER (WHERE s.results_count = 0),
           coalesce(sum(f.clicks), 0),
           coalesce(sum(f.carts), 0),
           count(DISTINCT s.session_id) FILTER (WHERE so.checkout),
           count(DISTINCT s.session_id) FILTER (WHERE so.completed OR ord.has_order)
    FROM s
    LEFT JOIN follow f ON f.search_event_id = s.event_id
    LEFT JOIN session_outcomes so ON so.session_id = s.session_id
    LEFT JOIN LATERAL (
        SELECT true AS has_order FROM public.orders o WHERE o.session_id = s.session_id LIMIT 1
    ) ord ON true
    GROUP BY s.d, s.surface, s.search_type, s.device_type;

    GET DIAGNOSTICS written = ROW_COUNT;
    RETURN written;
END;
$$;


--
-- Name: refresh_fact_unmet_demand_daily(date, date); Type: FUNCTION; Schema: analytics; Owner: -
--

CREATE FUNCTION analytics.refresh_fact_unmet_demand_daily(p_from date, p_to date) RETURNS integer
    LANGUAGE plpgsql
    SET search_path TO 'analytics', 'public', 'pg_temp'
    AS $$
DECLARE
    written  INTEGER;
    ts_from  TIMESTAMPTZ := p_from::timestamp AT TIME ZONE 'America/Bogota';
    ts_to    TIMESTAMPTZ := (p_to + 1)::timestamp AT TIME ZONE 'America/Bogota';
BEGIN
    DELETE FROM analytics.fact_unmet_demand_daily WHERE demand_date BETWEEN p_from AND p_to;

    INSERT INTO analytics.fact_unmet_demand_daily (
        demand_date, signal_type, search_type, query_hash, query_text_sample, make_id, model_id,
        version_id, vehicle_year, category_id, product_id, geo_department_code, events_count, distinct_sessions
    )
    WITH searches AS (
        SELECT public.bogota_date(e.occurred_at) AS demand_date,
               CASE WHEN e.results_count = 0 THEN 'ZERO_RESULTS' ELSE 'NO_COMPATIBLE_RESULTS' END AS signal_type,
               e.search_type, e.query_hash, e.query_text, e.make_id, e.model_id, e.version_id,
               e.vehicle_year, e.category_id, left(e.geo_municipality_code, 2) AS geo_department_code,
               e.session_id
        FROM tracking.search_events e
        WHERE e.occurred_at >= ts_from AND e.occurred_at < ts_to
          AND (e.results_count = 0 OR (e.model_id IS NOT NULL AND e.compatible_results_count = 0))
          AND NOT EXISTS (SELECT 1 FROM tracking.sessions s WHERE s.session_id = e.session_id AND s.is_bot)
    ),
    views AS (
        SELECT public.bogota_date(e.occurred_at) AS demand_date, e.product_id, p.category_id, e.session_id
        FROM tracking.product_events e
        LEFT JOIN public.products p ON p.id = e.product_id
        WHERE e.occurred_at >= ts_from AND e.occurred_at < ts_to
          AND e.event_type = 'PRODUCT_VIEW' AND e.availability_shown = 'OUT_OF_STOCK'
          AND NOT EXISTS (SELECT 1 FROM tracking.sessions s WHERE s.session_id = e.session_id AND s.is_bot)
    )
    SELECT demand_date, signal_type, search_type, query_hash,
           CASE WHEN count(DISTINCT session_id) >= 3 THEN min(query_text) END,
           make_id, model_id, version_id, vehicle_year, category_id, NULL::uuid, geo_department_code,
           count(*), count(DISTINCT session_id)
    FROM searches
    GROUP BY demand_date, signal_type, search_type, query_hash, make_id, model_id, version_id,
             vehicle_year, category_id, geo_department_code
    UNION ALL
    SELECT demand_date, 'OUT_OF_STOCK_VIEW', NULL, NULL, NULL, NULL, NULL, NULL, NULL,
           category_id, product_id, NULL, count(*), count(DISTINCT session_id)
    FROM views
    GROUP BY demand_date, product_id, category_id;

    GET DIAGNOSTICS written = ROW_COUNT;
    RETURN written;
END;
$$;


--
-- Name: refresh_fact_vehicle_demand_daily(date, date); Type: FUNCTION; Schema: analytics; Owner: -
--

CREATE FUNCTION analytics.refresh_fact_vehicle_demand_daily(p_from date, p_to date) RETURNS integer
    LANGUAGE plpgsql
    SET search_path TO 'analytics', 'public', 'pg_temp'
    AS $$
DECLARE
    written  INTEGER;
    ts_from  TIMESTAMPTZ := p_from::timestamp AT TIME ZONE 'America/Bogota';
    ts_to    TIMESTAMPTZ := (p_to + 1)::timestamp AT TIME ZONE 'America/Bogota';
    s_orders public.orders.created_at%TYPE;   -- solo fija el tipo del límite
    o_from   public.orders.created_at%TYPE;
    o_to     public.orders.created_at%TYPE;
BEGIN
    o_from := public.legacy_bound(ts_from, s_orders);
    o_to   := public.legacy_bound(ts_to, s_orders);

    DELETE FROM analytics.fact_vehicle_demand_daily WHERE demand_date BETWEEN p_from AND p_to;

    INSERT INTO analytics.fact_vehicle_demand_daily (
        demand_date, make_id, model_id, version_id, vehicle_year, category_id, department_code,
        searches, zero_result_searches, product_views, add_to_carts, units_sold_explicit, units_sold_allocated
    )
    WITH search_rows AS (
        SELECT public.bogota_date(e.occurred_at) AS d, e.make_id, e.model_id, e.version_id, e.vehicle_year,
               e.category_id, left(e.geo_municipality_code, 2) AS dep,
               1 AS searches, (e.results_count = 0)::int AS zero, 0 AS views, 0 AS carts,
               0 AS sold_explicit, 0::numeric AS sold_allocated
        FROM tracking.search_events e
        WHERE e.occurred_at >= ts_from AND e.occurred_at < ts_to
          AND (e.make_id IS NOT NULL OR e.model_id IS NOT NULL)
    ),
    product_rows AS (
        SELECT public.bogota_date(pe.occurred_at), se.make_id, se.model_id, se.version_id, se.vehicle_year,
               p.category_id, left(se.geo_municipality_code, 2),
               0, 0, (pe.event_type = 'PRODUCT_VIEW')::int, (pe.event_type = 'ADD_TO_CART')::int, 0, 0::numeric
        FROM tracking.product_events pe
        JOIN tracking.search_events se ON se.event_id = pe.search_event_id
        LEFT JOIN public.products p ON p.id = pe.product_id
        WHERE pe.occurred_at >= ts_from AND pe.occurred_at < ts_to
          AND pe.event_type IN ('PRODUCT_VIEW', 'ADD_TO_CART')
          AND (se.make_id IS NOT NULL OR se.model_id IS NOT NULL)
    ),
    sold_lines AS (
        SELECT public.bogota_date(o.created_at) AS d, od.id AS order_detail_id, od.units,
               coalesce(od.product_id, i.product_id) AS product_id,
               coalesce(od.category_id_snapshot, p.category_id) AS category_id,
               od.customer_vehicle_id, left(oa.municipality_code, 2) AS dep
        FROM public.order_details od
        JOIN public.orders o    ON o.id = od.order_id AND o.data_origin = 'REAL'
        JOIN public.sales s     ON s.id = od.sale_id
        JOIN public.states st   ON st.id = s.state_id AND st.code <> 'CANCELLED'
        JOIN public.inventory i ON i.id = od.inventory_id
        JOIN public.products p  ON p.id = coalesce(od.product_id, i.product_id)
        LEFT JOIN public.order_addresses oa ON oa.order_id = o.id
        WHERE o.created_at >= o_from AND o.created_at < o_to
    ),
    explicit_rows AS (
        SELECT sl.d, cv.make_id, cv.model_id, cv.version_id, cv.model_year, sl.category_id, sl.dep,
               0, 0, 0, 0, sl.units, 0::numeric
        FROM sold_lines sl
        JOIN public.customer_vehicles cv ON cv.id = sl.customer_vehicle_id
    ),
    allocated_rows AS (
        -- Ventas sin vehículo del cliente: se reparten entre los vehículos compatibles del producto.
        SELECT sl.d, r.make_id, r.model_id, r.version_id, NULL::smallint, sl.category_id, sl.dep,
               0, 0, 0, 0, 0,
               round(sl.units::numeric / count(*) OVER (PARTITION BY sl.order_detail_id), 4)
        FROM sold_lines sl
        JOIN public.product_vehicle_rules r ON r.product_id = sl.product_id AND r.deleted_at IS NULL
        WHERE sl.customer_vehicle_id IS NULL
    ),
    all_rows AS (
        SELECT * FROM search_rows
        UNION ALL SELECT * FROM product_rows
        UNION ALL SELECT * FROM explicit_rows
        UNION ALL SELECT * FROM allocated_rows
    )
    SELECT d, make_id, model_id, version_id, vehicle_year, category_id, dep,
           sum(searches), sum(zero), sum(views), sum(carts), sum(sold_explicit), sum(sold_allocated)
    FROM all_rows
    GROUP BY d, make_id, model_id, version_id, vehicle_year, category_id, dep;

    GET DIAGNOSTICS written = ROW_COUNT;
    RETURN written;
END;
$$;


--
-- Name: seed(text, text); Type: FUNCTION; Schema: autopartco_quality; Owner: -
--

CREATE FUNCTION autopartco_quality.seed(s text, k text DEFAULT ''::text) RETURNS numeric
    LANGUAGE sql IMMUTABLE STRICT
    SET search_path TO 'autopartco_quality', 'public', 'extensions', 'pg_temp'
    AS $$ select (('x'||substr(md5(s||':'||k),1,8))::bit(32)::bigint)::numeric/4294967296 $$;


--
-- Name: app_actor_account_id(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.app_actor_account_id() RETURNS uuid
    LANGUAGE plpgsql STABLE
    SET search_path TO 'public', 'extensions', 'pg_temp'
    AS $_$
DECLARE
    raw TEXT := current_setting('autopartco.actor_account_id', true);
BEGIN
    IF raw ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
        RETURN raw::uuid;
    END IF;
    RETURN NULL;
END;
$_$;


--
-- Name: app_actor_type(text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.app_actor_type(p_default text) RETURNS text
    LANGUAGE sql STABLE
    SET search_path TO 'public', 'extensions', 'pg_temp'
    AS $$
    SELECT CASE WHEN current_setting('autopartco.actor_type', true)
                     IN ('CUSTOMER', 'STORE', 'PLATFORM', 'SYSTEM', 'PROVIDER')
                THEN current_setting('autopartco.actor_type', true)
                ELSE p_default END
$$;


--
-- Name: app_capture_managed(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.app_capture_managed() RETURNS boolean
    LANGUAGE sql STABLE
    SET search_path TO 'public', 'extensions', 'pg_temp'
    AS $$ SELECT coalesce(current_setting('autopartco.capture_managed_by_app', true), '') = 'on' $$;


--
-- Name: bogota_date(timestamp without time zone); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.bogota_date(ts timestamp without time zone) RETURNS date
    LANGUAGE sql STABLE PARALLEL SAFE
    SET search_path TO 'public', 'extensions', 'pg_temp'
    AS $$ SELECT (public.legacy_ts(ts) AT TIME ZONE 'America/Bogota')::date $$;


--
-- Name: bogota_date(timestamp with time zone); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.bogota_date(ts timestamp with time zone) RETURNS date
    LANGUAGE sql IMMUTABLE PARALLEL SAFE
    SET search_path TO 'public', 'extensions', 'pg_temp'
    AS $$ SELECT (ts AT TIME ZONE 'America/Bogota')::date $$;


--
-- Name: FUNCTION bogota_date(ts timestamp with time zone); Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON FUNCTION public.bogota_date(ts timestamp with time zone) IS 'Fecha de negocio local America/Bogota (diseño §3).';


--
-- Name: detach_and_drop_partitions_older_than(regclass, integer, boolean); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.detach_and_drop_partitions_older_than(p_parent regclass, p_keep_months integer, p_dry_run boolean DEFAULT true) RETURNS integer
    LANGUAGE plpgsql
    SET search_path TO 'public', 'pg_temp'
    AS $_$
DECLARE
    cutoff  DATE := (date_trunc('month', now() AT TIME ZONE 'America/Bogota') - make_interval(months => p_keep_months))::date;
    part    RECORD;
    dropped INT := 0;
BEGIN
    IF p_keep_months < 1 THEN
        RAISE EXCEPTION 'p_keep_months debe ser >= 1';
    END IF;

    FOR part IN
        SELECT c.oid::regclass AS part_rel, c.relname,
               to_date(substring(c.relname FROM '_p([0-9]{6})$'), 'YYYYMM') AS month_from
        FROM pg_inherits i
        JOIN pg_class c ON c.oid = i.inhrelid
        WHERE i.inhparent = p_parent
          AND c.relname ~ '_p[0-9]{6}$'
    LOOP
        IF (part.month_from + interval '1 month')::date <= cutoff THEN
            IF p_dry_run THEN
                RAISE NOTICE '[dry-run] se eliminaría la partición % (desde %)', part.part_rel, part.month_from;
            ELSE
                IF p_parent = 'ml.predictions'::regclass THEN
                    DELETE FROM ml.prediction_outcomes
                    WHERE predicted_at >= part.month_from::timestamp AT TIME ZONE 'UTC'
                      AND predicted_at <  (part.month_from + interval '1 month')::timestamp AT TIME ZONE 'UTC';
                END IF;
                EXECUTE format('ALTER TABLE %s DETACH PARTITION %s', p_parent, part.part_rel);
                EXECUTE format('DROP TABLE %s', part.part_rel);
            END IF;
            dropped := dropped + 1;
        END IF;
    END LOOP;
    RETURN dropped;
END;
$_$;


--
-- Name: FUNCTION detach_and_drop_partitions_older_than(p_parent regclass, p_keep_months integer, p_dry_run boolean); Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON FUNCTION public.detach_and_drop_partitions_older_than(p_parent regclass, p_keep_months integer, p_dry_run boolean) IS 'DESTRUCTIVA (A9). dry_run por defecto. Elimina particiones mensuales anteriores al corte; nunca la default.';


--
-- Name: ensure_monthly_partitions(regclass, date, integer); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.ensure_monthly_partitions(p_parent regclass, p_from date, p_months integer) RETURNS integer
    LANGUAGE plpgsql
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
    key_type   regtype;
    schema_nm  TEXT;
    table_nm   TEXT;
    month_from DATE;
    month_to   DATE;
    part_nm    TEXT;
    lower_lit  TEXT;
    upper_lit  TEXT;
    created    INT := 0;
BEGIN
    SELECT a.atttypid::regtype, n.nspname, c.relname
    INTO key_type, schema_nm, table_nm
    FROM pg_partitioned_table pt
    JOIN pg_class c ON c.oid = pt.partrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    JOIN pg_attribute a ON a.attrelid = pt.partrelid AND a.attnum = pt.partattrs[0]
    WHERE pt.partrelid = p_parent AND pt.partstrat = 'r' AND pt.partnatts = 1;

    IF key_type IS NULL THEN
        RAISE EXCEPTION '% no es una tabla particionada por rango de una columna', p_parent;
    END IF;
    IF key_type NOT IN ('date'::regtype, 'timestamp with time zone'::regtype) THEN
        RAISE EXCEPTION 'Tipo de clave de partición no soportado: %', key_type;
    END IF;

    FOR i IN 0 .. greatest(p_months, 1) - 1 LOOP
        month_from := (date_trunc('month', p_from) + make_interval(months => i))::date;
        month_to   := (month_from + interval '1 month')::date;
        part_nm    := format('%s_p%s', table_nm, to_char(month_from, 'YYYYMM'));

        IF to_regclass(format('%I.%I', schema_nm, part_nm)) IS NULL THEN
            IF key_type = 'date'::regtype THEN
                lower_lit := to_char(month_from, 'YYYY-MM-DD');
                upper_lit := to_char(month_to, 'YYYY-MM-DD');
            ELSE
                lower_lit := to_char(month_from, 'YYYY-MM-DD') || ' 00:00:00+00';
                upper_lit := to_char(month_to, 'YYYY-MM-DD') || ' 00:00:00+00';
            END IF;
            EXECUTE format('CREATE TABLE %I.%I PARTITION OF %s FOR VALUES FROM (%L) TO (%L)',
                           schema_nm, part_nm, p_parent, lower_lit, upper_lit);
            created := created + 1;
        END IF;
    END LOOP;
    RETURN created;
END;
$$;


--
-- Name: FUNCTION ensure_monthly_partitions(p_parent regclass, p_from date, p_months integer); Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON FUNCTION public.ensure_monthly_partitions(p_parent regclass, p_from date, p_months integer) IS 'Crea <tabla>_pYYYYMM que falten (clave date o timestamptz, límites en UTC). Idempotente. Si la partición default tiene filas del rango, falla: muévalas antes.';


--
-- Name: forbid_update_delete(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.forbid_update_delete() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
    old_row   JSONB;
    new_row   JSONB;
    col       TEXT;
    arg       TEXT;
    only_null BOOLEAN;
    allowed   BOOLEAN;
BEGIN
    IF TG_OP IN ('DELETE', 'TRUNCATE') THEN
        IF coalesce(current_setting('autopartco.allow_purge', true), '') = 'on' THEN
            RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NULL END;
        END IF;
        RAISE EXCEPTION 'append-only table %: % no permitido', TG_TABLE_NAME, TG_OP
            USING ERRCODE = '42501';
    END IF;

    -- UPDATE: cada columna que cambia debe estar en la lista de excepciones.
    -- Se excluyen las columnas generadas: en un trigger BEFORE UPDATE su valor
    -- en NEW todavía no está recalculado y daría falsos positivos.
    old_row := to_jsonb(OLD);
    new_row := to_jsonb(NEW);
    FOR col IN
        SELECT n.key FROM jsonb_each(new_row) n
        WHERE n.value IS DISTINCT FROM old_row -> n.key
          AND NOT EXISTS (
              SELECT 1 FROM pg_attribute a
              WHERE a.attrelid = TG_RELID AND a.attname = n.key AND a.attgenerated <> ''
          )
    LOOP
        allowed := false;
        FOREACH arg IN ARRAY coalesce(TG_ARGV, ARRAY[]::TEXT[]) LOOP
            only_null := arg LIKE '%:null';
            IF split_part(arg, ':', 1) = col
               AND (NOT only_null OR new_row -> col = 'null'::jsonb) THEN
                allowed := true;
                EXIT;
            END IF;
        END LOOP;
        IF NOT allowed THEN
            RAISE EXCEPTION 'append-only table %: no se puede modificar la columna %', TG_TABLE_NAME, col
                USING ERRCODE = '42501';
        END IF;
    END LOOP;
    RETURN NEW;
END;
$$;


--
-- Name: FUNCTION forbid_update_delete(); Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON FUNCTION public.forbid_update_delete() IS 'Tablas de solo inserción. Args: columnas modificables (col) o que solo pueden pasar a NULL (col:null). Purga con autopartco.allow_purge=on.';


--
-- Name: immutable_unaccent(text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.immutable_unaccent(input text) RETURNS text
    LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE
    SET search_path TO ''
    AS $$ select extensions.unaccent('extensions.unaccent'::regdictionary, input) $$;


--
-- Name: FUNCTION immutable_unaccent(input text); Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON FUNCTION public.immutable_unaccent(input text) IS 'Envoltorio IMMUTABLE de unaccent con diccionario fijo; usado por products.search_vector e índices trigram.';


--
-- Name: legacy_bound(timestamp with time zone, timestamp without time zone); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.legacy_bound(p timestamp with time zone, type_sample timestamp without time zone) RETURNS timestamp without time zone
    LANGUAGE sql STABLE PARALLEL SAFE
    SET search_path TO 'public', 'extensions', 'pg_temp'
    AS $$ SELECT p AT TIME ZONE public.legacy_source_tz() $$;


--
-- Name: legacy_bound(timestamp with time zone, timestamp with time zone); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.legacy_bound(p timestamp with time zone, type_sample timestamp with time zone) RETURNS timestamp with time zone
    LANGUAGE sql IMMUTABLE PARALLEL SAFE
    SET search_path TO 'public', 'extensions', 'pg_temp'
    AS $$ SELECT p $$;


--
-- Name: legacy_source_tz(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.legacy_source_tz() RETURNS text
    LANGUAGE sql STABLE PARALLEL SAFE
    SET search_path TO 'public', 'extensions', 'pg_temp'
    AS $$ SELECT coalesce(nullif(current_setting('autopartco.legacy_source_tz', true), ''), 'UTC') $$;


--
-- Name: legacy_ts(timestamp without time zone); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.legacy_ts(ts timestamp without time zone) RETURNS timestamp with time zone
    LANGUAGE sql STABLE PARALLEL SAFE
    SET search_path TO 'public', 'extensions', 'pg_temp'
    AS $$ SELECT ts AT TIME ZONE public.legacy_source_tz() $$;


--
-- Name: FUNCTION legacy_ts(ts timestamp without time zone); Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON FUNCTION public.legacy_ts(ts timestamp without time zone) IS 'TIMESTAMP heredado -> timestamptz interpretado en autopartco.legacy_source_tz (por defecto UTC).';


--
-- Name: legacy_ts(timestamp with time zone); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.legacy_ts(ts timestamp with time zone) RETURNS timestamp with time zone
    LANGUAGE sql IMMUTABLE PARALLEL SAFE
    SET search_path TO 'public', 'extensions', 'pg_temp'
    AS $$ SELECT ts $$;


--
-- Name: purge_payment_provider_events(integer, boolean); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.purge_payment_provider_events(p_months integer DEFAULT 24, p_dry_run boolean DEFAULT true) RETURNS bigint
    LANGUAGE plpgsql
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
    n BIGINT;
BEGIN
    IF p_months IS NULL OR p_months < 1 THEN
        RAISE EXCEPTION 'p_months debe ser >= 1';
    END IF;
    IF p_dry_run THEN
        SELECT count(*) INTO n FROM payment_provider_events
        WHERE received_at < now() - make_interval(months => p_months);
        RETURN n;
    END IF;
    PERFORM set_config('autopartco.allow_purge', 'on', true);
    DELETE FROM payment_provider_events
    WHERE received_at < now() - make_interval(months => p_months);
    GET DIAGNOSTICS n = ROW_COUNT;
    PERFORM set_config('autopartco.allow_purge', 'off', true);
    RETURN n;
END;
$$;


--
-- Name: FUNCTION purge_payment_provider_events(p_months integer, p_dry_run boolean); Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON FUNCTION public.purge_payment_provider_events(p_months integer, p_dry_run boolean) IS 'DESTRUCTIVA (A9). dry_run por defecto. Borra payment_provider_events con received_at anterior a p_months (24) meses.';


--
-- Name: purge_payment_risk_ip(integer, boolean); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.purge_payment_risk_ip(p_days integer DEFAULT 180, p_dry_run boolean DEFAULT true) RETURNS bigint
    LANGUAGE plpgsql
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
    n BIGINT;
BEGIN
    IF p_dry_run THEN
        SELECT count(*) INTO n FROM payment_risk_assessments
        WHERE ip_address IS NOT NULL AND assessed_at < now() - make_interval(days => p_days);
        RETURN n;
    END IF;
    UPDATE payment_risk_assessments SET ip_address = NULL
    WHERE ip_address IS NOT NULL AND assessed_at < now() - make_interval(days => p_days);
    GET DIAGNOSTICS n = ROW_COUNT;
    RETURN n;
END;
$$;


--
-- Name: purge_stale_identity_links(integer, boolean); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.purge_stale_identity_links(p_months integer DEFAULT 25, p_dry_run boolean DEFAULT true) RETURNS bigint
    LANGUAGE plpgsql
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
    n BIGINT;
BEGIN
    IF p_dry_run THEN
        SELECT count(*) INTO n FROM tracking.identity_links
        WHERE last_linked_at < now() - make_interval(months => p_months);
        RETURN n;
    END IF;
    DELETE FROM tracking.identity_links WHERE last_linked_at < now() - make_interval(months => p_months);
    GET DIAGNOSTICS n = ROW_COUNT;
    RETURN n;
END;
$$;


--
-- Name: raise_tenant_mismatch(text, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.raise_tenant_mismatch(p_rule text, p_detail text) RETURNS void
    LANGUAGE plpgsql
    SET search_path TO 'public', 'extensions', 'pg_temp'
    AS $$
BEGIN
    RAISE EXCEPTION 'Incoherencia de almacén (%): %', p_rule, p_detail
        USING ERRCODE = '23514', CONSTRAINT = p_rule;
END;
$$;


--
-- Name: set_updated_at(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.set_updated_at() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public', 'extensions', 'pg_temp'
    AS $$
BEGIN
    NEW.updated_at = now();
    RETURN NEW;
END;
$$;


--
-- Name: tg_branches_collaborators__same_store(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.tg_branches_collaborators__same_store() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public', 'pg_temp'
    AS $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM collaborators c
        JOIN branches b ON b.store_id = c.collab_store_id
        WHERE c.id = NEW.collaborator_id AND b.id = NEW.branch_id
    ) THEN
        RAISE EXCEPTION 'La sucursal % no pertenece al almacén del colaborador %', NEW.branch_id, NEW.collaborator_id
            USING ERRCODE = '23514', CONSTRAINT = 'chk_branches_collaborators__same_store';
    END IF;
    RETURN NEW;
END;
$$;


--
-- Name: tg_cart_items__consistency(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.tg_cart_items__consistency() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public', 'pg_temp'
    AS $$
BEGIN
    IF NEW.customer_vehicle_id IS NOT NULL AND NOT EXISTS (
        SELECT 1
        FROM carts c JOIN customer_vehicles cv ON cv.person_id = c.person_id
        WHERE c.id = NEW.cart_id AND cv.id = NEW.customer_vehicle_id
          AND (cv.deleted_at IS NULL
               OR (TG_OP = 'UPDATE' AND OLD.customer_vehicle_id IS NOT DISTINCT FROM NEW.customer_vehicle_id))
    ) THEN
        PERFORM raise_tenant_mismatch('chk_cart_items__consistency', NEW.customer_vehicle_id::text);
    END IF;
    RETURN NEW;
END;
$$;


--
-- Name: tg_carts__consistency(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.tg_carts__consistency() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public', 'pg_temp'
    AS $$
BEGIN
    IF NEW.converted_order_id IS NOT NULL AND (
        NEW.person_id IS NULL OR NOT EXISTS (
            SELECT 1 FROM orders o WHERE o.id = NEW.converted_order_id AND o.person_id = NEW.person_id)
    ) THEN
        PERFORM raise_tenant_mismatch('chk_carts__consistency', NEW.converted_order_id::text);
    END IF;
    RETURN NEW;
END;
$$;


--
-- Name: tg_inventory__capture_movement(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.tg_inventory__capture_movement() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
    prev  INT := CASE WHEN TG_OP = 'INSERT' THEN 0 ELSE OLD.stock END;
    delta INT := NEW.stock - prev;
BEGIN
    IF public.app_capture_managed() OR delta = 0 THEN
        RETURN NULL;
    END IF;
    IF EXISTS (
        SELECT 1 FROM inventory_movements
        WHERE inventory_id = NEW.id AND previous_stock = prev AND new_stock = NEW.stock
          AND occurred_at = now()
    ) THEN
        RETURN NULL;
    END IF;

    INSERT INTO inventory_movements
        (inventory_id, movement_type, quantity, previous_stock, new_stock, reason_code,
         source, actor_account_id, occurred_at, notes)
    VALUES
        (NEW.id, CASE WHEN delta > 0 THEN 'IN' ELSE 'OUT' END, abs(delta), prev, NEW.stock,
         CASE WHEN TG_OP = 'INSERT' THEN 'INITIAL_LOAD' ELSE 'MANUAL_CORRECTION' END,
         'USER', public.app_actor_account_id(), clock_timestamp(), 'Capturado por trigger puente');
    RETURN NULL;
END;
$$;


--
-- Name: tg_inventory__capture_price(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.tg_inventory__capture_price() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
    open_row inventory_price_history%ROWTYPE;
    ts       TIMESTAMPTZ := clock_timestamp();
BEGIN
    IF public.app_capture_managed() THEN
        RETURN NULL;
    END IF;

    SELECT * INTO open_row FROM inventory_price_history
    WHERE inventory_id = NEW.id AND valid_to IS NULL
    FOR UPDATE;

    IF FOUND THEN
        IF open_row.list_price = NEW.price AND open_row.unit_cost IS NOT DISTINCT FROM NEW.unit_cost THEN
            RETURN NULL;  -- ya registrado (por el backend o sin cambio real)
        END IF;
        UPDATE inventory_price_history SET valid_to = greatest(ts, open_row.valid_from + interval '1 microsecond')
        WHERE id = open_row.id;
        ts := greatest(ts, open_row.valid_from + interval '1 microsecond');
    END IF;

    INSERT INTO inventory_price_history
        (inventory_id, store_id, branch_id, product_id, list_price, unit_cost, valid_from,
         change_source, changed_by_account_id, change_reason)
    SELECT NEW.id, b.store_id, NEW.branch_id, NEW.product_id, NEW.price, NEW.unit_cost, ts,
           CASE WHEN TG_OP = 'INSERT' THEN 'INITIAL_LOAD' ELSE 'MANUAL' END,
           public.app_actor_account_id(), 'Capturado por trigger puente'
    FROM branches b WHERE b.id = NEW.branch_id;
    RETURN NULL;
END;
$$;


--
-- Name: tg_inventory__same_store(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.tg_inventory__same_store() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public', 'pg_temp'
    AS $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM branches b
        JOIN products p ON p.store_id = b.store_id
        WHERE b.id = NEW.branch_id AND p.id = NEW.product_id
    ) THEN
        RAISE EXCEPTION 'El producto % no pertenece al almacén de la sucursal % (o no tiene almacén)',
            NEW.product_id, NEW.branch_id
            USING ERRCODE = '23514', CONSTRAINT = 'chk_inventory__same_store';
    END IF;
    RETURN NEW;
END;
$$;


--
-- Name: tg_inventory__touch_last_movement(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.tg_inventory__touch_last_movement() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public', 'extensions', 'pg_temp'
    AS $$
BEGIN
    NEW.last_movement_at := clock_timestamp();
    RETURN NEW;
END;
$$;


--
-- Name: tg_inventory_movements__order_detail_match(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.tg_inventory_movements__order_detail_match() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public', 'pg_temp'
    AS $$
BEGIN
    IF NEW.order_detail_id IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM order_details WHERE id = NEW.order_detail_id AND inventory_id = NEW.inventory_id
    ) THEN
        RAISE EXCEPTION 'El movimiento referencia la línea % de otro inventario', NEW.order_detail_id
            USING ERRCODE = '23514', CONSTRAINT = 'chk_inventory_movements__order_detail_match';
    END IF;
    RETURN NEW;
END;
$$;


--
-- Name: tg_inventory_movements__reason_direction(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.tg_inventory_movements__reason_direction() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public', 'pg_temp'
    AS $$
BEGIN
    IF NEW.reason_code IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM inventory_movement_reasons r
        WHERE r.code = NEW.reason_code AND r.active AND r.direction IN ('ANY', NEW.movement_type)
    ) THEN
        RAISE EXCEPTION 'El motivo % no admite movimientos %', NEW.reason_code, NEW.movement_type
            USING ERRCODE = '23514', CONSTRAINT = 'chk_inventory_movements__reason_direction';
    END IF;
    RETURN NEW;
END;
$$;


--
-- Name: tg_inventory_price_history__consistency(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.tg_inventory_price_history__consistency() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public', 'pg_temp'
    AS $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM inventory i JOIN branches b ON b.id = i.branch_id
        WHERE i.id = NEW.inventory_id AND i.branch_id = NEW.branch_id
          AND i.product_id = NEW.product_id AND b.store_id = NEW.store_id
    ) THEN
        PERFORM raise_tenant_mismatch('chk_inventory_price_history__consistency', NEW.inventory_id::text);
    END IF;
    RETURN NEW;
END;
$$;


--
-- Name: tg_inventory_reorder_policies__consistency(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.tg_inventory_reorder_policies__consistency() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public', 'pg_temp'
    AS $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM inventory i JOIN branches b ON b.id = i.branch_id
        WHERE i.id = NEW.inventory_id AND b.store_id = NEW.store_id
    ) THEN
        PERFORM raise_tenant_mismatch('chk_inventory_reorder_policies__consistency', NEW.inventory_id::text);
    END IF;
    RETURN NEW;
END;
$$;


--
-- Name: tg_invitations__role_same_store(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.tg_invitations__role_same_store() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public', 'pg_temp'
    AS $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM roles WHERE id = NEW.role_id AND store_id = NEW.store_id) THEN
        RAISE EXCEPTION 'El rol % no pertenece al almacén %', NEW.role_id, NEW.store_id
            USING ERRCODE = '23514', CONSTRAINT = 'chk_seller_collaborator_invitations__role_same_store';
    END IF;
    RETURN NEW;
END;
$$;


--
-- Name: tg_order_details__consistency(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.tg_order_details__consistency() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public', 'pg_temp'
    AS $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM sales s
        JOIN inventory i ON i.branch_id = s.branch_id
        WHERE s.id = NEW.sale_id AND s.order_id = NEW.order_id AND i.id = NEW.inventory_id
    ) THEN
        RAISE EXCEPTION 'Línea incoherente: la venta % no es del pedido % o el inventario % no es de su sucursal',
            NEW.sale_id, NEW.order_id, NEW.inventory_id
            USING ERRCODE = '23514', CONSTRAINT = 'chk_order_details__consistency';
    END IF;
    RETURN NEW;
END;
$$;


--
-- Name: tg_order_details__vehicle_consistency(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.tg_order_details__vehicle_consistency() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public', 'pg_temp'
    AS $$
BEGIN
    IF NEW.customer_vehicle_id IS NOT NULL AND NOT EXISTS (
        SELECT 1
        FROM orders o JOIN customer_vehicles cv ON cv.person_id = o.person_id
        WHERE o.id = NEW.order_id AND cv.id = NEW.customer_vehicle_id
          AND (cv.deleted_at IS NULL
               OR (TG_OP = 'UPDATE' AND OLD.customer_vehicle_id IS NOT DISTINCT FROM NEW.customer_vehicle_id))
    ) THEN
        PERFORM raise_tenant_mismatch('chk_order_details__vehicle_consistency', NEW.customer_vehicle_id::text);
    END IF;
    RETURN NEW;
END;
$$;


--
-- Name: tg_order_person_store__consistency(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.tg_order_person_store__consistency() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public', 'pg_temp'
    AS $$
BEGIN
    IF NEW.order_id IS NULL THEN
        RETURN NEW;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM orders WHERE id = NEW.order_id AND person_id = NEW.person_id) THEN
        RAISE EXCEPTION 'El pedido % no pertenece a la persona %', NEW.order_id, NEW.person_id
            USING ERRCODE = '23514', CONSTRAINT = format('chk_%s__order_person', TG_TABLE_NAME);
    END IF;
    IF NEW.store_id IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM sales s JOIN branches b ON b.id = s.branch_id
        WHERE s.order_id = NEW.order_id AND b.store_id = NEW.store_id
    ) THEN
        RAISE EXCEPTION 'El pedido % no tiene ventas del almacén %', NEW.order_id, NEW.store_id
            USING ERRCODE = '23514', CONSTRAINT = format('chk_%s__order_store', TG_TABLE_NAME);
    END IF;
    RETURN NEW;
END;
$$;


--
-- Name: tg_orders__capture_status(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.tg_orders__capture_status() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
    new_code TEXT := (SELECT code FROM states WHERE id = NEW.state_id);
    old_code TEXT := CASE WHEN TG_OP = 'UPDATE' THEN (SELECT code FROM states WHERE id = OLD.state_id) END;
BEGIN
    IF public.app_capture_managed() OR new_code IS NULL OR new_code IS NOT DISTINCT FROM old_code THEN
        RETURN NULL;
    END IF;
    IF EXISTS (SELECT 1 FROM order_status_history
               WHERE order_id = NEW.id AND to_status = new_code AND changed_at = now()) THEN
        RETURN NULL;
    END IF;
    INSERT INTO order_status_history (order_id, from_status, to_status, actor_type, actor_account_id)
    VALUES (NEW.id, old_code, new_code, public.app_actor_type('SYSTEM'), public.app_actor_account_id());
    RETURN NULL;
END;
$$;


--
-- Name: tg_orders__stamp_cancelled(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.tg_orders__stamp_cancelled() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public', 'pg_temp'
    AS $$
BEGIN
    IF NEW.cancelled_at IS NULL AND (SELECT code FROM states WHERE id = NEW.state_id) = 'CANCELLED' THEN
        NEW.cancelled_at := now();
    END IF;
    RETURN NEW;
END;
$$;


--
-- Name: tg_payment_risk_assessments__consistency(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.tg_payment_risk_assessments__consistency() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public', 'pg_temp'
    AS $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM payments p WHERE p.id = NEW.payment_id AND p.order_id = NEW.order_id) THEN
        PERFORM raise_tenant_mismatch('chk_payment_risk_assessments__consistency', NEW.payment_id::text);
    END IF;
    RETURN NEW;
END;
$$;


--
-- Name: tg_payments__single_approved(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.tg_payments__single_approved() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
    approved_id UUID;
BEGIN
    SELECT id INTO approved_id FROM payment_statuses WHERE code = 'APPROVED';
    IF approved_id IS NULL OR NEW.payment_status_id IS DISTINCT FROM approved_id THEN
        RETURN NEW;
    END IF;

    PERFORM 1 FROM orders WHERE id = NEW.order_id FOR UPDATE;

    IF EXISTS (
        SELECT 1 FROM payments
        WHERE order_id = NEW.order_id AND payment_status_id = approved_id AND id <> NEW.id
    ) THEN
        RAISE EXCEPTION 'El pedido % ya tiene un pago aprobado', NEW.order_id
            USING ERRCODE = '23505', CONSTRAINT = 'uq_payments__order_approved';
    END IF;
    RETURN NEW;
END;
$$;


--
-- Name: tg_promotions__product_same_store(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.tg_promotions__product_same_store() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public', 'pg_temp'
    AS $$
begin
    if new.scope = 'STORE' and new.target_type = 'PRODUCT' and not exists (
        select 1 from products where id = new.target_id and store_id = new.store_id
    ) then
        raise exception 'El producto % no pertenece al almacén % de la promoción', new.target_id, new.store_id
            using errcode = '23514', constraint = 'chk_promotions__product_same_store';
    end if;
    if new.target_type = 'SERVICE' and not exists (
        select 1 from store_services where id = new.target_id and store_id = new.store_id
    ) then
        raise exception 'El servicio % no pertenece al almacén % de la promoción', new.target_id, new.store_id
            using errcode = '23514', constraint = 'chk_promotions__service_same_store';
    end if;
    return new;
end;
$$;


--
-- Name: tg_purchase_order_items__consistency(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.tg_purchase_order_items__consistency() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public', 'pg_temp'
    AS $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM purchase_orders po JOIN products p ON p.store_id = po.store_id
        WHERE po.id = NEW.purchase_order_id AND p.id = NEW.product_id
    ) OR (NEW.inventory_id IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM purchase_orders po JOIN inventory i ON i.branch_id = po.branch_id
        WHERE po.id = NEW.purchase_order_id AND i.id = NEW.inventory_id AND i.product_id = NEW.product_id
    )) THEN
        PERFORM raise_tenant_mismatch('chk_purchase_order_items__consistency', NEW.product_id::text);
    END IF;
    RETURN NEW;
END;
$$;


--
-- Name: tg_purchase_orders__consistency(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.tg_purchase_orders__consistency() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public', 'pg_temp'
    AS $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM branches WHERE id = NEW.branch_id AND store_id = NEW.store_id)
       OR NOT EXISTS (SELECT 1 FROM suppliers WHERE id = NEW.supplier_id AND store_id = NEW.store_id) THEN
        PERFORM raise_tenant_mismatch('chk_purchase_orders__consistency', NEW.id::text);
    END IF;
    RETURN NEW;
END;
$$;


--
-- Name: tg_purchase_receipt_items__consistency(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.tg_purchase_receipt_items__consistency() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public', 'pg_temp'
    AS $$
BEGIN
    -- La línea de la orden pertenece a la orden de compra del recibo.
    IF NOT EXISTS (
        SELECT 1
        FROM purchase_receipts pr JOIN purchase_order_items poi ON poi.purchase_order_id = pr.purchase_order_id
        WHERE pr.id = NEW.purchase_receipt_id AND poi.id = NEW.purchase_order_item_id
    ) THEN
        PERFORM raise_tenant_mismatch('chk_purchase_receipt_items__consistency', NEW.purchase_order_item_id::text);
    END IF;
    -- El movimiento es de un inventario de la sucursal del recibo, del producto de la línea
    -- y, si la línea de la orden fija inventario, exactamente de ese.
    IF NEW.inventory_movement_id IS NOT NULL AND NOT EXISTS (
        SELECT 1
        FROM inventory_movements im
        JOIN inventory i                ON i.id = im.inventory_id
        JOIN purchase_receipts pr       ON pr.id = NEW.purchase_receipt_id
        JOIN purchase_order_items poi   ON poi.id = NEW.purchase_order_item_id
        WHERE im.id = NEW.inventory_movement_id
          AND i.branch_id = pr.branch_id AND i.product_id = poi.product_id
          AND (poi.inventory_id IS NULL OR poi.inventory_id = im.inventory_id)
    ) THEN
        PERFORM raise_tenant_mismatch('chk_purchase_receipt_items__consistency', NEW.inventory_movement_id::text);
    END IF;
    RETURN NEW;
END;
$$;


--
-- Name: tg_purchase_receipts__consistency(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.tg_purchase_receipts__consistency() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public', 'pg_temp'
    AS $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM purchase_orders WHERE id = NEW.purchase_order_id AND branch_id = NEW.branch_id) THEN
        PERFORM raise_tenant_mismatch('chk_purchase_receipts__consistency', NEW.purchase_order_id::text);
    END IF;
    RETURN NEW;
END;
$$;


--
-- Name: tg_receipts__payment_order_match(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.tg_receipts__payment_order_match() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public', 'pg_temp'
    AS $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM payments WHERE id = NEW.payment_id AND order_id = NEW.order_id) THEN
        RAISE EXCEPTION 'El pago % no pertenece al pedido %', NEW.payment_id, NEW.order_id
            USING ERRCODE = '23514', CONSTRAINT = 'chk_receipts__payment_order_match';
    END IF;
    RETURN NEW;
END;
$$;


--
-- Name: tg_return_request_items__consistency(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.tg_return_request_items__consistency() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public', 'pg_temp'
    AS $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM return_requests rr JOIN order_details od ON od.sale_id = rr.sale_id
        WHERE rr.id = NEW.return_request_id AND od.id = NEW.order_detail_id AND NEW.units <= od.units
    ) THEN
        PERFORM raise_tenant_mismatch('chk_return_request_items__consistency', NEW.order_detail_id::text);
    END IF;
    -- Movimiento de reingreso: del inventario de la línea del pedido devuelta.
    IF NEW.inventory_movement_id IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM inventory_movements im JOIN order_details od ON od.id = NEW.order_detail_id
        WHERE im.id = NEW.inventory_movement_id AND im.inventory_id = od.inventory_id
    ) THEN
        PERFORM raise_tenant_mismatch('chk_return_request_items__consistency', NEW.inventory_movement_id::text);
    END IF;
    RETURN NEW;
END;
$$;


--
-- Name: tg_return_requests__consistency(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.tg_return_requests__consistency() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public', 'pg_temp'
    AS $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM sales s
        JOIN branches b ON b.id = s.branch_id
        JOIN orders o   ON o.id = s.order_id
        WHERE s.id = NEW.sale_id AND s.order_id = NEW.order_id
          AND b.store_id = NEW.store_id AND o.person_id = NEW.person_id
    ) THEN
        PERFORM raise_tenant_mismatch('chk_return_requests__consistency', NEW.sale_id::text);
    END IF;
    -- Vehículo: de la persona; si es eliminado, solo se rechaza al asociarlo (INSERT o cambio).
    IF NEW.customer_vehicle_id IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM customer_vehicles cv
        WHERE cv.id = NEW.customer_vehicle_id AND cv.person_id = NEW.person_id
          AND (cv.deleted_at IS NULL
               OR (TG_OP = 'UPDATE' AND OLD.customer_vehicle_id IS NOT DISTINCT FROM NEW.customer_vehicle_id))
    ) THEN
        PERFORM raise_tenant_mismatch('chk_return_requests__consistency', NEW.customer_vehicle_id::text);
    END IF;
    -- Reclamo: de la persona; del mismo almacén de la devolución (o sin almacén) y, si tiene
    -- pedido, del mismo pedido. Reclamo sin order_id: basta coincidir la persona (decisión C).
    IF NEW.claim_id IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM claims c
        WHERE c.id = NEW.claim_id AND c.person_id = NEW.person_id
          AND (c.store_id IS NULL OR c.store_id = NEW.store_id)
          AND (c.order_id IS NULL OR c.order_id = NEW.order_id)
    ) THEN
        PERFORM raise_tenant_mismatch('chk_return_requests__consistency', NEW.claim_id::text);
    END IF;
    RETURN NEW;
END;
$$;


--
-- Name: tg_roles_collaborators__same_store(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.tg_roles_collaborators__same_store() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public', 'pg_temp'
    AS $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM collaborators c
        JOIN roles r ON r.store_id = c.collab_store_id
        WHERE c.id = NEW.collaborator_id AND r.id = NEW.role_id
    ) THEN
        RAISE EXCEPTION 'El rol % no pertenece al almacén del colaborador %', NEW.role_id, NEW.collaborator_id
            USING ERRCODE = '23514', CONSTRAINT = 'chk_roles_collaborators__same_store';
    END IF;
    RETURN NEW;
END;
$$;


--
-- Name: tg_sale_status_history__consistency(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.tg_sale_status_history__consistency() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public', 'pg_temp'
    AS $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM sales s JOIN branches b ON b.id = s.branch_id
        WHERE s.id = NEW.sale_id AND b.store_id = NEW.store_id
    ) THEN
        PERFORM raise_tenant_mismatch('chk_sale_status_history__consistency', NEW.sale_id::text);
    END IF;
    RETURN NEW;
END;
$$;


--
-- Name: tg_sales__capture_status(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.tg_sales__capture_status() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
    new_code TEXT := (SELECT code FROM states WHERE id = NEW.state_id);
    old_code TEXT := CASE WHEN TG_OP = 'UPDATE' THEN (SELECT code FROM states WHERE id = OLD.state_id) END;
BEGIN
    IF public.app_capture_managed() OR new_code IS NULL OR new_code IS NOT DISTINCT FROM old_code THEN
        RETURN NULL;
    END IF;
    IF EXISTS (SELECT 1 FROM sale_status_history
               WHERE sale_id = NEW.id AND to_status = new_code AND changed_at = now()) THEN
        RETURN NULL;
    END IF;
    INSERT INTO sale_status_history (sale_id, store_id, from_status, to_status, actor_type, actor_account_id)
    SELECT NEW.id, b.store_id, old_code, new_code,
           public.app_actor_type(TG_ARGV[0]), public.app_actor_account_id()
    FROM branches b WHERE b.id = NEW.branch_id;
    RETURN NULL;
END;
$$;


--
-- Name: tg_sales__stamp_status_times(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.tg_sales__stamp_status_times() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
    new_code TEXT := (SELECT code FROM states WHERE id = NEW.state_id);
    old_code TEXT := (SELECT code FROM states WHERE id = OLD.state_id);
BEGIN
    IF new_code = 'CONFIRMED' AND NEW.confirmed_at IS NULL THEN
        NEW.confirmed_at := now();
    ELSIF new_code = 'CANCELLED' AND NEW.cancelled_at IS NULL THEN
        NEW.cancelled_at := now();
    END IF;
    IF old_code = 'PREPARING' AND new_code IN ('SHIPPED', 'DELIVERED') AND NEW.ready_at IS NULL THEN
        NEW.ready_at := now();
    END IF;
    RETURN NEW;
END;
$$;


--
-- Name: tg_shipment_events__fill_transition(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.tg_shipment_events__fill_transition() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public', 'pg_temp'
    AS $$
BEGIN
    IF NEW.from_status_id IS NULL THEN
        SELECT e.shipment_status_id INTO NEW.from_status_id
        FROM shipment_events e
        WHERE e.shipment_id = NEW.shipment_id
        ORDER BY e.event_at DESC, e.created_at DESC
        LIMIT 1;
    END IF;
    IF NEW.source IS NULL THEN
        NEW.source := 'STORE';
    END IF;
    IF NEW.actor_account_id IS NULL THEN
        NEW.actor_account_id := public.app_actor_account_id();
    END IF;
    RETURN NEW;
END;
$$;


--
-- Name: tg_state__domain_check(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.tg_state__domain_check() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
    state_value UUID := (to_jsonb(NEW) ->> TG_ARGV[0])::uuid;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM state_domains WHERE state_id = state_value AND domain = TG_ARGV[1]) THEN
        RAISE EXCEPTION 'El estado % no es válido para %', (SELECT code FROM states WHERE id = state_value), TG_ARGV[1]
            USING ERRCODE = '23514', CONSTRAINT = format('chk_%s__state_domain', TG_TABLE_NAME);
    END IF;
    RETURN NEW;
END;
$$;


--
-- Name: tg_stock_reservations__consistency(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.tg_stock_reservations__consistency() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public', 'pg_temp'
    AS $$
BEGIN
    IF NEW.order_detail_id IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM order_details WHERE id = NEW.order_detail_id AND inventory_id = NEW.inventory_id
    ) THEN
        PERFORM raise_tenant_mismatch('chk_stock_reservations__consistency', NEW.order_detail_id::text);
    END IF;
    RETURN NEW;
END;
$$;


--
-- Name: tg_stock_transfer_items__consistency(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.tg_stock_transfer_items__consistency() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public', 'pg_temp'
    AS $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM stock_transfers t
        JOIN products  p  ON p.id  = NEW.product_id        AND p.store_id    = t.store_id
        JOIN inventory fi ON fi.id = NEW.from_inventory_id AND fi.branch_id  = t.from_branch_id
                                                           AND fi.product_id = NEW.product_id
        JOIN inventory ti ON ti.id = NEW.to_inventory_id   AND ti.branch_id  = t.to_branch_id
                                                           AND ti.product_id = NEW.product_id
        WHERE t.id = NEW.transfer_id
    ) THEN
        RAISE EXCEPTION 'Renglón inconsistente con la transferencia %: el producto % o los listados %/% no corresponden a su almacén y sucursales',
            NEW.transfer_id, NEW.product_id, NEW.from_inventory_id, NEW.to_inventory_id
            USING ERRCODE = '23514', CONSTRAINT = 'chk_stock_transfer_items__consistency';
    END IF;
    RETURN NEW;
END;
$$;


--
-- Name: tg_stock_transfers__same_store(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.tg_stock_transfers__same_store() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public', 'pg_temp'
    AS $$
BEGIN
    IF (SELECT count(*) FROM branches b
        WHERE b.id IN (NEW.from_branch_id, NEW.to_branch_id)
          AND b.store_id = NEW.store_id) <> 2 THEN
        RAISE EXCEPTION 'Las sucursales % y % deben pertenecer al almacén %',
            NEW.from_branch_id, NEW.to_branch_id, NEW.store_id
            USING ERRCODE = '23514', CONSTRAINT = 'chk_stock_transfers__same_store';
    END IF;
    RETURN NEW;
END;
$$;


--
-- Name: tg_supplier_products__consistency(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.tg_supplier_products__consistency() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public', 'pg_temp'
    AS $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM suppliers su JOIN products p ON p.store_id = su.store_id
        WHERE su.id = NEW.supplier_id AND p.id = NEW.product_id
    ) THEN
        PERFORM raise_tenant_mismatch('chk_supplier_products__consistency', NEW.product_id::text);
    END IF;
    RETURN NEW;
END;
$$;


--
-- Name: tg_tenant_key__immutable(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.tg_tenant_key__immutable() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
    old_value TEXT := to_jsonb(OLD) ->> TG_ARGV[0];
BEGIN
    IF old_value IS NULL AND TG_NARGS > 1 AND TG_ARGV[1] = 'allow_from_null' THEN
        RETURN NEW;
    END IF;
    RAISE EXCEPTION '%.% es una clave de almacén inmutable', TG_TABLE_NAME, TG_ARGV[0]
        USING ERRCODE = '23514', CONSTRAINT = format('chk_%s__%s_immutable', TG_TABLE_NAME, TG_ARGV[0]);
END;
$$;


--
-- Name: spanish_unaccent; Type: TEXT SEARCH CONFIGURATION; Schema: public; Owner: -
--

CREATE TEXT SEARCH CONFIGURATION public.spanish_unaccent (
    PARSER = pg_catalog."default" );

ALTER TEXT SEARCH CONFIGURATION public.spanish_unaccent
    ADD MAPPING FOR asciiword WITH spanish_stem;

ALTER TEXT SEARCH CONFIGURATION public.spanish_unaccent
    ADD MAPPING FOR word WITH extensions.unaccent, spanish_stem;

ALTER TEXT SEARCH CONFIGURATION public.spanish_unaccent
    ADD MAPPING FOR numword WITH simple;

ALTER TEXT SEARCH CONFIGURATION public.spanish_unaccent
    ADD MAPPING FOR email WITH simple;

ALTER TEXT SEARCH CONFIGURATION public.spanish_unaccent
    ADD MAPPING FOR url WITH simple;

ALTER TEXT SEARCH CONFIGURATION public.spanish_unaccent
    ADD MAPPING FOR host WITH simple;

ALTER TEXT SEARCH CONFIGURATION public.spanish_unaccent
    ADD MAPPING FOR sfloat WITH simple;

ALTER TEXT SEARCH CONFIGURATION public.spanish_unaccent
    ADD MAPPING FOR version WITH simple;

ALTER TEXT SEARCH CONFIGURATION public.spanish_unaccent
    ADD MAPPING FOR hword_numpart WITH simple;

ALTER TEXT SEARCH CONFIGURATION public.spanish_unaccent
    ADD MAPPING FOR hword_part WITH extensions.unaccent, spanish_stem;

ALTER TEXT SEARCH CONFIGURATION public.spanish_unaccent
    ADD MAPPING FOR hword_asciipart WITH spanish_stem;

ALTER TEXT SEARCH CONFIGURATION public.spanish_unaccent
    ADD MAPPING FOR numhword WITH simple;

ALTER TEXT SEARCH CONFIGURATION public.spanish_unaccent
    ADD MAPPING FOR asciihword WITH spanish_stem;

ALTER TEXT SEARCH CONFIGURATION public.spanish_unaccent
    ADD MAPPING FOR hword WITH extensions.unaccent, spanish_stem;

ALTER TEXT SEARCH CONFIGURATION public.spanish_unaccent
    ADD MAPPING FOR url_path WITH simple;

ALTER TEXT SEARCH CONFIGURATION public.spanish_unaccent
    ADD MAPPING FOR file WITH simple;

ALTER TEXT SEARCH CONFIGURATION public.spanish_unaccent
    ADD MAPPING FOR "float" WITH simple;

ALTER TEXT SEARCH CONFIGURATION public.spanish_unaccent
    ADD MAPPING FOR "int" WITH simple;

ALTER TEXT SEARCH CONFIGURATION public.spanish_unaccent
    ADD MAPPING FOR uint WITH simple;


SET default_tablespace = '';

SET default_table_access_method = heap;

--
-- Name: dim_date; Type: TABLE; Schema: analytics; Owner: -
--

CREATE TABLE analytics.dim_date (
    date date NOT NULL,
    date_key integer NOT NULL,
    year smallint NOT NULL,
    quarter smallint NOT NULL,
    month smallint NOT NULL,
    month_name_es character varying(12) NOT NULL,
    iso_year smallint NOT NULL,
    iso_week smallint NOT NULL,
    day_of_month smallint NOT NULL,
    day_of_week smallint NOT NULL,
    day_name_es character varying(12) NOT NULL,
    day_of_year smallint NOT NULL,
    week_of_month smallint NOT NULL,
    is_weekend boolean NOT NULL,
    is_holiday_co boolean DEFAULT false NOT NULL,
    holiday_name character varying(120),
    is_business_day_co boolean NOT NULL,
    business_day_of_month smallint,
    is_long_weekend boolean DEFAULT false NOT NULL,
    days_to_next_holiday smallint,
    days_from_prev_holiday smallint,
    is_payday_quincena boolean NOT NULL,
    days_from_last_payday smallint NOT NULL,
    is_prima_period boolean NOT NULL,
    commercial_event character varying(120),
    CONSTRAINT chk_dim_date__day_of_week CHECK (((day_of_week >= 1) AND (day_of_week <= 7)))
);


--
-- Name: geo_departments; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.geo_departments (
    code character(2) NOT NULL,
    name character varying(100) NOT NULL,
    natural_region character varying(20) NOT NULL,
    country_code character(2) DEFAULT 'CO'::bpchar NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT chk_geo_departments__code CHECK ((code ~ '^[0-9]{2}$'::text)),
    CONSTRAINT chk_geo_departments__country_code CHECK ((country_code ~ '^[A-Z]{2}$'::text)),
    CONSTRAINT chk_geo_departments__natural_region CHECK (((natural_region)::text = ANY (ARRAY[('ANDINA'::character varying)::text, ('CARIBE'::character varying)::text, ('PACIFICA'::character varying)::text, ('ORINOQUIA'::character varying)::text, ('AMAZONIA'::character varying)::text, ('INSULAR'::character varying)::text])))
);


--
-- Name: geo_municipalities; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.geo_municipalities (
    code character(5) NOT NULL,
    department_code character(2) NOT NULL,
    name character varying(150) NOT NULL,
    is_department_capital boolean DEFAULT false NOT NULL,
    metro_area_code character varying(10),
    latitude numeric(10,7),
    longitude numeric(10,7),
    population integer,
    population_year smallint,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT chk_geo_municipalities__code CHECK (((code ~ '^[0-9]{5}$'::text) AND ("left"((code)::text, 2) = (department_code)::text))),
    CONSTRAINT chk_geo_municipalities__latitude CHECK (((latitude >= ('-90'::integer)::numeric) AND (latitude <= (90)::numeric))),
    CONSTRAINT chk_geo_municipalities__longitude CHECK (((longitude >= ('-180'::integer)::numeric) AND (longitude <= (180)::numeric))),
    CONSTRAINT chk_geo_municipalities__population CHECK ((population >= 0)),
    CONSTRAINT chk_geo_municipalities__population_year CHECK (((population_year >= 1900) AND (population_year <= 2100)))
);


--
-- Name: dim_geography; Type: VIEW; Schema: analytics; Owner: -
--

CREATE VIEW analytics.dim_geography AS
 SELECT m.code AS municipality_code,
    m.name AS municipality_name,
    d.code AS department_code,
    d.name AS department_name,
    d.natural_region,
    d.country_code,
    m.is_department_capital,
    m.metro_area_code,
    m.latitude,
    m.longitude,
    m.population
   FROM (public.geo_municipalities m
     JOIN public.geo_departments d ON ((d.code = m.department_code)));


--
-- Name: fact_order_fulfillment; Type: TABLE; Schema: analytics; Owner: -
--

CREATE TABLE analytics.fact_order_fulfillment (
    sale_id uuid NOT NULL,
    order_id uuid NOT NULL,
    store_id uuid NOT NULL,
    branch_id uuid NOT NULL,
    order_date date NOT NULL,
    order_created_at timestamp with time zone NOT NULL,
    confirmed_at timestamp with time zone,
    ready_at timestamp with time zone,
    shipped_at timestamp with time zone,
    delivered_at timestamp with time zone,
    cancelled_at timestamp with time zone,
    final_status character varying(50) NOT NULL,
    cancellation_reason_code character varying(40),
    fulfillment_type character varying(20),
    carrier character varying(100),
    origin_municipality_code character(5),
    destination_municipality_code character(5),
    distance_km numeric(8,2),
    hours_to_confirm numeric(10,2),
    hours_to_ready numeric(10,2),
    hours_to_ship numeric(10,2),
    hours_in_transit numeric(10,2),
    hours_total numeric(10,2),
    business_days_total smallint,
    promised_delivery_by timestamp with time zone,
    estimated_delivery_at timestamp with time zone,
    delivered_on_time boolean,
    delivery_delay_hours numeric(10,2),
    units integer NOT NULL,
    net_total numeric(12,2) NOT NULL,
    refreshed_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: fact_returns_daily; Type: TABLE; Schema: analytics; Owner: -
--

CREATE TABLE analytics.fact_returns_daily (
    id bigint NOT NULL,
    return_date date NOT NULL,
    store_id uuid NOT NULL,
    product_id uuid,
    reason_code character varying(40) NOT NULL,
    fault_party character varying(15) NOT NULL,
    compatibility_status_shown character varying(20),
    request_type character varying(10) NOT NULL,
    units integer NOT NULL,
    refund_amount numeric(16,2) NOT NULL,
    refreshed_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: fact_returns_daily_id_seq; Type: SEQUENCE; Schema: analytics; Owner: -
--

ALTER TABLE analytics.fact_returns_daily ALTER COLUMN id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME analytics.fact_returns_daily_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: fact_sales_daily; Type: TABLE; Schema: analytics; Owner: -
--

CREATE TABLE analytics.fact_sales_daily (
    sale_date date NOT NULL,
    store_id uuid NOT NULL,
    branch_id uuid NOT NULL,
    product_id uuid NOT NULL,
    category_id uuid,
    orders_count integer NOT NULL,
    units_ordered integer NOT NULL,
    units_cancelled integer NOT NULL,
    units_delivered integer NOT NULL,
    units_returned integer DEFAULT 0 NOT NULL,
    gross_revenue numeric(16,2) NOT NULL,
    discount_amount numeric(16,2) NOT NULL,
    net_revenue numeric(16,2) NOT NULL,
    cogs numeric(16,4),
    avg_unit_price numeric(12,2),
    min_unit_price numeric(12,2),
    max_unit_price numeric(12,2),
    list_price_eod numeric(12,2),
    promo_active boolean,
    available_eod integer,
    stockout_minutes integer,
    refreshed_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: fact_search_funnel_daily; Type: TABLE; Schema: analytics; Owner: -
--

CREATE TABLE analytics.fact_search_funnel_daily (
    funnel_date date NOT NULL,
    surface character varying(20) NOT NULL,
    search_type character varying(20) NOT NULL,
    device_type character varying(10) NOT NULL,
    searches integer NOT NULL,
    zero_results integer NOT NULL,
    clicks integer NOT NULL,
    add_to_carts integer NOT NULL,
    checkouts integer NOT NULL,
    orders integer NOT NULL,
    refreshed_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: fact_unmet_demand_daily; Type: TABLE; Schema: analytics; Owner: -
--

CREATE TABLE analytics.fact_unmet_demand_daily (
    id bigint NOT NULL,
    demand_date date NOT NULL,
    signal_type character varying(25) NOT NULL,
    search_type character varying(20),
    query_hash character(64),
    query_text_sample character varying(200),
    make_id uuid,
    model_id uuid,
    version_id uuid,
    vehicle_year smallint,
    category_id uuid,
    product_id uuid,
    geo_department_code character(2),
    events_count integer NOT NULL,
    distinct_sessions integer NOT NULL,
    refreshed_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT chk_fact_unmet_demand_daily__sample_k_anonymity CHECK (((query_text_sample IS NULL) OR (distinct_sessions >= 3))),
    CONSTRAINT chk_fact_unmet_demand_daily__signal_type CHECK (((signal_type)::text = ANY (ARRAY[('ZERO_RESULTS'::character varying)::text, ('OUT_OF_STOCK_VIEW'::character varying)::text, ('NO_COMPATIBLE_RESULTS'::character varying)::text])))
);


--
-- Name: fact_unmet_demand_daily_id_seq; Type: SEQUENCE; Schema: analytics; Owner: -
--

ALTER TABLE analytics.fact_unmet_demand_daily ALTER COLUMN id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME analytics.fact_unmet_demand_daily_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: fact_vehicle_demand_daily; Type: TABLE; Schema: analytics; Owner: -
--

CREATE TABLE analytics.fact_vehicle_demand_daily (
    id bigint NOT NULL,
    demand_date date NOT NULL,
    make_id uuid,
    model_id uuid,
    version_id uuid,
    vehicle_year smallint,
    category_id uuid,
    department_code character(2),
    searches integer DEFAULT 0 NOT NULL,
    zero_result_searches integer DEFAULT 0 NOT NULL,
    product_views integer DEFAULT 0 NOT NULL,
    add_to_carts integer DEFAULT 0 NOT NULL,
    units_sold_explicit integer DEFAULT 0 NOT NULL,
    units_sold_allocated numeric(14,4) DEFAULT 0 NOT NULL,
    refreshed_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: fact_vehicle_demand_daily_id_seq; Type: SEQUENCE; Schema: analytics; Owner: -
--

ALTER TABLE analytics.fact_vehicle_demand_daily ALTER COLUMN id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME analytics.fact_vehicle_demand_daily_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: holidays; Type: TABLE; Schema: analytics; Owner: -
--

CREATE TABLE analytics.holidays (
    id bigint NOT NULL,
    country_code character(2) DEFAULT 'CO'::bpchar NOT NULL,
    region_code character varying(10),
    holiday_date date NOT NULL,
    name character varying(120) NOT NULL,
    holiday_type character varying(15) NOT NULL,
    is_moved boolean DEFAULT false NOT NULL,
    is_non_working boolean NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT chk_holidays__holiday_type CHECK (((holiday_type)::text = ANY (ARRAY[('NATIONAL'::character varying)::text, ('REGIONAL'::character varying)::text, ('COMMERCIAL'::character varying)::text]))),
    CONSTRAINT chk_holidays__region CHECK ((((holiday_type)::text = 'REGIONAL'::text) = (region_code IS NOT NULL)))
);


--
-- Name: holidays_id_seq; Type: SEQUENCE; Schema: analytics; Owner: -
--

ALTER TABLE analytics.holidays ALTER COLUMN id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME analytics.holidays_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: subject_pseudonyms; Type: TABLE; Schema: privacy; Owner: -
--

CREATE TABLE privacy.subject_pseudonyms (
    person_id uuid NOT NULL,
    subject_key uuid DEFAULT gen_random_uuid() NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: TABLE subject_pseudonyms; Type: COMMENT; Schema: privacy; Owner: -
--

COMMENT ON TABLE privacy.subject_pseudonyms IS 'Seudónimo aleatorio por persona. Borrar la fila desvincula tracking/analytics/ml (supresión, Ley 1581).';


--
-- Name: orders; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.orders (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    order_number bigint NOT NULL,
    person_id uuid NOT NULL,
    state_id uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    deleted_at timestamp with time zone,
    version bigint DEFAULT 0 NOT NULL,
    channel character varying(20) DEFAULT 'WEB'::character varying NOT NULL,
    session_id uuid,
    data_origin character varying(10) DEFAULT 'REAL'::character varying NOT NULL,
    currency character(3) DEFAULT 'COP'::bpchar NOT NULL,
    subtotal numeric(12,2),
    discount_total numeric(12,2),
    shipping_total numeric(12,2),
    total numeric(12,2),
    placed_at timestamp with time zone,
    cancelled_at timestamp with time zone,
    cancellation_reason_code character varying(40),
    CONSTRAINT chk_orders__amounts CHECK (((subtotal >= (0)::numeric) AND (discount_total >= (0)::numeric) AND (shipping_total >= (0)::numeric) AND (total >= (0)::numeric))),
    CONSTRAINT chk_orders__channel CHECK (((channel)::text = ANY (ARRAY[('WEB'::character varying)::text, ('MOBILE_WEB'::character varying)::text, ('APP'::character varying)::text, ('STORE_ASSISTED'::character varying)::text, ('API'::character varying)::text]))),
    CONSTRAINT chk_orders__currency CHECK ((currency ~ '^[A-Z]{3}$'::text)),
    CONSTRAINT chk_orders__data_origin CHECK (((data_origin)::text = ANY (ARRAY[('REAL'::character varying)::text, ('DEMO'::character varying)::text, ('SYNTHETIC'::character varying)::text])))
);


--
-- Name: sales; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.sales (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    order_id uuid NOT NULL,
    branch_id uuid NOT NULL,
    state_id uuid NOT NULL,
    subtotal numeric(12,2) DEFAULT 0 NOT NULL,
    shipping_cost numeric(12,2) DEFAULT 0 NOT NULL,
    total numeric(12,2) DEFAULT 0 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    deleted_at timestamp with time zone,
    version bigint DEFAULT 0 NOT NULL,
    fulfillment_type character varying(20),
    confirmed_at timestamp with time zone,
    ready_at timestamp with time zone,
    cancelled_at timestamp with time zone,
    cancellation_reason_code character varying(40),
    promised_ship_by timestamp with time zone,
    promised_delivery_by timestamp with time zone,
    discount_total numeric(12,2) DEFAULT 0 NOT NULL,
    CONSTRAINT chk_sale_shipping CHECK ((shipping_cost >= (0)::numeric)),
    CONSTRAINT chk_sale_subtotal CHECK ((subtotal >= (0)::numeric)),
    CONSTRAINT chk_sale_total CHECK ((total >= (0)::numeric)),
    CONSTRAINT chk_sales__discount_total CHECK ((discount_total >= (0)::numeric)),
    CONSTRAINT chk_sales__fulfillment_type CHECK (((fulfillment_type)::text = ANY (ARRAY[('SHIPPING'::character varying)::text, ('STORE_PICKUP'::character varying)::text]))),
    CONSTRAINT chk_sales__total_consistent CHECK ((total = (subtotal + shipping_cost)))
);


--
-- Name: states; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.states (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    code character varying(100) NOT NULL,
    description character varying(255),
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    deleted_at timestamp with time zone,
    version bigint DEFAULT 0 NOT NULL
);


--
-- Name: mv_customer_cohorts; Type: MATERIALIZED VIEW; Schema: analytics; Owner: -
--

CREATE MATERIALIZED VIEW analytics.mv_customer_cohorts AS
 WITH order_values AS (
         SELECT sp.subject_key,
            (date_trunc('month'::text, (public.bogota_date(o.created_at))::timestamp with time zone))::date AS order_month,
            o.id AS order_id,
            COALESCE(sum(s.total) FILTER (WHERE ((st.code)::text <> 'CANCELLED'::text)), (0)::numeric) AS net_revenue
           FROM (((public.orders o
             JOIN privacy.subject_pseudonyms sp ON ((sp.person_id = o.person_id)))
             LEFT JOIN public.sales s ON (((s.order_id = o.id) AND (s.deleted_at IS NULL))))
             LEFT JOIN public.states st ON ((st.id = s.state_id)))
          WHERE (((o.data_origin)::text = 'REAL'::text) AND (o.deleted_at IS NULL))
          GROUP BY sp.subject_key, ((date_trunc('month'::text, (public.bogota_date(o.created_at))::timestamp with time zone))::date), o.id
        ), firsts AS (
         SELECT order_values.subject_key,
            min(order_values.order_month) AS cohort_month
           FROM order_values
          GROUP BY order_values.subject_key
        )
 SELECT f.cohort_month,
    (((((EXTRACT(year FROM ov.order_month) - EXTRACT(year FROM f.cohort_month)) * (12)::numeric) + EXTRACT(month FROM ov.order_month)) - EXTRACT(month FROM f.cohort_month)))::integer AS months_since_first,
    count(DISTINCT ov.subject_key) AS active_subjects,
    count(DISTINCT ov.order_id) AS orders,
    sum(ov.net_revenue) AS net_revenue
   FROM (order_values ov
     JOIN firsts f ON ((f.subject_key = ov.subject_key)))
  GROUP BY f.cohort_month, ((((((EXTRACT(year FROM ov.order_month) - EXTRACT(year FROM f.cohort_month)) * (12)::numeric) + EXTRACT(month FROM ov.order_month)) - EXTRACT(month FROM f.cohort_month)))::integer)
  WITH NO DATA;


--
-- Name: mv_customer_rfm; Type: MATERIALIZED VIEW; Schema: analytics; Owner: -
--

CREATE MATERIALIZED VIEW analytics.mv_customer_rfm AS
 WITH base AS (
         SELECT sp.subject_key,
            (CURRENT_DATE - max(public.bogota_date(o.created_at))) AS recency_days,
            count(DISTINCT o.id) FILTER (WHERE (public.legacy_ts(o.created_at) >= (now() - '365 days'::interval))) AS frequency_365d,
            COALESCE(sum(s.total) FILTER (WHERE (((st.code)::text <> 'CANCELLED'::text) AND (public.legacy_ts(o.created_at) >= (now() - '365 days'::interval)))), (0)::numeric) AS monetary_365d
           FROM (((public.orders o
             JOIN privacy.subject_pseudonyms sp ON ((sp.person_id = o.person_id)))
             LEFT JOIN public.sales s ON (((s.order_id = o.id) AND (s.deleted_at IS NULL))))
             LEFT JOIN public.states st ON ((st.id = s.state_id)))
          WHERE (((o.data_origin)::text = 'REAL'::text) AND (o.deleted_at IS NULL))
          GROUP BY sp.subject_key
        ), scored AS (
         SELECT b.subject_key,
            b.recency_days,
            b.frequency_365d,
            b.monetary_365d,
            ((6 - ntile(5) OVER (ORDER BY b.recency_days)))::smallint AS r_score,
            (ntile(5) OVER (ORDER BY b.frequency_365d))::smallint AS f_score,
            (ntile(5) OVER (ORDER BY b.monetary_365d))::smallint AS m_score
           FROM base b
        )
 SELECT subject_key,
    recency_days,
    frequency_365d,
    monetary_365d,
    r_score,
    f_score,
    m_score,
        CASE
            WHEN ((r_score >= 4) AND (f_score >= 4)) THEN 'CHAMPIONS'::text
            WHEN (f_score >= 4) THEN 'LOYAL'::text
            WHEN ((r_score <= 2) AND (f_score >= 3)) THEN 'AT_RISK'::text
            WHEN ((r_score >= 4) AND (frequency_365d <= 1)) THEN 'NEW'::text
            WHEN ((r_score <= 2) AND (f_score <= 2)) THEN 'HIBERNATING'::text
            ELSE 'OTHERS'::text
        END AS segment,
    now() AS computed_at
   FROM scored
  WITH NO DATA;


--
-- Name: inventory_daily_snapshots; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.inventory_daily_snapshots (
    snapshot_date date NOT NULL,
    inventory_id uuid NOT NULL,
    store_id uuid NOT NULL,
    branch_id uuid NOT NULL,
    product_id uuid NOT NULL,
    on_hand integer NOT NULL,
    reserved integer NOT NULL,
    available integer GENERATED ALWAYS AS ((on_hand - reserved)) STORED,
    in_transit integer,
    min_on_hand integer,
    stockout_minutes integer,
    list_price numeric(12,2) NOT NULL,
    effective_price numeric(12,2),
    unit_cost numeric(14,4),
    is_published boolean NOT NULL,
    reorder_point integer,
    units_in integer DEFAULT 0 NOT NULL,
    units_out integer DEFAULT 0 NOT NULL,
    units_sold integer DEFAULT 0 NOT NULL,
    captured_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT chk_inventory_daily_snapshots__in_transit CHECK ((in_transit >= 0)),
    CONSTRAINT chk_inventory_daily_snapshots__prices CHECK (((list_price >= (0)::numeric) AND (effective_price >= (0)::numeric) AND (unit_cost >= (0)::numeric))),
    CONSTRAINT chk_inventory_daily_snapshots__reserved CHECK ((reserved >= 0)),
    CONSTRAINT chk_inventory_daily_snapshots__stockout_minutes CHECK (((stockout_minutes >= 0) AND (stockout_minutes <= 1440))),
    CONSTRAINT chk_inventory_daily_snapshots__units CHECK (((units_in >= 0) AND (units_out >= 0) AND (units_sold >= 0) AND (units_sold <= units_out)))
)
PARTITION BY RANGE (snapshot_date);


--
-- Name: TABLE inventory_daily_snapshots; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.inventory_daily_snapshots IS 'Snapshot diario por inventario (día local Bogotá cerrado). Sin FK. Retención 36 meses (A9).';


--
-- Name: mv_inventory_rotation_monthly; Type: MATERIALIZED VIEW; Schema: analytics; Owner: -
--

CREATE MATERIALIZED VIEW analytics.mv_inventory_rotation_monthly AS
 WITH daily AS (
         SELECT s.snapshot_date,
            s.inventory_id,
            s.store_id,
            s.branch_id,
            s.product_id,
            s.on_hand,
            s.reserved,
            s.available,
            s.in_transit,
            s.min_on_hand,
            s.stockout_minutes,
            s.list_price,
            s.effective_price,
            s.unit_cost,
            s.is_published,
            s.reorder_point,
            s.units_in,
            s.units_out,
            s.units_sold,
            s.captured_at,
            max(
                CASE
                    WHEN (s.units_sold > 0) THEN s.snapshot_date
                    ELSE NULL::date
                END) OVER (PARTITION BY s.inventory_id ORDER BY s.snapshot_date) AS last_sale_to_date
           FROM public.inventory_daily_snapshots s
        ), monthly AS (
         SELECT (date_trunc('month'::text, (d.snapshot_date)::timestamp with time zone))::date AS month,
            d.inventory_id,
            d.store_id,
            d.branch_id,
            d.product_id,
            sum(d.units_sold) AS units_sold,
            round(avg(d.on_hand), 2) AS avg_on_hand,
            count(*) FILTER (WHERE ((COALESCE(d.stockout_minutes, 0) > 0) OR (d.available <= 0))) AS stockout_days,
            count(*) AS days_observed,
            (array_agg(d.on_hand ORDER BY d.snapshot_date DESC))[1] AS on_hand_eom,
            max(d.snapshot_date) AS last_snapshot_date,
            max(d.last_sale_to_date) AS last_sale_date
           FROM daily d
          GROUP BY ((date_trunc('month'::text, (d.snapshot_date)::timestamp with time zone))::date), d.inventory_id, d.store_id, d.branch_id, d.product_id
        )
 SELECT month,
    store_id,
    branch_id,
    product_id,
    inventory_id,
    units_sold,
    avg_on_hand,
    round(((units_sold)::numeric / NULLIF(avg_on_hand, (0)::numeric)), 4) AS turnover,
    round((avg_on_hand / NULLIF(((units_sold)::numeric / (NULLIF(days_observed, 0))::numeric), (0)::numeric)), 2) AS days_of_supply,
    stockout_days,
    (last_snapshot_date - last_sale_date) AS days_since_last_sale,
    ((on_hand_eom > 0) AND ((last_sale_date IS NULL) OR ((last_snapshot_date - last_sale_date) > 180))) AS is_dead_stock
   FROM monthly m
  WITH NO DATA;


--
-- Name: purchase_order_items; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.purchase_order_items (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    purchase_order_id uuid NOT NULL,
    product_id uuid NOT NULL,
    inventory_id uuid,
    qty_ordered integer NOT NULL,
    qty_received integer DEFAULT 0 NOT NULL,
    unit_cost numeric(14,4) NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT chk_purchase_order_items__qty_ordered CHECK ((qty_ordered > 0)),
    CONSTRAINT chk_purchase_order_items__qty_received CHECK ((qty_received >= 0)),
    CONSTRAINT chk_purchase_order_items__unit_cost CHECK ((unit_cost >= (0)::numeric))
);


--
-- Name: purchase_orders; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.purchase_orders (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    store_id uuid NOT NULL,
    branch_id uuid NOT NULL,
    supplier_id uuid NOT NULL,
    po_number character varying(40) NOT NULL,
    status character varying(20) NOT NULL,
    source character varying(20) NOT NULL,
    prediction_id bigint,
    currency character(3) DEFAULT 'COP'::bpchar NOT NULL,
    subtotal numeric(14,2),
    ordered_at timestamp with time zone,
    expected_at timestamp with time zone,
    first_received_at timestamp with time zone,
    fully_received_at timestamp with time zone,
    cancelled_at timestamp with time zone,
    created_by_account_id uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    version bigint DEFAULT 0 NOT NULL,
    CONSTRAINT chk_purchase_orders__currency CHECK ((currency ~ '^[A-Z]{3}$'::text)),
    CONSTRAINT chk_purchase_orders__dates CHECK ((((expected_at IS NULL) OR (ordered_at IS NULL) OR (expected_at >= ordered_at)) AND ((fully_received_at IS NULL) OR (first_received_at IS NULL) OR (fully_received_at >= first_received_at)))),
    CONSTRAINT chk_purchase_orders__ordered CHECK ((((status)::text = ANY (ARRAY[('DRAFT'::character varying)::text, ('CANCELLED'::character varying)::text])) OR (ordered_at IS NOT NULL))),
    CONSTRAINT chk_purchase_orders__source CHECK (((source)::text = ANY (ARRAY[('MANUAL'::character varying)::text, ('REORDER_SUGGESTION'::character varying)::text, ('ERP_SYNC'::character varying)::text]))),
    CONSTRAINT chk_purchase_orders__status CHECK (((status)::text = ANY (ARRAY[('DRAFT'::character varying)::text, ('SENT'::character varying)::text, ('CONFIRMED'::character varying)::text, ('PARTIALLY_RECEIVED'::character varying)::text, ('RECEIVED'::character varying)::text, ('CANCELLED'::character varying)::text, ('CLOSED'::character varying)::text]))),
    CONSTRAINT chk_purchase_orders__subtotal CHECK ((subtotal >= (0)::numeric))
);


--
-- Name: purchase_receipt_items; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.purchase_receipt_items (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    purchase_receipt_id uuid NOT NULL,
    purchase_order_item_id uuid NOT NULL,
    qty_received integer NOT NULL,
    qty_rejected integer DEFAULT 0 NOT NULL,
    unit_cost numeric(14,4) NOT NULL,
    inventory_movement_id uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT chk_purchase_receipt_items__qty CHECK (((qty_received >= 0) AND (qty_rejected >= 0) AND ((qty_received + qty_rejected) > 0))),
    CONSTRAINT chk_purchase_receipt_items__unit_cost CHECK ((unit_cost >= (0)::numeric))
);


--
-- Name: purchase_receipts; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.purchase_receipts (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    purchase_order_id uuid NOT NULL,
    branch_id uuid NOT NULL,
    received_at timestamp with time zone DEFAULT now() NOT NULL,
    received_by_account_id uuid,
    supplier_document_ref character varying(60),
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: v_supplier_lead_times; Type: VIEW; Schema: analytics; Owner: -
--

CREATE VIEW analytics.v_supplier_lead_times AS
 SELECT po.store_id,
    po.branch_id,
    po.supplier_id,
    po.id AS purchase_order_id,
    poi.id AS purchase_order_item_id,
    poi.product_id,
    po.ordered_at,
    po.expected_at,
    pr.received_at,
    round((EXTRACT(epoch FROM (pr.received_at - po.ordered_at)) / (86400)::numeric), 2) AS lead_time_days,
    round((EXTRACT(epoch FROM (po.expected_at - po.ordered_at)) / (86400)::numeric), 2) AS promised_days,
    pri.qty_received,
    pri.qty_rejected,
    poi.qty_ordered,
    round(((poi.qty_received)::numeric / (NULLIF(poi.qty_ordered, 0))::numeric), 4) AS fill_rate
   FROM (((public.purchase_receipt_items pri
     JOIN public.purchase_receipts pr ON ((pr.id = pri.purchase_receipt_id)))
     JOIN public.purchase_order_items poi ON ((poi.id = pri.purchase_order_item_id)))
     JOIN public.purchase_orders po ON ((po.id = poi.purchase_order_id)))
  WHERE (po.ordered_at IS NOT NULL);


--
-- Name: checkpoints; Type: TABLE; Schema: autopartco_quality; Owner: -
--

CREATE TABLE autopartco_quality.checkpoints (
    run_id text NOT NULL,
    table_name text NOT NULL,
    batch_no integer NOT NULL,
    row_data jsonb NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: table_audit; Type: TABLE; Schema: autopartco_quality; Owner: -
--

CREATE TABLE autopartco_quality.table_audit (
    run_id text NOT NULL,
    table_name text NOT NULL,
    rows_before bigint,
    rows_changed bigint DEFAULT 0 NOT NULL,
    classification text,
    notes text
);


--
-- Name: batch_runs; Type: TABLE; Schema: ml; Owner: -
--

CREATE TABLE ml.batch_runs (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    run_type character varying(20) NOT NULL,
    model_version_id uuid,
    idempotency_key character varying(120) NOT NULL,
    parameters jsonb DEFAULT '{}'::jsonb NOT NULL,
    status character varying(15) NOT NULL,
    rows_written bigint,
    error_message character varying(500),
    started_at timestamp with time zone DEFAULT now() NOT NULL,
    finished_at timestamp with time zone,
    CONSTRAINT chk_batch_runs__finished CHECK ((((status)::text = 'RUNNING'::text) = (finished_at IS NULL))),
    CONSTRAINT chk_batch_runs__rows CHECK ((rows_written >= 0)),
    CONSTRAINT chk_batch_runs__run_type CHECK (((run_type)::text = ANY (ARRAY[('FEATURE_BUILD'::character varying)::text, ('TRAINING'::character varying)::text, ('BACKTEST'::character varying)::text, ('SCORING'::character varying)::text, ('OUTCOME_MATCH'::character varying)::text]))),
    CONSTRAINT chk_batch_runs__status CHECK (((status)::text = ANY (ARRAY[('RUNNING'::character varying)::text, ('SUCCEEDED'::character varying)::text, ('FAILED'::character varying)::text])))
);


--
-- Name: branch_features; Type: TABLE; Schema: ml; Owner: -
--

CREATE TABLE ml.branch_features (
    as_of_date date NOT NULL,
    branch_id uuid NOT NULL,
    store_id uuid NOT NULL,
    feature_set_version smallint NOT NULL,
    active_skus integer,
    orders_28d integer,
    fill_rate_28d numeric(6,5),
    avg_hours_to_ready_28d numeric(10,2),
    on_time_rate_28d numeric(6,5),
    cancellation_rate_28d numeric(6,5),
    store_rating_avg_90d numeric(3,2),
    return_rate_90d numeric(6,5),
    municipality_code character(5),
    computed_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT chk_branch_features__rates CHECK (((fill_rate_28d >= (0)::numeric) AND (fill_rate_28d <= (1)::numeric) AND ((on_time_rate_28d >= (0)::numeric) AND (on_time_rate_28d <= (1)::numeric)) AND ((cancellation_rate_28d >= (0)::numeric) AND (cancellation_rate_28d <= (1)::numeric)) AND ((return_rate_90d >= (0)::numeric) AND (return_rate_90d <= (1)::numeric)))),
    CONSTRAINT chk_branch_features__rating CHECK (((store_rating_avg_90d >= (1)::numeric) AND (store_rating_avg_90d <= (5)::numeric)))
);


--
-- Name: customer_features; Type: TABLE; Schema: ml; Owner: -
--

CREATE TABLE ml.customer_features (
    as_of_date date NOT NULL,
    subject_key uuid NOT NULL,
    feature_set_version smallint NOT NULL,
    tenure_days integer,
    recency_days integer,
    frequency_90d integer,
    frequency_365d integer,
    monetary_365d numeric(16,2),
    avg_order_value_365d numeric(12,2),
    distinct_categories_365d smallint,
    returns_rate_365d numeric(6,5),
    cancellations_365d smallint,
    vehicles_count smallint,
    primary_vehicle_age_years smallint,
    last_odometer_km integer,
    est_monthly_km integer,
    home_department_code character(2),
    rfm_segment character varying(30),
    computed_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT chk_customer_features__returns_rate CHECK (((returns_rate_365d >= (0)::numeric) AND (returns_rate_365d <= (1)::numeric)))
)
PARTITION BY RANGE (as_of_date);


--
-- Name: customer_features_default; Type: TABLE; Schema: ml; Owner: -
--

CREATE TABLE ml.customer_features_default (
    as_of_date date NOT NULL,
    subject_key uuid NOT NULL,
    feature_set_version smallint NOT NULL,
    tenure_days integer,
    recency_days integer,
    frequency_90d integer,
    frequency_365d integer,
    monetary_365d numeric(16,2),
    avg_order_value_365d numeric(12,2),
    distinct_categories_365d smallint,
    returns_rate_365d numeric(6,5),
    cancellations_365d smallint,
    vehicles_count smallint,
    primary_vehicle_age_years smallint,
    last_odometer_km integer,
    est_monthly_km integer,
    home_department_code character(2),
    rfm_segment character varying(30),
    computed_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT chk_customer_features__returns_rate CHECK (((returns_rate_365d >= (0)::numeric) AND (returns_rate_365d <= (1)::numeric)))
);


--
-- Name: customer_features_p202610; Type: TABLE; Schema: ml; Owner: -
--

CREATE TABLE ml.customer_features_p202610 (
    as_of_date date NOT NULL,
    subject_key uuid NOT NULL,
    feature_set_version smallint NOT NULL,
    tenure_days integer,
    recency_days integer,
    frequency_90d integer,
    frequency_365d integer,
    monetary_365d numeric(16,2),
    avg_order_value_365d numeric(12,2),
    distinct_categories_365d smallint,
    returns_rate_365d numeric(6,5),
    cancellations_365d smallint,
    vehicles_count smallint,
    primary_vehicle_age_years smallint,
    last_odometer_km integer,
    est_monthly_km integer,
    home_department_code character(2),
    rfm_segment character varying(30),
    computed_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT chk_customer_features__returns_rate CHECK (((returns_rate_365d >= (0)::numeric) AND (returns_rate_365d <= (1)::numeric)))
);


--
-- Name: customer_features_p202611; Type: TABLE; Schema: ml; Owner: -
--

CREATE TABLE ml.customer_features_p202611 (
    as_of_date date NOT NULL,
    subject_key uuid NOT NULL,
    feature_set_version smallint NOT NULL,
    tenure_days integer,
    recency_days integer,
    frequency_90d integer,
    frequency_365d integer,
    monetary_365d numeric(16,2),
    avg_order_value_365d numeric(12,2),
    distinct_categories_365d smallint,
    returns_rate_365d numeric(6,5),
    cancellations_365d smallint,
    vehicles_count smallint,
    primary_vehicle_age_years smallint,
    last_odometer_km integer,
    est_monthly_km integer,
    home_department_code character(2),
    rfm_segment character varying(30),
    computed_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT chk_customer_features__returns_rate CHECK (((returns_rate_365d >= (0)::numeric) AND (returns_rate_365d <= (1)::numeric)))
);


--
-- Name: customer_features_p202612; Type: TABLE; Schema: ml; Owner: -
--

CREATE TABLE ml.customer_features_p202612 (
    as_of_date date NOT NULL,
    subject_key uuid NOT NULL,
    feature_set_version smallint NOT NULL,
    tenure_days integer,
    recency_days integer,
    frequency_90d integer,
    frequency_365d integer,
    monetary_365d numeric(16,2),
    avg_order_value_365d numeric(12,2),
    distinct_categories_365d smallint,
    returns_rate_365d numeric(6,5),
    cancellations_365d smallint,
    vehicles_count smallint,
    primary_vehicle_age_years smallint,
    last_odometer_km integer,
    est_monthly_km integer,
    home_department_code character(2),
    rfm_segment character varying(30),
    computed_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT chk_customer_features__returns_rate CHECK (((returns_rate_365d >= (0)::numeric) AND (returns_rate_365d <= (1)::numeric)))
);


--
-- Name: customer_features_p202701; Type: TABLE; Schema: ml; Owner: -
--

CREATE TABLE ml.customer_features_p202701 (
    as_of_date date NOT NULL,
    subject_key uuid NOT NULL,
    feature_set_version smallint NOT NULL,
    tenure_days integer,
    recency_days integer,
    frequency_90d integer,
    frequency_365d integer,
    monetary_365d numeric(16,2),
    avg_order_value_365d numeric(12,2),
    distinct_categories_365d smallint,
    returns_rate_365d numeric(6,5),
    cancellations_365d smallint,
    vehicles_count smallint,
    primary_vehicle_age_years smallint,
    last_odometer_km integer,
    est_monthly_km integer,
    home_department_code character(2),
    rfm_segment character varying(30),
    computed_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT chk_customer_features__returns_rate CHECK (((returns_rate_365d >= (0)::numeric) AND (returns_rate_365d <= (1)::numeric)))
);


--
-- Name: datasets; Type: TABLE; Schema: ml; Owner: -
--

CREATE TABLE ml.datasets (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    code character varying(80) NOT NULL,
    version character varying(40) NOT NULL,
    description character varying(500),
    definition_sql_sha character(64) NOT NULL,
    as_of_cutoff timestamp with time zone NOT NULL,
    window_from date NOT NULL,
    window_to date NOT NULL,
    row_count bigint,
    storage_uri character varying(500),
    data_origin character varying(10) NOT NULL,
    is_pseudonymized boolean DEFAULT true NOT NULL,
    contains_direct_pii boolean DEFAULT false NOT NULL,
    created_by character varying(100) NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT chk_datasets__created_by_not_email CHECK (((created_by)::text !~ '@'::text)),
    CONSTRAINT chk_datasets__cutoff CHECK ((as_of_cutoff >= ((window_to)::timestamp without time zone AT TIME ZONE 'America/Bogota'::text))),
    CONSTRAINT chk_datasets__data_origin CHECK (((data_origin)::text = ANY (ARRAY[('REAL'::character varying)::text, ('SYNTHETIC'::character varying)::text, ('MIXED'::character varying)::text]))),
    CONSTRAINT chk_datasets__no_direct_pii CHECK ((contains_direct_pii = false)),
    CONSTRAINT chk_datasets__row_count CHECK ((row_count >= 0)),
    CONSTRAINT chk_datasets__sha CHECK ((definition_sql_sha ~ '^[0-9a-f]{64}$'::text)),
    CONSTRAINT chk_datasets__window CHECK ((window_to >= window_from))
);


--
-- Name: feature_definitions; Type: TABLE; Schema: ml; Owner: -
--

CREATE TABLE ml.feature_definitions (
    feature_set character varying(40) NOT NULL,
    version smallint NOT NULL,
    feature_name character varying(80) NOT NULL,
    data_type character varying(20) NOT NULL,
    description character varying(500) NOT NULL,
    lineage text NOT NULL,
    introduced_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT chk_feature_definitions__version CHECK ((version >= 1))
);


--
-- Name: model_versions; Type: TABLE; Schema: ml; Owner: -
--

CREATE TABLE ml.model_versions (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    model_id uuid NOT NULL,
    version character varying(40) NOT NULL,
    algorithm character varying(60) NOT NULL,
    is_baseline boolean DEFAULT false NOT NULL,
    training_dataset_id uuid,
    feature_set_version smallint,
    hyperparameters jsonb DEFAULT '{}'::jsonb NOT NULL,
    metrics jsonb DEFAULT '{}'::jsonb NOT NULL,
    baseline_metrics jsonb DEFAULT '{}'::jsonb NOT NULL,
    known_limitations text,
    train_from date,
    train_to date,
    validation_from date,
    validation_to date,
    artifact_uri character varying(500),
    code_commit character(40),
    data_origin character varying(10) NOT NULL,
    status character varying(15) NOT NULL,
    role character varying(12),
    trained_at timestamp with time zone,
    deployed_at timestamp with time zone,
    retired_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT chk_model_versions__code_commit CHECK ((code_commit ~ '^[0-9a-f]{40}$'::text)),
    CONSTRAINT chk_model_versions__data_origin CHECK (((data_origin)::text = ANY (ARRAY[('REAL'::character varying)::text, ('SYNTHETIC'::character varying)::text, ('MIXED'::character varying)::text]))),
    CONSTRAINT chk_model_versions__deploy_needs_baseline CHECK ((((status)::text <> 'DEPLOYED'::text) OR is_baseline OR (baseline_metrics <> '{}'::jsonb))),
    CONSTRAINT chk_model_versions__deployed_at CHECK ((((status)::text <> 'DEPLOYED'::text) OR (deployed_at IS NOT NULL))),
    CONSTRAINT chk_model_versions__role CHECK (((role)::text = ANY (ARRAY[('CHAMPION'::character varying)::text, ('CHALLENGER'::character varying)::text, ('SHADOW'::character varying)::text]))),
    CONSTRAINT chk_model_versions__status CHECK (((status)::text = ANY (ARRAY[('TRAINED'::character varying)::text, ('VALIDATED'::character varying)::text, ('DEPLOYED'::character varying)::text, ('RETIRED'::character varying)::text, ('REJECTED'::character varying)::text]))),
    CONSTRAINT chk_model_versions__synthetic_not_champion CHECK ((NOT (((data_origin)::text <> 'REAL'::text) AND ((role)::text = 'CHAMPION'::text)))),
    CONSTRAINT chk_model_versions__train_window CHECK (((train_to IS NULL) OR (train_from IS NULL) OR (train_to >= train_from))),
    CONSTRAINT chk_model_versions__validation_after_train CHECK (((validation_from IS NULL) OR (train_to IS NULL) OR (validation_from > train_to)))
);


--
-- Name: models; Type: TABLE; Schema: ml; Owner: -
--

CREATE TABLE ml.models (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    code character varying(80) NOT NULL,
    task character varying(20) NOT NULL,
    target_entity character varying(20) NOT NULL,
    description character varying(500) NOT NULL,
    owner_module character varying(60) NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT chk_models__code CHECK (((code)::text ~ '^[a-z][a-z0-9_]*$'::text)),
    CONSTRAINT chk_models__target_entity CHECK (((target_entity)::text = ANY (ARRAY[('PRODUCT_BRANCH'::character varying)::text, ('CUSTOMER'::character varying)::text, ('BRANCH'::character varying)::text, ('PAYMENT'::character varying)::text, ('SALE'::character varying)::text, ('VEHICLE'::character varying)::text]))),
    CONSTRAINT chk_models__task CHECK (((task)::text = ANY (ARRAY[('FORECAST'::character varying)::text, ('CLASSIFICATION'::character varying)::text, ('REGRESSION'::character varying)::text, ('RANKING'::character varying)::text, ('ANOMALY'::character varying)::text])))
);


--
-- Name: prediction_outcomes; Type: TABLE; Schema: ml; Owner: -
--

CREATE TABLE ml.prediction_outcomes (
    prediction_id bigint NOT NULL,
    predicted_at timestamp with time zone NOT NULL,
    actual_value numeric(18,6),
    actual_class character varying(50),
    observed_at timestamp with time zone DEFAULT now() NOT NULL,
    abs_error numeric(18,6),
    censored boolean DEFAULT false NOT NULL,
    CONSTRAINT chk_prediction_outcomes__abs_error CHECK ((abs_error >= (0)::numeric))
);


--
-- Name: predictions; Type: TABLE; Schema: ml; Owner: -
--

CREATE TABLE ml.predictions (
    id bigint NOT NULL,
    predicted_at timestamp with time zone DEFAULT now() NOT NULL,
    model_version_id uuid NOT NULL,
    batch_run_id uuid,
    entity_type character varying(20) NOT NULL,
    store_id uuid,
    branch_id uuid,
    product_id uuid,
    subject_key uuid,
    payment_id uuid,
    sale_id uuid,
    customer_vehicle_id uuid,
    features_as_of date,
    target_date date,
    horizon_days smallint,
    value numeric(18,6),
    lower_bound numeric(18,6),
    upper_bound numeric(18,6),
    predicted_class character varying(50),
    probability numeric(6,5),
    explanation jsonb DEFAULT '{}'::jsonb NOT NULL,
    CONSTRAINT chk_predictions__bounds CHECK (((lower_bound IS NULL) OR (upper_bound IS NULL) OR (lower_bound <= upper_bound))),
    CONSTRAINT chk_predictions__entity_type CHECK (((entity_type)::text = ANY (ARRAY[('PRODUCT_BRANCH'::character varying)::text, ('CUSTOMER'::character varying)::text, ('BRANCH'::character varying)::text, ('PAYMENT'::character varying)::text, ('SALE'::character varying)::text, ('VEHICLE'::character varying)::text]))),
    CONSTRAINT chk_predictions__explanation CHECK (((jsonb_typeof(explanation) = 'object'::text) AND (pg_column_size(explanation) <= 4096))),
    CONSTRAINT chk_predictions__horizon CHECK ((horizon_days >= 0)),
    CONSTRAINT chk_predictions__point_in_time CHECK (((features_as_of IS NULL) OR (target_date IS NULL) OR (target_date >= features_as_of))),
    CONSTRAINT chk_predictions__probability CHECK (((probability >= (0)::numeric) AND (probability <= (1)::numeric)))
)
PARTITION BY RANGE (predicted_at);


--
-- Name: predictions_id_seq; Type: SEQUENCE; Schema: ml; Owner: -
--

CREATE SEQUENCE ml.predictions_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: predictions_id_seq; Type: SEQUENCE OWNED BY; Schema: ml; Owner: -
--

ALTER SEQUENCE ml.predictions_id_seq OWNED BY ml.predictions.id;


--
-- Name: predictions_default; Type: TABLE; Schema: ml; Owner: -
--

CREATE TABLE ml.predictions_default (
    id bigint DEFAULT nextval('ml.predictions_id_seq'::regclass) NOT NULL,
    predicted_at timestamp with time zone DEFAULT now() NOT NULL,
    model_version_id uuid NOT NULL,
    batch_run_id uuid,
    entity_type character varying(20) NOT NULL,
    store_id uuid,
    branch_id uuid,
    product_id uuid,
    subject_key uuid,
    payment_id uuid,
    sale_id uuid,
    customer_vehicle_id uuid,
    features_as_of date,
    target_date date,
    horizon_days smallint,
    value numeric(18,6),
    lower_bound numeric(18,6),
    upper_bound numeric(18,6),
    predicted_class character varying(50),
    probability numeric(6,5),
    explanation jsonb DEFAULT '{}'::jsonb NOT NULL,
    CONSTRAINT chk_predictions__bounds CHECK (((lower_bound IS NULL) OR (upper_bound IS NULL) OR (lower_bound <= upper_bound))),
    CONSTRAINT chk_predictions__entity_type CHECK (((entity_type)::text = ANY (ARRAY[('PRODUCT_BRANCH'::character varying)::text, ('CUSTOMER'::character varying)::text, ('BRANCH'::character varying)::text, ('PAYMENT'::character varying)::text, ('SALE'::character varying)::text, ('VEHICLE'::character varying)::text]))),
    CONSTRAINT chk_predictions__explanation CHECK (((jsonb_typeof(explanation) = 'object'::text) AND (pg_column_size(explanation) <= 4096))),
    CONSTRAINT chk_predictions__horizon CHECK ((horizon_days >= 0)),
    CONSTRAINT chk_predictions__point_in_time CHECK (((features_as_of IS NULL) OR (target_date IS NULL) OR (target_date >= features_as_of))),
    CONSTRAINT chk_predictions__probability CHECK (((probability >= (0)::numeric) AND (probability <= (1)::numeric)))
);


--
-- Name: predictions_p202610; Type: TABLE; Schema: ml; Owner: -
--

CREATE TABLE ml.predictions_p202610 (
    id bigint DEFAULT nextval('ml.predictions_id_seq'::regclass) NOT NULL,
    predicted_at timestamp with time zone DEFAULT now() NOT NULL,
    model_version_id uuid NOT NULL,
    batch_run_id uuid,
    entity_type character varying(20) NOT NULL,
    store_id uuid,
    branch_id uuid,
    product_id uuid,
    subject_key uuid,
    payment_id uuid,
    sale_id uuid,
    customer_vehicle_id uuid,
    features_as_of date,
    target_date date,
    horizon_days smallint,
    value numeric(18,6),
    lower_bound numeric(18,6),
    upper_bound numeric(18,6),
    predicted_class character varying(50),
    probability numeric(6,5),
    explanation jsonb DEFAULT '{}'::jsonb NOT NULL,
    CONSTRAINT chk_predictions__bounds CHECK (((lower_bound IS NULL) OR (upper_bound IS NULL) OR (lower_bound <= upper_bound))),
    CONSTRAINT chk_predictions__entity_type CHECK (((entity_type)::text = ANY (ARRAY[('PRODUCT_BRANCH'::character varying)::text, ('CUSTOMER'::character varying)::text, ('BRANCH'::character varying)::text, ('PAYMENT'::character varying)::text, ('SALE'::character varying)::text, ('VEHICLE'::character varying)::text]))),
    CONSTRAINT chk_predictions__explanation CHECK (((jsonb_typeof(explanation) = 'object'::text) AND (pg_column_size(explanation) <= 4096))),
    CONSTRAINT chk_predictions__horizon CHECK ((horizon_days >= 0)),
    CONSTRAINT chk_predictions__point_in_time CHECK (((features_as_of IS NULL) OR (target_date IS NULL) OR (target_date >= features_as_of))),
    CONSTRAINT chk_predictions__probability CHECK (((probability >= (0)::numeric) AND (probability <= (1)::numeric)))
);


--
-- Name: predictions_p202611; Type: TABLE; Schema: ml; Owner: -
--

CREATE TABLE ml.predictions_p202611 (
    id bigint DEFAULT nextval('ml.predictions_id_seq'::regclass) NOT NULL,
    predicted_at timestamp with time zone DEFAULT now() NOT NULL,
    model_version_id uuid NOT NULL,
    batch_run_id uuid,
    entity_type character varying(20) NOT NULL,
    store_id uuid,
    branch_id uuid,
    product_id uuid,
    subject_key uuid,
    payment_id uuid,
    sale_id uuid,
    customer_vehicle_id uuid,
    features_as_of date,
    target_date date,
    horizon_days smallint,
    value numeric(18,6),
    lower_bound numeric(18,6),
    upper_bound numeric(18,6),
    predicted_class character varying(50),
    probability numeric(6,5),
    explanation jsonb DEFAULT '{}'::jsonb NOT NULL,
    CONSTRAINT chk_predictions__bounds CHECK (((lower_bound IS NULL) OR (upper_bound IS NULL) OR (lower_bound <= upper_bound))),
    CONSTRAINT chk_predictions__entity_type CHECK (((entity_type)::text = ANY (ARRAY[('PRODUCT_BRANCH'::character varying)::text, ('CUSTOMER'::character varying)::text, ('BRANCH'::character varying)::text, ('PAYMENT'::character varying)::text, ('SALE'::character varying)::text, ('VEHICLE'::character varying)::text]))),
    CONSTRAINT chk_predictions__explanation CHECK (((jsonb_typeof(explanation) = 'object'::text) AND (pg_column_size(explanation) <= 4096))),
    CONSTRAINT chk_predictions__horizon CHECK ((horizon_days >= 0)),
    CONSTRAINT chk_predictions__point_in_time CHECK (((features_as_of IS NULL) OR (target_date IS NULL) OR (target_date >= features_as_of))),
    CONSTRAINT chk_predictions__probability CHECK (((probability >= (0)::numeric) AND (probability <= (1)::numeric)))
);


--
-- Name: predictions_p202612; Type: TABLE; Schema: ml; Owner: -
--

CREATE TABLE ml.predictions_p202612 (
    id bigint DEFAULT nextval('ml.predictions_id_seq'::regclass) NOT NULL,
    predicted_at timestamp with time zone DEFAULT now() NOT NULL,
    model_version_id uuid NOT NULL,
    batch_run_id uuid,
    entity_type character varying(20) NOT NULL,
    store_id uuid,
    branch_id uuid,
    product_id uuid,
    subject_key uuid,
    payment_id uuid,
    sale_id uuid,
    customer_vehicle_id uuid,
    features_as_of date,
    target_date date,
    horizon_days smallint,
    value numeric(18,6),
    lower_bound numeric(18,6),
    upper_bound numeric(18,6),
    predicted_class character varying(50),
    probability numeric(6,5),
    explanation jsonb DEFAULT '{}'::jsonb NOT NULL,
    CONSTRAINT chk_predictions__bounds CHECK (((lower_bound IS NULL) OR (upper_bound IS NULL) OR (lower_bound <= upper_bound))),
    CONSTRAINT chk_predictions__entity_type CHECK (((entity_type)::text = ANY (ARRAY[('PRODUCT_BRANCH'::character varying)::text, ('CUSTOMER'::character varying)::text, ('BRANCH'::character varying)::text, ('PAYMENT'::character varying)::text, ('SALE'::character varying)::text, ('VEHICLE'::character varying)::text]))),
    CONSTRAINT chk_predictions__explanation CHECK (((jsonb_typeof(explanation) = 'object'::text) AND (pg_column_size(explanation) <= 4096))),
    CONSTRAINT chk_predictions__horizon CHECK ((horizon_days >= 0)),
    CONSTRAINT chk_predictions__point_in_time CHECK (((features_as_of IS NULL) OR (target_date IS NULL) OR (target_date >= features_as_of))),
    CONSTRAINT chk_predictions__probability CHECK (((probability >= (0)::numeric) AND (probability <= (1)::numeric)))
);


--
-- Name: predictions_p202701; Type: TABLE; Schema: ml; Owner: -
--

CREATE TABLE ml.predictions_p202701 (
    id bigint DEFAULT nextval('ml.predictions_id_seq'::regclass) NOT NULL,
    predicted_at timestamp with time zone DEFAULT now() NOT NULL,
    model_version_id uuid NOT NULL,
    batch_run_id uuid,
    entity_type character varying(20) NOT NULL,
    store_id uuid,
    branch_id uuid,
    product_id uuid,
    subject_key uuid,
    payment_id uuid,
    sale_id uuid,
    customer_vehicle_id uuid,
    features_as_of date,
    target_date date,
    horizon_days smallint,
    value numeric(18,6),
    lower_bound numeric(18,6),
    upper_bound numeric(18,6),
    predicted_class character varying(50),
    probability numeric(6,5),
    explanation jsonb DEFAULT '{}'::jsonb NOT NULL,
    CONSTRAINT chk_predictions__bounds CHECK (((lower_bound IS NULL) OR (upper_bound IS NULL) OR (lower_bound <= upper_bound))),
    CONSTRAINT chk_predictions__entity_type CHECK (((entity_type)::text = ANY (ARRAY[('PRODUCT_BRANCH'::character varying)::text, ('CUSTOMER'::character varying)::text, ('BRANCH'::character varying)::text, ('PAYMENT'::character varying)::text, ('SALE'::character varying)::text, ('VEHICLE'::character varying)::text]))),
    CONSTRAINT chk_predictions__explanation CHECK (((jsonb_typeof(explanation) = 'object'::text) AND (pg_column_size(explanation) <= 4096))),
    CONSTRAINT chk_predictions__horizon CHECK ((horizon_days >= 0)),
    CONSTRAINT chk_predictions__point_in_time CHECK (((features_as_of IS NULL) OR (target_date IS NULL) OR (target_date >= features_as_of))),
    CONSTRAINT chk_predictions__probability CHECK (((probability >= (0)::numeric) AND (probability <= (1)::numeric)))
);


--
-- Name: product_branch_features; Type: TABLE; Schema: ml; Owner: -
--

CREATE TABLE ml.product_branch_features (
    as_of_date date NOT NULL,
    branch_id uuid NOT NULL,
    product_id uuid NOT NULL,
    store_id uuid NOT NULL,
    category_id uuid,
    feature_set_version smallint NOT NULL,
    units_7d integer,
    units_28d integer,
    units_91d integer,
    units_365d integer,
    units_same_28d_last_year integer,
    days_with_sales_28d smallint,
    revenue_28d numeric(16,2),
    avg_price_28d numeric(12,2),
    price_change_pct_28d numeric(9,4),
    promo_days_28d smallint,
    stockout_days_28d smallint,
    on_hand integer,
    available integer,
    in_transit integer,
    days_of_supply numeric(10,2),
    views_28d integer,
    add_to_cart_28d integer,
    unmet_searches_28d integer,
    compatible_versions_count integer,
    lead_time_days_avg numeric(8,2),
    computed_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT chk_product_branch_features__days CHECK (((days_with_sales_28d >= 0) AND (days_with_sales_28d <= 28) AND ((promo_days_28d >= 0) AND (promo_days_28d <= 28)) AND ((stockout_days_28d >= 0) AND (stockout_days_28d <= 28))))
)
PARTITION BY RANGE (as_of_date);


--
-- Name: product_branch_features_default; Type: TABLE; Schema: ml; Owner: -
--

CREATE TABLE ml.product_branch_features_default (
    as_of_date date NOT NULL,
    branch_id uuid NOT NULL,
    product_id uuid NOT NULL,
    store_id uuid NOT NULL,
    category_id uuid,
    feature_set_version smallint NOT NULL,
    units_7d integer,
    units_28d integer,
    units_91d integer,
    units_365d integer,
    units_same_28d_last_year integer,
    days_with_sales_28d smallint,
    revenue_28d numeric(16,2),
    avg_price_28d numeric(12,2),
    price_change_pct_28d numeric(9,4),
    promo_days_28d smallint,
    stockout_days_28d smallint,
    on_hand integer,
    available integer,
    in_transit integer,
    days_of_supply numeric(10,2),
    views_28d integer,
    add_to_cart_28d integer,
    unmet_searches_28d integer,
    compatible_versions_count integer,
    lead_time_days_avg numeric(8,2),
    computed_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT chk_product_branch_features__days CHECK (((days_with_sales_28d >= 0) AND (days_with_sales_28d <= 28) AND ((promo_days_28d >= 0) AND (promo_days_28d <= 28)) AND ((stockout_days_28d >= 0) AND (stockout_days_28d <= 28))))
);


--
-- Name: product_branch_features_p202610; Type: TABLE; Schema: ml; Owner: -
--

CREATE TABLE ml.product_branch_features_p202610 (
    as_of_date date NOT NULL,
    branch_id uuid NOT NULL,
    product_id uuid NOT NULL,
    store_id uuid NOT NULL,
    category_id uuid,
    feature_set_version smallint NOT NULL,
    units_7d integer,
    units_28d integer,
    units_91d integer,
    units_365d integer,
    units_same_28d_last_year integer,
    days_with_sales_28d smallint,
    revenue_28d numeric(16,2),
    avg_price_28d numeric(12,2),
    price_change_pct_28d numeric(9,4),
    promo_days_28d smallint,
    stockout_days_28d smallint,
    on_hand integer,
    available integer,
    in_transit integer,
    days_of_supply numeric(10,2),
    views_28d integer,
    add_to_cart_28d integer,
    unmet_searches_28d integer,
    compatible_versions_count integer,
    lead_time_days_avg numeric(8,2),
    computed_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT chk_product_branch_features__days CHECK (((days_with_sales_28d >= 0) AND (days_with_sales_28d <= 28) AND ((promo_days_28d >= 0) AND (promo_days_28d <= 28)) AND ((stockout_days_28d >= 0) AND (stockout_days_28d <= 28))))
);


--
-- Name: product_branch_features_p202611; Type: TABLE; Schema: ml; Owner: -
--

CREATE TABLE ml.product_branch_features_p202611 (
    as_of_date date NOT NULL,
    branch_id uuid NOT NULL,
    product_id uuid NOT NULL,
    store_id uuid NOT NULL,
    category_id uuid,
    feature_set_version smallint NOT NULL,
    units_7d integer,
    units_28d integer,
    units_91d integer,
    units_365d integer,
    units_same_28d_last_year integer,
    days_with_sales_28d smallint,
    revenue_28d numeric(16,2),
    avg_price_28d numeric(12,2),
    price_change_pct_28d numeric(9,4),
    promo_days_28d smallint,
    stockout_days_28d smallint,
    on_hand integer,
    available integer,
    in_transit integer,
    days_of_supply numeric(10,2),
    views_28d integer,
    add_to_cart_28d integer,
    unmet_searches_28d integer,
    compatible_versions_count integer,
    lead_time_days_avg numeric(8,2),
    computed_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT chk_product_branch_features__days CHECK (((days_with_sales_28d >= 0) AND (days_with_sales_28d <= 28) AND ((promo_days_28d >= 0) AND (promo_days_28d <= 28)) AND ((stockout_days_28d >= 0) AND (stockout_days_28d <= 28))))
);


--
-- Name: product_branch_features_p202612; Type: TABLE; Schema: ml; Owner: -
--

CREATE TABLE ml.product_branch_features_p202612 (
    as_of_date date NOT NULL,
    branch_id uuid NOT NULL,
    product_id uuid NOT NULL,
    store_id uuid NOT NULL,
    category_id uuid,
    feature_set_version smallint NOT NULL,
    units_7d integer,
    units_28d integer,
    units_91d integer,
    units_365d integer,
    units_same_28d_last_year integer,
    days_with_sales_28d smallint,
    revenue_28d numeric(16,2),
    avg_price_28d numeric(12,2),
    price_change_pct_28d numeric(9,4),
    promo_days_28d smallint,
    stockout_days_28d smallint,
    on_hand integer,
    available integer,
    in_transit integer,
    days_of_supply numeric(10,2),
    views_28d integer,
    add_to_cart_28d integer,
    unmet_searches_28d integer,
    compatible_versions_count integer,
    lead_time_days_avg numeric(8,2),
    computed_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT chk_product_branch_features__days CHECK (((days_with_sales_28d >= 0) AND (days_with_sales_28d <= 28) AND ((promo_days_28d >= 0) AND (promo_days_28d <= 28)) AND ((stockout_days_28d >= 0) AND (stockout_days_28d <= 28))))
);


--
-- Name: product_branch_features_p202701; Type: TABLE; Schema: ml; Owner: -
--

CREATE TABLE ml.product_branch_features_p202701 (
    as_of_date date NOT NULL,
    branch_id uuid NOT NULL,
    product_id uuid NOT NULL,
    store_id uuid NOT NULL,
    category_id uuid,
    feature_set_version smallint NOT NULL,
    units_7d integer,
    units_28d integer,
    units_91d integer,
    units_365d integer,
    units_same_28d_last_year integer,
    days_with_sales_28d smallint,
    revenue_28d numeric(16,2),
    avg_price_28d numeric(12,2),
    price_change_pct_28d numeric(9,4),
    promo_days_28d smallint,
    stockout_days_28d smallint,
    on_hand integer,
    available integer,
    in_transit integer,
    days_of_supply numeric(10,2),
    views_28d integer,
    add_to_cart_28d integer,
    unmet_searches_28d integer,
    compatible_versions_count integer,
    lead_time_days_avg numeric(8,2),
    computed_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT chk_product_branch_features__days CHECK (((days_with_sales_28d >= 0) AND (days_with_sales_28d <= 28) AND ((promo_days_28d >= 0) AND (promo_days_28d <= 28)) AND ((stockout_days_28d >= 0) AND (stockout_days_28d <= 28))))
);


--
-- Name: v_current_demand_forecast; Type: VIEW; Schema: ml; Owner: -
--

CREATE VIEW ml.v_current_demand_forecast AS
 SELECT p.id,
    p.predicted_at,
    p.model_version_id,
    p.batch_run_id,
    p.entity_type,
    p.store_id,
    p.branch_id,
    p.product_id,
    p.subject_key,
    p.payment_id,
    p.sale_id,
    p.customer_vehicle_id,
    p.features_as_of,
    p.target_date,
    p.horizon_days,
    p.value,
    p.lower_bound,
    p.upper_bound,
    p.predicted_class,
    p.probability,
    p.explanation
   FROM ((ml.predictions p
     JOIN ml.model_versions mv ON (((mv.id = p.model_version_id) AND ((mv.role)::text = 'CHAMPION'::text) AND ((mv.status)::text = 'DEPLOYED'::text))))
     JOIN ml.models m ON (((m.id = mv.model_id) AND ((m.code)::text = 'demand_forecast_daily'::text))))
  WHERE (p.predicted_at >= (now() - '2 days'::interval));


--
-- Name: account_deletion_requests; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.account_deletion_requests (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    account_id uuid NOT NULL,
    reason character varying(500),
    status character varying(20) DEFAULT 'PENDING'::character varying NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    processed_at timestamp with time zone,
    processed_by uuid,
    version bigint DEFAULT 0 NOT NULL,
    CONSTRAINT chk_account_deletion_requests__processed CHECK ((((status)::text = 'PENDING'::text) = (processed_at IS NULL))),
    CONSTRAINT chk_account_deletion_requests__status CHECK (((status)::text = ANY (ARRAY[('PENDING'::character varying)::text, ('CANCELLED'::character varying)::text, ('COMPLETED'::character varying)::text, ('REJECTED'::character varying)::text])))
);


--
-- Name: account_identities; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.account_identities (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    account_id uuid NOT NULL,
    provider character varying(20) NOT NULL,
    subject character varying(255) NOT NULL,
    email character varying(255),
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    deleted_at timestamp with time zone,
    version bigint DEFAULT 0 NOT NULL,
    CONSTRAINT account_identities_provider_check CHECK (((provider)::text = ANY (ARRAY[('google'::character varying)::text, ('facebook'::character varying)::text])))
);


--
-- Name: account_sessions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.account_sessions (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    account_id uuid NOT NULL,
    refresh_token_hash character varying(64) NOT NULL,
    ip_address inet NOT NULL,
    user_agent text NOT NULL,
    expired_at timestamp with time zone NOT NULL,
    revoked_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    deleted_at timestamp with time zone,
    version bigint DEFAULT 0 NOT NULL
);


--
-- Name: account_tokens; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.account_tokens (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    account_id uuid NOT NULL,
    purpose text NOT NULL,
    token text NOT NULL,
    expiration_at timestamp with time zone NOT NULL,
    used boolean DEFAULT false NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    deleted_at timestamp with time zone,
    version bigint DEFAULT 0 NOT NULL,
    attempts smallint DEFAULT 0 NOT NULL,
    CONSTRAINT account_tokens_attempts_check CHECK ((attempts >= 0)),
    CONSTRAINT chk_account_tokens__expiration CHECK ((expiration_at > created_at)),
    CONSTRAINT chk_account_tokens__purpose CHECK ((purpose = ANY (ARRAY['EMAIL_VERIFICATION'::text, 'EMAIL_VERIFICATION_CODE'::text, 'ACCOUNT_UNLOCK'::text, 'PASSWORD_RECOVERY'::text, 'TWO_FACTOR_LOGIN'::text, 'TWO_FACTOR_SETUP'::text, 'EMAIL_CHANGE'::text])))
);


--
-- Name: accounts; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.accounts (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    id_person uuid NOT NULL,
    email character varying(100) NOT NULL,
    password text NOT NULL,
    type_id uuid NOT NULL,
    state_id uuid NOT NULL,
    configuration jsonb DEFAULT '{}'::jsonb NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    deleted_at timestamp with time zone,
    version bigint DEFAULT 0 NOT NULL,
    CONSTRAINT chk_accounts__configuration_object CHECK ((jsonb_typeof(configuration) = 'object'::text)),
    CONSTRAINT chk_accounts__email_normalized CHECK (((email)::text = lower(btrim((email)::text))))
);


--
-- Name: ad_campaign_products; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.ad_campaign_products (
    campaign_id uuid NOT NULL,
    product_id uuid NOT NULL
);


--
-- Name: ad_campaigns; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.ad_campaigns (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    store_id uuid NOT NULL,
    name character varying(80) NOT NULL,
    status character varying(20) NOT NULL,
    placements character varying(20)[] NOT NULL,
    starts_on date NOT NULL,
    ends_on date NOT NULL,
    targeting jsonb DEFAULT '{}'::jsonb NOT NULL,
    total_price numeric(14,2) NOT NULL,
    paid_at timestamp with time zone,
    rejected_reason character varying(300),
    requires_manual_refund boolean DEFAULT false NOT NULL,
    created_by uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    version bigint DEFAULT 0 NOT NULL,
    paused_by character varying(10),
    CONSTRAINT chk_adc__dates CHECK (((ends_on >= starts_on) AND ((ends_on - starts_on) <= 89))),
    CONSTRAINT chk_adc__name CHECK ((length(btrim((name)::text)) > 0)),
    CONSTRAINT chk_adc__paused_by CHECK (((paused_by)::text = ANY (ARRAY[('STORE'::character varying)::text, ('ADMIN'::character varying)::text]))),
    CONSTRAINT chk_adc__paused_by_status CHECK ((((status)::text = 'PAUSED'::text) = (paused_by IS NOT NULL))),
    CONSTRAINT chk_adc__placements CHECK (((cardinality(placements) >= 1) AND (cardinality(placements) <= 5) AND (placements <@ ARRAY['SEARCH_TOP'::character varying(20), 'HOME_FEATURED'::character varying(20), 'CATEGORY_TOP'::character varying(20), 'PRODUCT_RELATED'::character varying(20), 'MAP_FEATURED'::character varying(20)]))),
    CONSTRAINT chk_adc__status CHECK (((status)::text = ANY (ARRAY[('DRAFT'::character varying)::text, ('PENDING_PAYMENT'::character varying)::text, ('SCHEDULED'::character varying)::text, ('ACTIVE'::character varying)::text, ('PAUSED'::character varying)::text, ('FINISHED'::character varying)::text, ('REJECTED'::character varying)::text, ('CANCELLED'::character varying)::text]))),
    CONSTRAINT chk_adc__targeting CHECK (((jsonb_typeof(targeting) = 'object'::text) AND (pg_column_size(targeting) <= 8192))),
    CONSTRAINT chk_adc__total CHECK ((total_price >= (0)::numeric))
);


--
-- Name: ad_events; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.ad_events (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    day date NOT NULL,
    campaign_id uuid NOT NULL,
    product_id uuid,
    placement character varying(20) NOT NULL,
    kind character varying(20) NOT NULL,
    visitor_hash character(64) NOT NULL,
    order_id uuid,
    amount numeric(14,2),
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT chk_ade__kind CHECK (((kind)::text = ANY (ARRAY[('IMPRESSION'::character varying)::text, ('CLICK'::character varying)::text, ('WHATSAPP_CLICK'::character varying)::text, ('ADD_TO_CART'::character varying)::text, ('ORDER'::character varying)::text]))),
    CONSTRAINT chk_ade__order CHECK (((((kind)::text = 'ORDER'::text) = (order_id IS NOT NULL)) AND ((order_id IS NULL) OR (amount IS NOT NULL)))),
    CONSTRAINT chk_ade__placement CHECK (((placement)::text = ANY (ARRAY[('SEARCH_TOP'::character varying)::text, ('HOME_FEATURED'::character varying)::text, ('CATEGORY_TOP'::character varying)::text, ('PRODUCT_RELATED'::character varying)::text, ('MAP_FEATURED'::character varying)::text]))),
    CONSTRAINT chk_ade__product CHECK (((product_id IS NOT NULL) OR ((placement)::text = 'MAP_FEATURED'::text)))
);


--
-- Name: ad_payments; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.ad_payments (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    campaign_id uuid NOT NULL,
    reference character varying(100) NOT NULL,
    amount_in_cents bigint NOT NULL,
    currency character varying(3) DEFAULT 'COP'::character varying NOT NULL,
    status character varying(20) NOT NULL,
    provider character varying(20) DEFAULT 'WOMPI'::character varying NOT NULL,
    provider_transaction_id character varying(120),
    environment character varying(10) NOT NULL,
    requested_by_account_id uuid,
    paid_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    version bigint DEFAULT 0 NOT NULL,
    CONSTRAINT chk_adp__amount CHECK ((amount_in_cents > 0)),
    CONSTRAINT chk_adp__currency CHECK (((currency)::text ~ '^[A-Z]{3}$'::text)),
    CONSTRAINT chk_adp__environment CHECK (((environment)::text = ANY (ARRAY[('SANDBOX'::character varying)::text, ('PRODUCTION'::character varying)::text]))),
    CONSTRAINT chk_adp__provider CHECK (((provider)::text = ANY (ARRAY[('WOMPI'::character varying)::text, ('SIMULATED'::character varying)::text]))),
    CONSTRAINT chk_adp__reference CHECK (((reference)::text ~~ 'ADS-%'::text)),
    CONSTRAINT chk_adp__status CHECK (((status)::text = ANY (ARRAY[('PENDING'::character varying)::text, ('APPROVED'::character varying)::text, ('DECLINED'::character varying)::text, ('ERROR'::character varying)::text, ('VOIDED'::character varying)::text, ('FAILED'::character varying)::text])))
);


--
-- Name: ad_placement_prices; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.ad_placement_prices (
    placement character varying(20) NOT NULL,
    daily_price numeric(14,2) NOT NULL,
    active boolean DEFAULT true NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT chk_app__placement CHECK (((placement)::text = ANY (ARRAY[('SEARCH_TOP'::character varying)::text, ('HOME_FEATURED'::character varying)::text, ('CATEGORY_TOP'::character varying)::text, ('PRODUCT_RELATED'::character varying)::text, ('MAP_FEATURED'::character varying)::text]))),
    CONSTRAINT chk_app__price CHECK ((daily_price > (0)::numeric))
);


--
-- Name: alert_preferences; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.alert_preferences (
    store_id uuid NOT NULL,
    type character varying(40) NOT NULL,
    in_app boolean DEFAULT true NOT NULL,
    email boolean DEFAULT false NOT NULL,
    threshold jsonb,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT alert_preferences_type_check CHECK (((type)::text = ANY (ARRAY[('SALES_DROP'::character varying)::text, ('STOCKOUT_SOON'::character varying)::text, ('STOCKOUT'::character varying)::text, ('CUSTOMER_AT_RISK'::character varying)::text, ('DEAD_STOCK'::character varying)::text])))
);


--
-- Name: analytics_model_runs; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.analytics_model_runs (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    model character varying(40) NOT NULL,
    scope_store_id uuid,
    trained_at timestamp with time zone DEFAULT now() NOT NULL,
    rows_used integer NOT NULL,
    metric_name character varying(20) NOT NULL,
    metric_value numeric(12,6) NOT NULL,
    baseline_value numeric(12,6),
    params jsonb DEFAULT '{}'::jsonb NOT NULL,
    active boolean DEFAULT false NOT NULL,
    CONSTRAINT analytics_model_runs_metric_name_check CHECK (((metric_name)::text = ANY (ARRAY[('AUC'::character varying)::text, ('MAPE'::character varying)::text]))),
    CONSTRAINT analytics_model_runs_model_check CHECK (((model)::text = ANY (ARRAY[('REPURCHASE_30D'::character varying)::text, ('PRODUCT_FORECAST'::character varying)::text]))),
    CONSTRAINT analytics_model_runs_rows_used_check CHECK ((rows_used >= 0))
);


--
-- Name: audit_logs; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.audit_logs (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    account_id uuid,
    action character varying(100) NOT NULL,
    entity_type character varying(100) NOT NULL,
    entity_id uuid,
    metadata jsonb DEFAULT '{}'::jsonb NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    deleted_at timestamp with time zone,
    version bigint DEFAULT 0 NOT NULL,
    CONSTRAINT chk_audit_logs__metadata_object CHECK ((jsonb_typeof(metadata) = 'object'::text))
);


--
-- Name: branches; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.branches (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    store_id uuid NOT NULL,
    name character varying(255) NOT NULL,
    location_id uuid NOT NULL,
    number_phone character varying(10) NOT NULL,
    state uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    deleted_at timestamp with time zone,
    version bigint DEFAULT 0 NOT NULL,
    whatsapp character varying(13),
    opening_hours jsonb,
    CONSTRAINT chk_branches__number_phone_format CHECK (((number_phone)::text ~ '^[0-9]{7,10}$'::text)),
    CONSTRAINT chk_branches__opening_hours_object CHECK (((opening_hours IS NULL) OR (jsonb_typeof(opening_hours) = 'object'::text))),
    CONSTRAINT chk_branches__whatsapp_format CHECK (((whatsapp)::text ~ '^\+57\d{10}$'::text))
);


--
-- Name: branches_collaborators; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.branches_collaborators (
    collaborator_id uuid NOT NULL,
    branch_id uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    deleted_at timestamp with time zone
);


--
-- Name: cancellation_reasons; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.cancellation_reasons (
    code character varying(40) NOT NULL,
    actor_scope character varying(10) NOT NULL,
    description character varying(255) NOT NULL,
    requires_notes boolean DEFAULT false NOT NULL,
    active boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT chk_cancellation_reasons__actor_scope CHECK (((actor_scope)::text = ANY (ARRAY[('CUSTOMER'::character varying)::text, ('STORE'::character varying)::text, ('PLATFORM'::character varying)::text, ('SYSTEM'::character varying)::text])))
);


--
-- Name: cart_items; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.cart_items (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    cart_id uuid NOT NULL,
    inventory_id uuid NOT NULL,
    quantity integer NOT NULL,
    captured_unit_price numeric(12,2) NOT NULL,
    customer_vehicle_id uuid,
    added_at timestamp with time zone DEFAULT now() NOT NULL,
    removed_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT chk_cart_items__price CHECK ((captured_unit_price >= (0)::numeric)),
    CONSTRAINT chk_cart_items__quantity CHECK ((quantity > 0)),
    CONSTRAINT chk_cart_items__removed CHECK (((removed_at IS NULL) OR (removed_at >= added_at)))
);


--
-- Name: carts; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.carts (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    person_id uuid,
    anonymous_id uuid,
    session_id uuid,
    status character varying(20) NOT NULL,
    currency character(3) DEFAULT 'COP'::bpchar NOT NULL,
    converted_order_id uuid,
    last_activity_at timestamp with time zone DEFAULT now() NOT NULL,
    abandoned_at timestamp with time zone,
    converted_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    version bigint DEFAULT 0 NOT NULL,
    CONSTRAINT chk_carts__abandoned CHECK ((((status)::text <> 'ABANDONED'::text) OR (abandoned_at IS NOT NULL))),
    CONSTRAINT chk_carts__converted CHECK ((((status)::text = 'CONVERTED'::text) = ((converted_order_id IS NOT NULL) AND (converted_at IS NOT NULL)))),
    CONSTRAINT chk_carts__currency CHECK ((currency ~ '^[A-Z]{3}$'::text)),
    CONSTRAINT chk_carts__owner CHECK (((person_id IS NOT NULL) OR (anonymous_id IS NOT NULL))),
    CONSTRAINT chk_carts__status CHECK (((status)::text = ANY (ARRAY[('ACTIVE'::character varying)::text, ('CONVERTED'::character varying)::text, ('ABANDONED'::character varying)::text, ('MERGED'::character varying)::text, ('EXPIRED'::character varying)::text])))
);


--
-- Name: categories; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.categories (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    code character varying(100) NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    deleted_at timestamp with time zone,
    version bigint DEFAULT 0 NOT NULL
);


--
-- Name: claims; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.claims (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    person_id uuid NOT NULL,
    order_id uuid,
    store_id uuid,
    reason character varying(150) NOT NULL,
    description text NOT NULL,
    state_id uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    deleted_at timestamp with time zone,
    version bigint DEFAULT 0 NOT NULL
);


--
-- Name: collaborators; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.collaborators (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    person_id uuid NOT NULL,
    collab_store_id uuid NOT NULL,
    state uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    deleted_at timestamp with time zone,
    version bigint DEFAULT 0 NOT NULL
);


--
-- Name: consent_purposes; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.consent_purposes (
    code character varying(40) NOT NULL,
    description character varying(255) NOT NULL,
    legal_basis character varying(20) NOT NULL,
    required boolean DEFAULT false NOT NULL,
    active boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT chk_consent_purposes__legal_basis CHECK (((legal_basis)::text = ANY (ARRAY[('CONTRACT'::character varying)::text, ('CONSENT'::character varying)::text, ('LEGAL_OBLIGATION'::character varying)::text, ('LEGITIMATE_INTEREST'::character varying)::text])))
);


--
-- Name: coverage_waitlist; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.coverage_waitlist (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    email text,
    place_label character varying(120) NOT NULL,
    municipality_code character varying(5),
    latitude numeric(7,4) NOT NULL,
    longitude numeric(7,4) NOT NULL,
    consent_version character varying(20) NOT NULL,
    consented_at timestamp with time zone NOT NULL,
    unsubscribe_token uuid DEFAULT gen_random_uuid() NOT NULL,
    notified_at timestamp with time zone,
    notified_branch_id uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT coverage_waitlist_email_check CHECK (((email IS NULL) OR ((length(email) >= 3) AND (length(email) <= 254)))),
    CONSTRAINT coverage_waitlist_latitude_check CHECK (((latitude >= '-4.3'::numeric) AND (latitude <= 13.5))),
    CONSTRAINT coverage_waitlist_longitude_check CHECK (((longitude >= ('-82'::integer)::numeric) AND (longitude <= '-66.8'::numeric))),
    CONSTRAINT coverage_waitlist_municipality_code_check CHECK (((municipality_code IS NULL) OR ((municipality_code)::text ~ '^[0-9]{5}$'::text))),
    CONSTRAINT coverage_waitlist_notified_consistent CHECK (((notified_at IS NOT NULL) OR (email IS NOT NULL))),
    CONSTRAINT coverage_waitlist_place_label_check CHECK ((length(btrim((place_label)::text)) > 0))
);


--
-- Name: TABLE coverage_waitlist; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.coverage_waitlist IS 'Lista de espera «Avísame cuando lleguen» (v2.19, PLAN-cobertura-progresiva). Email en null tras avisar (Ley 1581); punto redondeado a 0,01°. Solo accede el backend.';


--
-- Name: customer_vehicles; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.customer_vehicles (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    person_id uuid NOT NULL,
    make_id uuid NOT NULL,
    model_id uuid NOT NULL,
    version_id uuid,
    model_year smallint NOT NULL,
    vin character varying(17),
    nickname character varying(60),
    usage_type character varying(20),
    fuel_type character varying(20),
    declared_monthly_km integer,
    acquired_on date,
    is_primary boolean DEFAULT false NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    deleted_at timestamp with time zone,
    version bigint DEFAULT 0 NOT NULL,
    CONSTRAINT chk_customer_vehicles__fuel_type CHECK (((fuel_type)::text = ANY (ARRAY[('GASOLINE'::character varying)::text, ('DIESEL'::character varying)::text, ('HYBRID'::character varying)::text, ('PLUG_IN_HYBRID'::character varying)::text, ('ELECTRIC'::character varying)::text, ('CNG'::character varying)::text, ('FLEX'::character varying)::text]))),
    CONSTRAINT chk_customer_vehicles__model_year CHECK (((model_year >= 1950) AND (model_year <= 2100))),
    CONSTRAINT chk_customer_vehicles__monthly_km CHECK (((declared_monthly_km >= 0) AND (declared_monthly_km <= 100000))),
    CONSTRAINT chk_customer_vehicles__usage_type CHECK (((usage_type)::text = ANY (ARRAY[('PERSONAL'::character varying)::text, ('RIDE_HAILING'::character varying)::text, ('TAXI'::character varying)::text, ('FLEET'::character varying)::text, ('COMMERCIAL'::character varying)::text, ('OTHER'::character varying)::text]))),
    CONSTRAINT chk_customer_vehicles__vin CHECK (((vin)::text ~ '^[A-HJ-NPR-Z0-9]{17}$'::text))
);


--
-- Name: event_publication; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.event_publication (
    id uuid NOT NULL,
    listener_id text NOT NULL,
    event_type text NOT NULL,
    serialized_event text NOT NULL,
    publication_date timestamp with time zone NOT NULL,
    completion_date timestamp with time zone,
    status text,
    completion_attempts integer,
    last_resubmission_date timestamp with time zone
);


--
-- Name: TABLE event_publication; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.event_publication IS 'Registro de publicaciones de eventos de Spring Modulith (B5): avisos de negocio pendientes de entregar. Solo el backend.';


--
-- Name: feature_flags; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.feature_flags (
    key text NOT NULL,
    enabled boolean DEFAULT false NOT NULL,
    audience jsonb DEFAULT '{}'::jsonb NOT NULL,
    description text,
    updated_by uuid,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT feature_flags_audience_check CHECK ((jsonb_typeof(audience) = 'object'::text)),
    CONSTRAINT feature_flags_description_check CHECK (((description IS NULL) OR (length(description) <= 500))),
    CONSTRAINT feature_flags_key_check CHECK (((key ~ '^[a-z0-9]+([._-][a-z0-9]+)*$'::text) AND (length(key) <= 100)))
);


--
-- Name: TABLE feature_flags; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.feature_flags IS 'Banderas de activación (fundación T3). audience: {"stores":[uuid...],"percent":0-100}.';


--
-- Name: inventory; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.inventory (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    branch_id uuid NOT NULL,
    product_id uuid NOT NULL,
    stock integer DEFAULT 0 NOT NULL,
    price numeric(12,2) NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    deleted_at timestamp with time zone,
    version bigint DEFAULT 0 NOT NULL,
    reserved_stock integer DEFAULT 0 NOT NULL,
    unit_cost numeric(14,4),
    last_movement_at timestamp with time zone,
    last_counted_at timestamp with time zone,
    CONSTRAINT chk_inventory__price_positive CHECK (((deleted_at IS NOT NULL) OR (price > (0)::numeric))),
    CONSTRAINT chk_inventory__reserved CHECK (((reserved_stock >= 0) AND (reserved_stock <= stock))),
    CONSTRAINT chk_inventory__unit_cost CHECK ((unit_cost >= (0)::numeric)),
    CONSTRAINT chk_inventory_price CHECK ((price >= (0)::numeric)),
    CONSTRAINT chk_inventory_stock CHECK ((stock >= 0))
);


--
-- Name: COLUMN inventory.unit_cost; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.inventory.unit_cost IS 'Costo vigente (promedio ponderado). Sensible: nunca exponer en el marketplace.';


--
-- Name: inventory_daily_snapshots_default; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.inventory_daily_snapshots_default (
    snapshot_date date NOT NULL,
    inventory_id uuid NOT NULL,
    store_id uuid NOT NULL,
    branch_id uuid NOT NULL,
    product_id uuid NOT NULL,
    on_hand integer NOT NULL,
    reserved integer NOT NULL,
    available integer GENERATED ALWAYS AS ((on_hand - reserved)) STORED,
    in_transit integer,
    min_on_hand integer,
    stockout_minutes integer,
    list_price numeric(12,2) NOT NULL,
    effective_price numeric(12,2),
    unit_cost numeric(14,4),
    is_published boolean NOT NULL,
    reorder_point integer,
    units_in integer DEFAULT 0 NOT NULL,
    units_out integer DEFAULT 0 NOT NULL,
    units_sold integer DEFAULT 0 NOT NULL,
    captured_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT chk_inventory_daily_snapshots__in_transit CHECK ((in_transit >= 0)),
    CONSTRAINT chk_inventory_daily_snapshots__prices CHECK (((list_price >= (0)::numeric) AND (effective_price >= (0)::numeric) AND (unit_cost >= (0)::numeric))),
    CONSTRAINT chk_inventory_daily_snapshots__reserved CHECK ((reserved >= 0)),
    CONSTRAINT chk_inventory_daily_snapshots__stockout_minutes CHECK (((stockout_minutes >= 0) AND (stockout_minutes <= 1440))),
    CONSTRAINT chk_inventory_daily_snapshots__units CHECK (((units_in >= 0) AND (units_out >= 0) AND (units_sold >= 0) AND (units_sold <= units_out)))
);


--
-- Name: inventory_daily_snapshots_p202610; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.inventory_daily_snapshots_p202610 (
    snapshot_date date NOT NULL,
    inventory_id uuid NOT NULL,
    store_id uuid NOT NULL,
    branch_id uuid NOT NULL,
    product_id uuid NOT NULL,
    on_hand integer NOT NULL,
    reserved integer NOT NULL,
    available integer GENERATED ALWAYS AS ((on_hand - reserved)) STORED,
    in_transit integer,
    min_on_hand integer,
    stockout_minutes integer,
    list_price numeric(12,2) NOT NULL,
    effective_price numeric(12,2),
    unit_cost numeric(14,4),
    is_published boolean NOT NULL,
    reorder_point integer,
    units_in integer DEFAULT 0 NOT NULL,
    units_out integer DEFAULT 0 NOT NULL,
    units_sold integer DEFAULT 0 NOT NULL,
    captured_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT chk_inventory_daily_snapshots__in_transit CHECK ((in_transit >= 0)),
    CONSTRAINT chk_inventory_daily_snapshots__prices CHECK (((list_price >= (0)::numeric) AND (effective_price >= (0)::numeric) AND (unit_cost >= (0)::numeric))),
    CONSTRAINT chk_inventory_daily_snapshots__reserved CHECK ((reserved >= 0)),
    CONSTRAINT chk_inventory_daily_snapshots__stockout_minutes CHECK (((stockout_minutes >= 0) AND (stockout_minutes <= 1440))),
    CONSTRAINT chk_inventory_daily_snapshots__units CHECK (((units_in >= 0) AND (units_out >= 0) AND (units_sold >= 0) AND (units_sold <= units_out)))
);


--
-- Name: inventory_daily_snapshots_p202611; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.inventory_daily_snapshots_p202611 (
    snapshot_date date NOT NULL,
    inventory_id uuid NOT NULL,
    store_id uuid NOT NULL,
    branch_id uuid NOT NULL,
    product_id uuid NOT NULL,
    on_hand integer NOT NULL,
    reserved integer NOT NULL,
    available integer GENERATED ALWAYS AS ((on_hand - reserved)) STORED,
    in_transit integer,
    min_on_hand integer,
    stockout_minutes integer,
    list_price numeric(12,2) NOT NULL,
    effective_price numeric(12,2),
    unit_cost numeric(14,4),
    is_published boolean NOT NULL,
    reorder_point integer,
    units_in integer DEFAULT 0 NOT NULL,
    units_out integer DEFAULT 0 NOT NULL,
    units_sold integer DEFAULT 0 NOT NULL,
    captured_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT chk_inventory_daily_snapshots__in_transit CHECK ((in_transit >= 0)),
    CONSTRAINT chk_inventory_daily_snapshots__prices CHECK (((list_price >= (0)::numeric) AND (effective_price >= (0)::numeric) AND (unit_cost >= (0)::numeric))),
    CONSTRAINT chk_inventory_daily_snapshots__reserved CHECK ((reserved >= 0)),
    CONSTRAINT chk_inventory_daily_snapshots__stockout_minutes CHECK (((stockout_minutes >= 0) AND (stockout_minutes <= 1440))),
    CONSTRAINT chk_inventory_daily_snapshots__units CHECK (((units_in >= 0) AND (units_out >= 0) AND (units_sold >= 0) AND (units_sold <= units_out)))
);


--
-- Name: inventory_daily_snapshots_p202612; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.inventory_daily_snapshots_p202612 (
    snapshot_date date NOT NULL,
    inventory_id uuid NOT NULL,
    store_id uuid NOT NULL,
    branch_id uuid NOT NULL,
    product_id uuid NOT NULL,
    on_hand integer NOT NULL,
    reserved integer NOT NULL,
    available integer GENERATED ALWAYS AS ((on_hand - reserved)) STORED,
    in_transit integer,
    min_on_hand integer,
    stockout_minutes integer,
    list_price numeric(12,2) NOT NULL,
    effective_price numeric(12,2),
    unit_cost numeric(14,4),
    is_published boolean NOT NULL,
    reorder_point integer,
    units_in integer DEFAULT 0 NOT NULL,
    units_out integer DEFAULT 0 NOT NULL,
    units_sold integer DEFAULT 0 NOT NULL,
    captured_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT chk_inventory_daily_snapshots__in_transit CHECK ((in_transit >= 0)),
    CONSTRAINT chk_inventory_daily_snapshots__prices CHECK (((list_price >= (0)::numeric) AND (effective_price >= (0)::numeric) AND (unit_cost >= (0)::numeric))),
    CONSTRAINT chk_inventory_daily_snapshots__reserved CHECK ((reserved >= 0)),
    CONSTRAINT chk_inventory_daily_snapshots__stockout_minutes CHECK (((stockout_minutes >= 0) AND (stockout_minutes <= 1440))),
    CONSTRAINT chk_inventory_daily_snapshots__units CHECK (((units_in >= 0) AND (units_out >= 0) AND (units_sold >= 0) AND (units_sold <= units_out)))
);


--
-- Name: inventory_daily_snapshots_p202701; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.inventory_daily_snapshots_p202701 (
    snapshot_date date NOT NULL,
    inventory_id uuid NOT NULL,
    store_id uuid NOT NULL,
    branch_id uuid NOT NULL,
    product_id uuid NOT NULL,
    on_hand integer NOT NULL,
    reserved integer NOT NULL,
    available integer GENERATED ALWAYS AS ((on_hand - reserved)) STORED,
    in_transit integer,
    min_on_hand integer,
    stockout_minutes integer,
    list_price numeric(12,2) NOT NULL,
    effective_price numeric(12,2),
    unit_cost numeric(14,4),
    is_published boolean NOT NULL,
    reorder_point integer,
    units_in integer DEFAULT 0 NOT NULL,
    units_out integer DEFAULT 0 NOT NULL,
    units_sold integer DEFAULT 0 NOT NULL,
    captured_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT chk_inventory_daily_snapshots__in_transit CHECK ((in_transit >= 0)),
    CONSTRAINT chk_inventory_daily_snapshots__prices CHECK (((list_price >= (0)::numeric) AND (effective_price >= (0)::numeric) AND (unit_cost >= (0)::numeric))),
    CONSTRAINT chk_inventory_daily_snapshots__reserved CHECK ((reserved >= 0)),
    CONSTRAINT chk_inventory_daily_snapshots__stockout_minutes CHECK (((stockout_minutes >= 0) AND (stockout_minutes <= 1440))),
    CONSTRAINT chk_inventory_daily_snapshots__units CHECK (((units_in >= 0) AND (units_out >= 0) AND (units_sold >= 0) AND (units_sold <= units_out)))
);


--
-- Name: inventory_movement_reasons; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.inventory_movement_reasons (
    code character varying(40) NOT NULL,
    direction character varying(3) NOT NULL,
    counts_as_demand boolean NOT NULL,
    counts_as_shrinkage boolean DEFAULT false NOT NULL,
    requires_reference boolean DEFAULT false NOT NULL,
    description character varying(255) NOT NULL,
    active boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT chk_inventory_movement_reasons__code CHECK (((code)::text ~ '^[A-Z][A-Z0-9_]*$'::text)),
    CONSTRAINT chk_inventory_movement_reasons__direction CHECK (((direction)::text = ANY (ARRAY[('IN'::character varying)::text, ('OUT'::character varying)::text, ('ANY'::character varying)::text])))
);


--
-- Name: inventory_movements; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.inventory_movements (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    inventory_id uuid NOT NULL,
    order_detail_id uuid,
    movement_type character varying(30) NOT NULL,
    quantity integer NOT NULL,
    previous_stock integer NOT NULL,
    new_stock integer NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    deleted_at timestamp with time zone,
    version bigint DEFAULT 0 NOT NULL,
    reason_code character varying(40) NOT NULL,
    source character varying(10),
    actor_account_id uuid,
    reference_type character varying(30),
    reference_id uuid,
    unit_cost numeric(14,4),
    occurred_at timestamp with time zone DEFAULT now() NOT NULL,
    idempotency_key character varying(120),
    notes character varying(255),
    CONSTRAINT chk_inventory_movement_new CHECK ((new_stock >= 0)),
    CONSTRAINT chk_inventory_movement_previous CHECK ((previous_stock >= 0)),
    CONSTRAINT chk_inventory_movement_quantity CHECK ((quantity > 0)),
    CONSTRAINT chk_inventory_movements__balance CHECK ((new_stock = (previous_stock +
CASE movement_type
    WHEN 'IN'::text THEN quantity
    ELSE (- quantity)
END))),
    CONSTRAINT chk_inventory_movements__reference_pair CHECK (((reference_type IS NULL) = (reference_id IS NULL))),
    CONSTRAINT chk_inventory_movements__reference_type CHECK (((reference_type)::text = ANY (ARRAY[('ORDER_DETAIL'::character varying)::text, ('PURCHASE_RECEIPT_ITEM'::character varying)::text, ('TRANSFER_ITEM'::character varying)::text, ('RETURN_ITEM'::character varying)::text, ('SYNC_RUN'::character varying)::text, ('IMPORT_JOB'::character varying)::text, ('STOCK_COUNT'::character varying)::text]))),
    CONSTRAINT chk_inventory_movements__source CHECK (((source)::text = ANY (ARRAY[('USER'::character varying)::text, ('ORDER'::character varying)::text, ('ERP'::character varying)::text, ('CSV'::character varying)::text, ('JOB'::character varying)::text, ('SYSTEM'::character varying)::text]))),
    CONSTRAINT chk_inventory_movements__type CHECK (((movement_type)::text = ANY (ARRAY[('IN'::character varying)::text, ('OUT'::character varying)::text]))),
    CONSTRAINT chk_inventory_movements__unit_cost CHECK ((unit_cost >= (0)::numeric))
);


--
-- Name: COLUMN inventory_movements.reason_code; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.inventory_movements.reason_code IS 'Motivo tipificado. NOT NULL en la contracción A5.';


--
-- Name: inventory_price_history; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.inventory_price_history (
    id bigint NOT NULL,
    inventory_id uuid NOT NULL,
    store_id uuid NOT NULL,
    branch_id uuid NOT NULL,
    product_id uuid NOT NULL,
    list_price numeric(12,2) NOT NULL,
    unit_cost numeric(14,4),
    currency character(3) DEFAULT 'COP'::bpchar NOT NULL,
    vat_rate numeric(5,4),
    price_includes_vat boolean DEFAULT true NOT NULL,
    gross_margin_rate numeric(9,4) GENERATED ALWAYS AS (
CASE
    WHEN ((list_price > (0)::numeric) AND (unit_cost IS NOT NULL)) THEN GREATEST('-9999.9999'::numeric, round((((list_price / ((1)::numeric +
    CASE
        WHEN price_includes_vat THEN COALESCE(vat_rate, (0)::numeric)
        ELSE (0)::numeric
    END)) - unit_cost) / (list_price / ((1)::numeric +
    CASE
        WHEN price_includes_vat THEN COALESCE(vat_rate, (0)::numeric)
        ELSE (0)::numeric
    END))), 4))
    ELSE NULL::numeric
END) STORED,
    valid_from timestamp with time zone NOT NULL,
    valid_to timestamp with time zone,
    change_source character varying(20) NOT NULL,
    changed_by_account_id uuid,
    change_reason character varying(255),
    prediction_id bigint,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT chk_inventory_price_history__change_source CHECK (((change_source)::text = ANY (ARRAY[('INITIAL_LOAD'::character varying)::text, ('MANUAL'::character varying)::text, ('CSV_IMPORT'::character varying)::text, ('ERP_SYNC'::character varying)::text, ('PRICE_RULE'::character varying)::text, ('MODEL_SUGGESTION'::character varying)::text, ('PURCHASE_RECEIPT'::character varying)::text]))),
    CONSTRAINT chk_inventory_price_history__currency CHECK ((currency ~ '^[A-Z]{3}$'::text)),
    CONSTRAINT chk_inventory_price_history__list_price CHECK ((list_price >= (0)::numeric)),
    CONSTRAINT chk_inventory_price_history__unit_cost CHECK ((unit_cost >= (0)::numeric)),
    CONSTRAINT chk_inventory_price_history__validity CHECK (((valid_to IS NULL) OR (valid_to > valid_from))),
    CONSTRAINT chk_inventory_price_history__vat_rate CHECK (((vat_rate >= (0)::numeric) AND (vat_rate <= (1)::numeric)))
);


--
-- Name: TABLE inventory_price_history; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.inventory_price_history IS 'Precio de lista y costo por inventario con validez temporal. Retención indefinida.';


--
-- Name: inventory_price_history_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.inventory_price_history ALTER COLUMN id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.inventory_price_history_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: inventory_reorder_policies; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.inventory_reorder_policies (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    inventory_id uuid NOT NULL,
    store_id uuid NOT NULL,
    reorder_point integer NOT NULL,
    safety_stock integer DEFAULT 0 NOT NULL,
    reorder_quantity integer,
    max_stock integer,
    review_period_days smallint,
    source character varying(20) NOT NULL,
    prediction_id bigint,
    model_version_id uuid,
    valid_from timestamp with time zone DEFAULT now() NOT NULL,
    valid_to timestamp with time zone,
    created_by_account_id uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT chk_inventory_reorder_policies__max_stock CHECK (((max_stock IS NULL) OR (max_stock >= reorder_point))),
    CONSTRAINT chk_inventory_reorder_policies__model_trace CHECK ((((source)::text <> 'MODEL_SUGGESTION'::text) OR (model_version_id IS NOT NULL))),
    CONSTRAINT chk_inventory_reorder_policies__reorder_point CHECK ((reorder_point >= 0)),
    CONSTRAINT chk_inventory_reorder_policies__reorder_quantity CHECK ((reorder_quantity > 0)),
    CONSTRAINT chk_inventory_reorder_policies__review_period CHECK ((review_period_days > 0)),
    CONSTRAINT chk_inventory_reorder_policies__safety_stock CHECK ((safety_stock >= 0)),
    CONSTRAINT chk_inventory_reorder_policies__source CHECK (((source)::text = ANY (ARRAY[('MANUAL'::character varying)::text, ('RULE'::character varying)::text, ('MODEL_SUGGESTION'::character varying)::text, ('ERP'::character varying)::text]))),
    CONSTRAINT chk_inventory_reorder_policies__validity CHECK (((valid_to IS NULL) OR (valid_to > valid_from)))
);


--
-- Name: locations; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.locations (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    address_line character varying(255) NOT NULL,
    address_complement character varying(255),
    city character varying(150) NOT NULL,
    department character varying(150) NOT NULL,
    country character varying(100) DEFAULT 'Colombia'::character varying NOT NULL,
    postal_code character varying(20),
    latitude numeric(10,7),
    longitude numeric(10,7),
    place_id character varying(255),
    provider character varying(50) DEFAULT 'INTERNAL'::character varying NOT NULL,
    metadata jsonb DEFAULT '{}'::jsonb NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    deleted_at timestamp with time zone,
    version bigint DEFAULT 0 NOT NULL,
    municipality_code character(5),
    CONSTRAINT chk_location_latitude CHECK (((latitude IS NULL) OR ((latitude >= ('-90'::integer)::numeric) AND (latitude <= (90)::numeric)))),
    CONSTRAINT chk_location_longitude CHECK (((longitude IS NULL) OR ((longitude >= ('-180'::integer)::numeric) AND (longitude <= (180)::numeric)))),
    CONSTRAINT chk_locations__metadata_object CHECK ((jsonb_typeof(metadata) = 'object'::text))
);


--
-- Name: login_attempts; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.login_attempts (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    account_id uuid NOT NULL,
    attempted_at timestamp with time zone DEFAULT now() NOT NULL,
    successful boolean NOT NULL,
    ip_address inet NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    deleted_at timestamp with time zone,
    version bigint DEFAULT 0 NOT NULL
);


--
-- Name: make; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.make (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    name character varying(200) NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    deleted_at timestamp with time zone,
    version bigint DEFAULT 0 NOT NULL
);


--
-- Name: manufacturers; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.manufacturers (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    name character varying(100) NOT NULL,
    logo_id uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    deleted_at timestamp with time zone,
    version bigint DEFAULT 0 NOT NULL,
    approved boolean DEFAULT true NOT NULL,
    suggested_by_store_id uuid,
    CONSTRAINT chk_manufacturers__pending_has_store CHECK ((approved OR (suggested_by_store_id IS NOT NULL)))
);


--
-- Name: marketplace_searches; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.marketplace_searches (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    occurred_at timestamp with time zone DEFAULT now() NOT NULL,
    session_hash character varying(64),
    query_text character varying(200),
    query_normalized character varying(200),
    make_id uuid,
    model_id uuid,
    version_id uuid,
    vehicle_year smallint,
    category_id uuid,
    municipality_code character(5),
    results_count integer NOT NULL,
    authenticated boolean DEFAULT false NOT NULL,
    CONSTRAINT marketplace_searches_check CHECK (((query_text IS NOT NULL) OR (make_id IS NOT NULL) OR (model_id IS NOT NULL) OR (category_id IS NOT NULL))),
    CONSTRAINT marketplace_searches_results_count_check CHECK ((results_count >= 0)),
    CONSTRAINT marketplace_searches_vehicle_year_check CHECK (((vehicle_year IS NULL) OR ((vehicle_year >= 1950) AND (vehicle_year <= 2100))))
);


--
-- Name: TABLE marketplace_searches; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.marketplace_searches IS 'Búsquedas del marketplace sin datos personales (session_hash es un hash no reversible). Retención 18 meses.';


--
-- Name: model; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.model (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    make_id uuid NOT NULL,
    name character varying(100) NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    deleted_at timestamp with time zone,
    version bigint DEFAULT 0 NOT NULL
);


--
-- Name: notifications; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.notifications (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    account_id uuid NOT NULL,
    title character varying(150) NOT NULL,
    message text NOT NULL,
    read_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    deleted_at timestamp with time zone,
    version bigint DEFAULT 0 NOT NULL,
    link character varying(300),
    archived_at timestamp with time zone,
    kind character varying(30) DEFAULT 'SYSTEM'::character varying NOT NULL,
    CONSTRAINT chk_notifications__archived_after_created CHECK (((archived_at IS NULL) OR (archived_at >= created_at))),
    CONSTRAINT chk_notifications__kind CHECK (((kind)::text = ANY (ARRAY[('ORDER_STATUS'::character varying)::text, ('QUESTION'::character varying)::text, ('ANSWER'::character varying)::text, ('REVIEW_REQUEST'::character varying)::text, ('REVIEW_REPLY'::character varying)::text, ('STORE_ALERT'::character varying)::text, ('ACCOUNT_SECURITY'::character varying)::text, ('SYSTEM'::character varying)::text]))),
    CONSTRAINT chk_notifications__link CHECK (((link IS NULL) OR ((link)::text ~ '^/[^/]'::text)))
);


--
-- Name: order_addresses; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.order_addresses (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    order_id uuid NOT NULL,
    address_line character varying(255) NOT NULL,
    address_complement character varying(255),
    city character varying(150) NOT NULL,
    department character varying(150) NOT NULL,
    country character varying(100) DEFAULT 'Colombia'::character varying NOT NULL,
    postal_code character varying(20),
    latitude numeric(10,7),
    longitude numeric(10,7),
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    deleted_at timestamp with time zone,
    version bigint DEFAULT 0 NOT NULL,
    municipality_code character(5)
);


--
-- Name: order_attributions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.order_attributions (
    order_id uuid NOT NULL,
    session_id uuid,
    anonymous_id uuid,
    first_touch_at timestamp with time zone,
    first_utm_source character varying(100),
    first_utm_medium character varying(100),
    first_utm_campaign character varying(150),
    first_utm_term character varying(150),
    first_utm_content character varying(150),
    first_referrer_host character varying(255),
    first_landing_path character varying(500),
    last_touch_at timestamp with time zone,
    last_utm_source character varying(100),
    last_utm_medium character varying(100),
    last_utm_campaign character varying(150),
    last_utm_term character varying(150),
    last_utm_content character varying(150),
    last_referrer_host character varying(255),
    device_type character varying(10),
    os_family character varying(30),
    browser_family character varying(30),
    touches_count smallint,
    attribution_window_days smallint DEFAULT 30 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT chk_order_attributions__device_type CHECK (((device_type)::text = ANY (ARRAY[('DESKTOP'::character varying)::text, ('MOBILE'::character varying)::text, ('TABLET'::character varying)::text, ('OTHER'::character varying)::text, ('UNKNOWN'::character varying)::text]))),
    CONSTRAINT chk_order_attributions__landing_no_query CHECK (((first_landing_path IS NULL) OR ((first_landing_path)::text !~ '\?(?!(utm_[a-z]+=[^&]*&?)+$)'::text))),
    CONSTRAINT chk_order_attributions__touch_order CHECK (((first_touch_at IS NULL) OR (last_touch_at IS NULL) OR (last_touch_at >= first_touch_at))),
    CONSTRAINT chk_order_attributions__touches CHECK ((touches_count >= 0)),
    CONSTRAINT chk_order_attributions__window CHECK (((attribution_window_days >= 1) AND (attribution_window_days <= 365)))
);


--
-- Name: order_details; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.order_details (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    order_id uuid NOT NULL,
    sale_id uuid NOT NULL,
    inventory_id uuid NOT NULL,
    units integer NOT NULL,
    unit_price numeric(12,2) NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    deleted_at timestamp with time zone,
    version bigint DEFAULT 0 NOT NULL,
    product_id uuid NOT NULL,
    product_name_snapshot character varying(200),
    sku_snapshot character varying(100),
    category_id_snapshot uuid,
    list_unit_price numeric(12,2),
    discount_amount numeric(12,2) DEFAULT 0 NOT NULL,
    promotion_id uuid,
    unit_cost_snapshot numeric(14,4),
    vat_rate numeric(5,4),
    compatibility_status_shown character varying(20),
    customer_vehicle_id uuid,
    CONSTRAINT chk_order_detail_price CHECK ((unit_price >= (0)::numeric)),
    CONSTRAINT chk_order_detail_units CHECK ((units > 0)),
    CONSTRAINT chk_order_details__compatibility_status_shown CHECK (((compatibility_status_shown)::text = ANY (ARRAY[('CONFIRMED'::character varying)::text, ('SELLER_DECLARED'::character varying)::text, ('SUGGESTED'::character varying)::text, ('UNKNOWN'::character varying)::text]))),
    CONSTRAINT chk_order_details__discount_amount CHECK ((discount_amount >= (0)::numeric)),
    CONSTRAINT chk_order_details__list_unit_price CHECK ((list_unit_price >= (0)::numeric)),
    CONSTRAINT chk_order_details__unit_cost_snapshot CHECK ((unit_cost_snapshot >= (0)::numeric)),
    CONSTRAINT chk_order_details__vat_rate CHECK (((vat_rate >= (0)::numeric) AND (vat_rate <= (1)::numeric)))
);


--
-- Name: order_invoices; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.order_invoices (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    sale_id uuid NOT NULL,
    storage_path character varying(500) NOT NULL,
    file_name character varying(255) NOT NULL,
    content_type character varying(100) DEFAULT 'application/pdf'::character varying NOT NULL,
    size_bytes integer NOT NULL,
    uploaded_by uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    deleted_at timestamp with time zone,
    version bigint DEFAULT 0 NOT NULL,
    CONSTRAINT chk_order_invoices__content_type CHECK (((content_type)::text = 'application/pdf'::text)),
    CONSTRAINT chk_order_invoices__file_name CHECK ((btrim((file_name)::text) <> ''::text)),
    CONSTRAINT chk_order_invoices__size CHECK (((size_bytes > 0) AND (size_bytes <= 5242880)))
);


--
-- Name: order_status_history; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.order_status_history (
    id bigint NOT NULL,
    order_id uuid NOT NULL,
    from_status character varying(50),
    to_status character varying(50) NOT NULL,
    changed_at timestamp with time zone DEFAULT now() NOT NULL,
    actor_type character varying(10) NOT NULL,
    actor_account_id uuid,
    reason_code character varying(40),
    notes character varying(255),
    CONSTRAINT chk_order_status_history__actor_type CHECK (((actor_type)::text = ANY (ARRAY[('CUSTOMER'::character varying)::text, ('STORE'::character varying)::text, ('PLATFORM'::character varying)::text, ('SYSTEM'::character varying)::text, ('PROVIDER'::character varying)::text]))),
    CONSTRAINT chk_order_status_history__other_notes CHECK ((((reason_code)::text IS DISTINCT FROM 'OTHER'::text) OR (notes IS NOT NULL))),
    CONSTRAINT chk_order_status_history__transition CHECK (((from_status)::text IS DISTINCT FROM (to_status)::text))
);


--
-- Name: order_status_history_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.order_status_history ALTER COLUMN id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.order_status_history_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: orders_order_number_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.orders ALTER COLUMN order_number ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.orders_order_number_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: outbox_events; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.outbox_events (
    id uuid NOT NULL,
    type text NOT NULL,
    aggregate_id text NOT NULL,
    payload jsonb NOT NULL,
    attempts integer DEFAULT 0 NOT NULL,
    next_attempt_at timestamp with time zone DEFAULT now() NOT NULL,
    status text DEFAULT 'PENDING'::text NOT NULL,
    last_error text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    processed_at timestamp with time zone,
    CONSTRAINT outbox_events_aggregate_id_check CHECK (((length(aggregate_id) >= 1) AND (length(aggregate_id) <= 200))),
    CONSTRAINT outbox_events_attempts_check CHECK ((attempts >= 0)),
    CONSTRAINT outbox_events_last_error_check CHECK (((last_error IS NULL) OR (length(last_error) <= 2000))),
    CONSTRAINT outbox_events_status_check CHECK ((status = ANY (ARRAY['PENDING'::text, 'DONE'::text, 'DEAD'::text]))),
    CONSTRAINT outbox_events_type_check CHECK (((length(type) >= 1) AND (length(type) <= 100)))
);


--
-- Name: TABLE outbox_events; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.outbox_events IS 'Eventos salientes con reintento (fundación T3); los escribe el backend en la transacción del llamador.';


--
-- Name: payment_events; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.payment_events (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    payment_id uuid NOT NULL,
    payment_status_id uuid NOT NULL,
    message character varying(255),
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    deleted_at timestamp with time zone,
    version bigint DEFAULT 0 NOT NULL,
    from_status_id uuid,
    source character varying(20),
    provider_event_id character varying(150),
    provider_status character varying(50),
    occurred_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT chk_payment_events__source CHECK (((source)::text = ANY (ARRAY[('CHECKOUT'::character varying)::text, ('WEBHOOK'::character varying)::text, ('RECONCILIATION'::character varying)::text, ('ADMIN'::character varying)::text, ('REDIRECT_SYNC'::character varying)::text])))
);


--
-- Name: payment_methods; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.payment_methods (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    code character varying(50) NOT NULL,
    name character varying(100) NOT NULL,
    active boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    deleted_at timestamp with time zone,
    version bigint DEFAULT 0 NOT NULL
);


--
-- Name: payment_provider_events; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.payment_provider_events (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    provider character varying(20) NOT NULL,
    environment character varying(10) NOT NULL,
    event_type character varying(60),
    checksum character varying(128),
    reference character varying(100),
    provider_transaction_id character varying(100),
    provider_status character varying(30),
    amount_in_cents bigint,
    currency character varying(3),
    source character varying(20) NOT NULL,
    outcome character varying(30) NOT NULL,
    payload jsonb DEFAULT '{}'::jsonb NOT NULL,
    received_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT chk_payment_provider_events__amount CHECK ((amount_in_cents >= 0)),
    CONSTRAINT chk_payment_provider_events__currency CHECK (((currency)::text ~ '^[A-Z]{3}$'::text)),
    CONSTRAINT chk_payment_provider_events__environment CHECK (((environment)::text = ANY (ARRAY[('SANDBOX'::character varying)::text, ('PRODUCTION'::character varying)::text]))),
    CONSTRAINT chk_payment_provider_events__outcome CHECK (((outcome)::text = ANY (ARRAY[('APPLIED'::character varying)::text, ('DUPLICATE'::character varying)::text, ('IGNORED'::character varying)::text, ('REJECTED_MISMATCH'::character varying)::text, ('UNKNOWN_REFERENCE'::character varying)::text]))),
    CONSTRAINT chk_payment_provider_events__payload CHECK (((jsonb_typeof(payload) = 'object'::text) AND (pg_column_size(payload) <= 32768))),
    CONSTRAINT chk_payment_provider_events__provider CHECK (((provider)::text = ANY (ARRAY[('WOMPI'::character varying)::text, ('SIMULATED'::character varying)::text]))),
    CONSTRAINT chk_payment_provider_events__source CHECK (((source)::text = ANY (ARRAY[('WEBHOOK'::character varying)::text, ('REDIRECT_SYNC'::character varying)::text, ('RECONCILIATION'::character varying)::text])))
);


--
-- Name: TABLE payment_provider_events; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.payment_provider_events IS 'Eventos con firma válida y consultas a proveedores de pago (Wompi), aplicados o no. Solo inserción. payload: solo la lista blanca de campos del backend (sin datos del comprador ni de tarjeta). Retención: purge_payment_provider_events.';


--
-- Name: payment_risk_assessments; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.payment_risk_assessments (
    id bigint NOT NULL,
    payment_id uuid NOT NULL,
    order_id uuid NOT NULL,
    assessed_at timestamp with time zone DEFAULT now() NOT NULL,
    stage character varying(20) NOT NULL,
    risk_score numeric(6,5),
    provider_risk_score numeric(6,5),
    decision character varying(10) NOT NULL,
    rules_triggered text[] DEFAULT '{}'::text[] NOT NULL,
    signals jsonb DEFAULT '{}'::jsonb NOT NULL,
    model_version_id uuid,
    ip_address inet,
    device_hash character(64),
    outcome character varying(20),
    outcome_at timestamp with time zone,
    outcome_source character varying(20),
    reviewed_by_account_id uuid,
    CONSTRAINT chk_payment_risk_assessments__decision CHECK (((decision)::text = ANY (ARRAY[('ALLOW'::character varying)::text, ('REVIEW'::character varying)::text, ('DENY'::character varying)::text]))),
    CONSTRAINT chk_payment_risk_assessments__device_hash CHECK ((device_hash ~ '^[0-9a-f]{64}$'::text)),
    CONSTRAINT chk_payment_risk_assessments__outcome CHECK (((outcome)::text = ANY (ARRAY[('LEGIT'::character varying)::text, ('FRAUD_CONFIRMED'::character varying)::text, ('CHARGEBACK'::character varying)::text, ('FRIENDLY_FRAUD'::character varying)::text, ('UNKNOWN'::character varying)::text]))),
    CONSTRAINT chk_payment_risk_assessments__outcome_complete CHECK ((((outcome IS NULL) = (outcome_at IS NULL)) AND ((outcome IS NULL) = (outcome_source IS NULL)))),
    CONSTRAINT chk_payment_risk_assessments__outcome_source CHECK (((outcome_source)::text = ANY (ARRAY[('PROVIDER'::character varying)::text, ('MANUAL_REVIEW'::character varying)::text, ('CHARGEBACK_NOTICE'::character varying)::text, ('TIMEOUT'::character varying)::text]))),
    CONSTRAINT chk_payment_risk_assessments__scores CHECK (((risk_score >= (0)::numeric) AND (risk_score <= (1)::numeric) AND ((provider_risk_score >= (0)::numeric) AND (provider_risk_score <= (1)::numeric)))),
    CONSTRAINT chk_payment_risk_assessments__signals CHECK (((jsonb_typeof(signals) = 'object'::text) AND (pg_column_size(signals) <= 4096))),
    CONSTRAINT chk_payment_risk_assessments__stage CHECK (((stage)::text = ANY (ARRAY[('PRE_AUTHORIZATION'::character varying)::text, ('POST_AUTHORIZATION'::character varying)::text, ('MANUAL_REVIEW'::character varying)::text])))
);


--
-- Name: payment_risk_assessments_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.payment_risk_assessments ALTER COLUMN id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.payment_risk_assessments_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: payment_statuses; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.payment_statuses (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    code character varying(50) NOT NULL,
    description character varying(255),
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    deleted_at timestamp with time zone,
    version bigint DEFAULT 0 NOT NULL
);


--
-- Name: payments; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.payments (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    order_id uuid NOT NULL,
    payment_method_id uuid NOT NULL,
    payment_status_id uuid NOT NULL,
    provider character varying(50) DEFAULT 'SIMULATED'::character varying NOT NULL,
    provider_reference character varying(150),
    amount numeric(12,2) NOT NULL,
    currency character varying(3) DEFAULT 'COP'::character varying NOT NULL,
    paid_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    deleted_at timestamp with time zone,
    version bigint DEFAULT 0 NOT NULL,
    idempotency_key character varying(100),
    attempt_number smallint DEFAULT 1 NOT NULL,
    environment character varying(10) DEFAULT 'SANDBOX'::character varying NOT NULL,
    failure_code character varying(50),
    failure_message character varying(255),
    failed_at timestamp with time zone,
    refunded_amount numeric(12,2) DEFAULT 0 NOT NULL,
    provider_transaction_id character varying(100),
    provider_status character varying(30),
    expires_at timestamp with time zone,
    requires_manual_refund boolean DEFAULT false NOT NULL,
    CONSTRAINT chk_payment_amount CHECK ((amount >= (0)::numeric)),
    CONSTRAINT chk_payments__amount_positive CHECK ((amount > (0)::numeric)),
    CONSTRAINT chk_payments__attempt_number CHECK ((attempt_number >= 1)),
    CONSTRAINT chk_payments__currency CHECK (((currency)::text ~ '^[A-Z]{3}$'::text)),
    CONSTRAINT chk_payments__environment CHECK (((environment)::text = ANY (ARRAY[('SANDBOX'::character varying)::text, ('PRODUCTION'::character varying)::text]))),
    CONSTRAINT chk_payments__provider_status_format CHECK (((provider_status)::text ~ '^[A-Z_]{1,30}$'::text)),
    CONSTRAINT chk_payments__refunded_amount CHECK (((refunded_amount >= (0)::numeric) AND (refunded_amount <= amount)))
);


--
-- Name: permissions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.permissions (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    code character varying(100) NOT NULL,
    description character varying(255) NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    deleted_at timestamp with time zone,
    version bigint DEFAULT 0 NOT NULL
);


--
-- Name: person_addresses; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.person_addresses (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    person_id uuid NOT NULL,
    location_id uuid NOT NULL,
    label character varying(100) DEFAULT 'Principal'::character varying NOT NULL,
    is_default boolean DEFAULT false NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    deleted_at timestamp with time zone,
    version bigint DEFAULT 0 NOT NULL
);


--
-- Name: person_consents; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.person_consents (
    id bigint NOT NULL,
    person_id uuid NOT NULL,
    purpose_code character varying(40) NOT NULL,
    granted boolean NOT NULL,
    policy_version character varying(20) NOT NULL,
    channel character varying(20) NOT NULL,
    evidence jsonb DEFAULT '{}'::jsonb NOT NULL,
    ip_address inet,
    user_agent character varying(500),
    recorded_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT chk_person_consents__channel CHECK (((channel)::text = ANY (ARRAY[('WEB'::character varying)::text, ('APP'::character varying)::text, ('EMAIL'::character varying)::text, ('SUPPORT'::character varying)::text, ('IMPORT'::character varying)::text]))),
    CONSTRAINT chk_person_consents__evidence CHECK (((jsonb_typeof(evidence) = 'object'::text) AND (pg_column_size(evidence) <= 2048)))
);


--
-- Name: person_consents_current; Type: VIEW; Schema: public; Owner: -
--

CREATE VIEW public.person_consents_current WITH (security_invoker='true') AS
 SELECT DISTINCT ON (person_id, purpose_code) person_id,
    purpose_code,
    granted,
    policy_version,
    recorded_at
   FROM public.person_consents
  ORDER BY person_id, purpose_code, recorded_at DESC, id DESC;


--
-- Name: person_consents_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.person_consents ALTER COLUMN id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.person_consents_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: persons; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.persons (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    name character varying(100) NOT NULL,
    surname character varying(100) NOT NULL,
    identification character varying(20) NOT NULL,
    date_birth date NOT NULL,
    number_phone character varying(20) NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    deleted_at timestamp with time zone,
    version bigint DEFAULT 0 NOT NULL,
    CONSTRAINT chk_persons__date_birth_min CHECK ((date_birth >= '1900-01-01'::date)),
    CONSTRAINT chk_persons__number_phone_format CHECK ((((number_phone)::text ~ '^\+?[0-9 ().-]+$'::text) AND ((length(regexp_replace((number_phone)::text, '[^0-9]'::text, ''::text, 'g'::text)) >= 7) AND (length(regexp_replace((number_phone)::text, '[^0-9]'::text, ''::text, 'g'::text)) <= 15))))
);


--
-- Name: platform_permissions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.platform_permissions (
    code character varying(60) NOT NULL,
    description character varying(255) NOT NULL,
    sort_order smallint DEFAULT 0 NOT NULL,
    CONSTRAINT platform_permissions_code_check CHECK (((code)::text ~ '^PLATFORM_[A-Z_]+$'::text))
);


--
-- Name: platform_role_permissions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.platform_role_permissions (
    role_id uuid NOT NULL,
    permission_code character varying(60) NOT NULL
);


--
-- Name: platform_roles; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.platform_roles (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    code character varying(60) NOT NULL,
    name character varying(100) NOT NULL,
    description character varying(255),
    is_system boolean DEFAULT false NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    deleted_at timestamp with time zone,
    CONSTRAINT platform_roles_code_check CHECK (((code)::text ~ '^[A-Z][A-Z0-9_]*$'::text))
);


--
-- Name: platform_staff; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.platform_staff (
    account_id uuid NOT NULL,
    role_id uuid NOT NULL,
    active boolean DEFAULT true NOT NULL,
    created_by_account_id uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    deleted_at timestamp with time zone
);


--
-- Name: product_associations; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.product_associations (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    store_id uuid,
    antecedent_product_id uuid NOT NULL,
    consequent_product_id uuid NOT NULL,
    support numeric(9,6) NOT NULL,
    confidence numeric(9,6) NOT NULL,
    lift numeric(12,6) NOT NULL,
    source character varying(20) NOT NULL,
    computed_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT product_associations_check CHECK ((antecedent_product_id <> consequent_product_id)),
    CONSTRAINT product_associations_confidence_check CHECK (((confidence >= (0)::numeric) AND (confidence <= (1)::numeric))),
    CONSTRAINT product_associations_lift_check CHECK ((lift >= (0)::numeric)),
    CONSTRAINT product_associations_source_check CHECK (((source)::text = ANY (ARRAY[('ORDERS'::character varying)::text, ('COMPATIBILITY'::character varying)::text, ('CATEGORY'::character varying)::text]))),
    CONSTRAINT product_associations_support_check CHECK (((support >= (0)::numeric) AND (support <= (1)::numeric)))
);


--
-- Name: product_images; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.product_images (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    product_id uuid NOT NULL,
    storage_path character varying(500) NOT NULL,
    content_type character varying(100) NOT NULL,
    is_main boolean DEFAULT false NOT NULL,
    display_order integer NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    deleted_at timestamp with time zone,
    version bigint DEFAULT 0 NOT NULL,
    CONSTRAINT chk_product_images__content_type CHECK (((content_type)::text = ANY (ARRAY[('image/jpeg'::character varying)::text, ('image/png'::character varying)::text, ('image/webp'::character varying)::text]))),
    CONSTRAINT product_images_display_order_check CHECK ((display_order >= 0))
);


--
-- Name: product_questions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.product_questions (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    product_id uuid NOT NULL,
    store_id uuid NOT NULL,
    person_id uuid NOT NULL,
    question text NOT NULL,
    answer text,
    answered_at timestamp with time zone,
    answered_by uuid,
    hidden_at timestamp with time zone,
    hidden_reason character varying(200),
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    deleted_at timestamp with time zone,
    version bigint DEFAULT 0 NOT NULL,
    CONSTRAINT chk_pq__answer CHECK ((char_length(answer) <= 1000)),
    CONSTRAINT chk_pq__answer_pair CHECK (((answer IS NULL) = (answered_at IS NULL))),
    CONSTRAINT chk_pq__question CHECK (((char_length(question) >= 10) AND (char_length(question) <= 300)))
);


--
-- Name: product_review_aspects; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.product_review_aspects (
    review_id uuid NOT NULL,
    aspect character varying(20) NOT NULL,
    rating smallint NOT NULL,
    CONSTRAINT chk_pra__aspect CHECK (((aspect)::text = ANY (ARRAY[('QUALITY'::character varying)::text, ('FIT'::character varying)::text, ('AS_DESCRIBED'::character varying)::text, ('VALUE'::character varying)::text, ('INSTALL'::character varying)::text]))),
    CONSTRAINT chk_pra__rating CHECK (((rating >= 1) AND (rating <= 5)))
);


--
-- Name: product_reviews; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.product_reviews (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    product_id uuid NOT NULL,
    store_id uuid NOT NULL,
    person_id uuid NOT NULL,
    order_id uuid NOT NULL,
    rating smallint NOT NULL,
    comment text,
    reply text,
    replied_at timestamp with time zone,
    replied_by uuid,
    hidden_at timestamp with time zone,
    hidden_reason character varying(200),
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    deleted_at timestamp with time zone,
    version bigint DEFAULT 0 NOT NULL,
    CONSTRAINT chk_pr__comment CHECK ((char_length(comment) <= 1000)),
    CONSTRAINT chk_pr__rating CHECK (((rating >= 1) AND (rating <= 5))),
    CONSTRAINT chk_pr__reply CHECK ((char_length(reply) <= 1000)),
    CONSTRAINT chk_pr__reply_pair CHECK (((reply IS NULL) = (replied_at IS NULL)))
);


--
-- Name: product_vehicle_rules; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.product_vehicle_rules (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    product_id uuid NOT NULL,
    make_id uuid NOT NULL,
    model_id uuid,
    version_id uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    deleted_at timestamp with time zone,
    version bigint DEFAULT 0 NOT NULL,
    CONSTRAINT chk_product_vehicle_rules__version_needs_model CHECK (((version_id IS NULL) OR (model_id IS NOT NULL)))
);


--
-- Name: products; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.products (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    store_id uuid,
    name character varying(200) NOT NULL,
    description text,
    sku character varying(100),
    part_number character varying(50),
    manufacturer_id uuid NOT NULL,
    category_id uuid NOT NULL,
    state_id uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    deleted_at timestamp with time zone,
    attributes jsonb DEFAULT '{}'::jsonb NOT NULL,
    version bigint DEFAULT 0 NOT NULL,
    search_vector tsvector GENERATED ALWAYS AS (((setweight(to_tsvector('spanish'::regconfig, public.immutable_unaccent((COALESCE(name, ''::character varying))::text)), 'A'::"char") || setweight(to_tsvector('simple'::regconfig, public.immutable_unaccent((((COALESCE(part_number, ''::character varying))::text || ' '::text) || (COALESCE(sku, ''::character varying))::text))), 'A'::"char")) || setweight(to_tsvector('spanish'::regconfig, public.immutable_unaccent("left"(COALESCE(description, ''::text), 20000))), 'C'::"char"))) STORED,
    part_number_normalized character varying(50) GENERATED ALWAYS AS (NULLIF(upper(regexp_replace((part_number)::text, '[^A-Za-z0-9]'::text, ''::text, 'g'::text)), ''::text)) STORED,
    is_universal boolean DEFAULT false NOT NULL,
    CONSTRAINT chk_products__attributes_object CHECK ((jsonb_typeof(attributes) = 'object'::text)),
    CONSTRAINT chk_products__name_not_blank CHECK ((btrim((name)::text) <> ''::text))
);


--
-- Name: COLUMN products.search_vector; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.products.search_vector IS 'Búsqueda de texto completo: nombre (A), part_number y sku (A, simple), descripción (C). Sin acentos.';


--
-- Name: COLUMN products.part_number_normalized; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.products.part_number_normalized IS 'part_number en mayúsculas y sin separadores, para coincidencia exacta y trigram.';


--
-- Name: COLUMN products.is_universal; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.products.is_universal IS 'true = el producto no depende del vehículo y no debe tener reglas en product_vehicle_rules (lo valida el backend).';


--
-- Name: promotion_exposures; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.promotion_exposures (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    promotion_id uuid NOT NULL,
    person_id uuid,
    session_hash character varying(64),
    product_id uuid NOT NULL,
    shown_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT promotion_exposures_check CHECK (((person_id IS NOT NULL) OR (session_hash IS NOT NULL)))
);


--
-- Name: TABLE promotion_exposures; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.promotion_exposures IS 'Exposición de promociones con audiencia (solo inserción). Retención 18 meses.';


--
-- Name: promotions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.promotions (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    scope character varying(20) NOT NULL,
    store_id uuid,
    name character varying(120) NOT NULL,
    target_type character varying(20) NOT NULL,
    target_id uuid,
    attribute_key character varying(100),
    attribute_value character varying(255),
    attribute_operator character varying(20),
    discount_type character varying(20) NOT NULL,
    discount_value numeric(12,2) NOT NULL,
    starts_at timestamp with time zone NOT NULL,
    ends_at timestamp with time zone NOT NULL,
    enabled boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    deleted_at timestamp with time zone,
    version bigint DEFAULT 0 NOT NULL,
    audience character varying(20) DEFAULT 'ALL'::character varying NOT NULL,
    target_key character varying(30),
    CONSTRAINT chk_promotions__attribute_operator_enum CHECK (((attribute_operator IS NULL) OR ((attribute_operator)::text = ANY (ARRAY[('EQUALS'::character varying)::text, ('CONTAINS'::character varying)::text])))),
    CONSTRAINT chk_promotions__discount_type_enum CHECK (((discount_type)::text = ANY (ARRAY[('PERCENTAGE'::character varying)::text, ('FIXED_AMOUNT'::character varying)::text]))),
    CONSTRAINT chk_promotions__scope_enum CHECK (((scope)::text = ANY (ARRAY[('STORE'::character varying)::text, ('PLATFORM'::character varying)::text]))),
    CONSTRAINT chk_promotions__target_id CHECK (((((target_type)::text = 'ALL'::text) AND ((scope)::text = 'PLATFORM'::text) AND (target_id IS NULL)) OR (((target_type)::text = 'ATTRIBUTE'::text) AND (target_id IS NULL)) OR (((target_type)::text = ANY (ARRAY[('PRODUCT'::character varying)::text, ('CATEGORY'::character varying)::text, ('MANUFACTURER'::character varying)::text])) AND (target_id IS NOT NULL)) OR (((target_type)::text = 'STORE'::text) AND ((((scope)::text = 'PLATFORM'::text) AND (target_id IS NOT NULL)) OR (((scope)::text = 'STORE'::text) AND ((target_id IS NULL) OR (target_id = store_id))))) OR (((target_type)::text = 'SERVICE'::text) AND ((scope)::text = 'STORE'::text) AND (target_id IS NOT NULL)) OR (((target_type)::text = 'SERVICE_CATEGORY'::text) AND (target_id IS NULL)))),
    CONSTRAINT chk_promotions__target_key CHECK (((((target_type)::text = 'SERVICE_CATEGORY'::text) AND ((target_key)::text = ANY (ARRAY[('MECHANICS'::character varying)::text, ('ELECTRICAL'::character varying)::text, ('ALIGNMENT_BALANCING'::character varying)::text, ('TIRES'::character varying)::text, ('LUBRICATION'::character varying)::text, ('BODY_PAINT'::character varying)::text, ('INSTALLATION'::character varying)::text, ('DIAGNOSTICS'::character varying)::text, ('AC'::character varying)::text, ('OTHER'::character varying)::text]))) OR (((target_type)::text <> 'SERVICE_CATEGORY'::text) AND (target_key IS NULL)))),
    CONSTRAINT chk_promotions__target_type_enum CHECK (((target_type)::text = ANY (ARRAY[('ALL'::character varying)::text, ('STORE'::character varying)::text, ('PRODUCT'::character varying)::text, ('CATEGORY'::character varying)::text, ('MANUFACTURER'::character varying)::text, ('ATTRIBUTE'::character varying)::text, ('SERVICE'::character varying)::text, ('SERVICE_CATEGORY'::character varying)::text]))),
    CONSTRAINT chk_promotions_attribute CHECK (((((target_type)::text = 'ATTRIBUTE'::text) AND (attribute_key IS NOT NULL) AND (attribute_value IS NOT NULL)) OR (((target_type)::text <> 'ATTRIBUTE'::text) AND (attribute_key IS NULL) AND (attribute_value IS NULL) AND (attribute_operator IS NULL)))),
    CONSTRAINT chk_promotions_dates CHECK ((ends_at > starts_at)),
    CONSTRAINT chk_promotions_discount CHECK (((discount_value > (0)::numeric) AND (((discount_type)::text <> 'PERCENTAGE'::text) OR (discount_value <= (100)::numeric)))),
    CONSTRAINT chk_promotions_scope_store CHECK (((((scope)::text = 'STORE'::text) AND (store_id IS NOT NULL)) OR (((scope)::text = 'PLATFORM'::text) AND (store_id IS NULL)))),
    CONSTRAINT promotions_audience_check CHECK (((audience)::text = ANY (ARRAY[('ALL'::character varying)::text, ('PLATFORM_FREQUENT'::character varying)::text, ('STORE_FREQUENT'::character varying)::text, ('STORE_AT_RISK'::character varying)::text, ('STORE_NEW'::character varying)::text, ('STORE_DORMANT'::character varying)::text])))
);


--
-- Name: receipts; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.receipts (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    order_id uuid NOT NULL,
    payment_id uuid NOT NULL,
    receipt_number character varying(100) NOT NULL,
    issued_at timestamp with time zone DEFAULT now() NOT NULL,
    total numeric(12,2) NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    deleted_at timestamp with time zone,
    version bigint DEFAULT 0 NOT NULL,
    CONSTRAINT chk_receipt_total CHECK ((total >= (0)::numeric))
);


--
-- Name: return_reasons; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.return_reasons (
    code character varying(40) NOT NULL,
    fault_party character varying(15) NOT NULL,
    applies_to character varying(10) NOT NULL,
    is_fitment_related boolean DEFAULT false NOT NULL,
    description character varying(255) NOT NULL,
    active boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT chk_return_reasons__applies_to CHECK (((applies_to)::text = ANY (ARRAY[('RETURN'::character varying)::text, ('WARRANTY'::character varying)::text, ('BOTH'::character varying)::text]))),
    CONSTRAINT chk_return_reasons__fault_party CHECK (((fault_party)::text = ANY (ARRAY[('CUSTOMER'::character varying)::text, ('STORE'::character varying)::text, ('CARRIER'::character varying)::text, ('MANUFACTURER'::character varying)::text, ('PLATFORM'::character varying)::text, ('UNKNOWN'::character varying)::text])))
);


--
-- Name: return_request_items; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.return_request_items (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    return_request_id uuid NOT NULL,
    order_detail_id uuid NOT NULL,
    units integer NOT NULL,
    item_condition character varying(20),
    restocked boolean DEFAULT false NOT NULL,
    inventory_movement_id uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT chk_return_request_items__condition CHECK (((item_condition)::text = ANY (ARRAY[('SEALED'::character varying)::text, ('OPENED'::character varying)::text, ('INSTALLED'::character varying)::text, ('DAMAGED'::character varying)::text, ('DEFECTIVE'::character varying)::text]))),
    CONSTRAINT chk_return_request_items__restocked CHECK (((NOT restocked) OR (inventory_movement_id IS NOT NULL))),
    CONSTRAINT chk_return_request_items__units CHECK ((units > 0))
);


--
-- Name: return_requests; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.return_requests (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    request_number bigint NOT NULL,
    order_id uuid NOT NULL,
    sale_id uuid NOT NULL,
    store_id uuid NOT NULL,
    person_id uuid NOT NULL,
    request_type character varying(10) NOT NULL,
    reason_code character varying(40) NOT NULL,
    status character varying(20) NOT NULL,
    resolution character varying(20),
    refund_amount numeric(12,2),
    customer_vehicle_id uuid,
    odometer_km_at_failure integer,
    installed_on date,
    failed_on date,
    customer_comment text,
    claim_id uuid,
    requested_at timestamp with time zone DEFAULT now() NOT NULL,
    approved_at timestamp with time zone,
    received_at timestamp with time zone,
    resolved_at timestamp with time zone,
    resolved_by_account_id uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    deleted_at timestamp with time zone,
    version bigint DEFAULT 0 NOT NULL,
    CONSTRAINT chk_return_requests__dates CHECK (((failed_on IS NULL) OR (installed_on IS NULL) OR (failed_on >= installed_on))),
    CONSTRAINT chk_return_requests__odometer CHECK ((odometer_km_at_failure >= 0)),
    CONSTRAINT chk_return_requests__refund CHECK (((refund_amount IS NULL) OR ((refund_amount >= (0)::numeric) AND (resolution IS NOT NULL) AND (((resolution)::text = ANY (ARRAY[('REFUND'::character varying)::text, ('PARTIAL_REFUND'::character varying)::text])) OR (refund_amount = (0)::numeric))))),
    CONSTRAINT chk_return_requests__request_type CHECK (((request_type)::text = ANY (ARRAY[('RETURN'::character varying)::text, ('WARRANTY'::character varying)::text, ('EXCHANGE'::character varying)::text]))),
    CONSTRAINT chk_return_requests__resolution CHECK (((resolution)::text = ANY (ARRAY[('REFUND'::character varying)::text, ('PARTIAL_REFUND'::character varying)::text, ('REPLACEMENT'::character varying)::text, ('REPAIR'::character varying)::text, ('STORE_CREDIT'::character varying)::text, ('REJECTED'::character varying)::text]))),
    CONSTRAINT chk_return_requests__resolved CHECK ((((status)::text <> 'RESOLVED'::text) OR ((resolution IS NOT NULL) AND (resolved_at IS NOT NULL)))),
    CONSTRAINT chk_return_requests__status CHECK (((status)::text = ANY (ARRAY[('REQUESTED'::character varying)::text, ('APPROVED'::character varying)::text, ('REJECTED'::character varying)::text, ('IN_TRANSIT'::character varying)::text, ('RECEIVED'::character varying)::text, ('INSPECTED'::character varying)::text, ('RESOLVED'::character varying)::text, ('CANCELLED'::character varying)::text])))
);


--
-- Name: return_requests_request_number_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.return_requests ALTER COLUMN request_number ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.return_requests_request_number_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: return_status_history; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.return_status_history (
    id bigint NOT NULL,
    return_request_id uuid NOT NULL,
    from_status character varying(20),
    to_status character varying(20) NOT NULL,
    changed_at timestamp with time zone DEFAULT now() NOT NULL,
    actor_type character varying(10) NOT NULL,
    actor_account_id uuid,
    notes character varying(255),
    CONSTRAINT chk_return_status_history__actor_type CHECK (((actor_type)::text = ANY (ARRAY[('CUSTOMER'::character varying)::text, ('STORE'::character varying)::text, ('PLATFORM'::character varying)::text, ('SYSTEM'::character varying)::text, ('PROVIDER'::character varying)::text]))),
    CONSTRAINT chk_return_status_history__transition CHECK (((from_status)::text IS DISTINCT FROM (to_status)::text))
);


--
-- Name: return_status_history_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.return_status_history ALTER COLUMN id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.return_status_history_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: review_reminders; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.review_reminders (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    sale_id uuid NOT NULL,
    channel character varying(20) NOT NULL,
    attempt smallint NOT NULL,
    sent_at timestamp with time zone DEFAULT now() NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT chk_review_reminders__attempt CHECK (((attempt >= 1) AND (attempt <= 2))),
    CONSTRAINT chk_review_reminders__channel CHECK (((channel)::text = ANY (ARRAY[('IN_APP'::character varying)::text, ('EMAIL'::character varying)::text, ('WHATSAPP'::character varying)::text])))
);


--
-- Name: roles; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.roles (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    store_id uuid NOT NULL,
    code character varying(100) NOT NULL,
    name character varying(100) NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    deleted_at timestamp with time zone,
    version bigint DEFAULT 0 NOT NULL
);


--
-- Name: roles_collaborators; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.roles_collaborators (
    collaborator_id uuid NOT NULL,
    role_id uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    deleted_at timestamp with time zone
);


--
-- Name: roles_permissions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.roles_permissions (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    role_id uuid NOT NULL,
    permission_id uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    deleted_at timestamp with time zone,
    version bigint DEFAULT 0 NOT NULL
);


--
-- Name: sale_status_history; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.sale_status_history (
    id bigint NOT NULL,
    sale_id uuid NOT NULL,
    store_id uuid NOT NULL,
    from_status character varying(50),
    to_status character varying(50) NOT NULL,
    changed_at timestamp with time zone DEFAULT now() NOT NULL,
    actor_type character varying(10) NOT NULL,
    actor_account_id uuid,
    reason_code character varying(40),
    notes character varying(255),
    CONSTRAINT chk_sale_status_history__actor_type CHECK (((actor_type)::text = ANY (ARRAY[('CUSTOMER'::character varying)::text, ('STORE'::character varying)::text, ('PLATFORM'::character varying)::text, ('SYSTEM'::character varying)::text, ('PROVIDER'::character varying)::text]))),
    CONSTRAINT chk_sale_status_history__other_notes CHECK ((((reason_code)::text IS DISTINCT FROM 'OTHER'::text) OR (notes IS NOT NULL))),
    CONSTRAINT chk_sale_status_history__transition CHECK (((from_status)::text IS DISTINCT FROM (to_status)::text))
);


--
-- Name: sale_status_history_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.sale_status_history ALTER COLUMN id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.sale_status_history_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: search_clicks; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.search_clicks (
    id bigint NOT NULL,
    search_id uuid NOT NULL,
    product_id uuid NOT NULL,
    "position" integer NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT search_clicks_position_check CHECK (("position" >= 0))
);


--
-- Name: search_clicks_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.search_clicks ALTER COLUMN id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.search_clicks_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: search_listings; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.search_listings (
    listing_key text NOT NULL,
    product_id uuid NOT NULL,
    branch_id uuid NOT NULL,
    store_id uuid NOT NULL,
    category_id uuid,
    category_path uuid[] DEFAULT '{}'::uuid[] NOT NULL,
    manufacturer_id uuid,
    name text NOT NULL,
    price numeric(14,2) NOT NULL,
    stock integer NOT NULL,
    has_promotion boolean DEFAULT false NOT NULL,
    city_code character(5),
    department_code character(2),
    latitude double precision,
    longitude double precision,
    store_rating numeric(2,1),
    universal boolean DEFAULT false NOT NULL,
    vehicle_make_ids uuid[] DEFAULT '{}'::uuid[] NOT NULL,
    vehicle_model_ids uuid[] DEFAULT '{}'::uuid[] NOT NULL,
    vehicle_version_ids uuid[] DEFAULT '{}'::uuid[] NOT NULL,
    year_from smallint,
    year_to smallint,
    document tsvector NOT NULL,
    search_text text NOT NULL,
    published_at timestamp with time zone NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    product_rating numeric(2,1),
    product_review_count integer DEFAULT 0 NOT NULL,
    mentioned_make_ids uuid[] DEFAULT '{}'::uuid[] NOT NULL,
    mentioned_model_ids uuid[] DEFAULT '{}'::uuid[] NOT NULL,
    CONSTRAINT chk_sl__geo CHECK (((latitude IS NULL) = (longitude IS NULL))),
    CONSTRAINT chk_sl__listing_key CHECK ((listing_key = (((product_id)::text || ':'::text) || (branch_id)::text))),
    CONSTRAINT search_listings_price_check CHECK ((price >= (0)::numeric))
);


--
-- Name: search_query_category; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.search_query_category (
    normalized_query text NOT NULL,
    category_id uuid NOT NULL,
    clicks integer DEFAULT 0 NOT NULL,
    impressions integer DEFAULT 0 NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT search_query_category_clicks_check CHECK ((clicks >= 0)),
    CONSTRAINT search_query_category_impressions_check CHECK ((impressions >= 0))
);


--
-- Name: search_services; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.search_services (
    service_key text NOT NULL,
    service_id uuid NOT NULL,
    branch_id uuid NOT NULL,
    store_id uuid NOT NULL,
    category character varying(30) NOT NULL,
    name character varying(120) NOT NULL,
    price_from numeric(14,2),
    base_price_from numeric(14,2),
    has_promotion boolean DEFAULT false NOT NULL,
    booking_enabled boolean NOT NULL,
    city_code character varying(5),
    department_code character varying(2),
    latitude double precision,
    longitude double precision,
    store_rating numeric(3,2),
    document tsvector NOT NULL,
    search_text text NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: search_suggestions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.search_suggestions (
    term text NOT NULL,
    kind character varying(20) NOT NULL,
    weight integer DEFAULT 0 NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT search_suggestions_kind_check CHECK (((kind)::text = ANY (ARRAY[('QUERY'::character varying)::text, ('CATEGORY'::character varying)::text, ('MANUFACTURER'::character varying)::text, ('VEHICLE'::character varying)::text]))),
    CONSTRAINT search_suggestions_term_check CHECK ((term = lower(term)))
);


--
-- Name: search_synonyms; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.search_synonyms (
    term text NOT NULL,
    expands_to text[] NOT NULL,
    CONSTRAINT search_synonyms_expands_to_check CHECK ((cardinality(expands_to) > 0)),
    CONSTRAINT search_synonyms_term_check CHECK ((term = lower(term)))
);


--
-- Name: seller_application_documents; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.seller_application_documents (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    application_id uuid NOT NULL,
    document_type character varying(40) NOT NULL,
    object_path character varying(500) NOT NULL,
    original_filename character varying(255) NOT NULL,
    content_type character varying(100) NOT NULL,
    size_bytes bigint NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    deleted_at timestamp with time zone,
    version bigint DEFAULT 0 NOT NULL,
    CONSTRAINT chk_seller_application_documents__content_type CHECK (((content_type)::text = ANY (ARRAY[('application/pdf'::character varying)::text, ('image/png'::character varying)::text, ('image/jpeg'::character varying)::text]))),
    CONSTRAINT chk_seller_application_documents__max_size CHECK ((size_bytes <= 10485760)),
    CONSTRAINT seller_application_documents_document_type_check CHECK (((document_type)::text = ANY (ARRAY[('IDENTITY_DOCUMENT'::character varying)::text, ('RUT'::character varying)::text, ('LEGAL_REPRESENTATIVE_ID'::character varying)::text, ('CERTIFICATE_OF_EXISTENCE'::character varying)::text]))),
    CONSTRAINT seller_application_documents_size_bytes_check CHECK ((size_bytes > 0))
);


--
-- Name: seller_applications; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.seller_applications (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    applicant_account_id uuid NOT NULL,
    store_id uuid NOT NULL,
    plan_id uuid NOT NULL,
    selected_plan_id uuid NOT NULL,
    legal_type character varying(30) NOT NULL,
    status character varying(30) NOT NULL,
    reviewed_by uuid,
    review_notes text,
    onboarding_token_hash character varying(64),
    onboarding_token_expires_at timestamp with time zone,
    configuration_completed_at timestamp with time zone,
    trial_starts_at timestamp with time zone,
    trial_ends_at timestamp with time zone,
    paid_through timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    deleted_at timestamp with time zone,
    version bigint DEFAULT 0 NOT NULL,
    reviewed_at timestamp without time zone,
    CONSTRAINT chk_seller_applications__onboarding_token_pair CHECK (((onboarding_token_hash IS NULL) = (onboarding_token_expires_at IS NULL))),
    CONSTRAINT chk_seller_applications__trial_period CHECK (((trial_starts_at IS NULL) OR (trial_ends_at IS NULL) OR (trial_ends_at > trial_starts_at))),
    CONSTRAINT seller_applications_legal_type_check CHECK (((legal_type)::text = ANY (ARRAY[('NATURAL_PERSON'::character varying)::text, ('LEGAL_ENTITY'::character varying)::text]))),
    CONSTRAINT seller_applications_status_check CHECK (((status)::text = ANY (ARRAY[('PENDING_REVIEW'::character varying)::text, ('CONFIGURATION_PENDING'::character varying)::text, ('REJECTED'::character varying)::text, ('ACTIVE'::character varying)::text])))
);


--
-- Name: seller_collaborator_invitations; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.seller_collaborator_invitations (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    store_id uuid NOT NULL,
    invited_by_account_id uuid NOT NULL,
    role_id uuid NOT NULL,
    email character varying(100) NOT NULL,
    token_hash character varying(64),
    expires_at timestamp with time zone NOT NULL,
    accepted_at timestamp with time zone,
    revoked_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    deleted_at timestamp with time zone,
    version bigint DEFAULT 0 NOT NULL,
    CONSTRAINT chk_seller_collaborator_invitations__email_normalized CHECK (((email)::text = lower(btrim((email)::text)))),
    CONSTRAINT chk_seller_collaborator_invitations__expiration CHECK ((expires_at > created_at)),
    CONSTRAINT chk_seller_collaborator_invitations__single_outcome CHECK (((accepted_at IS NULL) OR (revoked_at IS NULL)))
);


--
-- Name: seller_payments; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.seller_payments (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    application_id uuid NOT NULL,
    plan_id uuid NOT NULL,
    reference character varying(100) NOT NULL,
    amount_in_cents bigint NOT NULL,
    prepaid_months integer NOT NULL,
    currency character varying(3) NOT NULL,
    status character varying(20) NOT NULL,
    provider_transaction_id character varying(120),
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    deleted_at timestamp with time zone,
    version bigint DEFAULT 0 NOT NULL,
    environment character varying(10),
    provider character varying(20) DEFAULT 'WOMPI'::character varying NOT NULL,
    plan_snapshot jsonb,
    paid_at timestamp with time zone,
    period_starts_at timestamp with time zone,
    period_ends_at timestamp with time zone,
    requested_by_account_id uuid,
    requires_manual_refund boolean DEFAULT false NOT NULL,
    CONSTRAINT chk_seller_payments__currency CHECK (((currency)::text ~ '^[A-Z]{3}$'::text)),
    CONSTRAINT chk_seller_payments__environment CHECK (((environment)::text = ANY (ARRAY[('SANDBOX'::character varying)::text, ('PRODUCTION'::character varying)::text]))),
    CONSTRAINT chk_seller_payments__period CHECK (((period_ends_at IS NULL) OR (period_starts_at IS NULL) OR (period_ends_at > period_starts_at))),
    CONSTRAINT chk_seller_payments__provider CHECK (((provider)::text = ANY (ARRAY[('WOMPI'::character varying)::text, ('SIMULATED'::character varying)::text]))),
    CONSTRAINT chk_seller_payments__status CHECK (((status)::text = ANY (ARRAY[('PENDING'::character varying)::text, ('APPROVED'::character varying)::text, ('DECLINED'::character varying)::text, ('ERROR'::character varying)::text, ('VOIDED'::character varying)::text, ('FAILED'::character varying)::text]))),
    CONSTRAINT seller_payments_amount_in_cents_check CHECK ((amount_in_cents > 0)),
    CONSTRAINT seller_payments_prepaid_months_check CHECK (((prepaid_months >= 1) AND (prepaid_months <= 12)))
);


--
-- Name: seller_plans; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.seller_plans (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    code character varying(50) NOT NULL,
    name character varying(120) NOT NULL,
    description text,
    monthly_price_cop bigint NOT NULL,
    currency character varying(3) DEFAULT 'COP'::character varying NOT NULL,
    features jsonb DEFAULT '[]'::jsonb NOT NULL,
    recommended boolean DEFAULT false NOT NULL,
    enabled boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    deleted_at timestamp with time zone,
    version bigint DEFAULT 0 NOT NULL,
    max_branches integer,
    max_products integer,
    max_users integer,
    capabilities jsonb DEFAULT '[]'::jsonb NOT NULL,
    CONSTRAINT chk_seller_plans__capabilities_array CHECK ((jsonb_typeof(capabilities) = 'array'::text)),
    CONSTRAINT chk_seller_plans__currency CHECK (((currency)::text ~ '^[A-Z]{3}$'::text)),
    CONSTRAINT chk_seller_plans__features_array CHECK ((jsonb_typeof(features) = 'array'::text)),
    CONSTRAINT chk_seller_plans__max_branches CHECK (((max_branches IS NULL) OR (max_branches >= 1))),
    CONSTRAINT chk_seller_plans__max_products CHECK (((max_products IS NULL) OR (max_products >= 0))),
    CONSTRAINT chk_seller_plans__max_users CHECK (((max_users IS NULL) OR (max_users >= 1))),
    CONSTRAINT chk_seller_plans__trial_free CHECK ((((code)::text <> 'TRY'::text) OR (monthly_price_cop = 0))),
    CONSTRAINT seller_plans_monthly_price_cop_check CHECK ((monthly_price_cop >= 0))
);


--
-- Name: seller_subscription_events; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.seller_subscription_events (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    application_id uuid NOT NULL,
    store_id uuid NOT NULL,
    event_type character varying(30) NOT NULL,
    plan_id uuid,
    previous_plan_id uuid,
    payment_id uuid,
    actor_account_id uuid,
    details jsonb DEFAULT '{}'::jsonb NOT NULL,
    occurred_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT chk_seller_subscription_events__type CHECK (((event_type)::text = ANY (ARRAY[('TRIAL_STARTED'::character varying)::text, ('PAYMENT_APPROVED'::character varying)::text, ('PLAN_CHANGED'::character varying)::text])))
);


--
-- Name: service_bookings; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.service_bookings (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    code character varying(12) NOT NULL,
    service_id uuid NOT NULL,
    store_id uuid NOT NULL,
    branch_id uuid NOT NULL,
    account_id uuid NOT NULL,
    starts_at timestamp with time zone NOT NULL,
    ends_at timestamp with time zone NOT NULL,
    proposed_starts_at timestamp with time zone,
    status character varying(20) NOT NULL,
    vehicle jsonb,
    contact_phone character varying(13) NOT NULL,
    buyer_note character varying(500),
    store_note character varying(500),
    quoted_price numeric(14,2),
    promotion_id uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    version bigint DEFAULT 0 NOT NULL,
    CONSTRAINT chk_bookings__dates CHECK ((ends_at > starts_at)),
    CONSTRAINT chk_bookings__phone CHECK (((contact_phone)::text ~ '^\+57\d{10}$'::text)),
    CONSTRAINT chk_bookings__proposal CHECK ((((status)::text <> 'PROPOSED'::text) OR (proposed_starts_at IS NOT NULL))),
    CONSTRAINT chk_bookings__quoted_price CHECK (((quoted_price IS NULL) OR (quoted_price >= (0)::numeric))),
    CONSTRAINT chk_bookings__status CHECK (((status)::text = ANY (ARRAY[('REQUESTED'::character varying)::text, ('PROPOSED'::character varying)::text, ('CONFIRMED'::character varying)::text, ('CANCELLED_BY_BUYER'::character varying)::text, ('REJECTED'::character varying)::text, ('CANCELLED_BY_STORE'::character varying)::text, ('COMPLETED'::character varying)::text, ('NO_SHOW'::character varying)::text, ('EXPIRED'::character varying)::text]))),
    CONSTRAINT chk_bookings__vehicle_object CHECK (((vehicle IS NULL) OR (jsonb_typeof(vehicle) = 'object'::text)))
);


--
-- Name: shedlock; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.shedlock (
    name character varying(64) NOT NULL,
    lock_until timestamp with time zone NOT NULL,
    locked_at timestamp with time zone NOT NULL,
    locked_by character varying(255) NOT NULL
);


--
-- Name: TABLE shedlock; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.shedlock IS 'Bloqueos de tareas programadas entre instancias del backend (ShedLock, despliegue blue/green).';


--
-- Name: shipment_events; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.shipment_events (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    shipment_id uuid NOT NULL,
    shipment_status_id uuid NOT NULL,
    notes character varying(255),
    event_at timestamp with time zone DEFAULT now() NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    deleted_at timestamp with time zone,
    version bigint DEFAULT 0 NOT NULL,
    from_status_id uuid,
    source character varying(20),
    actor_account_id uuid,
    municipality_code character(5),
    CONSTRAINT chk_shipment_events__source CHECK (((source)::text = ANY (ARRAY[('STORE'::character varying)::text, ('CARRIER_WEBHOOK'::character varying)::text, ('SYSTEM'::character varying)::text])))
);


--
-- Name: shipment_statuses; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.shipment_statuses (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    code character varying(50) NOT NULL,
    description character varying(255),
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    deleted_at timestamp with time zone,
    version bigint DEFAULT 0 NOT NULL
);


--
-- Name: shipments; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.shipments (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    sale_id uuid NOT NULL,
    shipment_status_id uuid NOT NULL,
    carrier character varying(100) DEFAULT 'SIMULATED'::character varying NOT NULL,
    tracking_number character varying(100) NOT NULL,
    shipped_at timestamp with time zone,
    delivered_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    deleted_at timestamp with time zone,
    version bigint DEFAULT 0 NOT NULL,
    estimated_delivery_at timestamp with time zone,
    origin_municipality_code character(5),
    destination_municipality_code character(5),
    distance_km numeric(8,2),
    delivery_attempts smallint DEFAULT 0 NOT NULL,
    package_weight_grams integer,
    CONSTRAINT chk_shipments__delivery_after_shipping CHECK (((delivered_at IS NULL) OR ((shipped_at IS NOT NULL) AND (delivered_at >= shipped_at)))),
    CONSTRAINT chk_shipments__delivery_attempts CHECK ((delivery_attempts >= 0)),
    CONSTRAINT chk_shipments__distance_km CHECK ((distance_km >= (0)::numeric)),
    CONSTRAINT chk_shipments__package_weight CHECK ((package_weight_grams > 0)),
    CONSTRAINT chk_shipments__tracking_not_blank CHECK ((btrim((tracking_number)::text) <> ''::text))
);


--
-- Name: state_domains; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.state_domains (
    state_id uuid NOT NULL,
    domain character varying(20) NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT chk_state_domains__domain CHECK (((domain)::text = ANY (ARRAY[('ACCOUNT'::character varying)::text, ('STORE'::character varying)::text, ('BRANCH'::character varying)::text, ('COLLABORATOR'::character varying)::text, ('PRODUCT'::character varying)::text, ('ORDER'::character varying)::text, ('SALE'::character varying)::text, ('CLAIM'::character varying)::text])))
);


--
-- Name: stock_reservations; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.stock_reservations (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    inventory_id uuid NOT NULL,
    order_detail_id uuid,
    cart_id uuid,
    quantity integer NOT NULL,
    status character varying(15) NOT NULL,
    expires_at timestamp with time zone NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    version bigint DEFAULT 0 NOT NULL,
    CONSTRAINT chk_stock_reservations__expiry CHECK ((expires_at > created_at)),
    CONSTRAINT chk_stock_reservations__origin CHECK (((order_detail_id IS NOT NULL) OR (cart_id IS NOT NULL) OR ((status)::text <> 'ACTIVE'::text))),
    CONSTRAINT chk_stock_reservations__quantity CHECK ((quantity > 0)),
    CONSTRAINT chk_stock_reservations__status CHECK (((status)::text = ANY (ARRAY[('ACTIVE'::character varying)::text, ('CONSUMED'::character varying)::text, ('RELEASED'::character varying)::text, ('EXPIRED'::character varying)::text])))
);


--
-- Name: stock_transfer_items; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.stock_transfer_items (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    transfer_id uuid NOT NULL,
    product_id uuid NOT NULL,
    from_inventory_id uuid NOT NULL,
    to_inventory_id uuid NOT NULL,
    quantity integer NOT NULL,
    CONSTRAINT chk_stock_transfer_items__distinct_inventory CHECK ((from_inventory_id <> to_inventory_id)),
    CONSTRAINT chk_stock_transfer_items__quantity CHECK ((quantity > 0))
);


--
-- Name: TABLE stock_transfer_items; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.stock_transfer_items IS 'Renglones de stock_transfers. Solo inserción. Cada renglón tiene dos inventory_movements (TRANSFER_OUT y TRANSFER_IN) con reference_type = TRANSFER_ITEM y reference_id = id.';


--
-- Name: stock_transfers; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.stock_transfers (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    store_id uuid NOT NULL,
    from_branch_id uuid NOT NULL,
    to_branch_id uuid NOT NULL,
    mode character varying(10) NOT NULL,
    total_units integer NOT NULL,
    item_count integer NOT NULL,
    notes character varying(255),
    actor_account_id uuid,
    idempotency_key character varying(120),
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT chk_stock_transfers__distinct_branches CHECK ((from_branch_id <> to_branch_id)),
    CONSTRAINT chk_stock_transfers__item_count CHECK ((item_count > 0)),
    CONSTRAINT chk_stock_transfers__mode CHECK (((mode)::text = ANY (ARRAY[('ALL'::character varying)::text, ('ITEMS'::character varying)::text]))),
    CONSTRAINT chk_stock_transfers__total_units CHECK ((total_units > 0))
);


--
-- Name: TABLE stock_transfers; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.stock_transfers IS 'Transferencias inmediatas de existencias entre dos sucursales del mismo almacén. Solo inserción (actor_account_id puede pasar a NULL).';


--
-- Name: COLUMN stock_transfers.mode; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.stock_transfers.mode IS 'ALL: todo el stock > 0 de la sucursal origen; ITEMS: productos y cantidades elegidos.';


--
-- Name: store; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.store (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    business_name character varying(255) NOT NULL,
    nit character varying(20) NOT NULL,
    business_email character varying(200) NOT NULL,
    state uuid NOT NULL,
    configuration jsonb DEFAULT '{}'::jsonb NOT NULL,
    logo_path character varying(500),
    banner_path character varying(500),
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    deleted_at timestamp with time zone,
    version bigint DEFAULT 0 NOT NULL,
    data_origin character varying(10) DEFAULT 'REAL'::character varying NOT NULL,
    business_type character varying(10) DEFAULT 'PARTS'::character varying NOT NULL,
    CONSTRAINT chk_store__business_email_normalized CHECK (((business_email)::text = lower(btrim((business_email)::text)))),
    CONSTRAINT chk_store__business_type CHECK (((business_type)::text = ANY (ARRAY[('PARTS'::character varying)::text, ('SERVICES'::character varying)::text, ('BOTH'::character varying)::text]))),
    CONSTRAINT chk_store__configuration_object CHECK ((jsonb_typeof(configuration) = 'object'::text)),
    CONSTRAINT chk_store__data_origin CHECK (((data_origin)::text = ANY (ARRAY[('REAL'::character varying)::text, ('DEMO'::character varying)::text, ('SYNTHETIC'::character varying)::text])))
);


--
-- Name: store_alerts; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.store_alerts (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    store_id uuid NOT NULL,
    type character varying(40) NOT NULL,
    severity character varying(10) NOT NULL,
    title character varying(160) NOT NULL,
    message character varying(1000) NOT NULL,
    payload jsonb DEFAULT '{}'::jsonb NOT NULL,
    dedupe_key character varying(160) NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    read_at timestamp with time zone,
    resolved_at timestamp with time zone,
    CONSTRAINT store_alerts_severity_check CHECK (((severity)::text = ANY (ARRAY[('INFO'::character varying)::text, ('WARNING'::character varying)::text, ('CRITICAL'::character varying)::text]))),
    CONSTRAINT store_alerts_type_check CHECK (((type)::text = ANY (ARRAY[('SALES_DROP'::character varying)::text, ('STOCKOUT_SOON'::character varying)::text, ('STOCKOUT'::character varying)::text, ('CUSTOMER_AT_RISK'::character varying)::text, ('DEAD_STOCK'::character varying)::text])))
);


--
-- Name: store_review_aspects; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.store_review_aspects (
    review_id uuid NOT NULL,
    aspect character varying(20) NOT NULL,
    rating smallint NOT NULL,
    CONSTRAINT chk_sra__aspect CHECK (((aspect)::text = ANY (ARRAY[('SERVICE'::character varying)::text, ('SPEED'::character varying)::text, ('QUALITY'::character varying)::text, ('PRICE'::character varying)::text, ('ACCURACY'::character varying)::text]))),
    CONSTRAINT chk_sra__rating CHECK (((rating >= 1) AND (rating <= 5)))
);


--
-- Name: store_reviews; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.store_reviews (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    store_id uuid NOT NULL,
    person_id uuid NOT NULL,
    order_id uuid NOT NULL,
    rating smallint NOT NULL,
    comment text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    deleted_at timestamp with time zone,
    version bigint DEFAULT 0 NOT NULL,
    reply text,
    replied_at timestamp with time zone,
    replied_by uuid,
    hidden_at timestamp with time zone,
    hidden_reason character varying(200),
    CONSTRAINT chk_review_rating CHECK (((rating >= 1) AND (rating <= 5))),
    CONSTRAINT chk_sr__reply CHECK ((char_length(reply) <= 1000)),
    CONSTRAINT chk_sr__reply_pair CHECK (((reply IS NULL) = (replied_at IS NULL)))
);


--
-- Name: store_service_branches; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.store_service_branches (
    service_id uuid NOT NULL,
    branch_id uuid NOT NULL
);


--
-- Name: store_services; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.store_services (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    store_id uuid NOT NULL,
    category character varying(30) NOT NULL,
    name character varying(120) NOT NULL,
    description character varying(1000),
    price_from numeric(14,2),
    duration_minutes integer,
    active boolean DEFAULT true NOT NULL,
    sort_order integer DEFAULT 0 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    version bigint DEFAULT 0 NOT NULL,
    image_url character varying(500),
    booking_enabled boolean DEFAULT true NOT NULL,
    slot_minutes integer DEFAULT 60 NOT NULL,
    CONSTRAINT chk_store_services__slot_minutes CHECK ((slot_minutes = ANY (ARRAY[30, 60, 90, 120, 180, 240]))),
    CONSTRAINT store_services_category_check CHECK (((category)::text = ANY (ARRAY[('MECHANICS'::character varying)::text, ('ELECTRICAL'::character varying)::text, ('ALIGNMENT_BALANCING'::character varying)::text, ('TIRES'::character varying)::text, ('LUBRICATION'::character varying)::text, ('BODY_PAINT'::character varying)::text, ('INSTALLATION'::character varying)::text, ('DIAGNOSTICS'::character varying)::text, ('AC'::character varying)::text, ('OTHER'::character varying)::text]))),
    CONSTRAINT store_services_duration_minutes_check CHECK (((duration_minutes >= 5) AND (duration_minutes <= 10080))),
    CONSTRAINT store_services_name_check CHECK ((length(btrim((name)::text)) > 0)),
    CONSTRAINT store_services_price_from_check CHECK ((price_from >= (0)::numeric))
);


--
-- Name: store_visibility_events; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.store_visibility_events (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    day date NOT NULL,
    store_id uuid NOT NULL,
    product_id uuid,
    kind character varying(20) NOT NULL,
    source character varying(20) NOT NULL,
    visitor_hash character(64) NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    branch_id uuid,
    service_id uuid,
    CONSTRAINT chk_sve__branch_required CHECK ((((kind)::text <> ALL (ARRAY[('WHATSAPP_CLICK'::character varying)::text, ('DIRECTIONS_CLICK'::character varying)::text])) OR (branch_id IS NOT NULL))),
    CONSTRAINT chk_sve__service_required CHECK ((((kind)::text <> 'SERVICE_VIEW'::text) OR (service_id IS NOT NULL))),
    CONSTRAINT store_visibility_events_kind_check CHECK (((kind)::text = ANY (ARRAY[('PROFILE_VIEW'::character varying)::text, ('PRODUCT_VIEW'::character varying)::text, ('SHARE'::character varying)::text, ('WHATSAPP_CLICK'::character varying)::text, ('DIRECTIONS_CLICK'::character varying)::text, ('SERVICE_VIEW'::character varying)::text])))
);


--
-- Name: TABLE store_visibility_events; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.store_visibility_events IS 'Visitas al perfil, a publicaciones y compartidos por almacén. Sin datos personales: visitor_hash con sal diaria (Ley 1581).';


--
-- Name: supplier_products; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.supplier_products (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    supplier_id uuid NOT NULL,
    product_id uuid NOT NULL,
    supplier_sku character varying(100),
    last_unit_cost numeric(14,4),
    min_order_qty integer,
    pack_size integer,
    declared_lead_time_days smallint,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT chk_supplier_products__cost CHECK ((last_unit_cost >= (0)::numeric)),
    CONSTRAINT chk_supplier_products__lead_time CHECK ((declared_lead_time_days >= 0)),
    CONSTRAINT chk_supplier_products__min_order CHECK ((min_order_qty > 0)),
    CONSTRAINT chk_supplier_products__pack CHECK ((pack_size > 0))
);


--
-- Name: suppliers; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.suppliers (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    store_id uuid NOT NULL,
    name character varying(200) NOT NULL,
    nit character varying(20),
    contact_email character varying(200),
    contact_phone character varying(20),
    municipality_code character(5),
    default_lead_time_days smallint,
    payment_terms_days smallint,
    active boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    deleted_at timestamp with time zone,
    version bigint DEFAULT 0 NOT NULL,
    CONSTRAINT chk_suppliers__email CHECK (((contact_email)::text = lower(btrim((contact_email)::text)))),
    CONSTRAINT chk_suppliers__lead_time CHECK ((default_lead_time_days >= 0)),
    CONSTRAINT chk_suppliers__name CHECK ((btrim((name)::text) <> ''::text)),
    CONSTRAINT chk_suppliers__payment_terms CHECK ((payment_terms_days >= 0))
);


--
-- Name: traffic_events; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.traffic_events (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    day date NOT NULL,
    path_group character varying(60) NOT NULL,
    visitor_hash character(64) NOT NULL,
    account_id uuid,
    device character varying(10) NOT NULL,
    referrer_host character varying(255),
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT traffic_events_device_check CHECK (((device)::text = ANY (ARRAY[('mobile'::character varying)::text, ('desktop'::character varying)::text])))
);


--
-- Name: types_accounts; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.types_accounts (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    code character varying(100) NOT NULL,
    description character varying(255),
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    deleted_at timestamp with time zone,
    version bigint DEFAULT 0 NOT NULL
);


--
-- Name: units; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.units (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    name character varying(100) NOT NULL,
    code character varying(30) NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    deleted_at timestamp with time zone,
    version bigint DEFAULT 0 NOT NULL
);


--
-- Name: vehicle_odometer_readings; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.vehicle_odometer_readings (
    id bigint NOT NULL,
    customer_vehicle_id uuid NOT NULL,
    odometer_km integer NOT NULL,
    read_at timestamp with time zone NOT NULL,
    source character varying(20) NOT NULL,
    is_suspect boolean DEFAULT false NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT chk_vehicle_odometer_readings__km CHECK (((odometer_km >= 0) AND (odometer_km <= 3000000))),
    CONSTRAINT chk_vehicle_odometer_readings__source CHECK (((source)::text = ANY (ARRAY[('USER'::character varying)::text, ('CHECKOUT'::character varying)::text, ('SERVICE_RECORD'::character varying)::text, ('WARRANTY_CLAIM'::character varying)::text, ('OBD'::character varying)::text, ('IMPORT'::character varying)::text])))
);


--
-- Name: vehicle_odometer_readings_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.vehicle_odometer_readings ALTER COLUMN id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.vehicle_odometer_readings_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: versions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.versions (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    model_id uuid NOT NULL,
    version character varying(100) NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    deleted_at timestamp with time zone,
    year_from smallint,
    year_to smallint,
    engine_code character varying(30),
    displacement_cc integer,
    fuel_type character varying(20),
    transmission character varying(20),
    body_type character varying(30),
    CONSTRAINT chk_versions__displacement CHECK ((displacement_cc > 0)),
    CONSTRAINT chk_versions__fuel_type CHECK (((fuel_type)::text = ANY (ARRAY[('GASOLINE'::character varying)::text, ('DIESEL'::character varying)::text, ('HYBRID'::character varying)::text, ('PLUG_IN_HYBRID'::character varying)::text, ('ELECTRIC'::character varying)::text, ('CNG'::character varying)::text, ('FLEX'::character varying)::text]))),
    CONSTRAINT chk_versions__transmission CHECK (((transmission)::text = ANY (ARRAY[('MANUAL'::character varying)::text, ('AUTOMATIC'::character varying)::text, ('CVT'::character varying)::text, ('DCT'::character varying)::text, ('OTHER'::character varying)::text]))),
    CONSTRAINT chk_versions__year_from CHECK (((year_from >= 1950) AND (year_from <= 2100))),
    CONSTRAINT chk_versions__year_to CHECK (((year_to >= 1950) AND (year_to <= 2100))),
    CONSTRAINT chk_versions__years CHECK (((year_to IS NULL) OR (year_from IS NULL) OR (year_to >= year_from)))
);


--
-- Name: web_vitals_daily; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.web_vitals_daily (
    day date NOT NULL,
    route text NOT NULL,
    device text NOT NULL,
    metric text NOT NULL,
    p75 numeric DEFAULT 0 NOT NULL,
    samples integer DEFAULT 0 NOT NULL,
    buckets integer[] NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT web_vitals_daily_device_check CHECK ((device = ANY (ARRAY['mobile'::text, 'tablet'::text, 'desktop'::text]))),
    CONSTRAINT web_vitals_daily_metric_check CHECK ((metric = ANY (ARRAY['LCP'::text, 'INP'::text, 'CLS'::text, 'TTFB'::text]))),
    CONSTRAINT web_vitals_daily_route_check CHECK (((char_length(route) >= 1) AND (char_length(route) <= 100))),
    CONSTRAINT web_vitals_daily_samples_check CHECK ((samples >= 0))
);


--
-- Name: TABLE web_vitals_daily; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.web_vitals_daily IS 'RUM agregado por día, plantilla de ruta, dispositivo y métrica. buckets: histograma fijo (límites en WebVitalsBuckets) para recalcular p75 exacto al sumar lotes.';


--
-- Name: event_definitions; Type: TABLE; Schema: tracking; Owner: -
--

CREATE TABLE tracking.event_definitions (
    event_name character varying(60) NOT NULL,
    target_table character varying(30) NOT NULL,
    description character varying(255) NOT NULL,
    allowed_properties jsonb DEFAULT '[]'::jsonb NOT NULL,
    pii_reviewed boolean DEFAULT false NOT NULL,
    owner_module character varying(60) NOT NULL,
    introduced_at timestamp with time zone DEFAULT now() NOT NULL,
    retired_at timestamp with time zone,
    CONSTRAINT chk_event_definitions__allowed_properties CHECK ((jsonb_typeof(allowed_properties) = 'array'::text)),
    CONSTRAINT chk_event_definitions__event_name CHECK (((event_name)::text ~ '^[a-z]+(_[a-z]+)*$'::text)),
    CONSTRAINT chk_event_definitions__retired CHECK (((retired_at IS NULL) OR (retired_at > introduced_at))),
    CONSTRAINT chk_event_definitions__target_table CHECK (((target_table)::text = ANY (ARRAY[('search_events'::character varying)::text, ('product_events'::character varying)::text, ('events'::character varying)::text])))
);


--
-- Name: events; Type: TABLE; Schema: tracking; Owner: -
--

CREATE TABLE tracking.events (
    id bigint NOT NULL,
    event_id uuid NOT NULL,
    occurred_at timestamp with time zone NOT NULL,
    received_at timestamp with time zone DEFAULT now() NOT NULL,
    session_id uuid NOT NULL,
    anonymous_id uuid NOT NULL,
    subject_key uuid,
    event_name character varying(60) NOT NULL,
    surface character varying(20) NOT NULL,
    store_id uuid,
    branch_id uuid,
    product_id uuid,
    order_id uuid,
    schema_version smallint DEFAULT 1 NOT NULL,
    properties jsonb DEFAULT '{}'::jsonb NOT NULL,
    CONSTRAINT chk_events__properties CHECK (((jsonb_typeof(properties) = 'object'::text) AND (pg_column_size(properties) <= 4096))),
    CONSTRAINT chk_events__schema_version CHECK ((schema_version >= 1)),
    CONSTRAINT chk_events__surface CHECK (((surface)::text = ANY (ARRAY[('MARKETPLACE'::character varying)::text, ('STORESUITE'::character varying)::text, ('OPERATIONS'::character varying)::text])))
)
PARTITION BY RANGE (occurred_at);


--
-- Name: events_id_seq; Type: SEQUENCE; Schema: tracking; Owner: -
--

CREATE SEQUENCE tracking.events_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: events_id_seq; Type: SEQUENCE OWNED BY; Schema: tracking; Owner: -
--

ALTER SEQUENCE tracking.events_id_seq OWNED BY tracking.events.id;


--
-- Name: events_default; Type: TABLE; Schema: tracking; Owner: -
--

CREATE TABLE tracking.events_default (
    id bigint DEFAULT nextval('tracking.events_id_seq'::regclass) NOT NULL,
    event_id uuid NOT NULL,
    occurred_at timestamp with time zone NOT NULL,
    received_at timestamp with time zone DEFAULT now() NOT NULL,
    session_id uuid NOT NULL,
    anonymous_id uuid NOT NULL,
    subject_key uuid,
    event_name character varying(60) NOT NULL,
    surface character varying(20) NOT NULL,
    store_id uuid,
    branch_id uuid,
    product_id uuid,
    order_id uuid,
    schema_version smallint DEFAULT 1 NOT NULL,
    properties jsonb DEFAULT '{}'::jsonb NOT NULL,
    CONSTRAINT chk_events__properties CHECK (((jsonb_typeof(properties) = 'object'::text) AND (pg_column_size(properties) <= 4096))),
    CONSTRAINT chk_events__schema_version CHECK ((schema_version >= 1)),
    CONSTRAINT chk_events__surface CHECK (((surface)::text = ANY (ARRAY[('MARKETPLACE'::character varying)::text, ('STORESUITE'::character varying)::text, ('OPERATIONS'::character varying)::text])))
);


--
-- Name: events_p202610; Type: TABLE; Schema: tracking; Owner: -
--

CREATE TABLE tracking.events_p202610 (
    id bigint DEFAULT nextval('tracking.events_id_seq'::regclass) NOT NULL,
    event_id uuid NOT NULL,
    occurred_at timestamp with time zone NOT NULL,
    received_at timestamp with time zone DEFAULT now() NOT NULL,
    session_id uuid NOT NULL,
    anonymous_id uuid NOT NULL,
    subject_key uuid,
    event_name character varying(60) NOT NULL,
    surface character varying(20) NOT NULL,
    store_id uuid,
    branch_id uuid,
    product_id uuid,
    order_id uuid,
    schema_version smallint DEFAULT 1 NOT NULL,
    properties jsonb DEFAULT '{}'::jsonb NOT NULL,
    CONSTRAINT chk_events__properties CHECK (((jsonb_typeof(properties) = 'object'::text) AND (pg_column_size(properties) <= 4096))),
    CONSTRAINT chk_events__schema_version CHECK ((schema_version >= 1)),
    CONSTRAINT chk_events__surface CHECK (((surface)::text = ANY (ARRAY[('MARKETPLACE'::character varying)::text, ('STORESUITE'::character varying)::text, ('OPERATIONS'::character varying)::text])))
);


--
-- Name: events_p202611; Type: TABLE; Schema: tracking; Owner: -
--

CREATE TABLE tracking.events_p202611 (
    id bigint DEFAULT nextval('tracking.events_id_seq'::regclass) NOT NULL,
    event_id uuid NOT NULL,
    occurred_at timestamp with time zone NOT NULL,
    received_at timestamp with time zone DEFAULT now() NOT NULL,
    session_id uuid NOT NULL,
    anonymous_id uuid NOT NULL,
    subject_key uuid,
    event_name character varying(60) NOT NULL,
    surface character varying(20) NOT NULL,
    store_id uuid,
    branch_id uuid,
    product_id uuid,
    order_id uuid,
    schema_version smallint DEFAULT 1 NOT NULL,
    properties jsonb DEFAULT '{}'::jsonb NOT NULL,
    CONSTRAINT chk_events__properties CHECK (((jsonb_typeof(properties) = 'object'::text) AND (pg_column_size(properties) <= 4096))),
    CONSTRAINT chk_events__schema_version CHECK ((schema_version >= 1)),
    CONSTRAINT chk_events__surface CHECK (((surface)::text = ANY (ARRAY[('MARKETPLACE'::character varying)::text, ('STORESUITE'::character varying)::text, ('OPERATIONS'::character varying)::text])))
);


--
-- Name: events_p202612; Type: TABLE; Schema: tracking; Owner: -
--

CREATE TABLE tracking.events_p202612 (
    id bigint DEFAULT nextval('tracking.events_id_seq'::regclass) NOT NULL,
    event_id uuid NOT NULL,
    occurred_at timestamp with time zone NOT NULL,
    received_at timestamp with time zone DEFAULT now() NOT NULL,
    session_id uuid NOT NULL,
    anonymous_id uuid NOT NULL,
    subject_key uuid,
    event_name character varying(60) NOT NULL,
    surface character varying(20) NOT NULL,
    store_id uuid,
    branch_id uuid,
    product_id uuid,
    order_id uuid,
    schema_version smallint DEFAULT 1 NOT NULL,
    properties jsonb DEFAULT '{}'::jsonb NOT NULL,
    CONSTRAINT chk_events__properties CHECK (((jsonb_typeof(properties) = 'object'::text) AND (pg_column_size(properties) <= 4096))),
    CONSTRAINT chk_events__schema_version CHECK ((schema_version >= 1)),
    CONSTRAINT chk_events__surface CHECK (((surface)::text = ANY (ARRAY[('MARKETPLACE'::character varying)::text, ('STORESUITE'::character varying)::text, ('OPERATIONS'::character varying)::text])))
);


--
-- Name: events_p202701; Type: TABLE; Schema: tracking; Owner: -
--

CREATE TABLE tracking.events_p202701 (
    id bigint DEFAULT nextval('tracking.events_id_seq'::regclass) NOT NULL,
    event_id uuid NOT NULL,
    occurred_at timestamp with time zone NOT NULL,
    received_at timestamp with time zone DEFAULT now() NOT NULL,
    session_id uuid NOT NULL,
    anonymous_id uuid NOT NULL,
    subject_key uuid,
    event_name character varying(60) NOT NULL,
    surface character varying(20) NOT NULL,
    store_id uuid,
    branch_id uuid,
    product_id uuid,
    order_id uuid,
    schema_version smallint DEFAULT 1 NOT NULL,
    properties jsonb DEFAULT '{}'::jsonb NOT NULL,
    CONSTRAINT chk_events__properties CHECK (((jsonb_typeof(properties) = 'object'::text) AND (pg_column_size(properties) <= 4096))),
    CONSTRAINT chk_events__schema_version CHECK ((schema_version >= 1)),
    CONSTRAINT chk_events__surface CHECK (((surface)::text = ANY (ARRAY[('MARKETPLACE'::character varying)::text, ('STORESUITE'::character varying)::text, ('OPERATIONS'::character varying)::text])))
);


--
-- Name: identity_links; Type: TABLE; Schema: tracking; Owner: -
--

CREATE TABLE tracking.identity_links (
    anonymous_id uuid NOT NULL,
    subject_key uuid NOT NULL,
    first_linked_at timestamp with time zone DEFAULT now() NOT NULL,
    last_linked_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT chk_identity_links__dates CHECK ((last_linked_at >= first_linked_at))
);


--
-- Name: product_events; Type: TABLE; Schema: tracking; Owner: -
--

CREATE TABLE tracking.product_events (
    id bigint NOT NULL,
    event_id uuid NOT NULL,
    occurred_at timestamp with time zone NOT NULL,
    received_at timestamp with time zone DEFAULT now() NOT NULL,
    session_id uuid NOT NULL,
    anonymous_id uuid NOT NULL,
    subject_key uuid,
    event_type character varying(30) NOT NULL,
    product_id uuid NOT NULL,
    inventory_id uuid,
    store_id uuid,
    branch_id uuid,
    quantity integer,
    displayed_price numeric(12,2),
    displayed_list_price numeric(12,2),
    promotion_id uuid,
    availability_shown character varying(20),
    compatibility_status_shown character varying(20),
    search_event_id uuid,
    result_position smallint,
    cart_id uuid,
    CONSTRAINT chk_product_events__availability CHECK (((availability_shown)::text = ANY (ARRAY[('IN_STOCK'::character varying)::text, ('LOW_STOCK'::character varying)::text, ('OUT_OF_STOCK'::character varying)::text, ('UNKNOWN'::character varying)::text]))),
    CONSTRAINT chk_product_events__compatibility CHECK (((compatibility_status_shown)::text = ANY (ARRAY[('CONFIRMED'::character varying)::text, ('SELLER_DECLARED'::character varying)::text, ('SUGGESTED'::character varying)::text, ('UNKNOWN'::character varying)::text]))),
    CONSTRAINT chk_product_events__event_type CHECK (((event_type)::text = ANY (ARRAY[('PRODUCT_VIEW'::character varying)::text, ('SEARCH_RESULT_CLICK'::character varying)::text, ('ADD_TO_CART'::character varying)::text, ('REMOVE_FROM_CART'::character varying)::text, ('CART_QUANTITY_CHANGED'::character varying)::text, ('CONTACT_STORE'::character varying)::text, ('COMPATIBILITY_CHECK'::character varying)::text, ('FAVORITE_ADDED'::character varying)::text, ('FAVORITE_REMOVED'::character varying)::text, ('SHARE'::character varying)::text]))),
    CONSTRAINT chk_product_events__prices CHECK (((displayed_price >= (0)::numeric) AND (displayed_list_price >= (0)::numeric))),
    CONSTRAINT chk_product_events__result_position CHECK ((result_position >= 1))
)
PARTITION BY RANGE (occurred_at);


--
-- Name: product_events_id_seq; Type: SEQUENCE; Schema: tracking; Owner: -
--

CREATE SEQUENCE tracking.product_events_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: product_events_id_seq; Type: SEQUENCE OWNED BY; Schema: tracking; Owner: -
--

ALTER SEQUENCE tracking.product_events_id_seq OWNED BY tracking.product_events.id;


--
-- Name: product_events_default; Type: TABLE; Schema: tracking; Owner: -
--

CREATE TABLE tracking.product_events_default (
    id bigint DEFAULT nextval('tracking.product_events_id_seq'::regclass) NOT NULL,
    event_id uuid NOT NULL,
    occurred_at timestamp with time zone NOT NULL,
    received_at timestamp with time zone DEFAULT now() NOT NULL,
    session_id uuid NOT NULL,
    anonymous_id uuid NOT NULL,
    subject_key uuid,
    event_type character varying(30) NOT NULL,
    product_id uuid NOT NULL,
    inventory_id uuid,
    store_id uuid,
    branch_id uuid,
    quantity integer,
    displayed_price numeric(12,2),
    displayed_list_price numeric(12,2),
    promotion_id uuid,
    availability_shown character varying(20),
    compatibility_status_shown character varying(20),
    search_event_id uuid,
    result_position smallint,
    cart_id uuid,
    CONSTRAINT chk_product_events__availability CHECK (((availability_shown)::text = ANY (ARRAY[('IN_STOCK'::character varying)::text, ('LOW_STOCK'::character varying)::text, ('OUT_OF_STOCK'::character varying)::text, ('UNKNOWN'::character varying)::text]))),
    CONSTRAINT chk_product_events__compatibility CHECK (((compatibility_status_shown)::text = ANY (ARRAY[('CONFIRMED'::character varying)::text, ('SELLER_DECLARED'::character varying)::text, ('SUGGESTED'::character varying)::text, ('UNKNOWN'::character varying)::text]))),
    CONSTRAINT chk_product_events__event_type CHECK (((event_type)::text = ANY (ARRAY[('PRODUCT_VIEW'::character varying)::text, ('SEARCH_RESULT_CLICK'::character varying)::text, ('ADD_TO_CART'::character varying)::text, ('REMOVE_FROM_CART'::character varying)::text, ('CART_QUANTITY_CHANGED'::character varying)::text, ('CONTACT_STORE'::character varying)::text, ('COMPATIBILITY_CHECK'::character varying)::text, ('FAVORITE_ADDED'::character varying)::text, ('FAVORITE_REMOVED'::character varying)::text, ('SHARE'::character varying)::text]))),
    CONSTRAINT chk_product_events__prices CHECK (((displayed_price >= (0)::numeric) AND (displayed_list_price >= (0)::numeric))),
    CONSTRAINT chk_product_events__result_position CHECK ((result_position >= 1))
);


--
-- Name: product_events_p202610; Type: TABLE; Schema: tracking; Owner: -
--

CREATE TABLE tracking.product_events_p202610 (
    id bigint DEFAULT nextval('tracking.product_events_id_seq'::regclass) NOT NULL,
    event_id uuid NOT NULL,
    occurred_at timestamp with time zone NOT NULL,
    received_at timestamp with time zone DEFAULT now() NOT NULL,
    session_id uuid NOT NULL,
    anonymous_id uuid NOT NULL,
    subject_key uuid,
    event_type character varying(30) NOT NULL,
    product_id uuid NOT NULL,
    inventory_id uuid,
    store_id uuid,
    branch_id uuid,
    quantity integer,
    displayed_price numeric(12,2),
    displayed_list_price numeric(12,2),
    promotion_id uuid,
    availability_shown character varying(20),
    compatibility_status_shown character varying(20),
    search_event_id uuid,
    result_position smallint,
    cart_id uuid,
    CONSTRAINT chk_product_events__availability CHECK (((availability_shown)::text = ANY (ARRAY[('IN_STOCK'::character varying)::text, ('LOW_STOCK'::character varying)::text, ('OUT_OF_STOCK'::character varying)::text, ('UNKNOWN'::character varying)::text]))),
    CONSTRAINT chk_product_events__compatibility CHECK (((compatibility_status_shown)::text = ANY (ARRAY[('CONFIRMED'::character varying)::text, ('SELLER_DECLARED'::character varying)::text, ('SUGGESTED'::character varying)::text, ('UNKNOWN'::character varying)::text]))),
    CONSTRAINT chk_product_events__event_type CHECK (((event_type)::text = ANY (ARRAY[('PRODUCT_VIEW'::character varying)::text, ('SEARCH_RESULT_CLICK'::character varying)::text, ('ADD_TO_CART'::character varying)::text, ('REMOVE_FROM_CART'::character varying)::text, ('CART_QUANTITY_CHANGED'::character varying)::text, ('CONTACT_STORE'::character varying)::text, ('COMPATIBILITY_CHECK'::character varying)::text, ('FAVORITE_ADDED'::character varying)::text, ('FAVORITE_REMOVED'::character varying)::text, ('SHARE'::character varying)::text]))),
    CONSTRAINT chk_product_events__prices CHECK (((displayed_price >= (0)::numeric) AND (displayed_list_price >= (0)::numeric))),
    CONSTRAINT chk_product_events__result_position CHECK ((result_position >= 1))
);


--
-- Name: product_events_p202611; Type: TABLE; Schema: tracking; Owner: -
--

CREATE TABLE tracking.product_events_p202611 (
    id bigint DEFAULT nextval('tracking.product_events_id_seq'::regclass) NOT NULL,
    event_id uuid NOT NULL,
    occurred_at timestamp with time zone NOT NULL,
    received_at timestamp with time zone DEFAULT now() NOT NULL,
    session_id uuid NOT NULL,
    anonymous_id uuid NOT NULL,
    subject_key uuid,
    event_type character varying(30) NOT NULL,
    product_id uuid NOT NULL,
    inventory_id uuid,
    store_id uuid,
    branch_id uuid,
    quantity integer,
    displayed_price numeric(12,2),
    displayed_list_price numeric(12,2),
    promotion_id uuid,
    availability_shown character varying(20),
    compatibility_status_shown character varying(20),
    search_event_id uuid,
    result_position smallint,
    cart_id uuid,
    CONSTRAINT chk_product_events__availability CHECK (((availability_shown)::text = ANY (ARRAY[('IN_STOCK'::character varying)::text, ('LOW_STOCK'::character varying)::text, ('OUT_OF_STOCK'::character varying)::text, ('UNKNOWN'::character varying)::text]))),
    CONSTRAINT chk_product_events__compatibility CHECK (((compatibility_status_shown)::text = ANY (ARRAY[('CONFIRMED'::character varying)::text, ('SELLER_DECLARED'::character varying)::text, ('SUGGESTED'::character varying)::text, ('UNKNOWN'::character varying)::text]))),
    CONSTRAINT chk_product_events__event_type CHECK (((event_type)::text = ANY (ARRAY[('PRODUCT_VIEW'::character varying)::text, ('SEARCH_RESULT_CLICK'::character varying)::text, ('ADD_TO_CART'::character varying)::text, ('REMOVE_FROM_CART'::character varying)::text, ('CART_QUANTITY_CHANGED'::character varying)::text, ('CONTACT_STORE'::character varying)::text, ('COMPATIBILITY_CHECK'::character varying)::text, ('FAVORITE_ADDED'::character varying)::text, ('FAVORITE_REMOVED'::character varying)::text, ('SHARE'::character varying)::text]))),
    CONSTRAINT chk_product_events__prices CHECK (((displayed_price >= (0)::numeric) AND (displayed_list_price >= (0)::numeric))),
    CONSTRAINT chk_product_events__result_position CHECK ((result_position >= 1))
);


--
-- Name: product_events_p202612; Type: TABLE; Schema: tracking; Owner: -
--

CREATE TABLE tracking.product_events_p202612 (
    id bigint DEFAULT nextval('tracking.product_events_id_seq'::regclass) NOT NULL,
    event_id uuid NOT NULL,
    occurred_at timestamp with time zone NOT NULL,
    received_at timestamp with time zone DEFAULT now() NOT NULL,
    session_id uuid NOT NULL,
    anonymous_id uuid NOT NULL,
    subject_key uuid,
    event_type character varying(30) NOT NULL,
    product_id uuid NOT NULL,
    inventory_id uuid,
    store_id uuid,
    branch_id uuid,
    quantity integer,
    displayed_price numeric(12,2),
    displayed_list_price numeric(12,2),
    promotion_id uuid,
    availability_shown character varying(20),
    compatibility_status_shown character varying(20),
    search_event_id uuid,
    result_position smallint,
    cart_id uuid,
    CONSTRAINT chk_product_events__availability CHECK (((availability_shown)::text = ANY (ARRAY[('IN_STOCK'::character varying)::text, ('LOW_STOCK'::character varying)::text, ('OUT_OF_STOCK'::character varying)::text, ('UNKNOWN'::character varying)::text]))),
    CONSTRAINT chk_product_events__compatibility CHECK (((compatibility_status_shown)::text = ANY (ARRAY[('CONFIRMED'::character varying)::text, ('SELLER_DECLARED'::character varying)::text, ('SUGGESTED'::character varying)::text, ('UNKNOWN'::character varying)::text]))),
    CONSTRAINT chk_product_events__event_type CHECK (((event_type)::text = ANY (ARRAY[('PRODUCT_VIEW'::character varying)::text, ('SEARCH_RESULT_CLICK'::character varying)::text, ('ADD_TO_CART'::character varying)::text, ('REMOVE_FROM_CART'::character varying)::text, ('CART_QUANTITY_CHANGED'::character varying)::text, ('CONTACT_STORE'::character varying)::text, ('COMPATIBILITY_CHECK'::character varying)::text, ('FAVORITE_ADDED'::character varying)::text, ('FAVORITE_REMOVED'::character varying)::text, ('SHARE'::character varying)::text]))),
    CONSTRAINT chk_product_events__prices CHECK (((displayed_price >= (0)::numeric) AND (displayed_list_price >= (0)::numeric))),
    CONSTRAINT chk_product_events__result_position CHECK ((result_position >= 1))
);


--
-- Name: product_events_p202701; Type: TABLE; Schema: tracking; Owner: -
--

CREATE TABLE tracking.product_events_p202701 (
    id bigint DEFAULT nextval('tracking.product_events_id_seq'::regclass) NOT NULL,
    event_id uuid NOT NULL,
    occurred_at timestamp with time zone NOT NULL,
    received_at timestamp with time zone DEFAULT now() NOT NULL,
    session_id uuid NOT NULL,
    anonymous_id uuid NOT NULL,
    subject_key uuid,
    event_type character varying(30) NOT NULL,
    product_id uuid NOT NULL,
    inventory_id uuid,
    store_id uuid,
    branch_id uuid,
    quantity integer,
    displayed_price numeric(12,2),
    displayed_list_price numeric(12,2),
    promotion_id uuid,
    availability_shown character varying(20),
    compatibility_status_shown character varying(20),
    search_event_id uuid,
    result_position smallint,
    cart_id uuid,
    CONSTRAINT chk_product_events__availability CHECK (((availability_shown)::text = ANY (ARRAY[('IN_STOCK'::character varying)::text, ('LOW_STOCK'::character varying)::text, ('OUT_OF_STOCK'::character varying)::text, ('UNKNOWN'::character varying)::text]))),
    CONSTRAINT chk_product_events__compatibility CHECK (((compatibility_status_shown)::text = ANY (ARRAY[('CONFIRMED'::character varying)::text, ('SELLER_DECLARED'::character varying)::text, ('SUGGESTED'::character varying)::text, ('UNKNOWN'::character varying)::text]))),
    CONSTRAINT chk_product_events__event_type CHECK (((event_type)::text = ANY (ARRAY[('PRODUCT_VIEW'::character varying)::text, ('SEARCH_RESULT_CLICK'::character varying)::text, ('ADD_TO_CART'::character varying)::text, ('REMOVE_FROM_CART'::character varying)::text, ('CART_QUANTITY_CHANGED'::character varying)::text, ('CONTACT_STORE'::character varying)::text, ('COMPATIBILITY_CHECK'::character varying)::text, ('FAVORITE_ADDED'::character varying)::text, ('FAVORITE_REMOVED'::character varying)::text, ('SHARE'::character varying)::text]))),
    CONSTRAINT chk_product_events__prices CHECK (((displayed_price >= (0)::numeric) AND (displayed_list_price >= (0)::numeric))),
    CONSTRAINT chk_product_events__result_position CHECK ((result_position >= 1))
);


--
-- Name: search_events; Type: TABLE; Schema: tracking; Owner: -
--

CREATE TABLE tracking.search_events (
    id bigint NOT NULL,
    event_id uuid NOT NULL,
    occurred_at timestamp with time zone NOT NULL,
    received_at timestamp with time zone DEFAULT now() NOT NULL,
    session_id uuid NOT NULL,
    anonymous_id uuid NOT NULL,
    subject_key uuid,
    surface character varying(20) NOT NULL,
    search_type character varying(20) NOT NULL,
    query_text character varying(200),
    query_hash character(64),
    make_id uuid,
    model_id uuid,
    version_id uuid,
    vehicle_year smallint,
    vin_wmi character(3),
    vin_model_year_code character(1),
    vin_decoded boolean,
    customer_vehicle_used boolean DEFAULT false NOT NULL,
    category_id uuid,
    manufacturer_id uuid,
    store_id uuid,
    price_min numeric(12,2),
    price_max numeric(12,2),
    geo_municipality_code character(5),
    filters jsonb DEFAULT '{}'::jsonb NOT NULL,
    sort character varying(30),
    page smallint DEFAULT 1 NOT NULL,
    results_count integer NOT NULL,
    zero_results boolean GENERATED ALWAYS AS ((results_count = 0)) STORED,
    compatible_results_count integer,
    latency_ms integer,
    CONSTRAINT chk_search_events__filters CHECK (((jsonb_typeof(filters) = 'object'::text) AND (pg_column_size(filters) <= 2048))),
    CONSTRAINT chk_search_events__latency CHECK ((latency_ms >= 0)),
    CONSTRAINT chk_search_events__page CHECK ((page >= 1)),
    CONSTRAINT chk_search_events__prices CHECK (((price_min >= (0)::numeric) AND (price_max >= (0)::numeric) AND (price_max >= price_min))),
    CONSTRAINT chk_search_events__query_hash CHECK ((query_hash ~ '^[0-9a-f]{64}$'::text)),
    CONSTRAINT chk_search_events__query_text CHECK (((char_length((query_text)::text) >= 1) AND (char_length((query_text)::text) <= 200) AND ((query_text)::text !~ '@'::text) AND ((query_text)::text !~ '(^|[^0-9])(\+?57)?3[0-9]{9}([^0-9]|$)'::text) AND ((query_text)::text !~* '(^|[^A-Z0-9])[A-HJ-NPR-Z0-9]{17}([^A-Z0-9]|$)'::text))),
    CONSTRAINT chk_search_events__results CHECK (((results_count >= 0) AND (compatible_results_count >= 0) AND (compatible_results_count <= results_count))),
    CONSTRAINT chk_search_events__search_type CHECK (((search_type)::text = ANY (ARRAY[('TEXT'::character varying)::text, ('PART_NUMBER'::character varying)::text, ('VEHICLE'::character varying)::text, ('VIN'::character varying)::text, ('SEMANTIC'::character varying)::text, ('CATEGORY_BROWSE'::character varying)::text]))),
    CONSTRAINT chk_search_events__surface CHECK (((surface)::text = ANY (ARRAY[('MARKETPLACE'::character varying)::text, ('STORESUITE'::character varying)::text, ('OPERATIONS'::character varying)::text]))),
    CONSTRAINT chk_search_events__vehicle_year CHECK (((vehicle_year >= 1950) AND (vehicle_year <= 2100))),
    CONSTRAINT chk_search_events__vin_wmi CHECK ((vin_wmi ~ '^[A-HJ-NPR-Z0-9]{3}$'::text))
)
PARTITION BY RANGE (occurred_at);


--
-- Name: search_events_id_seq; Type: SEQUENCE; Schema: tracking; Owner: -
--

CREATE SEQUENCE tracking.search_events_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: search_events_id_seq; Type: SEQUENCE OWNED BY; Schema: tracking; Owner: -
--

ALTER SEQUENCE tracking.search_events_id_seq OWNED BY tracking.search_events.id;


--
-- Name: search_events_default; Type: TABLE; Schema: tracking; Owner: -
--

CREATE TABLE tracking.search_events_default (
    id bigint DEFAULT nextval('tracking.search_events_id_seq'::regclass) NOT NULL,
    event_id uuid NOT NULL,
    occurred_at timestamp with time zone NOT NULL,
    received_at timestamp with time zone DEFAULT now() NOT NULL,
    session_id uuid NOT NULL,
    anonymous_id uuid NOT NULL,
    subject_key uuid,
    surface character varying(20) NOT NULL,
    search_type character varying(20) NOT NULL,
    query_text character varying(200),
    query_hash character(64),
    make_id uuid,
    model_id uuid,
    version_id uuid,
    vehicle_year smallint,
    vin_wmi character(3),
    vin_model_year_code character(1),
    vin_decoded boolean,
    customer_vehicle_used boolean DEFAULT false NOT NULL,
    category_id uuid,
    manufacturer_id uuid,
    store_id uuid,
    price_min numeric(12,2),
    price_max numeric(12,2),
    geo_municipality_code character(5),
    filters jsonb DEFAULT '{}'::jsonb NOT NULL,
    sort character varying(30),
    page smallint DEFAULT 1 NOT NULL,
    results_count integer NOT NULL,
    zero_results boolean GENERATED ALWAYS AS ((results_count = 0)) STORED,
    compatible_results_count integer,
    latency_ms integer,
    CONSTRAINT chk_search_events__filters CHECK (((jsonb_typeof(filters) = 'object'::text) AND (pg_column_size(filters) <= 2048))),
    CONSTRAINT chk_search_events__latency CHECK ((latency_ms >= 0)),
    CONSTRAINT chk_search_events__page CHECK ((page >= 1)),
    CONSTRAINT chk_search_events__prices CHECK (((price_min >= (0)::numeric) AND (price_max >= (0)::numeric) AND (price_max >= price_min))),
    CONSTRAINT chk_search_events__query_hash CHECK ((query_hash ~ '^[0-9a-f]{64}$'::text)),
    CONSTRAINT chk_search_events__query_text CHECK (((char_length((query_text)::text) >= 1) AND (char_length((query_text)::text) <= 200) AND ((query_text)::text !~ '@'::text) AND ((query_text)::text !~ '(^|[^0-9])(\+?57)?3[0-9]{9}([^0-9]|$)'::text) AND ((query_text)::text !~* '(^|[^A-Z0-9])[A-HJ-NPR-Z0-9]{17}([^A-Z0-9]|$)'::text))),
    CONSTRAINT chk_search_events__results CHECK (((results_count >= 0) AND (compatible_results_count >= 0) AND (compatible_results_count <= results_count))),
    CONSTRAINT chk_search_events__search_type CHECK (((search_type)::text = ANY (ARRAY[('TEXT'::character varying)::text, ('PART_NUMBER'::character varying)::text, ('VEHICLE'::character varying)::text, ('VIN'::character varying)::text, ('SEMANTIC'::character varying)::text, ('CATEGORY_BROWSE'::character varying)::text]))),
    CONSTRAINT chk_search_events__surface CHECK (((surface)::text = ANY (ARRAY[('MARKETPLACE'::character varying)::text, ('STORESUITE'::character varying)::text, ('OPERATIONS'::character varying)::text]))),
    CONSTRAINT chk_search_events__vehicle_year CHECK (((vehicle_year >= 1950) AND (vehicle_year <= 2100))),
    CONSTRAINT chk_search_events__vin_wmi CHECK ((vin_wmi ~ '^[A-HJ-NPR-Z0-9]{3}$'::text))
);


--
-- Name: search_events_p202610; Type: TABLE; Schema: tracking; Owner: -
--

CREATE TABLE tracking.search_events_p202610 (
    id bigint DEFAULT nextval('tracking.search_events_id_seq'::regclass) NOT NULL,
    event_id uuid NOT NULL,
    occurred_at timestamp with time zone NOT NULL,
    received_at timestamp with time zone DEFAULT now() NOT NULL,
    session_id uuid NOT NULL,
    anonymous_id uuid NOT NULL,
    subject_key uuid,
    surface character varying(20) NOT NULL,
    search_type character varying(20) NOT NULL,
    query_text character varying(200),
    query_hash character(64),
    make_id uuid,
    model_id uuid,
    version_id uuid,
    vehicle_year smallint,
    vin_wmi character(3),
    vin_model_year_code character(1),
    vin_decoded boolean,
    customer_vehicle_used boolean DEFAULT false NOT NULL,
    category_id uuid,
    manufacturer_id uuid,
    store_id uuid,
    price_min numeric(12,2),
    price_max numeric(12,2),
    geo_municipality_code character(5),
    filters jsonb DEFAULT '{}'::jsonb NOT NULL,
    sort character varying(30),
    page smallint DEFAULT 1 NOT NULL,
    results_count integer NOT NULL,
    zero_results boolean GENERATED ALWAYS AS ((results_count = 0)) STORED,
    compatible_results_count integer,
    latency_ms integer,
    CONSTRAINT chk_search_events__filters CHECK (((jsonb_typeof(filters) = 'object'::text) AND (pg_column_size(filters) <= 2048))),
    CONSTRAINT chk_search_events__latency CHECK ((latency_ms >= 0)),
    CONSTRAINT chk_search_events__page CHECK ((page >= 1)),
    CONSTRAINT chk_search_events__prices CHECK (((price_min >= (0)::numeric) AND (price_max >= (0)::numeric) AND (price_max >= price_min))),
    CONSTRAINT chk_search_events__query_hash CHECK ((query_hash ~ '^[0-9a-f]{64}$'::text)),
    CONSTRAINT chk_search_events__query_text CHECK (((char_length((query_text)::text) >= 1) AND (char_length((query_text)::text) <= 200) AND ((query_text)::text !~ '@'::text) AND ((query_text)::text !~ '(^|[^0-9])(\+?57)?3[0-9]{9}([^0-9]|$)'::text) AND ((query_text)::text !~* '(^|[^A-Z0-9])[A-HJ-NPR-Z0-9]{17}([^A-Z0-9]|$)'::text))),
    CONSTRAINT chk_search_events__results CHECK (((results_count >= 0) AND (compatible_results_count >= 0) AND (compatible_results_count <= results_count))),
    CONSTRAINT chk_search_events__search_type CHECK (((search_type)::text = ANY (ARRAY[('TEXT'::character varying)::text, ('PART_NUMBER'::character varying)::text, ('VEHICLE'::character varying)::text, ('VIN'::character varying)::text, ('SEMANTIC'::character varying)::text, ('CATEGORY_BROWSE'::character varying)::text]))),
    CONSTRAINT chk_search_events__surface CHECK (((surface)::text = ANY (ARRAY[('MARKETPLACE'::character varying)::text, ('STORESUITE'::character varying)::text, ('OPERATIONS'::character varying)::text]))),
    CONSTRAINT chk_search_events__vehicle_year CHECK (((vehicle_year >= 1950) AND (vehicle_year <= 2100))),
    CONSTRAINT chk_search_events__vin_wmi CHECK ((vin_wmi ~ '^[A-HJ-NPR-Z0-9]{3}$'::text))
);


--
-- Name: search_events_p202611; Type: TABLE; Schema: tracking; Owner: -
--

CREATE TABLE tracking.search_events_p202611 (
    id bigint DEFAULT nextval('tracking.search_events_id_seq'::regclass) NOT NULL,
    event_id uuid NOT NULL,
    occurred_at timestamp with time zone NOT NULL,
    received_at timestamp with time zone DEFAULT now() NOT NULL,
    session_id uuid NOT NULL,
    anonymous_id uuid NOT NULL,
    subject_key uuid,
    surface character varying(20) NOT NULL,
    search_type character varying(20) NOT NULL,
    query_text character varying(200),
    query_hash character(64),
    make_id uuid,
    model_id uuid,
    version_id uuid,
    vehicle_year smallint,
    vin_wmi character(3),
    vin_model_year_code character(1),
    vin_decoded boolean,
    customer_vehicle_used boolean DEFAULT false NOT NULL,
    category_id uuid,
    manufacturer_id uuid,
    store_id uuid,
    price_min numeric(12,2),
    price_max numeric(12,2),
    geo_municipality_code character(5),
    filters jsonb DEFAULT '{}'::jsonb NOT NULL,
    sort character varying(30),
    page smallint DEFAULT 1 NOT NULL,
    results_count integer NOT NULL,
    zero_results boolean GENERATED ALWAYS AS ((results_count = 0)) STORED,
    compatible_results_count integer,
    latency_ms integer,
    CONSTRAINT chk_search_events__filters CHECK (((jsonb_typeof(filters) = 'object'::text) AND (pg_column_size(filters) <= 2048))),
    CONSTRAINT chk_search_events__latency CHECK ((latency_ms >= 0)),
    CONSTRAINT chk_search_events__page CHECK ((page >= 1)),
    CONSTRAINT chk_search_events__prices CHECK (((price_min >= (0)::numeric) AND (price_max >= (0)::numeric) AND (price_max >= price_min))),
    CONSTRAINT chk_search_events__query_hash CHECK ((query_hash ~ '^[0-9a-f]{64}$'::text)),
    CONSTRAINT chk_search_events__query_text CHECK (((char_length((query_text)::text) >= 1) AND (char_length((query_text)::text) <= 200) AND ((query_text)::text !~ '@'::text) AND ((query_text)::text !~ '(^|[^0-9])(\+?57)?3[0-9]{9}([^0-9]|$)'::text) AND ((query_text)::text !~* '(^|[^A-Z0-9])[A-HJ-NPR-Z0-9]{17}([^A-Z0-9]|$)'::text))),
    CONSTRAINT chk_search_events__results CHECK (((results_count >= 0) AND (compatible_results_count >= 0) AND (compatible_results_count <= results_count))),
    CONSTRAINT chk_search_events__search_type CHECK (((search_type)::text = ANY (ARRAY[('TEXT'::character varying)::text, ('PART_NUMBER'::character varying)::text, ('VEHICLE'::character varying)::text, ('VIN'::character varying)::text, ('SEMANTIC'::character varying)::text, ('CATEGORY_BROWSE'::character varying)::text]))),
    CONSTRAINT chk_search_events__surface CHECK (((surface)::text = ANY (ARRAY[('MARKETPLACE'::character varying)::text, ('STORESUITE'::character varying)::text, ('OPERATIONS'::character varying)::text]))),
    CONSTRAINT chk_search_events__vehicle_year CHECK (((vehicle_year >= 1950) AND (vehicle_year <= 2100))),
    CONSTRAINT chk_search_events__vin_wmi CHECK ((vin_wmi ~ '^[A-HJ-NPR-Z0-9]{3}$'::text))
);


--
-- Name: search_events_p202612; Type: TABLE; Schema: tracking; Owner: -
--

CREATE TABLE tracking.search_events_p202612 (
    id bigint DEFAULT nextval('tracking.search_events_id_seq'::regclass) NOT NULL,
    event_id uuid NOT NULL,
    occurred_at timestamp with time zone NOT NULL,
    received_at timestamp with time zone DEFAULT now() NOT NULL,
    session_id uuid NOT NULL,
    anonymous_id uuid NOT NULL,
    subject_key uuid,
    surface character varying(20) NOT NULL,
    search_type character varying(20) NOT NULL,
    query_text character varying(200),
    query_hash character(64),
    make_id uuid,
    model_id uuid,
    version_id uuid,
    vehicle_year smallint,
    vin_wmi character(3),
    vin_model_year_code character(1),
    vin_decoded boolean,
    customer_vehicle_used boolean DEFAULT false NOT NULL,
    category_id uuid,
    manufacturer_id uuid,
    store_id uuid,
    price_min numeric(12,2),
    price_max numeric(12,2),
    geo_municipality_code character(5),
    filters jsonb DEFAULT '{}'::jsonb NOT NULL,
    sort character varying(30),
    page smallint DEFAULT 1 NOT NULL,
    results_count integer NOT NULL,
    zero_results boolean GENERATED ALWAYS AS ((results_count = 0)) STORED,
    compatible_results_count integer,
    latency_ms integer,
    CONSTRAINT chk_search_events__filters CHECK (((jsonb_typeof(filters) = 'object'::text) AND (pg_column_size(filters) <= 2048))),
    CONSTRAINT chk_search_events__latency CHECK ((latency_ms >= 0)),
    CONSTRAINT chk_search_events__page CHECK ((page >= 1)),
    CONSTRAINT chk_search_events__prices CHECK (((price_min >= (0)::numeric) AND (price_max >= (0)::numeric) AND (price_max >= price_min))),
    CONSTRAINT chk_search_events__query_hash CHECK ((query_hash ~ '^[0-9a-f]{64}$'::text)),
    CONSTRAINT chk_search_events__query_text CHECK (((char_length((query_text)::text) >= 1) AND (char_length((query_text)::text) <= 200) AND ((query_text)::text !~ '@'::text) AND ((query_text)::text !~ '(^|[^0-9])(\+?57)?3[0-9]{9}([^0-9]|$)'::text) AND ((query_text)::text !~* '(^|[^A-Z0-9])[A-HJ-NPR-Z0-9]{17}([^A-Z0-9]|$)'::text))),
    CONSTRAINT chk_search_events__results CHECK (((results_count >= 0) AND (compatible_results_count >= 0) AND (compatible_results_count <= results_count))),
    CONSTRAINT chk_search_events__search_type CHECK (((search_type)::text = ANY (ARRAY[('TEXT'::character varying)::text, ('PART_NUMBER'::character varying)::text, ('VEHICLE'::character varying)::text, ('VIN'::character varying)::text, ('SEMANTIC'::character varying)::text, ('CATEGORY_BROWSE'::character varying)::text]))),
    CONSTRAINT chk_search_events__surface CHECK (((surface)::text = ANY (ARRAY[('MARKETPLACE'::character varying)::text, ('STORESUITE'::character varying)::text, ('OPERATIONS'::character varying)::text]))),
    CONSTRAINT chk_search_events__vehicle_year CHECK (((vehicle_year >= 1950) AND (vehicle_year <= 2100))),
    CONSTRAINT chk_search_events__vin_wmi CHECK ((vin_wmi ~ '^[A-HJ-NPR-Z0-9]{3}$'::text))
);


--
-- Name: search_events_p202701; Type: TABLE; Schema: tracking; Owner: -
--

CREATE TABLE tracking.search_events_p202701 (
    id bigint DEFAULT nextval('tracking.search_events_id_seq'::regclass) NOT NULL,
    event_id uuid NOT NULL,
    occurred_at timestamp with time zone NOT NULL,
    received_at timestamp with time zone DEFAULT now() NOT NULL,
    session_id uuid NOT NULL,
    anonymous_id uuid NOT NULL,
    subject_key uuid,
    surface character varying(20) NOT NULL,
    search_type character varying(20) NOT NULL,
    query_text character varying(200),
    query_hash character(64),
    make_id uuid,
    model_id uuid,
    version_id uuid,
    vehicle_year smallint,
    vin_wmi character(3),
    vin_model_year_code character(1),
    vin_decoded boolean,
    customer_vehicle_used boolean DEFAULT false NOT NULL,
    category_id uuid,
    manufacturer_id uuid,
    store_id uuid,
    price_min numeric(12,2),
    price_max numeric(12,2),
    geo_municipality_code character(5),
    filters jsonb DEFAULT '{}'::jsonb NOT NULL,
    sort character varying(30),
    page smallint DEFAULT 1 NOT NULL,
    results_count integer NOT NULL,
    zero_results boolean GENERATED ALWAYS AS ((results_count = 0)) STORED,
    compatible_results_count integer,
    latency_ms integer,
    CONSTRAINT chk_search_events__filters CHECK (((jsonb_typeof(filters) = 'object'::text) AND (pg_column_size(filters) <= 2048))),
    CONSTRAINT chk_search_events__latency CHECK ((latency_ms >= 0)),
    CONSTRAINT chk_search_events__page CHECK ((page >= 1)),
    CONSTRAINT chk_search_events__prices CHECK (((price_min >= (0)::numeric) AND (price_max >= (0)::numeric) AND (price_max >= price_min))),
    CONSTRAINT chk_search_events__query_hash CHECK ((query_hash ~ '^[0-9a-f]{64}$'::text)),
    CONSTRAINT chk_search_events__query_text CHECK (((char_length((query_text)::text) >= 1) AND (char_length((query_text)::text) <= 200) AND ((query_text)::text !~ '@'::text) AND ((query_text)::text !~ '(^|[^0-9])(\+?57)?3[0-9]{9}([^0-9]|$)'::text) AND ((query_text)::text !~* '(^|[^A-Z0-9])[A-HJ-NPR-Z0-9]{17}([^A-Z0-9]|$)'::text))),
    CONSTRAINT chk_search_events__results CHECK (((results_count >= 0) AND (compatible_results_count >= 0) AND (compatible_results_count <= results_count))),
    CONSTRAINT chk_search_events__search_type CHECK (((search_type)::text = ANY (ARRAY[('TEXT'::character varying)::text, ('PART_NUMBER'::character varying)::text, ('VEHICLE'::character varying)::text, ('VIN'::character varying)::text, ('SEMANTIC'::character varying)::text, ('CATEGORY_BROWSE'::character varying)::text]))),
    CONSTRAINT chk_search_events__surface CHECK (((surface)::text = ANY (ARRAY[('MARKETPLACE'::character varying)::text, ('STORESUITE'::character varying)::text, ('OPERATIONS'::character varying)::text]))),
    CONSTRAINT chk_search_events__vehicle_year CHECK (((vehicle_year >= 1950) AND (vehicle_year <= 2100))),
    CONSTRAINT chk_search_events__vin_wmi CHECK ((vin_wmi ~ '^[A-HJ-NPR-Z0-9]{3}$'::text))
);


--
-- Name: sessions; Type: TABLE; Schema: tracking; Owner: -
--

CREATE TABLE tracking.sessions (
    session_id uuid NOT NULL,
    started_at timestamp with time zone NOT NULL,
    last_seen_at timestamp with time zone NOT NULL,
    anonymous_id uuid NOT NULL,
    subject_key uuid,
    surface character varying(20) NOT NULL,
    device_type character varying(10) NOT NULL,
    os_family character varying(30),
    browser_family character varying(30),
    app_version character varying(20),
    utm_source character varying(100),
    utm_medium character varying(100),
    utm_campaign character varying(150),
    utm_term character varying(150),
    utm_content character varying(150),
    referrer_host character varying(255),
    landing_path character varying(500),
    geo_department_code character(2),
    geo_municipality_code character(5),
    is_bot boolean DEFAULT false NOT NULL,
    CONSTRAINT chk_sessions__device_type CHECK (((device_type)::text = ANY (ARRAY[('DESKTOP'::character varying)::text, ('MOBILE'::character varying)::text, ('TABLET'::character varying)::text, ('OTHER'::character varying)::text, ('UNKNOWN'::character varying)::text]))),
    CONSTRAINT chk_sessions__landing_path CHECK ((((landing_path)::text !~ '\?(?!(utm_[a-z]+=[^&]*&?)+$)'::text) AND ((landing_path)::text !~ '@'::text) AND ((landing_path)::text !~ '(^|[^0-9])(\+?57)?3[0-9]{9}([^0-9]|$)'::text))),
    CONSTRAINT chk_sessions__last_seen CHECK ((last_seen_at >= started_at)),
    CONSTRAINT chk_sessions__referrer_host CHECK (((referrer_host)::text ~ '^[A-Za-z0-9.-]+(:[0-9]+)?$'::text)),
    CONSTRAINT chk_sessions__surface CHECK (((surface)::text = ANY (ARRAY[('MARKETPLACE'::character varying)::text, ('STORESUITE'::character varying)::text, ('OPERATIONS'::character varying)::text])))
)
PARTITION BY RANGE (started_at);


--
-- Name: sessions_default; Type: TABLE; Schema: tracking; Owner: -
--

CREATE TABLE tracking.sessions_default (
    session_id uuid NOT NULL,
    started_at timestamp with time zone NOT NULL,
    last_seen_at timestamp with time zone NOT NULL,
    anonymous_id uuid NOT NULL,
    subject_key uuid,
    surface character varying(20) NOT NULL,
    device_type character varying(10) NOT NULL,
    os_family character varying(30),
    browser_family character varying(30),
    app_version character varying(20),
    utm_source character varying(100),
    utm_medium character varying(100),
    utm_campaign character varying(150),
    utm_term character varying(150),
    utm_content character varying(150),
    referrer_host character varying(255),
    landing_path character varying(500),
    geo_department_code character(2),
    geo_municipality_code character(5),
    is_bot boolean DEFAULT false NOT NULL,
    CONSTRAINT chk_sessions__device_type CHECK (((device_type)::text = ANY (ARRAY[('DESKTOP'::character varying)::text, ('MOBILE'::character varying)::text, ('TABLET'::character varying)::text, ('OTHER'::character varying)::text, ('UNKNOWN'::character varying)::text]))),
    CONSTRAINT chk_sessions__landing_path CHECK ((((landing_path)::text !~ '\?(?!(utm_[a-z]+=[^&]*&?)+$)'::text) AND ((landing_path)::text !~ '@'::text) AND ((landing_path)::text !~ '(^|[^0-9])(\+?57)?3[0-9]{9}([^0-9]|$)'::text))),
    CONSTRAINT chk_sessions__last_seen CHECK ((last_seen_at >= started_at)),
    CONSTRAINT chk_sessions__referrer_host CHECK (((referrer_host)::text ~ '^[A-Za-z0-9.-]+(:[0-9]+)?$'::text)),
    CONSTRAINT chk_sessions__surface CHECK (((surface)::text = ANY (ARRAY[('MARKETPLACE'::character varying)::text, ('STORESUITE'::character varying)::text, ('OPERATIONS'::character varying)::text])))
);


--
-- Name: sessions_p202610; Type: TABLE; Schema: tracking; Owner: -
--

CREATE TABLE tracking.sessions_p202610 (
    session_id uuid NOT NULL,
    started_at timestamp with time zone NOT NULL,
    last_seen_at timestamp with time zone NOT NULL,
    anonymous_id uuid NOT NULL,
    subject_key uuid,
    surface character varying(20) NOT NULL,
    device_type character varying(10) NOT NULL,
    os_family character varying(30),
    browser_family character varying(30),
    app_version character varying(20),
    utm_source character varying(100),
    utm_medium character varying(100),
    utm_campaign character varying(150),
    utm_term character varying(150),
    utm_content character varying(150),
    referrer_host character varying(255),
    landing_path character varying(500),
    geo_department_code character(2),
    geo_municipality_code character(5),
    is_bot boolean DEFAULT false NOT NULL,
    CONSTRAINT chk_sessions__device_type CHECK (((device_type)::text = ANY (ARRAY[('DESKTOP'::character varying)::text, ('MOBILE'::character varying)::text, ('TABLET'::character varying)::text, ('OTHER'::character varying)::text, ('UNKNOWN'::character varying)::text]))),
    CONSTRAINT chk_sessions__landing_path CHECK ((((landing_path)::text !~ '\?(?!(utm_[a-z]+=[^&]*&?)+$)'::text) AND ((landing_path)::text !~ '@'::text) AND ((landing_path)::text !~ '(^|[^0-9])(\+?57)?3[0-9]{9}([^0-9]|$)'::text))),
    CONSTRAINT chk_sessions__last_seen CHECK ((last_seen_at >= started_at)),
    CONSTRAINT chk_sessions__referrer_host CHECK (((referrer_host)::text ~ '^[A-Za-z0-9.-]+(:[0-9]+)?$'::text)),
    CONSTRAINT chk_sessions__surface CHECK (((surface)::text = ANY (ARRAY[('MARKETPLACE'::character varying)::text, ('STORESUITE'::character varying)::text, ('OPERATIONS'::character varying)::text])))
);


--
-- Name: sessions_p202611; Type: TABLE; Schema: tracking; Owner: -
--

CREATE TABLE tracking.sessions_p202611 (
    session_id uuid NOT NULL,
    started_at timestamp with time zone NOT NULL,
    last_seen_at timestamp with time zone NOT NULL,
    anonymous_id uuid NOT NULL,
    subject_key uuid,
    surface character varying(20) NOT NULL,
    device_type character varying(10) NOT NULL,
    os_family character varying(30),
    browser_family character varying(30),
    app_version character varying(20),
    utm_source character varying(100),
    utm_medium character varying(100),
    utm_campaign character varying(150),
    utm_term character varying(150),
    utm_content character varying(150),
    referrer_host character varying(255),
    landing_path character varying(500),
    geo_department_code character(2),
    geo_municipality_code character(5),
    is_bot boolean DEFAULT false NOT NULL,
    CONSTRAINT chk_sessions__device_type CHECK (((device_type)::text = ANY (ARRAY[('DESKTOP'::character varying)::text, ('MOBILE'::character varying)::text, ('TABLET'::character varying)::text, ('OTHER'::character varying)::text, ('UNKNOWN'::character varying)::text]))),
    CONSTRAINT chk_sessions__landing_path CHECK ((((landing_path)::text !~ '\?(?!(utm_[a-z]+=[^&]*&?)+$)'::text) AND ((landing_path)::text !~ '@'::text) AND ((landing_path)::text !~ '(^|[^0-9])(\+?57)?3[0-9]{9}([^0-9]|$)'::text))),
    CONSTRAINT chk_sessions__last_seen CHECK ((last_seen_at >= started_at)),
    CONSTRAINT chk_sessions__referrer_host CHECK (((referrer_host)::text ~ '^[A-Za-z0-9.-]+(:[0-9]+)?$'::text)),
    CONSTRAINT chk_sessions__surface CHECK (((surface)::text = ANY (ARRAY[('MARKETPLACE'::character varying)::text, ('STORESUITE'::character varying)::text, ('OPERATIONS'::character varying)::text])))
);


--
-- Name: sessions_p202612; Type: TABLE; Schema: tracking; Owner: -
--

CREATE TABLE tracking.sessions_p202612 (
    session_id uuid NOT NULL,
    started_at timestamp with time zone NOT NULL,
    last_seen_at timestamp with time zone NOT NULL,
    anonymous_id uuid NOT NULL,
    subject_key uuid,
    surface character varying(20) NOT NULL,
    device_type character varying(10) NOT NULL,
    os_family character varying(30),
    browser_family character varying(30),
    app_version character varying(20),
    utm_source character varying(100),
    utm_medium character varying(100),
    utm_campaign character varying(150),
    utm_term character varying(150),
    utm_content character varying(150),
    referrer_host character varying(255),
    landing_path character varying(500),
    geo_department_code character(2),
    geo_municipality_code character(5),
    is_bot boolean DEFAULT false NOT NULL,
    CONSTRAINT chk_sessions__device_type CHECK (((device_type)::text = ANY (ARRAY[('DESKTOP'::character varying)::text, ('MOBILE'::character varying)::text, ('TABLET'::character varying)::text, ('OTHER'::character varying)::text, ('UNKNOWN'::character varying)::text]))),
    CONSTRAINT chk_sessions__landing_path CHECK ((((landing_path)::text !~ '\?(?!(utm_[a-z]+=[^&]*&?)+$)'::text) AND ((landing_path)::text !~ '@'::text) AND ((landing_path)::text !~ '(^|[^0-9])(\+?57)?3[0-9]{9}([^0-9]|$)'::text))),
    CONSTRAINT chk_sessions__last_seen CHECK ((last_seen_at >= started_at)),
    CONSTRAINT chk_sessions__referrer_host CHECK (((referrer_host)::text ~ '^[A-Za-z0-9.-]+(:[0-9]+)?$'::text)),
    CONSTRAINT chk_sessions__surface CHECK (((surface)::text = ANY (ARRAY[('MARKETPLACE'::character varying)::text, ('STORESUITE'::character varying)::text, ('OPERATIONS'::character varying)::text])))
);


--
-- Name: sessions_p202701; Type: TABLE; Schema: tracking; Owner: -
--

CREATE TABLE tracking.sessions_p202701 (
    session_id uuid NOT NULL,
    started_at timestamp with time zone NOT NULL,
    last_seen_at timestamp with time zone NOT NULL,
    anonymous_id uuid NOT NULL,
    subject_key uuid,
    surface character varying(20) NOT NULL,
    device_type character varying(10) NOT NULL,
    os_family character varying(30),
    browser_family character varying(30),
    app_version character varying(20),
    utm_source character varying(100),
    utm_medium character varying(100),
    utm_campaign character varying(150),
    utm_term character varying(150),
    utm_content character varying(150),
    referrer_host character varying(255),
    landing_path character varying(500),
    geo_department_code character(2),
    geo_municipality_code character(5),
    is_bot boolean DEFAULT false NOT NULL,
    CONSTRAINT chk_sessions__device_type CHECK (((device_type)::text = ANY (ARRAY[('DESKTOP'::character varying)::text, ('MOBILE'::character varying)::text, ('TABLET'::character varying)::text, ('OTHER'::character varying)::text, ('UNKNOWN'::character varying)::text]))),
    CONSTRAINT chk_sessions__landing_path CHECK ((((landing_path)::text !~ '\?(?!(utm_[a-z]+=[^&]*&?)+$)'::text) AND ((landing_path)::text !~ '@'::text) AND ((landing_path)::text !~ '(^|[^0-9])(\+?57)?3[0-9]{9}([^0-9]|$)'::text))),
    CONSTRAINT chk_sessions__last_seen CHECK ((last_seen_at >= started_at)),
    CONSTRAINT chk_sessions__referrer_host CHECK (((referrer_host)::text ~ '^[A-Za-z0-9.-]+(:[0-9]+)?$'::text)),
    CONSTRAINT chk_sessions__surface CHECK (((surface)::text = ANY (ARRAY[('MARKETPLACE'::character varying)::text, ('STORESUITE'::character varying)::text, ('OPERATIONS'::character varying)::text])))
);


--
-- Name: customer_features_default; Type: TABLE ATTACH; Schema: ml; Owner: -
--

ALTER TABLE ONLY ml.customer_features ATTACH PARTITION ml.customer_features_default DEFAULT;


--
-- Name: customer_features_p202610; Type: TABLE ATTACH; Schema: ml; Owner: -
--

ALTER TABLE ONLY ml.customer_features ATTACH PARTITION ml.customer_features_p202610 FOR VALUES FROM ('2026-10-01') TO ('2026-11-01');


--
-- Name: customer_features_p202611; Type: TABLE ATTACH; Schema: ml; Owner: -
--

ALTER TABLE ONLY ml.customer_features ATTACH PARTITION ml.customer_features_p202611 FOR VALUES FROM ('2026-11-01') TO ('2026-12-01');


--
-- Name: customer_features_p202612; Type: TABLE ATTACH; Schema: ml; Owner: -
--

ALTER TABLE ONLY ml.customer_features ATTACH PARTITION ml.customer_features_p202612 FOR VALUES FROM ('2026-12-01') TO ('2027-01-01');


--
-- Name: customer_features_p202701; Type: TABLE ATTACH; Schema: ml; Owner: -
--

ALTER TABLE ONLY ml.customer_features ATTACH PARTITION ml.customer_features_p202701 FOR VALUES FROM ('2027-01-01') TO ('2027-02-01');


--
-- Name: predictions_default; Type: TABLE ATTACH; Schema: ml; Owner: -
--

ALTER TABLE ONLY ml.predictions ATTACH PARTITION ml.predictions_default DEFAULT;


--
-- Name: predictions_p202610; Type: TABLE ATTACH; Schema: ml; Owner: -
--

ALTER TABLE ONLY ml.predictions ATTACH PARTITION ml.predictions_p202610 FOR VALUES FROM ('2026-10-01 00:00:00+00') TO ('2026-11-01 00:00:00+00');


--
-- Name: predictions_p202611; Type: TABLE ATTACH; Schema: ml; Owner: -
--

ALTER TABLE ONLY ml.predictions ATTACH PARTITION ml.predictions_p202611 FOR VALUES FROM ('2026-11-01 00:00:00+00') TO ('2026-12-01 00:00:00+00');


--
-- Name: predictions_p202612; Type: TABLE ATTACH; Schema: ml; Owner: -
--

ALTER TABLE ONLY ml.predictions ATTACH PARTITION ml.predictions_p202612 FOR VALUES FROM ('2026-12-01 00:00:00+00') TO ('2027-01-01 00:00:00+00');


--
-- Name: predictions_p202701; Type: TABLE ATTACH; Schema: ml; Owner: -
--

ALTER TABLE ONLY ml.predictions ATTACH PARTITION ml.predictions_p202701 FOR VALUES FROM ('2027-01-01 00:00:00+00') TO ('2027-02-01 00:00:00+00');


--
-- Name: product_branch_features_default; Type: TABLE ATTACH; Schema: ml; Owner: -
--

ALTER TABLE ONLY ml.product_branch_features ATTACH PARTITION ml.product_branch_features_default DEFAULT;


--
-- Name: product_branch_features_p202610; Type: TABLE ATTACH; Schema: ml; Owner: -
--

ALTER TABLE ONLY ml.product_branch_features ATTACH PARTITION ml.product_branch_features_p202610 FOR VALUES FROM ('2026-10-01') TO ('2026-11-01');


--
-- Name: product_branch_features_p202611; Type: TABLE ATTACH; Schema: ml; Owner: -
--

ALTER TABLE ONLY ml.product_branch_features ATTACH PARTITION ml.product_branch_features_p202611 FOR VALUES FROM ('2026-11-01') TO ('2026-12-01');


--
-- Name: product_branch_features_p202612; Type: TABLE ATTACH; Schema: ml; Owner: -
--

ALTER TABLE ONLY ml.product_branch_features ATTACH PARTITION ml.product_branch_features_p202612 FOR VALUES FROM ('2026-12-01') TO ('2027-01-01');


--
-- Name: product_branch_features_p202701; Type: TABLE ATTACH; Schema: ml; Owner: -
--

ALTER TABLE ONLY ml.product_branch_features ATTACH PARTITION ml.product_branch_features_p202701 FOR VALUES FROM ('2027-01-01') TO ('2027-02-01');


--
-- Name: inventory_daily_snapshots_default; Type: TABLE ATTACH; Schema: public; Owner: -
--

ALTER TABLE ONLY public.inventory_daily_snapshots ATTACH PARTITION public.inventory_daily_snapshots_default DEFAULT;


--
-- Name: inventory_daily_snapshots_p202610; Type: TABLE ATTACH; Schema: public; Owner: -
--

ALTER TABLE ONLY public.inventory_daily_snapshots ATTACH PARTITION public.inventory_daily_snapshots_p202610 FOR VALUES FROM ('2026-10-01') TO ('2026-11-01');


--
-- Name: inventory_daily_snapshots_p202611; Type: TABLE ATTACH; Schema: public; Owner: -
--

ALTER TABLE ONLY public.inventory_daily_snapshots ATTACH PARTITION public.inventory_daily_snapshots_p202611 FOR VALUES FROM ('2026-11-01') TO ('2026-12-01');


--
-- Name: inventory_daily_snapshots_p202612; Type: TABLE ATTACH; Schema: public; Owner: -
--

ALTER TABLE ONLY public.inventory_daily_snapshots ATTACH PARTITION public.inventory_daily_snapshots_p202612 FOR VALUES FROM ('2026-12-01') TO ('2027-01-01');


--
-- Name: inventory_daily_snapshots_p202701; Type: TABLE ATTACH; Schema: public; Owner: -
--

ALTER TABLE ONLY public.inventory_daily_snapshots ATTACH PARTITION public.inventory_daily_snapshots_p202701 FOR VALUES FROM ('2027-01-01') TO ('2027-02-01');


--
-- Name: events_default; Type: TABLE ATTACH; Schema: tracking; Owner: -
--

ALTER TABLE ONLY tracking.events ATTACH PARTITION tracking.events_default DEFAULT;


--
-- Name: events_p202610; Type: TABLE ATTACH; Schema: tracking; Owner: -
--

ALTER TABLE ONLY tracking.events ATTACH PARTITION tracking.events_p202610 FOR VALUES FROM ('2026-10-01 00:00:00+00') TO ('2026-11-01 00:00:00+00');


--
-- Name: events_p202611; Type: TABLE ATTACH; Schema: tracking; Owner: -
--

ALTER TABLE ONLY tracking.events ATTACH PARTITION tracking.events_p202611 FOR VALUES FROM ('2026-11-01 00:00:00+00') TO ('2026-12-01 00:00:00+00');


--
-- Name: events_p202612; Type: TABLE ATTACH; Schema: tracking; Owner: -
--

ALTER TABLE ONLY tracking.events ATTACH PARTITION tracking.events_p202612 FOR VALUES FROM ('2026-12-01 00:00:00+00') TO ('2027-01-01 00:00:00+00');


--
-- Name: events_p202701; Type: TABLE ATTACH; Schema: tracking; Owner: -
--

ALTER TABLE ONLY tracking.events ATTACH PARTITION tracking.events_p202701 FOR VALUES FROM ('2027-01-01 00:00:00+00') TO ('2027-02-01 00:00:00+00');


--
-- Name: product_events_default; Type: TABLE ATTACH; Schema: tracking; Owner: -
--

ALTER TABLE ONLY tracking.product_events ATTACH PARTITION tracking.product_events_default DEFAULT;


--
-- Name: product_events_p202610; Type: TABLE ATTACH; Schema: tracking; Owner: -
--

ALTER TABLE ONLY tracking.product_events ATTACH PARTITION tracking.product_events_p202610 FOR VALUES FROM ('2026-10-01 00:00:00+00') TO ('2026-11-01 00:00:00+00');


--
-- Name: product_events_p202611; Type: TABLE ATTACH; Schema: tracking; Owner: -
--

ALTER TABLE ONLY tracking.product_events ATTACH PARTITION tracking.product_events_p202611 FOR VALUES FROM ('2026-11-01 00:00:00+00') TO ('2026-12-01 00:00:00+00');


--
-- Name: product_events_p202612; Type: TABLE ATTACH; Schema: tracking; Owner: -
--

ALTER TABLE ONLY tracking.product_events ATTACH PARTITION tracking.product_events_p202612 FOR VALUES FROM ('2026-12-01 00:00:00+00') TO ('2027-01-01 00:00:00+00');


--
-- Name: product_events_p202701; Type: TABLE ATTACH; Schema: tracking; Owner: -
--

ALTER TABLE ONLY tracking.product_events ATTACH PARTITION tracking.product_events_p202701 FOR VALUES FROM ('2027-01-01 00:00:00+00') TO ('2027-02-01 00:00:00+00');


--
-- Name: search_events_default; Type: TABLE ATTACH; Schema: tracking; Owner: -
--

ALTER TABLE ONLY tracking.search_events ATTACH PARTITION tracking.search_events_default DEFAULT;


--
-- Name: search_events_p202610; Type: TABLE ATTACH; Schema: tracking; Owner: -
--

ALTER TABLE ONLY tracking.search_events ATTACH PARTITION tracking.search_events_p202610 FOR VALUES FROM ('2026-10-01 00:00:00+00') TO ('2026-11-01 00:00:00+00');


--
-- Name: search_events_p202611; Type: TABLE ATTACH; Schema: tracking; Owner: -
--

ALTER TABLE ONLY tracking.search_events ATTACH PARTITION tracking.search_events_p202611 FOR VALUES FROM ('2026-11-01 00:00:00+00') TO ('2026-12-01 00:00:00+00');


--
-- Name: search_events_p202612; Type: TABLE ATTACH; Schema: tracking; Owner: -
--

ALTER TABLE ONLY tracking.search_events ATTACH PARTITION tracking.search_events_p202612 FOR VALUES FROM ('2026-12-01 00:00:00+00') TO ('2027-01-01 00:00:00+00');


--
-- Name: search_events_p202701; Type: TABLE ATTACH; Schema: tracking; Owner: -
--

ALTER TABLE ONLY tracking.search_events ATTACH PARTITION tracking.search_events_p202701 FOR VALUES FROM ('2027-01-01 00:00:00+00') TO ('2027-02-01 00:00:00+00');


--
-- Name: sessions_default; Type: TABLE ATTACH; Schema: tracking; Owner: -
--

ALTER TABLE ONLY tracking.sessions ATTACH PARTITION tracking.sessions_default DEFAULT;


--
-- Name: sessions_p202610; Type: TABLE ATTACH; Schema: tracking; Owner: -
--

ALTER TABLE ONLY tracking.sessions ATTACH PARTITION tracking.sessions_p202610 FOR VALUES FROM ('2026-10-01 00:00:00+00') TO ('2026-11-01 00:00:00+00');


--
-- Name: sessions_p202611; Type: TABLE ATTACH; Schema: tracking; Owner: -
--

ALTER TABLE ONLY tracking.sessions ATTACH PARTITION tracking.sessions_p202611 FOR VALUES FROM ('2026-11-01 00:00:00+00') TO ('2026-12-01 00:00:00+00');


--
-- Name: sessions_p202612; Type: TABLE ATTACH; Schema: tracking; Owner: -
--

ALTER TABLE ONLY tracking.sessions ATTACH PARTITION tracking.sessions_p202612 FOR VALUES FROM ('2026-12-01 00:00:00+00') TO ('2027-01-01 00:00:00+00');


--
-- Name: sessions_p202701; Type: TABLE ATTACH; Schema: tracking; Owner: -
--

ALTER TABLE ONLY tracking.sessions ATTACH PARTITION tracking.sessions_p202701 FOR VALUES FROM ('2027-01-01 00:00:00+00') TO ('2027-02-01 00:00:00+00');


--
-- Name: predictions id; Type: DEFAULT; Schema: ml; Owner: -
--

ALTER TABLE ONLY ml.predictions ALTER COLUMN id SET DEFAULT nextval('ml.predictions_id_seq'::regclass);


--
-- Name: events id; Type: DEFAULT; Schema: tracking; Owner: -
--

ALTER TABLE ONLY tracking.events ALTER COLUMN id SET DEFAULT nextval('tracking.events_id_seq'::regclass);


--
-- Name: product_events id; Type: DEFAULT; Schema: tracking; Owner: -
--

ALTER TABLE ONLY tracking.product_events ALTER COLUMN id SET DEFAULT nextval('tracking.product_events_id_seq'::regclass);


--
-- Name: search_events id; Type: DEFAULT; Schema: tracking; Owner: -
--

ALTER TABLE ONLY tracking.search_events ALTER COLUMN id SET DEFAULT nextval('tracking.search_events_id_seq'::regclass);


--
-- Name: dim_date pk_dim_date; Type: CONSTRAINT; Schema: analytics; Owner: -
--

ALTER TABLE ONLY analytics.dim_date
    ADD CONSTRAINT pk_dim_date PRIMARY KEY (date);


--
-- Name: fact_order_fulfillment pk_fact_order_fulfillment; Type: CONSTRAINT; Schema: analytics; Owner: -
--

ALTER TABLE ONLY analytics.fact_order_fulfillment
    ADD CONSTRAINT pk_fact_order_fulfillment PRIMARY KEY (sale_id);


--
-- Name: fact_returns_daily pk_fact_returns_daily; Type: CONSTRAINT; Schema: analytics; Owner: -
--

ALTER TABLE ONLY analytics.fact_returns_daily
    ADD CONSTRAINT pk_fact_returns_daily PRIMARY KEY (id);


--
-- Name: fact_sales_daily pk_fact_sales_daily; Type: CONSTRAINT; Schema: analytics; Owner: -
--

ALTER TABLE ONLY analytics.fact_sales_daily
    ADD CONSTRAINT pk_fact_sales_daily PRIMARY KEY (sale_date, branch_id, product_id);


--
-- Name: fact_search_funnel_daily pk_fact_search_funnel_daily; Type: CONSTRAINT; Schema: analytics; Owner: -
--

ALTER TABLE ONLY analytics.fact_search_funnel_daily
    ADD CONSTRAINT pk_fact_search_funnel_daily PRIMARY KEY (funnel_date, surface, search_type, device_type);


--
-- Name: fact_unmet_demand_daily pk_fact_unmet_demand_daily; Type: CONSTRAINT; Schema: analytics; Owner: -
--

ALTER TABLE ONLY analytics.fact_unmet_demand_daily
    ADD CONSTRAINT pk_fact_unmet_demand_daily PRIMARY KEY (id);


--
-- Name: fact_vehicle_demand_daily pk_fact_vehicle_demand_daily; Type: CONSTRAINT; Schema: analytics; Owner: -
--

ALTER TABLE ONLY analytics.fact_vehicle_demand_daily
    ADD CONSTRAINT pk_fact_vehicle_demand_daily PRIMARY KEY (id);


--
-- Name: holidays pk_holidays; Type: CONSTRAINT; Schema: analytics; Owner: -
--

ALTER TABLE ONLY analytics.holidays
    ADD CONSTRAINT pk_holidays PRIMARY KEY (id);


--
-- Name: dim_date uq_dim_date__date_key; Type: CONSTRAINT; Schema: analytics; Owner: -
--

ALTER TABLE ONLY analytics.dim_date
    ADD CONSTRAINT uq_dim_date__date_key UNIQUE (date_key);


--
-- Name: fact_returns_daily uq_fact_returns_daily__grain; Type: CONSTRAINT; Schema: analytics; Owner: -
--

ALTER TABLE ONLY analytics.fact_returns_daily
    ADD CONSTRAINT uq_fact_returns_daily__grain UNIQUE NULLS NOT DISTINCT (return_date, store_id, product_id, reason_code, fault_party, compatibility_status_shown, request_type);


--
-- Name: fact_unmet_demand_daily uq_fact_unmet_demand_daily__grain; Type: CONSTRAINT; Schema: analytics; Owner: -
--

ALTER TABLE ONLY analytics.fact_unmet_demand_daily
    ADD CONSTRAINT uq_fact_unmet_demand_daily__grain UNIQUE NULLS NOT DISTINCT (demand_date, signal_type, search_type, query_hash, make_id, model_id, version_id, vehicle_year, category_id, product_id, geo_department_code);


--
-- Name: fact_vehicle_demand_daily uq_fact_vehicle_demand_daily__grain; Type: CONSTRAINT; Schema: analytics; Owner: -
--

ALTER TABLE ONLY analytics.fact_vehicle_demand_daily
    ADD CONSTRAINT uq_fact_vehicle_demand_daily__grain UNIQUE NULLS NOT DISTINCT (demand_date, make_id, model_id, version_id, vehicle_year, category_id, department_code);


--
-- Name: holidays uq_holidays__country_region_date_name; Type: CONSTRAINT; Schema: analytics; Owner: -
--

ALTER TABLE ONLY analytics.holidays
    ADD CONSTRAINT uq_holidays__country_region_date_name UNIQUE NULLS NOT DISTINCT (country_code, region_code, holiday_date, name);


--
-- Name: checkpoints checkpoints_pkey; Type: CONSTRAINT; Schema: autopartco_quality; Owner: -
--

ALTER TABLE ONLY autopartco_quality.checkpoints
    ADD CONSTRAINT checkpoints_pkey PRIMARY KEY (run_id, table_name, batch_no);


--
-- Name: table_audit table_audit_pkey; Type: CONSTRAINT; Schema: autopartco_quality; Owner: -
--

ALTER TABLE ONLY autopartco_quality.table_audit
    ADD CONSTRAINT table_audit_pkey PRIMARY KEY (run_id, table_name);


--
-- Name: customer_features pk_customer_features; Type: CONSTRAINT; Schema: ml; Owner: -
--

ALTER TABLE ONLY ml.customer_features
    ADD CONSTRAINT pk_customer_features PRIMARY KEY (as_of_date, subject_key);


--
-- Name: customer_features_default customer_features_default_pkey; Type: CONSTRAINT; Schema: ml; Owner: -
--

ALTER TABLE ONLY ml.customer_features_default
    ADD CONSTRAINT customer_features_default_pkey PRIMARY KEY (as_of_date, subject_key);


--
-- Name: customer_features_p202610 customer_features_p202610_pkey; Type: CONSTRAINT; Schema: ml; Owner: -
--

ALTER TABLE ONLY ml.customer_features_p202610
    ADD CONSTRAINT customer_features_p202610_pkey PRIMARY KEY (as_of_date, subject_key);


--
-- Name: customer_features_p202611 customer_features_p202611_pkey; Type: CONSTRAINT; Schema: ml; Owner: -
--

ALTER TABLE ONLY ml.customer_features_p202611
    ADD CONSTRAINT customer_features_p202611_pkey PRIMARY KEY (as_of_date, subject_key);


--
-- Name: customer_features_p202612 customer_features_p202612_pkey; Type: CONSTRAINT; Schema: ml; Owner: -
--

ALTER TABLE ONLY ml.customer_features_p202612
    ADD CONSTRAINT customer_features_p202612_pkey PRIMARY KEY (as_of_date, subject_key);


--
-- Name: customer_features_p202701 customer_features_p202701_pkey; Type: CONSTRAINT; Schema: ml; Owner: -
--

ALTER TABLE ONLY ml.customer_features_p202701
    ADD CONSTRAINT customer_features_p202701_pkey PRIMARY KEY (as_of_date, subject_key);


--
-- Name: batch_runs pk_batch_runs; Type: CONSTRAINT; Schema: ml; Owner: -
--

ALTER TABLE ONLY ml.batch_runs
    ADD CONSTRAINT pk_batch_runs PRIMARY KEY (id);


--
-- Name: branch_features pk_branch_features; Type: CONSTRAINT; Schema: ml; Owner: -
--

ALTER TABLE ONLY ml.branch_features
    ADD CONSTRAINT pk_branch_features PRIMARY KEY (as_of_date, branch_id);


--
-- Name: datasets pk_datasets; Type: CONSTRAINT; Schema: ml; Owner: -
--

ALTER TABLE ONLY ml.datasets
    ADD CONSTRAINT pk_datasets PRIMARY KEY (id);


--
-- Name: feature_definitions pk_feature_definitions; Type: CONSTRAINT; Schema: ml; Owner: -
--

ALTER TABLE ONLY ml.feature_definitions
    ADD CONSTRAINT pk_feature_definitions PRIMARY KEY (feature_set, version, feature_name);


--
-- Name: model_versions pk_model_versions; Type: CONSTRAINT; Schema: ml; Owner: -
--

ALTER TABLE ONLY ml.model_versions
    ADD CONSTRAINT pk_model_versions PRIMARY KEY (id);


--
-- Name: models pk_models; Type: CONSTRAINT; Schema: ml; Owner: -
--

ALTER TABLE ONLY ml.models
    ADD CONSTRAINT pk_models PRIMARY KEY (id);


--
-- Name: prediction_outcomes pk_prediction_outcomes; Type: CONSTRAINT; Schema: ml; Owner: -
--

ALTER TABLE ONLY ml.prediction_outcomes
    ADD CONSTRAINT pk_prediction_outcomes PRIMARY KEY (prediction_id, predicted_at);


--
-- Name: predictions pk_predictions; Type: CONSTRAINT; Schema: ml; Owner: -
--

ALTER TABLE ONLY ml.predictions
    ADD CONSTRAINT pk_predictions PRIMARY KEY (predicted_at, id);


--
-- Name: product_branch_features pk_product_branch_features; Type: CONSTRAINT; Schema: ml; Owner: -
--

ALTER TABLE ONLY ml.product_branch_features
    ADD CONSTRAINT pk_product_branch_features PRIMARY KEY (as_of_date, branch_id, product_id);


--
-- Name: predictions_default predictions_default_pkey; Type: CONSTRAINT; Schema: ml; Owner: -
--

ALTER TABLE ONLY ml.predictions_default
    ADD CONSTRAINT predictions_default_pkey PRIMARY KEY (predicted_at, id);


--
-- Name: predictions_p202610 predictions_p202610_pkey; Type: CONSTRAINT; Schema: ml; Owner: -
--

ALTER TABLE ONLY ml.predictions_p202610
    ADD CONSTRAINT predictions_p202610_pkey PRIMARY KEY (predicted_at, id);


--
-- Name: predictions_p202611 predictions_p202611_pkey; Type: CONSTRAINT; Schema: ml; Owner: -
--

ALTER TABLE ONLY ml.predictions_p202611
    ADD CONSTRAINT predictions_p202611_pkey PRIMARY KEY (predicted_at, id);


--
-- Name: predictions_p202612 predictions_p202612_pkey; Type: CONSTRAINT; Schema: ml; Owner: -
--

ALTER TABLE ONLY ml.predictions_p202612
    ADD CONSTRAINT predictions_p202612_pkey PRIMARY KEY (predicted_at, id);


--
-- Name: predictions_p202701 predictions_p202701_pkey; Type: CONSTRAINT; Schema: ml; Owner: -
--

ALTER TABLE ONLY ml.predictions_p202701
    ADD CONSTRAINT predictions_p202701_pkey PRIMARY KEY (predicted_at, id);


--
-- Name: product_branch_features_default product_branch_features_default_pkey; Type: CONSTRAINT; Schema: ml; Owner: -
--

ALTER TABLE ONLY ml.product_branch_features_default
    ADD CONSTRAINT product_branch_features_default_pkey PRIMARY KEY (as_of_date, branch_id, product_id);


--
-- Name: product_branch_features_p202610 product_branch_features_p202610_pkey; Type: CONSTRAINT; Schema: ml; Owner: -
--

ALTER TABLE ONLY ml.product_branch_features_p202610
    ADD CONSTRAINT product_branch_features_p202610_pkey PRIMARY KEY (as_of_date, branch_id, product_id);


--
-- Name: product_branch_features_p202611 product_branch_features_p202611_pkey; Type: CONSTRAINT; Schema: ml; Owner: -
--

ALTER TABLE ONLY ml.product_branch_features_p202611
    ADD CONSTRAINT product_branch_features_p202611_pkey PRIMARY KEY (as_of_date, branch_id, product_id);


--
-- Name: product_branch_features_p202612 product_branch_features_p202612_pkey; Type: CONSTRAINT; Schema: ml; Owner: -
--

ALTER TABLE ONLY ml.product_branch_features_p202612
    ADD CONSTRAINT product_branch_features_p202612_pkey PRIMARY KEY (as_of_date, branch_id, product_id);


--
-- Name: product_branch_features_p202701 product_branch_features_p202701_pkey; Type: CONSTRAINT; Schema: ml; Owner: -
--

ALTER TABLE ONLY ml.product_branch_features_p202701
    ADD CONSTRAINT product_branch_features_p202701_pkey PRIMARY KEY (as_of_date, branch_id, product_id);


--
-- Name: batch_runs uq_batch_runs__idempotency_key; Type: CONSTRAINT; Schema: ml; Owner: -
--

ALTER TABLE ONLY ml.batch_runs
    ADD CONSTRAINT uq_batch_runs__idempotency_key UNIQUE (idempotency_key);


--
-- Name: datasets uq_datasets__code_version; Type: CONSTRAINT; Schema: ml; Owner: -
--

ALTER TABLE ONLY ml.datasets
    ADD CONSTRAINT uq_datasets__code_version UNIQUE (code, version);


--
-- Name: model_versions uq_model_versions__model_version; Type: CONSTRAINT; Schema: ml; Owner: -
--

ALTER TABLE ONLY ml.model_versions
    ADD CONSTRAINT uq_model_versions__model_version UNIQUE (model_id, version);


--
-- Name: models uq_models__code; Type: CONSTRAINT; Schema: ml; Owner: -
--

ALTER TABLE ONLY ml.models
    ADD CONSTRAINT uq_models__code UNIQUE (code);


--
-- Name: subject_pseudonyms pk_subject_pseudonyms; Type: CONSTRAINT; Schema: privacy; Owner: -
--

ALTER TABLE ONLY privacy.subject_pseudonyms
    ADD CONSTRAINT pk_subject_pseudonyms PRIMARY KEY (person_id);


--
-- Name: subject_pseudonyms uq_subject_pseudonyms__subject_key; Type: CONSTRAINT; Schema: privacy; Owner: -
--

ALTER TABLE ONLY privacy.subject_pseudonyms
    ADD CONSTRAINT uq_subject_pseudonyms__subject_key UNIQUE (subject_key);


--
-- Name: account_deletion_requests account_deletion_requests_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.account_deletion_requests
    ADD CONSTRAINT account_deletion_requests_pkey PRIMARY KEY (id);


--
-- Name: account_identities account_identities_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.account_identities
    ADD CONSTRAINT account_identities_pkey PRIMARY KEY (id);


--
-- Name: account_sessions account_sessions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.account_sessions
    ADD CONSTRAINT account_sessions_pkey PRIMARY KEY (id);


--
-- Name: account_tokens account_tokens_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.account_tokens
    ADD CONSTRAINT account_tokens_pkey PRIMARY KEY (id);


--
-- Name: account_tokens account_tokens_token_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.account_tokens
    ADD CONSTRAINT account_tokens_token_key UNIQUE (token);


--
-- Name: accounts accounts_email_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.accounts
    ADD CONSTRAINT accounts_email_key UNIQUE (email);


--
-- Name: accounts accounts_id_person_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.accounts
    ADD CONSTRAINT accounts_id_person_key UNIQUE (id_person);


--
-- Name: accounts accounts_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.accounts
    ADD CONSTRAINT accounts_pkey PRIMARY KEY (id);


--
-- Name: ad_campaign_products ad_campaign_products_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ad_campaign_products
    ADD CONSTRAINT ad_campaign_products_pkey PRIMARY KEY (campaign_id, product_id);


--
-- Name: ad_campaigns ad_campaigns_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ad_campaigns
    ADD CONSTRAINT ad_campaigns_pkey PRIMARY KEY (id);


--
-- Name: ad_events ad_events_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ad_events
    ADD CONSTRAINT ad_events_pkey PRIMARY KEY (id);


--
-- Name: ad_payments ad_payments_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ad_payments
    ADD CONSTRAINT ad_payments_pkey PRIMARY KEY (id);


--
-- Name: ad_payments ad_payments_provider_transaction_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ad_payments
    ADD CONSTRAINT ad_payments_provider_transaction_id_key UNIQUE (provider_transaction_id);


--
-- Name: ad_payments ad_payments_reference_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ad_payments
    ADD CONSTRAINT ad_payments_reference_key UNIQUE (reference);


--
-- Name: ad_placement_prices ad_placement_prices_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ad_placement_prices
    ADD CONSTRAINT ad_placement_prices_pkey PRIMARY KEY (placement);


--
-- Name: alert_preferences alert_preferences_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.alert_preferences
    ADD CONSTRAINT alert_preferences_pkey PRIMARY KEY (store_id, type);


--
-- Name: analytics_model_runs analytics_model_runs_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.analytics_model_runs
    ADD CONSTRAINT analytics_model_runs_pkey PRIMARY KEY (id);


--
-- Name: audit_logs audit_logs_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.audit_logs
    ADD CONSTRAINT audit_logs_pkey PRIMARY KEY (id);


--
-- Name: branches_collaborators branches_collaborators_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.branches_collaborators
    ADD CONSTRAINT branches_collaborators_pkey PRIMARY KEY (collaborator_id, branch_id);


--
-- Name: branches branches_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.branches
    ADD CONSTRAINT branches_pkey PRIMARY KEY (id);


--
-- Name: categories categories_code_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.categories
    ADD CONSTRAINT categories_code_key UNIQUE (code);


--
-- Name: categories categories_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.categories
    ADD CONSTRAINT categories_pkey PRIMARY KEY (id);


--
-- Name: payments chk_payments__provider; Type: CHECK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE public.payments
    ADD CONSTRAINT chk_payments__provider CHECK (((provider)::text = ANY (ARRAY[('SIMULATED'::character varying)::text, ('WOMPI'::character varying)::text]))) NOT VALID;


--
-- Name: claims claims_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.claims
    ADD CONSTRAINT claims_pkey PRIMARY KEY (id);


--
-- Name: collaborators collaborators_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.collaborators
    ADD CONSTRAINT collaborators_pkey PRIMARY KEY (id);


--
-- Name: coverage_waitlist coverage_waitlist_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.coverage_waitlist
    ADD CONSTRAINT coverage_waitlist_pkey PRIMARY KEY (id);


--
-- Name: coverage_waitlist coverage_waitlist_unsubscribe_token_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.coverage_waitlist
    ADD CONSTRAINT coverage_waitlist_unsubscribe_token_key UNIQUE (unsubscribe_token);


--
-- Name: event_publication event_publication_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.event_publication
    ADD CONSTRAINT event_publication_pkey PRIMARY KEY (id);


--
-- Name: feature_flags feature_flags_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.feature_flags
    ADD CONSTRAINT feature_flags_pkey PRIMARY KEY (key);


--
-- Name: inventory_daily_snapshots pk_inventory_daily_snapshots; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.inventory_daily_snapshots
    ADD CONSTRAINT pk_inventory_daily_snapshots PRIMARY KEY (snapshot_date, inventory_id);


--
-- Name: inventory_daily_snapshots_default inventory_daily_snapshots_default_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.inventory_daily_snapshots_default
    ADD CONSTRAINT inventory_daily_snapshots_default_pkey PRIMARY KEY (snapshot_date, inventory_id);


--
-- Name: inventory_daily_snapshots_p202610 inventory_daily_snapshots_p202610_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.inventory_daily_snapshots_p202610
    ADD CONSTRAINT inventory_daily_snapshots_p202610_pkey PRIMARY KEY (snapshot_date, inventory_id);


--
-- Name: inventory_daily_snapshots_p202611 inventory_daily_snapshots_p202611_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.inventory_daily_snapshots_p202611
    ADD CONSTRAINT inventory_daily_snapshots_p202611_pkey PRIMARY KEY (snapshot_date, inventory_id);


--
-- Name: inventory_daily_snapshots_p202612 inventory_daily_snapshots_p202612_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.inventory_daily_snapshots_p202612
    ADD CONSTRAINT inventory_daily_snapshots_p202612_pkey PRIMARY KEY (snapshot_date, inventory_id);


--
-- Name: inventory_daily_snapshots_p202701 inventory_daily_snapshots_p202701_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.inventory_daily_snapshots_p202701
    ADD CONSTRAINT inventory_daily_snapshots_p202701_pkey PRIMARY KEY (snapshot_date, inventory_id);


--
-- Name: inventory_movements inventory_movements_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.inventory_movements
    ADD CONSTRAINT inventory_movements_pkey PRIMARY KEY (id);


--
-- Name: inventory inventory_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.inventory
    ADD CONSTRAINT inventory_pkey PRIMARY KEY (id);


--
-- Name: locations locations_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.locations
    ADD CONSTRAINT locations_pkey PRIMARY KEY (id);


--
-- Name: login_attempts login_attempts_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.login_attempts
    ADD CONSTRAINT login_attempts_pkey PRIMARY KEY (id);


--
-- Name: make make_name_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.make
    ADD CONSTRAINT make_name_key UNIQUE (name);


--
-- Name: make make_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.make
    ADD CONSTRAINT make_pkey PRIMARY KEY (id);


--
-- Name: manufacturers manufacturers_name_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.manufacturers
    ADD CONSTRAINT manufacturers_name_key UNIQUE (name);


--
-- Name: manufacturers manufacturers_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.manufacturers
    ADD CONSTRAINT manufacturers_pkey PRIMARY KEY (id);


--
-- Name: marketplace_searches marketplace_searches_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.marketplace_searches
    ADD CONSTRAINT marketplace_searches_pkey PRIMARY KEY (id);


--
-- Name: model model_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.model
    ADD CONSTRAINT model_pkey PRIMARY KEY (id);


--
-- Name: notifications notifications_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.notifications
    ADD CONSTRAINT notifications_pkey PRIMARY KEY (id);


--
-- Name: order_addresses order_addresses_order_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.order_addresses
    ADD CONSTRAINT order_addresses_order_id_key UNIQUE (order_id);


--
-- Name: order_addresses order_addresses_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.order_addresses
    ADD CONSTRAINT order_addresses_pkey PRIMARY KEY (id);


--
-- Name: order_details order_details_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.order_details
    ADD CONSTRAINT order_details_pkey PRIMARY KEY (id);


--
-- Name: order_invoices order_invoices_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.order_invoices
    ADD CONSTRAINT order_invoices_pkey PRIMARY KEY (id);


--
-- Name: orders orders_order_number_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.orders
    ADD CONSTRAINT orders_order_number_key UNIQUE (order_number);


--
-- Name: orders orders_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.orders
    ADD CONSTRAINT orders_pkey PRIMARY KEY (id);


--
-- Name: outbox_events outbox_events_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.outbox_events
    ADD CONSTRAINT outbox_events_pkey PRIMARY KEY (id);


--
-- Name: payment_events payment_events_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payment_events
    ADD CONSTRAINT payment_events_pkey PRIMARY KEY (id);


--
-- Name: payment_methods payment_methods_code_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payment_methods
    ADD CONSTRAINT payment_methods_code_key UNIQUE (code);


--
-- Name: payment_methods payment_methods_name_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payment_methods
    ADD CONSTRAINT payment_methods_name_key UNIQUE (name);


--
-- Name: payment_methods payment_methods_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payment_methods
    ADD CONSTRAINT payment_methods_pkey PRIMARY KEY (id);


--
-- Name: payment_statuses payment_statuses_code_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payment_statuses
    ADD CONSTRAINT payment_statuses_code_key UNIQUE (code);


--
-- Name: payment_statuses payment_statuses_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payment_statuses
    ADD CONSTRAINT payment_statuses_pkey PRIMARY KEY (id);


--
-- Name: payments payments_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payments
    ADD CONSTRAINT payments_pkey PRIMARY KEY (id);


--
-- Name: permissions permissions_code_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.permissions
    ADD CONSTRAINT permissions_code_key UNIQUE (code);


--
-- Name: permissions permissions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.permissions
    ADD CONSTRAINT permissions_pkey PRIMARY KEY (id);


--
-- Name: person_addresses person_addresses_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.person_addresses
    ADD CONSTRAINT person_addresses_pkey PRIMARY KEY (id);


--
-- Name: persons persons_identification_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.persons
    ADD CONSTRAINT persons_identification_key UNIQUE (identification);


--
-- Name: persons persons_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.persons
    ADD CONSTRAINT persons_pkey PRIMARY KEY (id);


--
-- Name: cancellation_reasons pk_cancellation_reasons; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cancellation_reasons
    ADD CONSTRAINT pk_cancellation_reasons PRIMARY KEY (code);


--
-- Name: cart_items pk_cart_items; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cart_items
    ADD CONSTRAINT pk_cart_items PRIMARY KEY (id);


--
-- Name: carts pk_carts; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.carts
    ADD CONSTRAINT pk_carts PRIMARY KEY (id);


--
-- Name: consent_purposes pk_consent_purposes; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.consent_purposes
    ADD CONSTRAINT pk_consent_purposes PRIMARY KEY (code);


--
-- Name: customer_vehicles pk_customer_vehicles; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.customer_vehicles
    ADD CONSTRAINT pk_customer_vehicles PRIMARY KEY (id);


--
-- Name: geo_departments pk_geo_departments; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.geo_departments
    ADD CONSTRAINT pk_geo_departments PRIMARY KEY (code);


--
-- Name: geo_municipalities pk_geo_municipalities; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.geo_municipalities
    ADD CONSTRAINT pk_geo_municipalities PRIMARY KEY (code);


--
-- Name: inventory_movement_reasons pk_inventory_movement_reasons; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.inventory_movement_reasons
    ADD CONSTRAINT pk_inventory_movement_reasons PRIMARY KEY (code);


--
-- Name: inventory_price_history pk_inventory_price_history; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.inventory_price_history
    ADD CONSTRAINT pk_inventory_price_history PRIMARY KEY (id);


--
-- Name: inventory_reorder_policies pk_inventory_reorder_policies; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.inventory_reorder_policies
    ADD CONSTRAINT pk_inventory_reorder_policies PRIMARY KEY (id);


--
-- Name: order_attributions pk_order_attributions; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.order_attributions
    ADD CONSTRAINT pk_order_attributions PRIMARY KEY (order_id);


--
-- Name: order_status_history pk_order_status_history; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.order_status_history
    ADD CONSTRAINT pk_order_status_history PRIMARY KEY (id);


--
-- Name: payment_provider_events pk_payment_provider_events; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payment_provider_events
    ADD CONSTRAINT pk_payment_provider_events PRIMARY KEY (id);


--
-- Name: payment_risk_assessments pk_payment_risk_assessments; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payment_risk_assessments
    ADD CONSTRAINT pk_payment_risk_assessments PRIMARY KEY (id);


--
-- Name: person_consents pk_person_consents; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.person_consents
    ADD CONSTRAINT pk_person_consents PRIMARY KEY (id);


--
-- Name: product_vehicle_rules pk_product_vehicle_rules; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.product_vehicle_rules
    ADD CONSTRAINT pk_product_vehicle_rules PRIMARY KEY (id);


--
-- Name: purchase_order_items pk_purchase_order_items; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.purchase_order_items
    ADD CONSTRAINT pk_purchase_order_items PRIMARY KEY (id);


--
-- Name: purchase_orders pk_purchase_orders; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.purchase_orders
    ADD CONSTRAINT pk_purchase_orders PRIMARY KEY (id);


--
-- Name: purchase_receipt_items pk_purchase_receipt_items; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.purchase_receipt_items
    ADD CONSTRAINT pk_purchase_receipt_items PRIMARY KEY (id);


--
-- Name: purchase_receipts pk_purchase_receipts; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.purchase_receipts
    ADD CONSTRAINT pk_purchase_receipts PRIMARY KEY (id);


--
-- Name: return_reasons pk_return_reasons; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.return_reasons
    ADD CONSTRAINT pk_return_reasons PRIMARY KEY (code);


--
-- Name: return_request_items pk_return_request_items; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.return_request_items
    ADD CONSTRAINT pk_return_request_items PRIMARY KEY (id);


--
-- Name: return_requests pk_return_requests; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.return_requests
    ADD CONSTRAINT pk_return_requests PRIMARY KEY (id);


--
-- Name: return_status_history pk_return_status_history; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.return_status_history
    ADD CONSTRAINT pk_return_status_history PRIMARY KEY (id);


--
-- Name: sale_status_history pk_sale_status_history; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sale_status_history
    ADD CONSTRAINT pk_sale_status_history PRIMARY KEY (id);


--
-- Name: seller_subscription_events pk_seller_subscription_events; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.seller_subscription_events
    ADD CONSTRAINT pk_seller_subscription_events PRIMARY KEY (id);


--
-- Name: state_domains pk_state_domains; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.state_domains
    ADD CONSTRAINT pk_state_domains PRIMARY KEY (state_id, domain);


--
-- Name: stock_reservations pk_stock_reservations; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.stock_reservations
    ADD CONSTRAINT pk_stock_reservations PRIMARY KEY (id);


--
-- Name: stock_transfer_items pk_stock_transfer_items; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.stock_transfer_items
    ADD CONSTRAINT pk_stock_transfer_items PRIMARY KEY (id);


--
-- Name: stock_transfers pk_stock_transfers; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.stock_transfers
    ADD CONSTRAINT pk_stock_transfers PRIMARY KEY (id);


--
-- Name: supplier_products pk_supplier_products; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.supplier_products
    ADD CONSTRAINT pk_supplier_products PRIMARY KEY (id);


--
-- Name: suppliers pk_suppliers; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.suppliers
    ADD CONSTRAINT pk_suppliers PRIMARY KEY (id);


--
-- Name: vehicle_odometer_readings pk_vehicle_odometer_readings; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.vehicle_odometer_readings
    ADD CONSTRAINT pk_vehicle_odometer_readings PRIMARY KEY (id);


--
-- Name: platform_permissions platform_permissions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.platform_permissions
    ADD CONSTRAINT platform_permissions_pkey PRIMARY KEY (code);


--
-- Name: platform_role_permissions platform_role_permissions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.platform_role_permissions
    ADD CONSTRAINT platform_role_permissions_pkey PRIMARY KEY (role_id, permission_code);


--
-- Name: platform_roles platform_roles_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.platform_roles
    ADD CONSTRAINT platform_roles_pkey PRIMARY KEY (id);


--
-- Name: platform_staff platform_staff_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.platform_staff
    ADD CONSTRAINT platform_staff_pkey PRIMARY KEY (account_id);


--
-- Name: product_associations product_associations_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.product_associations
    ADD CONSTRAINT product_associations_pkey PRIMARY KEY (id);


--
-- Name: product_images product_images_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.product_images
    ADD CONSTRAINT product_images_pkey PRIMARY KEY (id);


--
-- Name: product_images product_images_storage_path_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.product_images
    ADD CONSTRAINT product_images_storage_path_key UNIQUE (storage_path);


--
-- Name: product_questions product_questions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.product_questions
    ADD CONSTRAINT product_questions_pkey PRIMARY KEY (id);


--
-- Name: product_review_aspects product_review_aspects_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.product_review_aspects
    ADD CONSTRAINT product_review_aspects_pkey PRIMARY KEY (review_id, aspect);


--
-- Name: product_reviews product_reviews_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.product_reviews
    ADD CONSTRAINT product_reviews_pkey PRIMARY KEY (id);


--
-- Name: products products_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.products
    ADD CONSTRAINT products_pkey PRIMARY KEY (id);


--
-- Name: promotion_exposures promotion_exposures_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.promotion_exposures
    ADD CONSTRAINT promotion_exposures_pkey PRIMARY KEY (id);


--
-- Name: promotions promotions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.promotions
    ADD CONSTRAINT promotions_pkey PRIMARY KEY (id);


--
-- Name: receipts receipts_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.receipts
    ADD CONSTRAINT receipts_pkey PRIMARY KEY (id);


--
-- Name: receipts receipts_receipt_number_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.receipts
    ADD CONSTRAINT receipts_receipt_number_key UNIQUE (receipt_number);


--
-- Name: review_reminders review_reminders_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.review_reminders
    ADD CONSTRAINT review_reminders_pkey PRIMARY KEY (id);


--
-- Name: roles_collaborators roles_collaborators_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.roles_collaborators
    ADD CONSTRAINT roles_collaborators_pkey PRIMARY KEY (collaborator_id, role_id);


--
-- Name: roles_permissions roles_permissions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.roles_permissions
    ADD CONSTRAINT roles_permissions_pkey PRIMARY KEY (id);


--
-- Name: roles roles_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.roles
    ADD CONSTRAINT roles_pkey PRIMARY KEY (id);


--
-- Name: sales sales_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sales
    ADD CONSTRAINT sales_pkey PRIMARY KEY (id);


--
-- Name: search_clicks search_clicks_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.search_clicks
    ADD CONSTRAINT search_clicks_pkey PRIMARY KEY (id);


--
-- Name: search_listings search_listings_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.search_listings
    ADD CONSTRAINT search_listings_pkey PRIMARY KEY (listing_key);


--
-- Name: search_query_category search_query_category_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.search_query_category
    ADD CONSTRAINT search_query_category_pkey PRIMARY KEY (normalized_query, category_id);


--
-- Name: search_services search_services_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.search_services
    ADD CONSTRAINT search_services_pkey PRIMARY KEY (service_key);


--
-- Name: search_suggestions search_suggestions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.search_suggestions
    ADD CONSTRAINT search_suggestions_pkey PRIMARY KEY (term);


--
-- Name: search_synonyms search_synonyms_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.search_synonyms
    ADD CONSTRAINT search_synonyms_pkey PRIMARY KEY (term);


--
-- Name: seller_application_documents seller_application_documents_object_path_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.seller_application_documents
    ADD CONSTRAINT seller_application_documents_object_path_key UNIQUE (object_path);


--
-- Name: seller_application_documents seller_application_documents_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.seller_application_documents
    ADD CONSTRAINT seller_application_documents_pkey PRIMARY KEY (id);


--
-- Name: seller_applications seller_applications_onboarding_token_hash_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.seller_applications
    ADD CONSTRAINT seller_applications_onboarding_token_hash_key UNIQUE (onboarding_token_hash);


--
-- Name: seller_applications seller_applications_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.seller_applications
    ADD CONSTRAINT seller_applications_pkey PRIMARY KEY (id);


--
-- Name: seller_applications seller_applications_store_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.seller_applications
    ADD CONSTRAINT seller_applications_store_id_key UNIQUE (store_id);


--
-- Name: seller_collaborator_invitations seller_collaborator_invitations_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.seller_collaborator_invitations
    ADD CONSTRAINT seller_collaborator_invitations_pkey PRIMARY KEY (id);


--
-- Name: seller_collaborator_invitations seller_collaborator_invitations_token_hash_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.seller_collaborator_invitations
    ADD CONSTRAINT seller_collaborator_invitations_token_hash_key UNIQUE (token_hash);


--
-- Name: seller_payments seller_payments_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.seller_payments
    ADD CONSTRAINT seller_payments_pkey PRIMARY KEY (id);


--
-- Name: seller_payments seller_payments_provider_transaction_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.seller_payments
    ADD CONSTRAINT seller_payments_provider_transaction_id_key UNIQUE (provider_transaction_id);


--
-- Name: seller_payments seller_payments_reference_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.seller_payments
    ADD CONSTRAINT seller_payments_reference_key UNIQUE (reference);


--
-- Name: seller_plans seller_plans_code_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.seller_plans
    ADD CONSTRAINT seller_plans_code_key UNIQUE (code);


--
-- Name: seller_plans seller_plans_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.seller_plans
    ADD CONSTRAINT seller_plans_pkey PRIMARY KEY (id);


--
-- Name: service_bookings service_bookings_code_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.service_bookings
    ADD CONSTRAINT service_bookings_code_key UNIQUE (code);


--
-- Name: service_bookings service_bookings_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.service_bookings
    ADD CONSTRAINT service_bookings_pkey PRIMARY KEY (id);


--
-- Name: shedlock shedlock_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.shedlock
    ADD CONSTRAINT shedlock_pkey PRIMARY KEY (name);


--
-- Name: shipment_events shipment_events_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.shipment_events
    ADD CONSTRAINT shipment_events_pkey PRIMARY KEY (id);


--
-- Name: shipment_statuses shipment_statuses_code_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.shipment_statuses
    ADD CONSTRAINT shipment_statuses_code_key UNIQUE (code);


--
-- Name: shipment_statuses shipment_statuses_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.shipment_statuses
    ADD CONSTRAINT shipment_statuses_pkey PRIMARY KEY (id);


--
-- Name: shipments shipments_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.shipments
    ADD CONSTRAINT shipments_pkey PRIMARY KEY (id);


--
-- Name: shipments shipments_sale_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.shipments
    ADD CONSTRAINT shipments_sale_id_key UNIQUE (sale_id);


--
-- Name: states states_code_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.states
    ADD CONSTRAINT states_code_key UNIQUE (code);


--
-- Name: states states_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.states
    ADD CONSTRAINT states_pkey PRIMARY KEY (id);


--
-- Name: store_alerts store_alerts_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.store_alerts
    ADD CONSTRAINT store_alerts_pkey PRIMARY KEY (id);


--
-- Name: store store_business_email_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.store
    ADD CONSTRAINT store_business_email_key UNIQUE (business_email);


--
-- Name: store store_business_name_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.store
    ADD CONSTRAINT store_business_name_key UNIQUE (business_name);


--
-- Name: store store_nit_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.store
    ADD CONSTRAINT store_nit_key UNIQUE (nit);


--
-- Name: store store_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.store
    ADD CONSTRAINT store_pkey PRIMARY KEY (id);


--
-- Name: store_review_aspects store_review_aspects_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.store_review_aspects
    ADD CONSTRAINT store_review_aspects_pkey PRIMARY KEY (review_id, aspect);


--
-- Name: store_reviews store_reviews_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.store_reviews
    ADD CONSTRAINT store_reviews_pkey PRIMARY KEY (id);


--
-- Name: store_service_branches store_service_branches_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.store_service_branches
    ADD CONSTRAINT store_service_branches_pkey PRIMARY KEY (service_id, branch_id);


--
-- Name: store_services store_services_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.store_services
    ADD CONSTRAINT store_services_pkey PRIMARY KEY (id);


--
-- Name: store_visibility_events store_visibility_events_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.store_visibility_events
    ADD CONSTRAINT store_visibility_events_pkey PRIMARY KEY (id);


--
-- Name: traffic_events traffic_events_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.traffic_events
    ADD CONSTRAINT traffic_events_pkey PRIMARY KEY (id);


--
-- Name: types_accounts types_accounts_code_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.types_accounts
    ADD CONSTRAINT types_accounts_code_key UNIQUE (code);


--
-- Name: types_accounts types_accounts_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.types_accounts
    ADD CONSTRAINT types_accounts_pkey PRIMARY KEY (id);


--
-- Name: units units_code_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.units
    ADD CONSTRAINT units_code_key UNIQUE (code);


--
-- Name: units units_name_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.units
    ADD CONSTRAINT units_name_key UNIQUE (name);


--
-- Name: units units_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.units
    ADD CONSTRAINT units_pkey PRIMARY KEY (id);


--
-- Name: inventory uq_inventory_branch_product; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.inventory
    ADD CONSTRAINT uq_inventory_branch_product UNIQUE (branch_id, product_id);


--
-- Name: model uq_model_id_make; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.model
    ADD CONSTRAINT uq_model_id_make UNIQUE (id, make_id);


--
-- Name: model uq_model_make_name; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.model
    ADD CONSTRAINT uq_model_make_name UNIQUE (make_id, name);


--
-- Name: payments uq_payment_provider_reference; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payments
    ADD CONSTRAINT uq_payment_provider_reference UNIQUE (provider, provider_reference);


--
-- Name: purchase_order_items uq_purchase_order_items__po_product; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.purchase_order_items
    ADD CONSTRAINT uq_purchase_order_items__po_product UNIQUE (purchase_order_id, product_id);


--
-- Name: purchase_orders uq_purchase_orders__store_number; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.purchase_orders
    ADD CONSTRAINT uq_purchase_orders__store_number UNIQUE (store_id, po_number);


--
-- Name: return_request_items uq_return_request_items__request_detail; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.return_request_items
    ADD CONSTRAINT uq_return_request_items__request_detail UNIQUE (return_request_id, order_detail_id);


--
-- Name: return_requests uq_return_requests__request_number; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.return_requests
    ADD CONSTRAINT uq_return_requests__request_number UNIQUE (request_number);


--
-- Name: store_reviews uq_review_person_store_order; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.store_reviews
    ADD CONSTRAINT uq_review_person_store_order UNIQUE (store_id, person_id, order_id);


--
-- Name: review_reminders uq_review_reminders; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.review_reminders
    ADD CONSTRAINT uq_review_reminders UNIQUE (sale_id, channel, attempt);


--
-- Name: roles_permissions uq_role_permission; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.roles_permissions
    ADD CONSTRAINT uq_role_permission UNIQUE (role_id, permission_id);


--
-- Name: sales uq_sale_order_branch; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sales
    ADD CONSTRAINT uq_sale_order_branch UNIQUE (order_id, branch_id);


--
-- Name: seller_application_documents uq_seller_application_document_type; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.seller_application_documents
    ADD CONSTRAINT uq_seller_application_document_type UNIQUE (application_id, document_type);


--
-- Name: stock_transfer_items uq_stock_transfer_items__transfer_product; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.stock_transfer_items
    ADD CONSTRAINT uq_stock_transfer_items__transfer_product UNIQUE (transfer_id, product_id);


--
-- Name: store_alerts uq_store_alerts_dedupe; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.store_alerts
    ADD CONSTRAINT uq_store_alerts_dedupe UNIQUE (store_id, dedupe_key);


--
-- Name: supplier_products uq_supplier_products__supplier_product; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.supplier_products
    ADD CONSTRAINT uq_supplier_products__supplier_product UNIQUE (supplier_id, product_id);


--
-- Name: versions uq_version_id_model; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.versions
    ADD CONSTRAINT uq_version_id_model UNIQUE (id, model_id);


--
-- Name: versions uq_version_model_name; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.versions
    ADD CONSTRAINT uq_version_model_name UNIQUE (model_id, version);


--
-- Name: versions versions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.versions
    ADD CONSTRAINT versions_pkey PRIMARY KEY (id);


--
-- Name: web_vitals_daily web_vitals_daily_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.web_vitals_daily
    ADD CONSTRAINT web_vitals_daily_pkey PRIMARY KEY (day, route, device, metric);


--
-- Name: events uq_events__event; Type: CONSTRAINT; Schema: tracking; Owner: -
--

ALTER TABLE ONLY tracking.events
    ADD CONSTRAINT uq_events__event UNIQUE (event_id, occurred_at);


--
-- Name: events_default events_default_event_id_occurred_at_key; Type: CONSTRAINT; Schema: tracking; Owner: -
--

ALTER TABLE ONLY tracking.events_default
    ADD CONSTRAINT events_default_event_id_occurred_at_key UNIQUE (event_id, occurred_at);


--
-- Name: events pk_events; Type: CONSTRAINT; Schema: tracking; Owner: -
--

ALTER TABLE ONLY tracking.events
    ADD CONSTRAINT pk_events PRIMARY KEY (occurred_at, id);


--
-- Name: events_default events_default_pkey; Type: CONSTRAINT; Schema: tracking; Owner: -
--

ALTER TABLE ONLY tracking.events_default
    ADD CONSTRAINT events_default_pkey PRIMARY KEY (occurred_at, id);


--
-- Name: events_p202610 events_p202610_event_id_occurred_at_key; Type: CONSTRAINT; Schema: tracking; Owner: -
--

ALTER TABLE ONLY tracking.events_p202610
    ADD CONSTRAINT events_p202610_event_id_occurred_at_key UNIQUE (event_id, occurred_at);


--
-- Name: events_p202610 events_p202610_pkey; Type: CONSTRAINT; Schema: tracking; Owner: -
--

ALTER TABLE ONLY tracking.events_p202610
    ADD CONSTRAINT events_p202610_pkey PRIMARY KEY (occurred_at, id);


--
-- Name: events_p202611 events_p202611_event_id_occurred_at_key; Type: CONSTRAINT; Schema: tracking; Owner: -
--

ALTER TABLE ONLY tracking.events_p202611
    ADD CONSTRAINT events_p202611_event_id_occurred_at_key UNIQUE (event_id, occurred_at);


--
-- Name: events_p202611 events_p202611_pkey; Type: CONSTRAINT; Schema: tracking; Owner: -
--

ALTER TABLE ONLY tracking.events_p202611
    ADD CONSTRAINT events_p202611_pkey PRIMARY KEY (occurred_at, id);


--
-- Name: events_p202612 events_p202612_event_id_occurred_at_key; Type: CONSTRAINT; Schema: tracking; Owner: -
--

ALTER TABLE ONLY tracking.events_p202612
    ADD CONSTRAINT events_p202612_event_id_occurred_at_key UNIQUE (event_id, occurred_at);


--
-- Name: events_p202612 events_p202612_pkey; Type: CONSTRAINT; Schema: tracking; Owner: -
--

ALTER TABLE ONLY tracking.events_p202612
    ADD CONSTRAINT events_p202612_pkey PRIMARY KEY (occurred_at, id);


--
-- Name: events_p202701 events_p202701_event_id_occurred_at_key; Type: CONSTRAINT; Schema: tracking; Owner: -
--

ALTER TABLE ONLY tracking.events_p202701
    ADD CONSTRAINT events_p202701_event_id_occurred_at_key UNIQUE (event_id, occurred_at);


--
-- Name: events_p202701 events_p202701_pkey; Type: CONSTRAINT; Schema: tracking; Owner: -
--

ALTER TABLE ONLY tracking.events_p202701
    ADD CONSTRAINT events_p202701_pkey PRIMARY KEY (occurred_at, id);


--
-- Name: event_definitions pk_event_definitions; Type: CONSTRAINT; Schema: tracking; Owner: -
--

ALTER TABLE ONLY tracking.event_definitions
    ADD CONSTRAINT pk_event_definitions PRIMARY KEY (event_name);


--
-- Name: identity_links pk_identity_links; Type: CONSTRAINT; Schema: tracking; Owner: -
--

ALTER TABLE ONLY tracking.identity_links
    ADD CONSTRAINT pk_identity_links PRIMARY KEY (anonymous_id, subject_key);


--
-- Name: product_events pk_product_events; Type: CONSTRAINT; Schema: tracking; Owner: -
--

ALTER TABLE ONLY tracking.product_events
    ADD CONSTRAINT pk_product_events PRIMARY KEY (occurred_at, id);


--
-- Name: search_events pk_search_events; Type: CONSTRAINT; Schema: tracking; Owner: -
--

ALTER TABLE ONLY tracking.search_events
    ADD CONSTRAINT pk_search_events PRIMARY KEY (occurred_at, id);


--
-- Name: sessions pk_sessions; Type: CONSTRAINT; Schema: tracking; Owner: -
--

ALTER TABLE ONLY tracking.sessions
    ADD CONSTRAINT pk_sessions PRIMARY KEY (started_at, session_id);


--
-- Name: product_events uq_product_events__event; Type: CONSTRAINT; Schema: tracking; Owner: -
--

ALTER TABLE ONLY tracking.product_events
    ADD CONSTRAINT uq_product_events__event UNIQUE (event_id, occurred_at);


--
-- Name: product_events_default product_events_default_event_id_occurred_at_key; Type: CONSTRAINT; Schema: tracking; Owner: -
--

ALTER TABLE ONLY tracking.product_events_default
    ADD CONSTRAINT product_events_default_event_id_occurred_at_key UNIQUE (event_id, occurred_at);


--
-- Name: product_events_default product_events_default_pkey; Type: CONSTRAINT; Schema: tracking; Owner: -
--

ALTER TABLE ONLY tracking.product_events_default
    ADD CONSTRAINT product_events_default_pkey PRIMARY KEY (occurred_at, id);


--
-- Name: product_events_p202610 product_events_p202610_event_id_occurred_at_key; Type: CONSTRAINT; Schema: tracking; Owner: -
--

ALTER TABLE ONLY tracking.product_events_p202610
    ADD CONSTRAINT product_events_p202610_event_id_occurred_at_key UNIQUE (event_id, occurred_at);


--
-- Name: product_events_p202610 product_events_p202610_pkey; Type: CONSTRAINT; Schema: tracking; Owner: -
--

ALTER TABLE ONLY tracking.product_events_p202610
    ADD CONSTRAINT product_events_p202610_pkey PRIMARY KEY (occurred_at, id);


--
-- Name: product_events_p202611 product_events_p202611_event_id_occurred_at_key; Type: CONSTRAINT; Schema: tracking; Owner: -
--

ALTER TABLE ONLY tracking.product_events_p202611
    ADD CONSTRAINT product_events_p202611_event_id_occurred_at_key UNIQUE (event_id, occurred_at);


--
-- Name: product_events_p202611 product_events_p202611_pkey; Type: CONSTRAINT; Schema: tracking; Owner: -
--

ALTER TABLE ONLY tracking.product_events_p202611
    ADD CONSTRAINT product_events_p202611_pkey PRIMARY KEY (occurred_at, id);


--
-- Name: product_events_p202612 product_events_p202612_event_id_occurred_at_key; Type: CONSTRAINT; Schema: tracking; Owner: -
--

ALTER TABLE ONLY tracking.product_events_p202612
    ADD CONSTRAINT product_events_p202612_event_id_occurred_at_key UNIQUE (event_id, occurred_at);


--
-- Name: product_events_p202612 product_events_p202612_pkey; Type: CONSTRAINT; Schema: tracking; Owner: -
--

ALTER TABLE ONLY tracking.product_events_p202612
    ADD CONSTRAINT product_events_p202612_pkey PRIMARY KEY (occurred_at, id);


--
-- Name: product_events_p202701 product_events_p202701_event_id_occurred_at_key; Type: CONSTRAINT; Schema: tracking; Owner: -
--

ALTER TABLE ONLY tracking.product_events_p202701
    ADD CONSTRAINT product_events_p202701_event_id_occurred_at_key UNIQUE (event_id, occurred_at);


--
-- Name: product_events_p202701 product_events_p202701_pkey; Type: CONSTRAINT; Schema: tracking; Owner: -
--

ALTER TABLE ONLY tracking.product_events_p202701
    ADD CONSTRAINT product_events_p202701_pkey PRIMARY KEY (occurred_at, id);


--
-- Name: search_events uq_search_events__event; Type: CONSTRAINT; Schema: tracking; Owner: -
--

ALTER TABLE ONLY tracking.search_events
    ADD CONSTRAINT uq_search_events__event UNIQUE (event_id, occurred_at);


--
-- Name: search_events_default search_events_default_event_id_occurred_at_key; Type: CONSTRAINT; Schema: tracking; Owner: -
--

ALTER TABLE ONLY tracking.search_events_default
    ADD CONSTRAINT search_events_default_event_id_occurred_at_key UNIQUE (event_id, occurred_at);


--
-- Name: search_events_default search_events_default_pkey; Type: CONSTRAINT; Schema: tracking; Owner: -
--

ALTER TABLE ONLY tracking.search_events_default
    ADD CONSTRAINT search_events_default_pkey PRIMARY KEY (occurred_at, id);


--
-- Name: search_events_p202610 search_events_p202610_event_id_occurred_at_key; Type: CONSTRAINT; Schema: tracking; Owner: -
--

ALTER TABLE ONLY tracking.search_events_p202610
    ADD CONSTRAINT search_events_p202610_event_id_occurred_at_key UNIQUE (event_id, occurred_at);


--
-- Name: search_events_p202610 search_events_p202610_pkey; Type: CONSTRAINT; Schema: tracking; Owner: -
--

ALTER TABLE ONLY tracking.search_events_p202610
    ADD CONSTRAINT search_events_p202610_pkey PRIMARY KEY (occurred_at, id);


--
-- Name: search_events_p202611 search_events_p202611_event_id_occurred_at_key; Type: CONSTRAINT; Schema: tracking; Owner: -
--

ALTER TABLE ONLY tracking.search_events_p202611
    ADD CONSTRAINT search_events_p202611_event_id_occurred_at_key UNIQUE (event_id, occurred_at);


--
-- Name: search_events_p202611 search_events_p202611_pkey; Type: CONSTRAINT; Schema: tracking; Owner: -
--

ALTER TABLE ONLY tracking.search_events_p202611
    ADD CONSTRAINT search_events_p202611_pkey PRIMARY KEY (occurred_at, id);


--
-- Name: search_events_p202612 search_events_p202612_event_id_occurred_at_key; Type: CONSTRAINT; Schema: tracking; Owner: -
--

ALTER TABLE ONLY tracking.search_events_p202612
    ADD CONSTRAINT search_events_p202612_event_id_occurred_at_key UNIQUE (event_id, occurred_at);


--
-- Name: search_events_p202612 search_events_p202612_pkey; Type: CONSTRAINT; Schema: tracking; Owner: -
--

ALTER TABLE ONLY tracking.search_events_p202612
    ADD CONSTRAINT search_events_p202612_pkey PRIMARY KEY (occurred_at, id);


--
-- Name: search_events_p202701 search_events_p202701_event_id_occurred_at_key; Type: CONSTRAINT; Schema: tracking; Owner: -
--

ALTER TABLE ONLY tracking.search_events_p202701
    ADD CONSTRAINT search_events_p202701_event_id_occurred_at_key UNIQUE (event_id, occurred_at);


--
-- Name: search_events_p202701 search_events_p202701_pkey; Type: CONSTRAINT; Schema: tracking; Owner: -
--

ALTER TABLE ONLY tracking.search_events_p202701
    ADD CONSTRAINT search_events_p202701_pkey PRIMARY KEY (occurred_at, id);


--
-- Name: sessions_default sessions_default_pkey; Type: CONSTRAINT; Schema: tracking; Owner: -
--

ALTER TABLE ONLY tracking.sessions_default
    ADD CONSTRAINT sessions_default_pkey PRIMARY KEY (started_at, session_id);


--
-- Name: sessions_p202610 sessions_p202610_pkey; Type: CONSTRAINT; Schema: tracking; Owner: -
--

ALTER TABLE ONLY tracking.sessions_p202610
    ADD CONSTRAINT sessions_p202610_pkey PRIMARY KEY (started_at, session_id);


--
-- Name: sessions_p202611 sessions_p202611_pkey; Type: CONSTRAINT; Schema: tracking; Owner: -
--

ALTER TABLE ONLY tracking.sessions_p202611
    ADD CONSTRAINT sessions_p202611_pkey PRIMARY KEY (started_at, session_id);


--
-- Name: sessions_p202612 sessions_p202612_pkey; Type: CONSTRAINT; Schema: tracking; Owner: -
--

ALTER TABLE ONLY tracking.sessions_p202612
    ADD CONSTRAINT sessions_p202612_pkey PRIMARY KEY (started_at, session_id);


--
-- Name: sessions_p202701 sessions_p202701_pkey; Type: CONSTRAINT; Schema: tracking; Owner: -
--

ALTER TABLE ONLY tracking.sessions_p202701
    ADD CONSTRAINT sessions_p202701_pkey PRIMARY KEY (started_at, session_id);


--
-- Name: idx_fact_returns_daily__store_date; Type: INDEX; Schema: analytics; Owner: -
--

CREATE INDEX idx_fact_returns_daily__store_date ON analytics.fact_returns_daily USING btree (store_id, return_date);


--
-- Name: idx_fact_sales_daily__store_date; Type: INDEX; Schema: analytics; Owner: -
--

CREATE INDEX idx_fact_sales_daily__store_date ON analytics.fact_sales_daily USING btree (store_id, sale_date);


--
-- Name: idx_fact_unmet_demand_daily__date; Type: INDEX; Schema: analytics; Owner: -
--

CREATE INDEX idx_fact_unmet_demand_daily__date ON analytics.fact_unmet_demand_daily USING btree (demand_date);


--
-- Name: idx_fact_vehicle_demand_daily__date; Type: INDEX; Schema: analytics; Owner: -
--

CREATE INDEX idx_fact_vehicle_demand_daily__date ON analytics.fact_vehicle_demand_daily USING btree (demand_date);


--
-- Name: idx_fact_vehicle_demand_daily__model; Type: INDEX; Schema: analytics; Owner: -
--

CREATE INDEX idx_fact_vehicle_demand_daily__model ON analytics.fact_vehicle_demand_daily USING btree (model_id, version_id, demand_date);


--
-- Name: idx_holidays__date; Type: INDEX; Schema: analytics; Owner: -
--

CREATE INDEX idx_holidays__date ON analytics.holidays USING btree (holiday_date);


--
-- Name: idx_mv_inventory_rotation_monthly__store; Type: INDEX; Schema: analytics; Owner: -
--

CREATE INDEX idx_mv_inventory_rotation_monthly__store ON analytics.mv_inventory_rotation_monthly USING btree (store_id, month);


--
-- Name: uq_mv_customer_cohorts__grain; Type: INDEX; Schema: analytics; Owner: -
--

CREATE UNIQUE INDEX uq_mv_customer_cohorts__grain ON analytics.mv_customer_cohorts USING btree (cohort_month, months_since_first);


--
-- Name: uq_mv_customer_rfm__subject; Type: INDEX; Schema: analytics; Owner: -
--

CREATE UNIQUE INDEX uq_mv_customer_rfm__subject ON analytics.mv_customer_rfm USING btree (subject_key);


--
-- Name: uq_mv_inventory_rotation_monthly__grain; Type: INDEX; Schema: analytics; Owner: -
--

CREATE UNIQUE INDEX uq_mv_inventory_rotation_monthly__grain ON analytics.mv_inventory_rotation_monthly USING btree (month, branch_id, product_id);


--
-- Name: idx_customer_features__subject; Type: INDEX; Schema: ml; Owner: -
--

CREATE INDEX idx_customer_features__subject ON ONLY ml.customer_features USING btree (subject_key, as_of_date);


--
-- Name: customer_features_default_subject_key_as_of_date_idx; Type: INDEX; Schema: ml; Owner: -
--

CREATE INDEX customer_features_default_subject_key_as_of_date_idx ON ml.customer_features_default USING btree (subject_key, as_of_date);


--
-- Name: customer_features_p202610_subject_key_as_of_date_idx; Type: INDEX; Schema: ml; Owner: -
--

CREATE INDEX customer_features_p202610_subject_key_as_of_date_idx ON ml.customer_features_p202610 USING btree (subject_key, as_of_date);


--
-- Name: customer_features_p202611_subject_key_as_of_date_idx; Type: INDEX; Schema: ml; Owner: -
--

CREATE INDEX customer_features_p202611_subject_key_as_of_date_idx ON ml.customer_features_p202611 USING btree (subject_key, as_of_date);


--
-- Name: customer_features_p202612_subject_key_as_of_date_idx; Type: INDEX; Schema: ml; Owner: -
--

CREATE INDEX customer_features_p202612_subject_key_as_of_date_idx ON ml.customer_features_p202612 USING btree (subject_key, as_of_date);


--
-- Name: customer_features_p202701_subject_key_as_of_date_idx; Type: INDEX; Schema: ml; Owner: -
--

CREATE INDEX customer_features_p202701_subject_key_as_of_date_idx ON ml.customer_features_p202701 USING btree (subject_key, as_of_date);


--
-- Name: idx_batch_runs__model_version; Type: INDEX; Schema: ml; Owner: -
--

CREATE INDEX idx_batch_runs__model_version ON ml.batch_runs USING btree (model_version_id) WHERE (model_version_id IS NOT NULL);


--
-- Name: idx_batch_runs__type_started; Type: INDEX; Schema: ml; Owner: -
--

CREATE INDEX idx_batch_runs__type_started ON ml.batch_runs USING btree (run_type, started_at DESC);


--
-- Name: idx_branch_features__store_date; Type: INDEX; Schema: ml; Owner: -
--

CREATE INDEX idx_branch_features__store_date ON ml.branch_features USING btree (store_id, as_of_date);


--
-- Name: idx_model_versions__training_dataset; Type: INDEX; Schema: ml; Owner: -
--

CREATE INDEX idx_model_versions__training_dataset ON ml.model_versions USING btree (training_dataset_id) WHERE (training_dataset_id IS NOT NULL);


--
-- Name: idx_prediction_outcomes__predicted_at; Type: INDEX; Schema: ml; Owner: -
--

CREATE INDEX idx_prediction_outcomes__predicted_at ON ml.prediction_outcomes USING btree (predicted_at, prediction_id);


--
-- Name: idx_predictions__batch_run; Type: INDEX; Schema: ml; Owner: -
--

CREATE INDEX idx_predictions__batch_run ON ONLY ml.predictions USING btree (batch_run_id) WHERE (batch_run_id IS NOT NULL);


--
-- Name: idx_predictions__model_target; Type: INDEX; Schema: ml; Owner: -
--

CREATE INDEX idx_predictions__model_target ON ONLY ml.predictions USING btree (model_version_id, target_date);


--
-- Name: idx_product_branch_features__store_date; Type: INDEX; Schema: ml; Owner: -
--

CREATE INDEX idx_product_branch_features__store_date ON ONLY ml.product_branch_features USING btree (store_id, as_of_date);


--
-- Name: predictions_default_batch_run_id_idx; Type: INDEX; Schema: ml; Owner: -
--

CREATE INDEX predictions_default_batch_run_id_idx ON ml.predictions_default USING btree (batch_run_id) WHERE (batch_run_id IS NOT NULL);


--
-- Name: predictions_default_model_version_id_target_date_idx; Type: INDEX; Schema: ml; Owner: -
--

CREATE INDEX predictions_default_model_version_id_target_date_idx ON ml.predictions_default USING btree (model_version_id, target_date);


--
-- Name: predictions_p202610_batch_run_id_idx; Type: INDEX; Schema: ml; Owner: -
--

CREATE INDEX predictions_p202610_batch_run_id_idx ON ml.predictions_p202610 USING btree (batch_run_id) WHERE (batch_run_id IS NOT NULL);


--
-- Name: predictions_p202610_model_version_id_target_date_idx; Type: INDEX; Schema: ml; Owner: -
--

CREATE INDEX predictions_p202610_model_version_id_target_date_idx ON ml.predictions_p202610 USING btree (model_version_id, target_date);


--
-- Name: predictions_p202611_batch_run_id_idx; Type: INDEX; Schema: ml; Owner: -
--

CREATE INDEX predictions_p202611_batch_run_id_idx ON ml.predictions_p202611 USING btree (batch_run_id) WHERE (batch_run_id IS NOT NULL);


--
-- Name: predictions_p202611_model_version_id_target_date_idx; Type: INDEX; Schema: ml; Owner: -
--

CREATE INDEX predictions_p202611_model_version_id_target_date_idx ON ml.predictions_p202611 USING btree (model_version_id, target_date);


--
-- Name: predictions_p202612_batch_run_id_idx; Type: INDEX; Schema: ml; Owner: -
--

CREATE INDEX predictions_p202612_batch_run_id_idx ON ml.predictions_p202612 USING btree (batch_run_id) WHERE (batch_run_id IS NOT NULL);


--
-- Name: predictions_p202612_model_version_id_target_date_idx; Type: INDEX; Schema: ml; Owner: -
--

CREATE INDEX predictions_p202612_model_version_id_target_date_idx ON ml.predictions_p202612 USING btree (model_version_id, target_date);


--
-- Name: predictions_p202701_batch_run_id_idx; Type: INDEX; Schema: ml; Owner: -
--

CREATE INDEX predictions_p202701_batch_run_id_idx ON ml.predictions_p202701 USING btree (batch_run_id) WHERE (batch_run_id IS NOT NULL);


--
-- Name: predictions_p202701_model_version_id_target_date_idx; Type: INDEX; Schema: ml; Owner: -
--

CREATE INDEX predictions_p202701_model_version_id_target_date_idx ON ml.predictions_p202701 USING btree (model_version_id, target_date);


--
-- Name: product_branch_features_default_store_id_as_of_date_idx; Type: INDEX; Schema: ml; Owner: -
--

CREATE INDEX product_branch_features_default_store_id_as_of_date_idx ON ml.product_branch_features_default USING btree (store_id, as_of_date);


--
-- Name: product_branch_features_p202610_store_id_as_of_date_idx; Type: INDEX; Schema: ml; Owner: -
--

CREATE INDEX product_branch_features_p202610_store_id_as_of_date_idx ON ml.product_branch_features_p202610 USING btree (store_id, as_of_date);


--
-- Name: product_branch_features_p202611_store_id_as_of_date_idx; Type: INDEX; Schema: ml; Owner: -
--

CREATE INDEX product_branch_features_p202611_store_id_as_of_date_idx ON ml.product_branch_features_p202611 USING btree (store_id, as_of_date);


--
-- Name: product_branch_features_p202612_store_id_as_of_date_idx; Type: INDEX; Schema: ml; Owner: -
--

CREATE INDEX product_branch_features_p202612_store_id_as_of_date_idx ON ml.product_branch_features_p202612 USING btree (store_id, as_of_date);


--
-- Name: product_branch_features_p202701_store_id_as_of_date_idx; Type: INDEX; Schema: ml; Owner: -
--

CREATE INDEX product_branch_features_p202701_store_id_as_of_date_idx ON ml.product_branch_features_p202701 USING btree (store_id, as_of_date);


--
-- Name: uq_model_versions__one_champion; Type: INDEX; Schema: ml; Owner: -
--

CREATE UNIQUE INDEX uq_model_versions__one_champion ON ml.model_versions USING btree (model_id) WHERE (((role)::text = 'CHAMPION'::text) AND ((status)::text = 'DEPLOYED'::text));


--
-- Name: brin_audit_logs__created_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX brin_audit_logs__created_at ON public.audit_logs USING brin (created_at) WITH (pages_per_range='32');


--
-- Name: brin_inventory_movements__occurred_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX brin_inventory_movements__occurred_at ON public.inventory_movements USING brin (occurred_at) WITH (pages_per_range='32');


--
-- Name: brin_login_attempts__attempted_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX brin_login_attempts__attempted_at ON public.login_attempts USING brin (attempted_at) WITH (pages_per_range='32');


--
-- Name: brin_order_status_history__changed_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX brin_order_status_history__changed_at ON public.order_status_history USING brin (changed_at) WITH (pages_per_range='32');


--
-- Name: brin_payment_events__created_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX brin_payment_events__created_at ON public.payment_events USING brin (created_at) WITH (pages_per_range='32');


--
-- Name: brin_payment_provider_events__received_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX brin_payment_provider_events__received_at ON public.payment_provider_events USING brin (received_at) WITH (pages_per_range='32');


--
-- Name: brin_payment_risk_assessments__assessed_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX brin_payment_risk_assessments__assessed_at ON public.payment_risk_assessments USING brin (assessed_at) WITH (pages_per_range='32');


--
-- Name: brin_sale_status_history__changed_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX brin_sale_status_history__changed_at ON public.sale_status_history USING brin (changed_at) WITH (pages_per_range='32');


--
-- Name: brin_shipment_events__event_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX brin_shipment_events__event_at ON public.shipment_events USING brin (event_at) WITH (pages_per_range='32');


--
-- Name: coverage_waitlist_notified_branch_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX coverage_waitlist_notified_branch_idx ON public.coverage_waitlist USING btree (notified_branch_id) WHERE (notified_branch_id IS NOT NULL);


--
-- Name: coverage_waitlist_pending_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX coverage_waitlist_pending_idx ON public.coverage_waitlist USING btree (latitude, longitude) WHERE (notified_at IS NULL);


--
-- Name: coverage_waitlist_pending_uq; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX coverage_waitlist_pending_uq ON public.coverage_waitlist USING btree (lower(email), latitude, longitude) WHERE (notified_at IS NULL);


--
-- Name: event_publication_by_completion_date_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX event_publication_by_completion_date_idx ON public.event_publication USING btree (completion_date);


--
-- Name: event_publication_serialized_event_hash_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX event_publication_serialized_event_hash_idx ON public.event_publication USING hash (serialized_event);


--
-- Name: idx_account_deletion_requests__processed_by; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_account_deletion_requests__processed_by ON public.account_deletion_requests USING btree (processed_by) WHERE (processed_by IS NOT NULL);


--
-- Name: idx_account_identities__account; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_account_identities__account ON public.account_identities USING btree (account_id) WHERE (deleted_at IS NULL);


--
-- Name: idx_account_sessions__account_active; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_account_sessions__account_active ON public.account_sessions USING btree (account_id, created_at DESC) WHERE ((revoked_at IS NULL) AND (deleted_at IS NULL));


--
-- Name: idx_account_sessions__expired; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_account_sessions__expired ON public.account_sessions USING btree (expired_at);


--
-- Name: idx_account_tokens__account_purpose; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_account_tokens__account_purpose ON public.account_tokens USING btree (account_id, purpose);


--
-- Name: idx_account_tokens__expiration; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_account_tokens__expiration ON public.account_tokens USING btree (expiration_at);


--
-- Name: idx_accounts__email_upper; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_accounts__email_upper ON public.accounts USING btree (upper((email)::text));


--
-- Name: idx_analytics_model_runs__scope_store; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_analytics_model_runs__scope_store ON public.analytics_model_runs USING btree (scope_store_id) WHERE (scope_store_id IS NOT NULL);


--
-- Name: idx_analytics_model_runs_lookup; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_analytics_model_runs_lookup ON public.analytics_model_runs USING btree (model, scope_store_id, trained_at DESC);


--
-- Name: idx_audit_logs__account; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_audit_logs__account ON public.audit_logs USING btree (account_id) WHERE (account_id IS NOT NULL);


--
-- Name: idx_audit_logs__action_created; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_audit_logs__action_created ON public.audit_logs USING btree (action, created_at DESC) WHERE (deleted_at IS NULL);


--
-- Name: idx_audit_logs__created; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_audit_logs__created ON public.audit_logs USING btree (created_at DESC) WHERE (deleted_at IS NULL);


--
-- Name: idx_audit_logs_entity; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_audit_logs_entity ON public.audit_logs USING btree (entity_type, entity_id);


--
-- Name: idx_branches__store; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_branches__store ON public.branches USING btree (store_id);


--
-- Name: idx_branches_collaborators__branch; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_branches_collaborators__branch ON public.branches_collaborators USING btree (branch_id);


--
-- Name: idx_branches_location; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_branches_location ON public.branches USING btree (location_id);


--
-- Name: idx_cart_items__customer_vehicle; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_cart_items__customer_vehicle ON public.cart_items USING btree (customer_vehicle_id) WHERE (customer_vehicle_id IS NOT NULL);


--
-- Name: idx_cart_items__inventory; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_cart_items__inventory ON public.cart_items USING btree (inventory_id);


--
-- Name: idx_carts__anonymous; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_carts__anonymous ON public.carts USING btree (anonymous_id) WHERE (anonymous_id IS NOT NULL);


--
-- Name: idx_carts__converted_order; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_carts__converted_order ON public.carts USING btree (converted_order_id) WHERE (converted_order_id IS NOT NULL);


--
-- Name: idx_claims__order; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_claims__order ON public.claims USING btree (order_id) WHERE (order_id IS NOT NULL);


--
-- Name: idx_claims__person; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_claims__person ON public.claims USING btree (person_id);


--
-- Name: idx_claims__state; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_claims__state ON public.claims USING btree (state_id);


--
-- Name: idx_claims__store; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_claims__store ON public.claims USING btree (store_id) WHERE (store_id IS NOT NULL);


--
-- Name: idx_collaborators__person; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_collaborators__person ON public.collaborators USING btree (person_id);


--
-- Name: idx_collaborators__store_state; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_collaborators__store_state ON public.collaborators USING btree (collab_store_id, state) WHERE (deleted_at IS NULL);


--
-- Name: idx_customer_vehicles__make; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_customer_vehicles__make ON public.customer_vehicles USING btree (make_id);


--
-- Name: idx_customer_vehicles__model_year; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_customer_vehicles__model_year ON public.customer_vehicles USING btree (model_id, model_year);


--
-- Name: idx_customer_vehicles__person; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_customer_vehicles__person ON public.customer_vehicles USING btree (person_id) WHERE (deleted_at IS NULL);


--
-- Name: idx_customer_vehicles__version; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_customer_vehicles__version ON public.customer_vehicles USING btree (version_id) WHERE (version_id IS NOT NULL);


--
-- Name: idx_geo_municipalities__department_code; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_geo_municipalities__department_code ON public.geo_municipalities USING btree (department_code);


--
-- Name: idx_inventory__product_price_in_stock; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_inventory__product_price_in_stock ON public.inventory USING btree (product_id, price) WHERE ((deleted_at IS NULL) AND (stock > 0));


--
-- Name: idx_inventory_daily_snapshots__branch_product; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_inventory_daily_snapshots__branch_product ON ONLY public.inventory_daily_snapshots USING btree (branch_id, product_id, snapshot_date);


--
-- Name: idx_inventory_daily_snapshots__store_date; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_inventory_daily_snapshots__store_date ON ONLY public.inventory_daily_snapshots USING btree (store_id, snapshot_date);


--
-- Name: idx_inventory_movements__actor; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_inventory_movements__actor ON public.inventory_movements USING btree (actor_account_id) WHERE (actor_account_id IS NOT NULL);


--
-- Name: idx_inventory_movements__inventory_occurred; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_inventory_movements__inventory_occurred ON public.inventory_movements USING btree (inventory_id, occurred_at DESC);


--
-- Name: idx_inventory_movements__order_detail; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_inventory_movements__order_detail ON public.inventory_movements USING btree (order_detail_id) WHERE (order_detail_id IS NOT NULL);


--
-- Name: idx_inventory_movements__reason; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_inventory_movements__reason ON public.inventory_movements USING btree (reason_code);


--
-- Name: idx_inventory_movements__reference; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_inventory_movements__reference ON public.inventory_movements USING btree (reference_type, reference_id) WHERE (reference_type IS NOT NULL);


--
-- Name: idx_inventory_price_history__branch; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_inventory_price_history__branch ON public.inventory_price_history USING btree (branch_id);


--
-- Name: idx_inventory_price_history__changed_by; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_inventory_price_history__changed_by ON public.inventory_price_history USING btree (changed_by_account_id) WHERE (changed_by_account_id IS NOT NULL);


--
-- Name: idx_inventory_price_history__inventory_from; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_inventory_price_history__inventory_from ON public.inventory_price_history USING btree (inventory_id, valid_from DESC);


--
-- Name: idx_inventory_price_history__product_from; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_inventory_price_history__product_from ON public.inventory_price_history USING btree (product_id, valid_from);


--
-- Name: idx_inventory_price_history__store_from; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_inventory_price_history__store_from ON public.inventory_price_history USING btree (store_id, valid_from);


--
-- Name: idx_inventory_product; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_inventory_product ON public.inventory USING btree (product_id);


--
-- Name: idx_inventory_reorder_policies__created_by; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_inventory_reorder_policies__created_by ON public.inventory_reorder_policies USING btree (created_by_account_id) WHERE (created_by_account_id IS NOT NULL);


--
-- Name: idx_inventory_reorder_policies__inventory_from; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_inventory_reorder_policies__inventory_from ON public.inventory_reorder_policies USING btree (inventory_id, valid_from DESC);


--
-- Name: idx_inventory_reorder_policies__model_version; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_inventory_reorder_policies__model_version ON public.inventory_reorder_policies USING btree (model_version_id) WHERE (model_version_id IS NOT NULL);


--
-- Name: idx_inventory_reorder_policies__store; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_inventory_reorder_policies__store ON public.inventory_reorder_policies USING btree (store_id);


--
-- Name: idx_locations__lat_lng; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_locations__lat_lng ON public.locations USING btree (latitude, longitude) WHERE ((deleted_at IS NULL) AND (latitude IS NOT NULL) AND (longitude IS NOT NULL));


--
-- Name: idx_locations__municipality_code; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_locations__municipality_code ON public.locations USING btree (municipality_code) WHERE (municipality_code IS NOT NULL);


--
-- Name: idx_login_attempts__account_attempted; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_login_attempts__account_attempted ON public.login_attempts USING btree (account_id, attempted_at DESC);


--
-- Name: idx_manufacturers__name_trgm; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_manufacturers__name_trgm ON public.manufacturers USING gin (public.immutable_unaccent(lower((name)::text)) extensions.gin_trgm_ops) WHERE (deleted_at IS NULL);


--
-- Name: idx_manufacturers__pending; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_manufacturers__pending ON public.manufacturers USING btree (created_at) WHERE ((approved = false) AND (deleted_at IS NULL));


--
-- Name: idx_manufacturers__suggested_by_store_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_manufacturers__suggested_by_store_id ON public.manufacturers USING btree (suggested_by_store_id) WHERE (suggested_by_store_id IS NOT NULL);


--
-- Name: idx_marketplace_searches_occurred; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_marketplace_searches_occurred ON public.marketplace_searches USING btree (occurred_at DESC);


--
-- Name: idx_marketplace_searches_query; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_marketplace_searches_query ON public.marketplace_searches USING btree (query_normalized);


--
-- Name: idx_marketplace_searches_unmet; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_marketplace_searches_unmet ON public.marketplace_searches USING btree (occurred_at DESC) WHERE (results_count = 0);


--
-- Name: idx_marketplace_searches_vehicle; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_marketplace_searches_vehicle ON public.marketplace_searches USING btree (make_id, model_id, vehicle_year);


--
-- Name: idx_notifications_archived_retention; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_notifications_archived_retention ON public.notifications USING btree (archived_at) WHERE ((archived_at IS NOT NULL) AND (deleted_at IS NULL));


--
-- Name: idx_notifications_inbox; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_notifications_inbox ON public.notifications USING btree (account_id, ((archived_at IS NULL)), created_at DESC) WHERE (deleted_at IS NULL);


--
-- Name: idx_notifications_unread; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_notifications_unread ON public.notifications USING btree (account_id) WHERE ((read_at IS NULL) AND (archived_at IS NULL) AND (deleted_at IS NULL));


--
-- Name: idx_order_addresses__municipality_code; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_order_addresses__municipality_code ON public.order_addresses USING btree (municipality_code) WHERE (municipality_code IS NOT NULL);


--
-- Name: idx_order_attributions__session; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_order_attributions__session ON public.order_attributions USING btree (session_id) WHERE (session_id IS NOT NULL);


--
-- Name: idx_order_details__category_snapshot; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_order_details__category_snapshot ON public.order_details USING btree (category_id_snapshot) WHERE (category_id_snapshot IS NOT NULL);


--
-- Name: idx_order_details__customer_vehicle; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_order_details__customer_vehicle ON public.order_details USING btree (customer_vehicle_id) WHERE (customer_vehicle_id IS NOT NULL);


--
-- Name: idx_order_details__inventory; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_order_details__inventory ON public.order_details USING btree (inventory_id);


--
-- Name: idx_order_details__product; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_order_details__product ON public.order_details USING btree (product_id);


--
-- Name: idx_order_details__promotion; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_order_details__promotion ON public.order_details USING btree (promotion_id) WHERE (promotion_id IS NOT NULL);


--
-- Name: idx_order_details_order; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_order_details_order ON public.order_details USING btree (order_id);


--
-- Name: idx_order_details_sale; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_order_details_sale ON public.order_details USING btree (sale_id);


--
-- Name: idx_order_invoices__uploaded_by; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_order_invoices__uploaded_by ON public.order_invoices USING btree (uploaded_by);


--
-- Name: idx_order_status_history__actor; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_order_status_history__actor ON public.order_status_history USING btree (actor_account_id) WHERE (actor_account_id IS NOT NULL);


--
-- Name: idx_order_status_history__order_changed; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_order_status_history__order_changed ON public.order_status_history USING btree (order_id, changed_at);


--
-- Name: idx_order_status_history__reason; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_order_status_history__reason ON public.order_status_history USING btree (reason_code) WHERE (reason_code IS NOT NULL);


--
-- Name: idx_orders__cancellation_reason; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_orders__cancellation_reason ON public.orders USING btree (cancellation_reason_code) WHERE (cancellation_reason_code IS NOT NULL);


--
-- Name: idx_orders_person_created; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_orders_person_created ON public.orders USING btree (person_id, created_at DESC);


--
-- Name: idx_orders_state; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_orders_state ON public.orders USING btree (state_id);


--
-- Name: idx_payment_events__from_status; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_payment_events__from_status ON public.payment_events USING btree (from_status_id) WHERE (from_status_id IS NOT NULL);


--
-- Name: idx_payment_events__payment_created; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_payment_events__payment_created ON public.payment_events USING btree (payment_id, created_at);


--
-- Name: idx_payment_events__status; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_payment_events__status ON public.payment_events USING btree (payment_status_id);


--
-- Name: idx_payment_provider_events__needs_review; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_payment_provider_events__needs_review ON public.payment_provider_events USING btree (received_at) WHERE ((outcome)::text = ANY (ARRAY[('REJECTED_MISMATCH'::character varying)::text, ('UNKNOWN_REFERENCE'::character varying)::text]));


--
-- Name: idx_payment_provider_events__reference_received; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_payment_provider_events__reference_received ON public.payment_provider_events USING btree (reference, received_at DESC) WHERE (reference IS NOT NULL);


--
-- Name: idx_payment_provider_events__transaction; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_payment_provider_events__transaction ON public.payment_provider_events USING btree (provider, provider_transaction_id) WHERE (provider_transaction_id IS NOT NULL);


--
-- Name: idx_payment_risk_assessments__model_version; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_payment_risk_assessments__model_version ON public.payment_risk_assessments USING btree (model_version_id) WHERE (model_version_id IS NOT NULL);


--
-- Name: idx_payment_risk_assessments__order; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_payment_risk_assessments__order ON public.payment_risk_assessments USING btree (order_id);


--
-- Name: idx_payment_risk_assessments__payment; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_payment_risk_assessments__payment ON public.payment_risk_assessments USING btree (payment_id);


--
-- Name: idx_payment_risk_assessments__pending_outcome; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_payment_risk_assessments__pending_outcome ON public.payment_risk_assessments USING btree (assessed_at) WHERE (outcome IS NULL);


--
-- Name: idx_payment_risk_assessments__reviewed_by; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_payment_risk_assessments__reviewed_by ON public.payment_risk_assessments USING btree (reviewed_by_account_id) WHERE (reviewed_by_account_id IS NOT NULL);


--
-- Name: idx_payments__order_created; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_payments__order_created ON public.payments USING btree (order_id, created_at DESC);


--
-- Name: idx_payments__payment_method; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_payments__payment_method ON public.payments USING btree (payment_method_id);


--
-- Name: idx_payments__payment_status; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_payments__payment_status ON public.payments USING btree (payment_status_id);


--
-- Name: idx_payments__requires_manual_refund; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_payments__requires_manual_refund ON public.payments USING btree (created_at) WHERE requires_manual_refund;


--
-- Name: idx_payments__wompi_status_created; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_payments__wompi_status_created ON public.payments USING btree (payment_status_id, created_at) WHERE ((provider)::text = 'WOMPI'::text);


--
-- Name: idx_person_addresses__location; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_person_addresses__location ON public.person_addresses USING btree (location_id);


--
-- Name: idx_person_addresses__person_default_created; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_person_addresses__person_default_created ON public.person_addresses USING btree (person_id, is_default DESC, created_at DESC) WHERE (deleted_at IS NULL);


--
-- Name: idx_person_consents__person_purpose; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_person_consents__person_purpose ON public.person_consents USING btree (person_id, purpose_code, recorded_at DESC);


--
-- Name: idx_person_consents__purpose; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_person_consents__purpose ON public.person_consents USING btree (purpose_code);


--
-- Name: idx_platform_staff__created_by; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_platform_staff__created_by ON public.platform_staff USING btree (created_by_account_id) WHERE (created_by_account_id IS NOT NULL);


--
-- Name: idx_platform_staff__role; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_platform_staff__role ON public.platform_staff USING btree (role_id) WHERE (deleted_at IS NULL);


--
-- Name: idx_product_associations__consequent; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_product_associations__consequent ON public.product_associations USING btree (consequent_product_id);


--
-- Name: idx_product_associations__store; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_product_associations__store ON public.product_associations USING btree (store_id) WHERE (store_id IS NOT NULL);


--
-- Name: idx_product_associations_antecedent; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_product_associations_antecedent ON public.product_associations USING btree (antecedent_product_id, confidence DESC);


--
-- Name: idx_product_images_product_order; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_product_images_product_order ON public.product_images USING btree (product_id, display_order);


--
-- Name: idx_product_vehicle_rules__product_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_product_vehicle_rules__product_id ON public.product_vehicle_rules USING btree (product_id) WHERE (deleted_at IS NULL);


--
-- Name: idx_product_vehicle_rules__vehicle; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_product_vehicle_rules__vehicle ON public.product_vehicle_rules USING btree (make_id, model_id, version_id) WHERE (deleted_at IS NULL);


--
-- Name: idx_products__state; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_products__state ON public.products USING btree (state_id);


--
-- Name: idx_products__store_name; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_products__store_name ON public.products USING btree (store_id, name) WHERE (deleted_at IS NULL);


--
-- Name: idx_products_category; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_products_category ON public.products USING btree (category_id);


--
-- Name: idx_products_manufacturer; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_products_manufacturer ON public.products USING btree (manufacturer_id);


--
-- Name: idx_products_part_number; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_products_part_number ON public.products USING btree (part_number);


--
-- Name: idx_promotion_exposures__product; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_promotion_exposures__product ON public.promotion_exposures USING btree (product_id);


--
-- Name: idx_promotion_exposures_person; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_promotion_exposures_person ON public.promotion_exposures USING btree (person_id, promotion_id) WHERE (person_id IS NOT NULL);


--
-- Name: idx_promotion_exposures_promotion; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_promotion_exposures_promotion ON public.promotion_exposures USING btree (promotion_id, shown_at);


--
-- Name: idx_promotions_active_dates; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_promotions_active_dates ON public.promotions USING btree (enabled, starts_at, ends_at) WHERE (deleted_at IS NULL);


--
-- Name: idx_promotions_store_scope; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_promotions_store_scope ON public.promotions USING btree (store_id, created_at DESC) WHERE (deleted_at IS NULL);


--
-- Name: idx_purchase_order_items__inventory; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_purchase_order_items__inventory ON public.purchase_order_items USING btree (inventory_id) WHERE (inventory_id IS NOT NULL);


--
-- Name: idx_purchase_order_items__product; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_purchase_order_items__product ON public.purchase_order_items USING btree (product_id);


--
-- Name: idx_purchase_orders__branch_status; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_purchase_orders__branch_status ON public.purchase_orders USING btree (branch_id, status);


--
-- Name: idx_purchase_orders__created_by; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_purchase_orders__created_by ON public.purchase_orders USING btree (created_by_account_id) WHERE (created_by_account_id IS NOT NULL);


--
-- Name: idx_purchase_orders__supplier; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_purchase_orders__supplier ON public.purchase_orders USING btree (supplier_id);


--
-- Name: idx_purchase_receipt_items__po_item; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_purchase_receipt_items__po_item ON public.purchase_receipt_items USING btree (purchase_order_item_id);


--
-- Name: idx_purchase_receipt_items__receipt; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_purchase_receipt_items__receipt ON public.purchase_receipt_items USING btree (purchase_receipt_id);


--
-- Name: idx_purchase_receipts__branch; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_purchase_receipts__branch ON public.purchase_receipts USING btree (branch_id);


--
-- Name: idx_purchase_receipts__purchase_order; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_purchase_receipts__purchase_order ON public.purchase_receipts USING btree (purchase_order_id, received_at);


--
-- Name: idx_purchase_receipts__received_by; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_purchase_receipts__received_by ON public.purchase_receipts USING btree (received_by_account_id) WHERE (received_by_account_id IS NOT NULL);


--
-- Name: idx_receipts__order; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_receipts__order ON public.receipts USING btree (order_id);


--
-- Name: idx_return_request_items__movement; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_return_request_items__movement ON public.return_request_items USING btree (inventory_movement_id) WHERE (inventory_movement_id IS NOT NULL);


--
-- Name: idx_return_request_items__order_detail; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_return_request_items__order_detail ON public.return_request_items USING btree (order_detail_id);


--
-- Name: idx_return_requests__claim; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_return_requests__claim ON public.return_requests USING btree (claim_id) WHERE (claim_id IS NOT NULL);


--
-- Name: idx_return_requests__customer_vehicle; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_return_requests__customer_vehicle ON public.return_requests USING btree (customer_vehicle_id) WHERE (customer_vehicle_id IS NOT NULL);


--
-- Name: idx_return_requests__order; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_return_requests__order ON public.return_requests USING btree (order_id);


--
-- Name: idx_return_requests__person; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_return_requests__person ON public.return_requests USING btree (person_id);


--
-- Name: idx_return_requests__reason; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_return_requests__reason ON public.return_requests USING btree (reason_code);


--
-- Name: idx_return_requests__resolved_by; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_return_requests__resolved_by ON public.return_requests USING btree (resolved_by_account_id) WHERE (resolved_by_account_id IS NOT NULL);


--
-- Name: idx_return_requests__sale; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_return_requests__sale ON public.return_requests USING btree (sale_id);


--
-- Name: idx_return_requests__store_status; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_return_requests__store_status ON public.return_requests USING btree (store_id, status);


--
-- Name: idx_return_status_history__actor; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_return_status_history__actor ON public.return_status_history USING btree (actor_account_id) WHERE (actor_account_id IS NOT NULL);


--
-- Name: idx_return_status_history__request; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_return_status_history__request ON public.return_status_history USING btree (return_request_id, changed_at);


--
-- Name: idx_roles__store; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_roles__store ON public.roles USING btree (store_id);


--
-- Name: idx_roles_collaborators__role; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_roles_collaborators__role ON public.roles_collaborators USING btree (role_id);


--
-- Name: idx_roles_permissions__permission; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_roles_permissions__permission ON public.roles_permissions USING btree (permission_id);


--
-- Name: idx_sale_status_history__actor; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_sale_status_history__actor ON public.sale_status_history USING btree (actor_account_id) WHERE (actor_account_id IS NOT NULL);


--
-- Name: idx_sale_status_history__reason; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_sale_status_history__reason ON public.sale_status_history USING btree (reason_code) WHERE (reason_code IS NOT NULL);


--
-- Name: idx_sale_status_history__sale_changed; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_sale_status_history__sale_changed ON public.sale_status_history USING btree (sale_id, changed_at);


--
-- Name: idx_sale_status_history__store_changed; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_sale_status_history__store_changed ON public.sale_status_history USING btree (store_id, changed_at);


--
-- Name: idx_sales__branch_created; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_sales__branch_created ON public.sales USING btree (branch_id, created_at DESC, id) WHERE (deleted_at IS NULL);


--
-- Name: idx_sales__cancellation_reason; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_sales__cancellation_reason ON public.sales USING btree (cancellation_reason_code) WHERE (cancellation_reason_code IS NOT NULL);


--
-- Name: idx_sales__state; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_sales__state ON public.sales USING btree (state_id);


--
-- Name: idx_sales__updated_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_sales__updated_at ON public.sales USING btree (updated_at);


--
-- Name: idx_sales_branch; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_sales_branch ON public.sales USING btree (branch_id);


--
-- Name: idx_search_clicks__product; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_search_clicks__product ON public.search_clicks USING btree (product_id);


--
-- Name: idx_seller_applications__applicant_created; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_seller_applications__applicant_created ON public.seller_applications USING btree (applicant_account_id, created_at DESC);


--
-- Name: idx_seller_applications__plan; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_seller_applications__plan ON public.seller_applications USING btree (plan_id);


--
-- Name: idx_seller_applications__reviewed_by; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_seller_applications__reviewed_by ON public.seller_applications USING btree (reviewed_by) WHERE (reviewed_by IS NOT NULL);


--
-- Name: idx_seller_applications__selected_plan; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_seller_applications__selected_plan ON public.seller_applications USING btree (selected_plan_id);


--
-- Name: idx_seller_applications_review; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_seller_applications_review ON public.seller_applications USING btree (status, created_at);


--
-- Name: idx_seller_collaborator_invitation_pending; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_seller_collaborator_invitation_pending ON public.seller_collaborator_invitations USING btree (store_id, expires_at) WHERE ((accepted_at IS NULL) AND (revoked_at IS NULL) AND (deleted_at IS NULL));


--
-- Name: idx_seller_collaborator_invitations__invited_by; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_seller_collaborator_invitations__invited_by ON public.seller_collaborator_invitations USING btree (invited_by_account_id);


--
-- Name: idx_seller_collaborator_invitations__role; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_seller_collaborator_invitations__role ON public.seller_collaborator_invitations USING btree (role_id);


--
-- Name: idx_seller_collaborator_invitations__store_email_upper; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_seller_collaborator_invitations__store_email_upper ON public.seller_collaborator_invitations USING btree (store_id, upper((email)::text)) WHERE ((accepted_at IS NULL) AND (revoked_at IS NULL) AND (deleted_at IS NULL));


--
-- Name: idx_seller_collaborator_invitations__store_pending_created; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_seller_collaborator_invitations__store_pending_created ON public.seller_collaborator_invitations USING btree (store_id, created_at DESC) WHERE ((accepted_at IS NULL) AND (revoked_at IS NULL) AND (deleted_at IS NULL));


--
-- Name: idx_seller_payments__application_created; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_seller_payments__application_created ON public.seller_payments USING btree (application_id, created_at DESC);


--
-- Name: idx_seller_payments__plan; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_seller_payments__plan ON public.seller_payments USING btree (plan_id);


--
-- Name: idx_seller_payments__requested_by; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_seller_payments__requested_by ON public.seller_payments USING btree (requested_by_account_id) WHERE (requested_by_account_id IS NOT NULL);


--
-- Name: idx_seller_payments__requires_manual_refund; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_seller_payments__requires_manual_refund ON public.seller_payments USING btree (created_at) WHERE requires_manual_refund;


--
-- Name: idx_seller_subscription_events__actor; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_seller_subscription_events__actor ON public.seller_subscription_events USING btree (actor_account_id) WHERE (actor_account_id IS NOT NULL);


--
-- Name: idx_seller_subscription_events__application; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_seller_subscription_events__application ON public.seller_subscription_events USING btree (application_id) WHERE (application_id IS NOT NULL);


--
-- Name: idx_seller_subscription_events__payment; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_seller_subscription_events__payment ON public.seller_subscription_events USING btree (payment_id) WHERE (payment_id IS NOT NULL);


--
-- Name: idx_seller_subscription_events__store_occurred; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_seller_subscription_events__store_occurred ON public.seller_subscription_events USING btree (store_id, occurred_at DESC);


--
-- Name: idx_shipment_events__actor; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_shipment_events__actor ON public.shipment_events USING btree (actor_account_id) WHERE (actor_account_id IS NOT NULL);


--
-- Name: idx_shipment_events__from_status; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_shipment_events__from_status ON public.shipment_events USING btree (from_status_id) WHERE (from_status_id IS NOT NULL);


--
-- Name: idx_shipment_events__status; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_shipment_events__status ON public.shipment_events USING btree (shipment_status_id);


--
-- Name: idx_shipment_events_shipment; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_shipment_events_shipment ON public.shipment_events USING btree (shipment_id, event_at DESC);


--
-- Name: idx_shipments__destination_municipality; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_shipments__destination_municipality ON public.shipments USING btree (destination_municipality_code) WHERE (destination_municipality_code IS NOT NULL);


--
-- Name: idx_shipments__origin_municipality; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_shipments__origin_municipality ON public.shipments USING btree (origin_municipality_code) WHERE (origin_municipality_code IS NOT NULL);


--
-- Name: idx_shipments__shipment_status; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_shipments__shipment_status ON public.shipments USING btree (shipment_status_id);


--
-- Name: idx_shipments__tracking_number; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_shipments__tracking_number ON public.shipments USING btree (tracking_number);


--
-- Name: idx_stock_reservations__cart; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_stock_reservations__cart ON public.stock_reservations USING btree (cart_id) WHERE (cart_id IS NOT NULL);


--
-- Name: idx_stock_reservations__expires; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_stock_reservations__expires ON public.stock_reservations USING btree (expires_at) WHERE ((status)::text = 'ACTIVE'::text);


--
-- Name: idx_stock_reservations__inventory_active; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_stock_reservations__inventory_active ON public.stock_reservations USING btree (inventory_id) WHERE ((status)::text = 'ACTIVE'::text);


--
-- Name: idx_stock_reservations__order_detail; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_stock_reservations__order_detail ON public.stock_reservations USING btree (order_detail_id) WHERE (order_detail_id IS NOT NULL);


--
-- Name: idx_stock_transfer_items__from_inventory; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_stock_transfer_items__from_inventory ON public.stock_transfer_items USING btree (from_inventory_id);


--
-- Name: idx_stock_transfer_items__product; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_stock_transfer_items__product ON public.stock_transfer_items USING btree (product_id);


--
-- Name: idx_stock_transfer_items__to_inventory; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_stock_transfer_items__to_inventory ON public.stock_transfer_items USING btree (to_inventory_id);


--
-- Name: idx_stock_transfers__actor; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_stock_transfers__actor ON public.stock_transfers USING btree (actor_account_id) WHERE (actor_account_id IS NOT NULL);


--
-- Name: idx_stock_transfers__from_branch_created; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_stock_transfers__from_branch_created ON public.stock_transfers USING btree (from_branch_id, created_at DESC);


--
-- Name: idx_stock_transfers__store_created; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_stock_transfers__store_created ON public.stock_transfers USING btree (store_id, created_at DESC);


--
-- Name: idx_stock_transfers__to_branch_created; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_stock_transfers__to_branch_created ON public.stock_transfers USING btree (to_branch_id, created_at DESC);


--
-- Name: idx_store_alerts_open; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_store_alerts_open ON public.store_alerts USING btree (store_id, created_at DESC) WHERE (resolved_at IS NULL);


--
-- Name: idx_store_reviews__order; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_store_reviews__order ON public.store_reviews USING btree (order_id);


--
-- Name: idx_store_reviews__person; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_store_reviews__person ON public.store_reviews USING btree (person_id);


--
-- Name: idx_supplier_products__product; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_supplier_products__product ON public.supplier_products USING btree (product_id);


--
-- Name: idx_suppliers__municipality; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_suppliers__municipality ON public.suppliers USING btree (municipality_code) WHERE (municipality_code IS NOT NULL);


--
-- Name: idx_suppliers__store; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_suppliers__store ON public.suppliers USING btree (store_id) WHERE (deleted_at IS NULL);


--
-- Name: idx_traffic_events__account; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_traffic_events__account ON public.traffic_events USING btree (account_id) WHERE (account_id IS NOT NULL);


--
-- Name: idx_traffic_events__day_path; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_traffic_events__day_path ON public.traffic_events USING btree (day, path_group);


--
-- Name: idx_traffic_events__day_visitor; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_traffic_events__day_visitor ON public.traffic_events USING btree (day, visitor_hash);


--
-- Name: idx_vehicle_odometer_readings__vehicle_read; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_vehicle_odometer_readings__vehicle_read ON public.vehicle_odometer_readings USING btree (customer_vehicle_id, read_at DESC);


--
-- Name: inventory_daily_snapshots_def_branch_id_product_id_snapshot_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX inventory_daily_snapshots_def_branch_id_product_id_snapshot_idx ON public.inventory_daily_snapshots_default USING btree (branch_id, product_id, snapshot_date);


--
-- Name: inventory_daily_snapshots_default_store_id_snapshot_date_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX inventory_daily_snapshots_default_store_id_snapshot_date_idx ON public.inventory_daily_snapshots_default USING btree (store_id, snapshot_date);


--
-- Name: inventory_daily_snapshots_p202610_store_id_snapshot_date_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX inventory_daily_snapshots_p202610_store_id_snapshot_date_idx ON public.inventory_daily_snapshots_p202610 USING btree (store_id, snapshot_date);


--
-- Name: inventory_daily_snapshots_p202611_store_id_snapshot_date_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX inventory_daily_snapshots_p202611_store_id_snapshot_date_idx ON public.inventory_daily_snapshots_p202611 USING btree (store_id, snapshot_date);


--
-- Name: inventory_daily_snapshots_p202612_store_id_snapshot_date_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX inventory_daily_snapshots_p202612_store_id_snapshot_date_idx ON public.inventory_daily_snapshots_p202612 USING btree (store_id, snapshot_date);


--
-- Name: inventory_daily_snapshots_p202701_store_id_snapshot_date_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX inventory_daily_snapshots_p202701_store_id_snapshot_date_idx ON public.inventory_daily_snapshots_p202701 USING btree (store_id, snapshot_date);


--
-- Name: inventory_daily_snapshots_p20_branch_id_product_id_snapsho_idx1; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX inventory_daily_snapshots_p20_branch_id_product_id_snapsho_idx1 ON public.inventory_daily_snapshots_p202611 USING btree (branch_id, product_id, snapshot_date);


--
-- Name: inventory_daily_snapshots_p20_branch_id_product_id_snapsho_idx2; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX inventory_daily_snapshots_p20_branch_id_product_id_snapsho_idx2 ON public.inventory_daily_snapshots_p202612 USING btree (branch_id, product_id, snapshot_date);


--
-- Name: inventory_daily_snapshots_p20_branch_id_product_id_snapsho_idx3; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX inventory_daily_snapshots_p20_branch_id_product_id_snapsho_idx3 ON public.inventory_daily_snapshots_p202701 USING btree (branch_id, product_id, snapshot_date);


--
-- Name: inventory_daily_snapshots_p20_branch_id_product_id_snapshot_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX inventory_daily_snapshots_p20_branch_id_product_id_snapshot_idx ON public.inventory_daily_snapshots_p202610 USING btree (branch_id, product_id, snapshot_date);


--
-- Name: ix_adc_active; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_adc_active ON public.ad_campaigns USING btree (status, starts_on, ends_on);


--
-- Name: ix_adc_created_by; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_adc_created_by ON public.ad_campaigns USING btree (created_by);


--
-- Name: ix_adc_store; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_adc_store ON public.ad_campaigns USING btree (store_id, created_at DESC);


--
-- Name: ix_adcp_product; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_adcp_product ON public.ad_campaign_products USING btree (product_id);


--
-- Name: ix_ade_campaign_day; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_ade_campaign_day ON public.ad_events USING btree (campaign_id, day);


--
-- Name: ix_adp_campaign; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_adp_campaign ON public.ad_payments USING btree (campaign_id, created_at DESC);


--
-- Name: ix_adp_pending; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_adp_pending ON public.ad_payments USING btree (created_at) WHERE ((status)::text = 'PENDING'::text);


--
-- Name: ix_adp_requested_by; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_adp_requested_by ON public.ad_payments USING btree (requested_by_account_id);


--
-- Name: ix_bookings_account; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_bookings_account ON public.service_bookings USING btree (account_id, created_at DESC);


--
-- Name: ix_bookings_branch_day; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_bookings_branch_day ON public.service_bookings USING btree (branch_id, starts_at);


--
-- Name: ix_bookings_promotion; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_bookings_promotion ON public.service_bookings USING btree (promotion_id) WHERE (promotion_id IS NOT NULL);


--
-- Name: ix_bookings_service; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_bookings_service ON public.service_bookings USING btree (service_id);


--
-- Name: ix_bookings_store_status; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_bookings_store_status ON public.service_bookings USING btree (store_id, status, starts_at);


--
-- Name: ix_outbox_events__aggregate; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_outbox_events__aggregate ON public.outbox_events USING btree (type, aggregate_id);


--
-- Name: ix_outbox_events__pending; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_outbox_events__pending ON public.outbox_events USING btree (next_attempt_at) WHERE (status = 'PENDING'::text);


--
-- Name: ix_pq_answered_by; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_pq_answered_by ON public.product_questions USING btree (answered_by);


--
-- Name: ix_pq_person; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_pq_person ON public.product_questions USING btree (person_id, created_at DESC);


--
-- Name: ix_pq_product; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_pq_product ON public.product_questions USING btree (product_id, answered_at DESC NULLS LAST, created_at DESC) WHERE ((deleted_at IS NULL) AND (hidden_at IS NULL));


--
-- Name: ix_pq_store; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_pq_store ON public.product_questions USING btree (store_id, created_at DESC);


--
-- Name: ix_pq_store_pending; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_pq_store_pending ON public.product_questions USING btree (store_id, created_at) WHERE ((answer IS NULL) AND (deleted_at IS NULL));


--
-- Name: ix_pr_order; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_pr_order ON public.product_reviews USING btree (order_id);


--
-- Name: ix_pr_product_created; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_pr_product_created ON public.product_reviews USING btree (product_id, created_at DESC) WHERE ((deleted_at IS NULL) AND (hidden_at IS NULL));


--
-- Name: ix_pr_replied_by; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_pr_replied_by ON public.product_reviews USING btree (replied_by);


--
-- Name: ix_pr_store; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_pr_store ON public.product_reviews USING btree (store_id, created_at DESC);


--
-- Name: ix_search_clicks_created; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_search_clicks_created ON public.search_clicks USING btree (created_at);


--
-- Name: ix_search_clicks_search; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_search_clicks_search ON public.search_clicks USING btree (search_id);


--
-- Name: ix_sl_branch; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_sl_branch ON public.search_listings USING btree (branch_id);


--
-- Name: ix_sl_category; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_sl_category ON public.search_listings USING gin (category_path);


--
-- Name: ix_sl_city; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_sl_city ON public.search_listings USING btree (city_code) WHERE (city_code IS NOT NULL);


--
-- Name: ix_sl_document; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_sl_document ON public.search_listings USING gin (document);


--
-- Name: ix_sl_geo; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_sl_geo ON public.search_listings USING btree (latitude, longitude) WHERE (latitude IS NOT NULL);


--
-- Name: ix_sl_manufacturer; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_sl_manufacturer ON public.search_listings USING btree (manufacturer_id) WHERE (manufacturer_id IS NOT NULL);


--
-- Name: ix_sl_price; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_sl_price ON public.search_listings USING btree (price);


--
-- Name: ix_sl_product; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_sl_product ON public.search_listings USING btree (product_id);


--
-- Name: ix_sl_store; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_sl_store ON public.search_listings USING btree (store_id);


--
-- Name: ix_sl_trgm; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_sl_trgm ON public.search_listings USING gin (search_text extensions.gin_trgm_ops);


--
-- Name: ix_sl_vehicle_makes; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_sl_vehicle_makes ON public.search_listings USING gin (vehicle_make_ids);


--
-- Name: ix_sl_vehicle_models; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_sl_vehicle_models ON public.search_listings USING gin (vehicle_model_ids);


--
-- Name: ix_sr_replied_by; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_sr_replied_by ON public.store_reviews USING btree (replied_by);


--
-- Name: ix_srv_search_branch; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_srv_search_branch ON public.search_services USING btree (branch_id);


--
-- Name: ix_srv_search_cat_city; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_srv_search_cat_city ON public.search_services USING btree (category, city_code);


--
-- Name: ix_srv_search_document; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_srv_search_document ON public.search_services USING gin (document);


--
-- Name: ix_srv_search_geo; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_srv_search_geo ON public.search_services USING btree (latitude, longitude) WHERE (latitude IS NOT NULL);


--
-- Name: ix_srv_search_service; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_srv_search_service ON public.search_services USING btree (service_id);


--
-- Name: ix_srv_search_store; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_srv_search_store ON public.search_services USING btree (store_id);


--
-- Name: ix_srv_search_trgm; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_srv_search_trgm ON public.search_services USING gin (search_text extensions.gin_trgm_ops);


--
-- Name: ix_ss_trgm; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_ss_trgm ON public.search_suggestions USING gin (term extensions.gin_trgm_ops);


--
-- Name: ix_store_service_branches_branch; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_store_service_branches_branch ON public.store_service_branches USING btree (branch_id);


--
-- Name: ix_store_services_category; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_store_services_category ON public.store_services USING btree (category) WHERE active;


--
-- Name: ix_store_services_store; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_store_services_store ON public.store_services USING btree (store_id) WHERE active;


--
-- Name: ix_sve_branch; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_sve_branch ON public.store_visibility_events USING btree (branch_id) WHERE (branch_id IS NOT NULL);


--
-- Name: ix_sve_product; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_sve_product ON public.store_visibility_events USING btree (product_id) WHERE (product_id IS NOT NULL);


--
-- Name: ix_sve_service; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_sve_service ON public.store_visibility_events USING btree (service_id) WHERE (service_id IS NOT NULL);


--
-- Name: ix_sve_store_branch_day; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_sve_store_branch_day ON public.store_visibility_events USING btree (store_id, branch_id, day) WHERE (branch_id IS NOT NULL);


--
-- Name: ix_sve_store_day; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_sve_store_day ON public.store_visibility_events USING btree (store_id, day);


--
-- Name: ix_sve_store_product_day; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_sve_store_product_day ON public.store_visibility_events USING btree (store_id, product_id, day) WHERE (product_id IS NOT NULL);


--
-- Name: uq_account_deletion_requests__pending; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX uq_account_deletion_requests__pending ON public.account_deletion_requests USING btree (account_id) WHERE ((status)::text = 'PENDING'::text);


--
-- Name: uq_account_identities__provider_subject; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX uq_account_identities__provider_subject ON public.account_identities USING btree (provider, subject) WHERE (deleted_at IS NULL);


--
-- Name: uq_account_sessions_refresh_token_hash; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX uq_account_sessions_refresh_token_hash ON public.account_sessions USING btree (refresh_token_hash);


--
-- Name: uq_accounts__email_lower; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX uq_accounts__email_lower ON public.accounts USING btree (lower((email)::text));


--
-- Name: uq_ade_dedupe; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX uq_ade_dedupe ON public.ad_events USING btree (day, campaign_id, product_id, placement, kind, visitor_hash, order_id) NULLS NOT DISTINCT;


--
-- Name: uq_adp_pending_campaign; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX uq_adp_pending_campaign ON public.ad_payments USING btree (campaign_id) WHERE ((status)::text = 'PENDING'::text);


--
-- Name: uq_analytics_model_runs_active; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX uq_analytics_model_runs_active ON public.analytics_model_runs USING btree (model, COALESCE(scope_store_id, '00000000-0000-0000-0000-000000000000'::uuid)) WHERE active;


--
-- Name: uq_branches__store_name_lower; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX uq_branches__store_name_lower ON public.branches USING btree (store_id, lower((name)::text)) WHERE (deleted_at IS NULL);


--
-- Name: uq_cart_items__cart_inventory_active; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX uq_cart_items__cart_inventory_active ON public.cart_items USING btree (cart_id, inventory_id) WHERE (removed_at IS NULL);


--
-- Name: uq_carts__active_person; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX uq_carts__active_person ON public.carts USING btree (person_id) WHERE (((status)::text = 'ACTIVE'::text) AND (person_id IS NOT NULL));


--
-- Name: uq_categories__code_lower; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX uq_categories__code_lower ON public.categories USING btree (lower((code)::text));


--
-- Name: uq_collaborators__person_store_active; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX uq_collaborators__person_store_active ON public.collaborators USING btree (person_id, collab_store_id) WHERE (deleted_at IS NULL);


--
-- Name: uq_customer_vehicles__person_vin; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX uq_customer_vehicles__person_vin ON public.customer_vehicles USING btree (person_id, vin) WHERE ((vin IS NOT NULL) AND (deleted_at IS NULL));


--
-- Name: uq_customer_vehicles__primary; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX uq_customer_vehicles__primary ON public.customer_vehicles USING btree (person_id) WHERE (is_primary AND (deleted_at IS NULL));


--
-- Name: uq_geo_municipalities__department_capital; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX uq_geo_municipalities__department_capital ON public.geo_municipalities USING btree (department_code) WHERE is_department_capital;


--
-- Name: uq_inventory_movements__idempotency_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX uq_inventory_movements__idempotency_key ON public.inventory_movements USING btree (idempotency_key) WHERE (idempotency_key IS NOT NULL);


--
-- Name: uq_inventory_price_history__open; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX uq_inventory_price_history__open ON public.inventory_price_history USING btree (inventory_id) WHERE (valid_to IS NULL);


--
-- Name: uq_inventory_reorder_policies__current; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX uq_inventory_reorder_policies__current ON public.inventory_reorder_policies USING btree (inventory_id) WHERE (valid_to IS NULL);


--
-- Name: uq_manufacturers__name_lower; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX uq_manufacturers__name_lower ON public.manufacturers USING btree (lower((name)::text));


--
-- Name: uq_manufacturers__name_normalized; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX uq_manufacturers__name_normalized ON public.manufacturers USING btree (public.immutable_unaccent(lower((name)::text))) WHERE (deleted_at IS NULL);


--
-- Name: uq_order_invoices__sale_active; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX uq_order_invoices__sale_active ON public.order_invoices USING btree (sale_id) WHERE (deleted_at IS NULL);


--
-- Name: uq_payment_events__payment_provider_event; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX uq_payment_events__payment_provider_event ON public.payment_events USING btree (payment_id, provider_event_id) WHERE (provider_event_id IS NOT NULL);


--
-- Name: uq_payment_provider_events__provider_checksum; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX uq_payment_provider_events__provider_checksum ON public.payment_provider_events USING btree (provider, checksum) WHERE (checksum IS NOT NULL);


--
-- Name: uq_payments__idempotency_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX uq_payments__idempotency_key ON public.payments USING btree (idempotency_key) WHERE (idempotency_key IS NOT NULL);


--
-- Name: uq_payments__provider_transaction; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX uq_payments__provider_transaction ON public.payments USING btree (provider, provider_transaction_id) WHERE (provider_transaction_id IS NOT NULL);


--
-- Name: uq_person_addresses_default; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX uq_person_addresses_default ON public.person_addresses USING btree (person_id) WHERE ((is_default = true) AND (deleted_at IS NULL));


--
-- Name: uq_platform_roles__code_active; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX uq_platform_roles__code_active ON public.platform_roles USING btree (code) WHERE (deleted_at IS NULL);


--
-- Name: uq_pr_person_product; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX uq_pr_person_product ON public.product_reviews USING btree (person_id, product_id) WHERE (deleted_at IS NULL);


--
-- Name: uq_product_associations_pair; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX uq_product_associations_pair ON public.product_associations USING btree (COALESCE(store_id, '00000000-0000-0000-0000-000000000000'::uuid), antecedent_product_id, consequent_product_id);


--
-- Name: uq_product_images_single_main; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX uq_product_images_single_main ON public.product_images USING btree (product_id) WHERE ((is_main = true) AND (deleted_at IS NULL));


--
-- Name: uq_product_vehicle_rules__rule; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX uq_product_vehicle_rules__rule ON public.product_vehicle_rules USING btree (product_id, make_id, COALESCE(model_id, '00000000-0000-0000-0000-000000000000'::uuid), COALESCE(version_id, '00000000-0000-0000-0000-000000000000'::uuid)) WHERE (deleted_at IS NULL);


--
-- Name: uq_purchase_receipt_items__movement; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX uq_purchase_receipt_items__movement ON public.purchase_receipt_items USING btree (inventory_movement_id) WHERE (inventory_movement_id IS NOT NULL);


--
-- Name: uq_receipts__payment; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX uq_receipts__payment ON public.receipts USING btree (payment_id);


--
-- Name: uq_roles__store_code_active; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX uq_roles__store_code_active ON public.roles USING btree (store_id, code) WHERE (deleted_at IS NULL);


--
-- Name: uq_seller_collaborator_invitation_pending_email; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX uq_seller_collaborator_invitation_pending_email ON public.seller_collaborator_invitations USING btree (store_id, lower((email)::text)) WHERE ((accepted_at IS NULL) AND (revoked_at IS NULL) AND (deleted_at IS NULL));


--
-- Name: uq_seller_plans__code_upper; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX uq_seller_plans__code_upper ON public.seller_plans USING btree (upper((code)::text));


--
-- Name: uq_seller_plans_single_recommended; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX uq_seller_plans_single_recommended ON public.seller_plans USING btree (recommended) WHERE ((recommended = true) AND (deleted_at IS NULL));


--
-- Name: uq_shipments__carrier_tracking; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX uq_shipments__carrier_tracking ON public.shipments USING btree (carrier, tracking_number);


--
-- Name: uq_stock_transfers__store_idempotency_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX uq_stock_transfers__store_idempotency_key ON public.stock_transfers USING btree (store_id, idempotency_key) WHERE (idempotency_key IS NOT NULL);


--
-- Name: uq_store__business_email_lower; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX uq_store__business_email_lower ON public.store USING btree (lower((business_email)::text));


--
-- Name: uq_store__business_name_lower; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX uq_store__business_name_lower ON public.store USING btree (lower((business_name)::text));


--
-- Name: uq_suppliers__store_nit; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX uq_suppliers__store_nit ON public.suppliers USING btree (store_id, nit) WHERE ((nit IS NOT NULL) AND (deleted_at IS NULL));


--
-- Name: uq_sve_visitor_event; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX uq_sve_visitor_event ON public.store_visibility_events USING btree (day, store_id, product_id, branch_id, service_id, kind, visitor_hash) NULLS NOT DISTINCT;


--
-- Name: idx_events__name_occurred; Type: INDEX; Schema: tracking; Owner: -
--

CREATE INDEX idx_events__name_occurred ON ONLY tracking.events USING btree (event_name, occurred_at);


--
-- Name: events_default_event_name_occurred_at_idx; Type: INDEX; Schema: tracking; Owner: -
--

CREATE INDEX events_default_event_name_occurred_at_idx ON tracking.events_default USING btree (event_name, occurred_at);


--
-- Name: events_p202610_event_name_occurred_at_idx; Type: INDEX; Schema: tracking; Owner: -
--

CREATE INDEX events_p202610_event_name_occurred_at_idx ON tracking.events_p202610 USING btree (event_name, occurred_at);


--
-- Name: events_p202611_event_name_occurred_at_idx; Type: INDEX; Schema: tracking; Owner: -
--

CREATE INDEX events_p202611_event_name_occurred_at_idx ON tracking.events_p202611 USING btree (event_name, occurred_at);


--
-- Name: events_p202612_event_name_occurred_at_idx; Type: INDEX; Schema: tracking; Owner: -
--

CREATE INDEX events_p202612_event_name_occurred_at_idx ON tracking.events_p202612 USING btree (event_name, occurred_at);


--
-- Name: events_p202701_event_name_occurred_at_idx; Type: INDEX; Schema: tracking; Owner: -
--

CREATE INDEX events_p202701_event_name_occurred_at_idx ON tracking.events_p202701 USING btree (event_name, occurred_at);


--
-- Name: idx_identity_links__last_linked; Type: INDEX; Schema: tracking; Owner: -
--

CREATE INDEX idx_identity_links__last_linked ON tracking.identity_links USING btree (last_linked_at);


--
-- Name: idx_identity_links__subject_key; Type: INDEX; Schema: tracking; Owner: -
--

CREATE INDEX idx_identity_links__subject_key ON tracking.identity_links USING btree (subject_key);


--
-- Name: idx_product_events__product_type; Type: INDEX; Schema: tracking; Owner: -
--

CREATE INDEX idx_product_events__product_type ON ONLY tracking.product_events USING btree (product_id, event_type, occurred_at);


--
-- Name: idx_product_events__session; Type: INDEX; Schema: tracking; Owner: -
--

CREATE INDEX idx_product_events__session ON ONLY tracking.product_events USING btree (session_id);


--
-- Name: idx_search_events__session; Type: INDEX; Schema: tracking; Owner: -
--

CREATE INDEX idx_search_events__session ON ONLY tracking.search_events USING btree (session_id);


--
-- Name: idx_search_events__vehicle; Type: INDEX; Schema: tracking; Owner: -
--

CREATE INDEX idx_search_events__vehicle ON ONLY tracking.search_events USING btree (model_id, version_id, vehicle_year) WHERE (model_id IS NOT NULL);


--
-- Name: idx_search_events__zero_results; Type: INDEX; Schema: tracking; Owner: -
--

CREATE INDEX idx_search_events__zero_results ON ONLY tracking.search_events USING btree (occurred_at, query_hash) WHERE (results_count = 0);


--
-- Name: idx_sessions__session_id; Type: INDEX; Schema: tracking; Owner: -
--

CREATE INDEX idx_sessions__session_id ON ONLY tracking.sessions USING btree (session_id);


--
-- Name: product_events_default_product_id_event_type_occurred_at_idx; Type: INDEX; Schema: tracking; Owner: -
--

CREATE INDEX product_events_default_product_id_event_type_occurred_at_idx ON tracking.product_events_default USING btree (product_id, event_type, occurred_at);


--
-- Name: product_events_default_session_id_idx; Type: INDEX; Schema: tracking; Owner: -
--

CREATE INDEX product_events_default_session_id_idx ON tracking.product_events_default USING btree (session_id);


--
-- Name: product_events_p202610_product_id_event_type_occurred_at_idx; Type: INDEX; Schema: tracking; Owner: -
--

CREATE INDEX product_events_p202610_product_id_event_type_occurred_at_idx ON tracking.product_events_p202610 USING btree (product_id, event_type, occurred_at);


--
-- Name: product_events_p202610_session_id_idx; Type: INDEX; Schema: tracking; Owner: -
--

CREATE INDEX product_events_p202610_session_id_idx ON tracking.product_events_p202610 USING btree (session_id);


--
-- Name: product_events_p202611_product_id_event_type_occurred_at_idx; Type: INDEX; Schema: tracking; Owner: -
--

CREATE INDEX product_events_p202611_product_id_event_type_occurred_at_idx ON tracking.product_events_p202611 USING btree (product_id, event_type, occurred_at);


--
-- Name: product_events_p202611_session_id_idx; Type: INDEX; Schema: tracking; Owner: -
--

CREATE INDEX product_events_p202611_session_id_idx ON tracking.product_events_p202611 USING btree (session_id);


--
-- Name: product_events_p202612_product_id_event_type_occurred_at_idx; Type: INDEX; Schema: tracking; Owner: -
--

CREATE INDEX product_events_p202612_product_id_event_type_occurred_at_idx ON tracking.product_events_p202612 USING btree (product_id, event_type, occurred_at);


--
-- Name: product_events_p202612_session_id_idx; Type: INDEX; Schema: tracking; Owner: -
--

CREATE INDEX product_events_p202612_session_id_idx ON tracking.product_events_p202612 USING btree (session_id);


--
-- Name: product_events_p202701_product_id_event_type_occurred_at_idx; Type: INDEX; Schema: tracking; Owner: -
--

CREATE INDEX product_events_p202701_product_id_event_type_occurred_at_idx ON tracking.product_events_p202701 USING btree (product_id, event_type, occurred_at);


--
-- Name: product_events_p202701_session_id_idx; Type: INDEX; Schema: tracking; Owner: -
--

CREATE INDEX product_events_p202701_session_id_idx ON tracking.product_events_p202701 USING btree (session_id);


--
-- Name: search_events_default_model_id_version_id_vehicle_year_idx; Type: INDEX; Schema: tracking; Owner: -
--

CREATE INDEX search_events_default_model_id_version_id_vehicle_year_idx ON tracking.search_events_default USING btree (model_id, version_id, vehicle_year) WHERE (model_id IS NOT NULL);


--
-- Name: search_events_default_occurred_at_query_hash_idx; Type: INDEX; Schema: tracking; Owner: -
--

CREATE INDEX search_events_default_occurred_at_query_hash_idx ON tracking.search_events_default USING btree (occurred_at, query_hash) WHERE (results_count = 0);


--
-- Name: search_events_default_session_id_idx; Type: INDEX; Schema: tracking; Owner: -
--

CREATE INDEX search_events_default_session_id_idx ON tracking.search_events_default USING btree (session_id);


--
-- Name: search_events_p202610_model_id_version_id_vehicle_year_idx; Type: INDEX; Schema: tracking; Owner: -
--

CREATE INDEX search_events_p202610_model_id_version_id_vehicle_year_idx ON tracking.search_events_p202610 USING btree (model_id, version_id, vehicle_year) WHERE (model_id IS NOT NULL);


--
-- Name: search_events_p202610_occurred_at_query_hash_idx; Type: INDEX; Schema: tracking; Owner: -
--

CREATE INDEX search_events_p202610_occurred_at_query_hash_idx ON tracking.search_events_p202610 USING btree (occurred_at, query_hash) WHERE (results_count = 0);


--
-- Name: search_events_p202610_session_id_idx; Type: INDEX; Schema: tracking; Owner: -
--

CREATE INDEX search_events_p202610_session_id_idx ON tracking.search_events_p202610 USING btree (session_id);


--
-- Name: search_events_p202611_model_id_version_id_vehicle_year_idx; Type: INDEX; Schema: tracking; Owner: -
--

CREATE INDEX search_events_p202611_model_id_version_id_vehicle_year_idx ON tracking.search_events_p202611 USING btree (model_id, version_id, vehicle_year) WHERE (model_id IS NOT NULL);


--
-- Name: search_events_p202611_occurred_at_query_hash_idx; Type: INDEX; Schema: tracking; Owner: -
--

CREATE INDEX search_events_p202611_occurred_at_query_hash_idx ON tracking.search_events_p202611 USING btree (occurred_at, query_hash) WHERE (results_count = 0);


--
-- Name: search_events_p202611_session_id_idx; Type: INDEX; Schema: tracking; Owner: -
--

CREATE INDEX search_events_p202611_session_id_idx ON tracking.search_events_p202611 USING btree (session_id);


--
-- Name: search_events_p202612_model_id_version_id_vehicle_year_idx; Type: INDEX; Schema: tracking; Owner: -
--

CREATE INDEX search_events_p202612_model_id_version_id_vehicle_year_idx ON tracking.search_events_p202612 USING btree (model_id, version_id, vehicle_year) WHERE (model_id IS NOT NULL);


--
-- Name: search_events_p202612_occurred_at_query_hash_idx; Type: INDEX; Schema: tracking; Owner: -
--

CREATE INDEX search_events_p202612_occurred_at_query_hash_idx ON tracking.search_events_p202612 USING btree (occurred_at, query_hash) WHERE (results_count = 0);


--
-- Name: search_events_p202612_session_id_idx; Type: INDEX; Schema: tracking; Owner: -
--

CREATE INDEX search_events_p202612_session_id_idx ON tracking.search_events_p202612 USING btree (session_id);


--
-- Name: search_events_p202701_model_id_version_id_vehicle_year_idx; Type: INDEX; Schema: tracking; Owner: -
--

CREATE INDEX search_events_p202701_model_id_version_id_vehicle_year_idx ON tracking.search_events_p202701 USING btree (model_id, version_id, vehicle_year) WHERE (model_id IS NOT NULL);


--
-- Name: search_events_p202701_occurred_at_query_hash_idx; Type: INDEX; Schema: tracking; Owner: -
--

CREATE INDEX search_events_p202701_occurred_at_query_hash_idx ON tracking.search_events_p202701 USING btree (occurred_at, query_hash) WHERE (results_count = 0);


--
-- Name: search_events_p202701_session_id_idx; Type: INDEX; Schema: tracking; Owner: -
--

CREATE INDEX search_events_p202701_session_id_idx ON tracking.search_events_p202701 USING btree (session_id);


--
-- Name: sessions_default_session_id_idx; Type: INDEX; Schema: tracking; Owner: -
--

CREATE INDEX sessions_default_session_id_idx ON tracking.sessions_default USING btree (session_id);


--
-- Name: sessions_p202610_session_id_idx; Type: INDEX; Schema: tracking; Owner: -
--

CREATE INDEX sessions_p202610_session_id_idx ON tracking.sessions_p202610 USING btree (session_id);


--
-- Name: sessions_p202611_session_id_idx; Type: INDEX; Schema: tracking; Owner: -
--

CREATE INDEX sessions_p202611_session_id_idx ON tracking.sessions_p202611 USING btree (session_id);


--
-- Name: sessions_p202612_session_id_idx; Type: INDEX; Schema: tracking; Owner: -
--

CREATE INDEX sessions_p202612_session_id_idx ON tracking.sessions_p202612 USING btree (session_id);


--
-- Name: sessions_p202701_session_id_idx; Type: INDEX; Schema: tracking; Owner: -
--

CREATE INDEX sessions_p202701_session_id_idx ON tracking.sessions_p202701 USING btree (session_id);


--
-- Name: customer_features_default_pkey; Type: INDEX ATTACH; Schema: ml; Owner: -
--

ALTER INDEX ml.pk_customer_features ATTACH PARTITION ml.customer_features_default_pkey;


--
-- Name: customer_features_default_subject_key_as_of_date_idx; Type: INDEX ATTACH; Schema: ml; Owner: -
--

ALTER INDEX ml.idx_customer_features__subject ATTACH PARTITION ml.customer_features_default_subject_key_as_of_date_idx;


--
-- Name: customer_features_p202610_pkey; Type: INDEX ATTACH; Schema: ml; Owner: -
--

ALTER INDEX ml.pk_customer_features ATTACH PARTITION ml.customer_features_p202610_pkey;


--
-- Name: customer_features_p202610_subject_key_as_of_date_idx; Type: INDEX ATTACH; Schema: ml; Owner: -
--

ALTER INDEX ml.idx_customer_features__subject ATTACH PARTITION ml.customer_features_p202610_subject_key_as_of_date_idx;


--
-- Name: customer_features_p202611_pkey; Type: INDEX ATTACH; Schema: ml; Owner: -
--

ALTER INDEX ml.pk_customer_features ATTACH PARTITION ml.customer_features_p202611_pkey;


--
-- Name: customer_features_p202611_subject_key_as_of_date_idx; Type: INDEX ATTACH; Schema: ml; Owner: -
--

ALTER INDEX ml.idx_customer_features__subject ATTACH PARTITION ml.customer_features_p202611_subject_key_as_of_date_idx;


--
-- Name: customer_features_p202612_pkey; Type: INDEX ATTACH; Schema: ml; Owner: -
--

ALTER INDEX ml.pk_customer_features ATTACH PARTITION ml.customer_features_p202612_pkey;


--
-- Name: customer_features_p202612_subject_key_as_of_date_idx; Type: INDEX ATTACH; Schema: ml; Owner: -
--

ALTER INDEX ml.idx_customer_features__subject ATTACH PARTITION ml.customer_features_p202612_subject_key_as_of_date_idx;


--
-- Name: customer_features_p202701_pkey; Type: INDEX ATTACH; Schema: ml; Owner: -
--

ALTER INDEX ml.pk_customer_features ATTACH PARTITION ml.customer_features_p202701_pkey;


--
-- Name: customer_features_p202701_subject_key_as_of_date_idx; Type: INDEX ATTACH; Schema: ml; Owner: -
--

ALTER INDEX ml.idx_customer_features__subject ATTACH PARTITION ml.customer_features_p202701_subject_key_as_of_date_idx;


--
-- Name: predictions_default_batch_run_id_idx; Type: INDEX ATTACH; Schema: ml; Owner: -
--

ALTER INDEX ml.idx_predictions__batch_run ATTACH PARTITION ml.predictions_default_batch_run_id_idx;


--
-- Name: predictions_default_model_version_id_target_date_idx; Type: INDEX ATTACH; Schema: ml; Owner: -
--

ALTER INDEX ml.idx_predictions__model_target ATTACH PARTITION ml.predictions_default_model_version_id_target_date_idx;


--
-- Name: predictions_default_pkey; Type: INDEX ATTACH; Schema: ml; Owner: -
--

ALTER INDEX ml.pk_predictions ATTACH PARTITION ml.predictions_default_pkey;


--
-- Name: predictions_p202610_batch_run_id_idx; Type: INDEX ATTACH; Schema: ml; Owner: -
--

ALTER INDEX ml.idx_predictions__batch_run ATTACH PARTITION ml.predictions_p202610_batch_run_id_idx;


--
-- Name: predictions_p202610_model_version_id_target_date_idx; Type: INDEX ATTACH; Schema: ml; Owner: -
--

ALTER INDEX ml.idx_predictions__model_target ATTACH PARTITION ml.predictions_p202610_model_version_id_target_date_idx;


--
-- Name: predictions_p202610_pkey; Type: INDEX ATTACH; Schema: ml; Owner: -
--

ALTER INDEX ml.pk_predictions ATTACH PARTITION ml.predictions_p202610_pkey;


--
-- Name: predictions_p202611_batch_run_id_idx; Type: INDEX ATTACH; Schema: ml; Owner: -
--

ALTER INDEX ml.idx_predictions__batch_run ATTACH PARTITION ml.predictions_p202611_batch_run_id_idx;


--
-- Name: predictions_p202611_model_version_id_target_date_idx; Type: INDEX ATTACH; Schema: ml; Owner: -
--

ALTER INDEX ml.idx_predictions__model_target ATTACH PARTITION ml.predictions_p202611_model_version_id_target_date_idx;


--
-- Name: predictions_p202611_pkey; Type: INDEX ATTACH; Schema: ml; Owner: -
--

ALTER INDEX ml.pk_predictions ATTACH PARTITION ml.predictions_p202611_pkey;


--
-- Name: predictions_p202612_batch_run_id_idx; Type: INDEX ATTACH; Schema: ml; Owner: -
--

ALTER INDEX ml.idx_predictions__batch_run ATTACH PARTITION ml.predictions_p202612_batch_run_id_idx;


--
-- Name: predictions_p202612_model_version_id_target_date_idx; Type: INDEX ATTACH; Schema: ml; Owner: -
--

ALTER INDEX ml.idx_predictions__model_target ATTACH PARTITION ml.predictions_p202612_model_version_id_target_date_idx;


--
-- Name: predictions_p202612_pkey; Type: INDEX ATTACH; Schema: ml; Owner: -
--

ALTER INDEX ml.pk_predictions ATTACH PARTITION ml.predictions_p202612_pkey;


--
-- Name: predictions_p202701_batch_run_id_idx; Type: INDEX ATTACH; Schema: ml; Owner: -
--

ALTER INDEX ml.idx_predictions__batch_run ATTACH PARTITION ml.predictions_p202701_batch_run_id_idx;


--
-- Name: predictions_p202701_model_version_id_target_date_idx; Type: INDEX ATTACH; Schema: ml; Owner: -
--

ALTER INDEX ml.idx_predictions__model_target ATTACH PARTITION ml.predictions_p202701_model_version_id_target_date_idx;


--
-- Name: predictions_p202701_pkey; Type: INDEX ATTACH; Schema: ml; Owner: -
--

ALTER INDEX ml.pk_predictions ATTACH PARTITION ml.predictions_p202701_pkey;


--
-- Name: product_branch_features_default_pkey; Type: INDEX ATTACH; Schema: ml; Owner: -
--

ALTER INDEX ml.pk_product_branch_features ATTACH PARTITION ml.product_branch_features_default_pkey;


--
-- Name: product_branch_features_default_store_id_as_of_date_idx; Type: INDEX ATTACH; Schema: ml; Owner: -
--

ALTER INDEX ml.idx_product_branch_features__store_date ATTACH PARTITION ml.product_branch_features_default_store_id_as_of_date_idx;


--
-- Name: product_branch_features_p202610_pkey; Type: INDEX ATTACH; Schema: ml; Owner: -
--

ALTER INDEX ml.pk_product_branch_features ATTACH PARTITION ml.product_branch_features_p202610_pkey;


--
-- Name: product_branch_features_p202610_store_id_as_of_date_idx; Type: INDEX ATTACH; Schema: ml; Owner: -
--

ALTER INDEX ml.idx_product_branch_features__store_date ATTACH PARTITION ml.product_branch_features_p202610_store_id_as_of_date_idx;


--
-- Name: product_branch_features_p202611_pkey; Type: INDEX ATTACH; Schema: ml; Owner: -
--

ALTER INDEX ml.pk_product_branch_features ATTACH PARTITION ml.product_branch_features_p202611_pkey;


--
-- Name: product_branch_features_p202611_store_id_as_of_date_idx; Type: INDEX ATTACH; Schema: ml; Owner: -
--

ALTER INDEX ml.idx_product_branch_features__store_date ATTACH PARTITION ml.product_branch_features_p202611_store_id_as_of_date_idx;


--
-- Name: product_branch_features_p202612_pkey; Type: INDEX ATTACH; Schema: ml; Owner: -
--

ALTER INDEX ml.pk_product_branch_features ATTACH PARTITION ml.product_branch_features_p202612_pkey;


--
-- Name: product_branch_features_p202612_store_id_as_of_date_idx; Type: INDEX ATTACH; Schema: ml; Owner: -
--

ALTER INDEX ml.idx_product_branch_features__store_date ATTACH PARTITION ml.product_branch_features_p202612_store_id_as_of_date_idx;


--
-- Name: product_branch_features_p202701_pkey; Type: INDEX ATTACH; Schema: ml; Owner: -
--

ALTER INDEX ml.pk_product_branch_features ATTACH PARTITION ml.product_branch_features_p202701_pkey;


--
-- Name: product_branch_features_p202701_store_id_as_of_date_idx; Type: INDEX ATTACH; Schema: ml; Owner: -
--

ALTER INDEX ml.idx_product_branch_features__store_date ATTACH PARTITION ml.product_branch_features_p202701_store_id_as_of_date_idx;


--
-- Name: inventory_daily_snapshots_def_branch_id_product_id_snapshot_idx; Type: INDEX ATTACH; Schema: public; Owner: -
--

ALTER INDEX public.idx_inventory_daily_snapshots__branch_product ATTACH PARTITION public.inventory_daily_snapshots_def_branch_id_product_id_snapshot_idx;


--
-- Name: inventory_daily_snapshots_default_pkey; Type: INDEX ATTACH; Schema: public; Owner: -
--

ALTER INDEX public.pk_inventory_daily_snapshots ATTACH PARTITION public.inventory_daily_snapshots_default_pkey;


--
-- Name: inventory_daily_snapshots_default_store_id_snapshot_date_idx; Type: INDEX ATTACH; Schema: public; Owner: -
--

ALTER INDEX public.idx_inventory_daily_snapshots__store_date ATTACH PARTITION public.inventory_daily_snapshots_default_store_id_snapshot_date_idx;


--
-- Name: inventory_daily_snapshots_p202610_pkey; Type: INDEX ATTACH; Schema: public; Owner: -
--

ALTER INDEX public.pk_inventory_daily_snapshots ATTACH PARTITION public.inventory_daily_snapshots_p202610_pkey;


--
-- Name: inventory_daily_snapshots_p202610_store_id_snapshot_date_idx; Type: INDEX ATTACH; Schema: public; Owner: -
--

ALTER INDEX public.idx_inventory_daily_snapshots__store_date ATTACH PARTITION public.inventory_daily_snapshots_p202610_store_id_snapshot_date_idx;


--
-- Name: inventory_daily_snapshots_p202611_pkey; Type: INDEX ATTACH; Schema: public; Owner: -
--

ALTER INDEX public.pk_inventory_daily_snapshots ATTACH PARTITION public.inventory_daily_snapshots_p202611_pkey;


--
-- Name: inventory_daily_snapshots_p202611_store_id_snapshot_date_idx; Type: INDEX ATTACH; Schema: public; Owner: -
--

ALTER INDEX public.idx_inventory_daily_snapshots__store_date ATTACH PARTITION public.inventory_daily_snapshots_p202611_store_id_snapshot_date_idx;


--
-- Name: inventory_daily_snapshots_p202612_pkey; Type: INDEX ATTACH; Schema: public; Owner: -
--

ALTER INDEX public.pk_inventory_daily_snapshots ATTACH PARTITION public.inventory_daily_snapshots_p202612_pkey;


--
-- Name: inventory_daily_snapshots_p202612_store_id_snapshot_date_idx; Type: INDEX ATTACH; Schema: public; Owner: -
--

ALTER INDEX public.idx_inventory_daily_snapshots__store_date ATTACH PARTITION public.inventory_daily_snapshots_p202612_store_id_snapshot_date_idx;


--
-- Name: inventory_daily_snapshots_p202701_pkey; Type: INDEX ATTACH; Schema: public; Owner: -
--

ALTER INDEX public.pk_inventory_daily_snapshots ATTACH PARTITION public.inventory_daily_snapshots_p202701_pkey;


--
-- Name: inventory_daily_snapshots_p202701_store_id_snapshot_date_idx; Type: INDEX ATTACH; Schema: public; Owner: -
--

ALTER INDEX public.idx_inventory_daily_snapshots__store_date ATTACH PARTITION public.inventory_daily_snapshots_p202701_store_id_snapshot_date_idx;


--
-- Name: inventory_daily_snapshots_p20_branch_id_product_id_snapsho_idx1; Type: INDEX ATTACH; Schema: public; Owner: -
--

ALTER INDEX public.idx_inventory_daily_snapshots__branch_product ATTACH PARTITION public.inventory_daily_snapshots_p20_branch_id_product_id_snapsho_idx1;


--
-- Name: inventory_daily_snapshots_p20_branch_id_product_id_snapsho_idx2; Type: INDEX ATTACH; Schema: public; Owner: -
--

ALTER INDEX public.idx_inventory_daily_snapshots__branch_product ATTACH PARTITION public.inventory_daily_snapshots_p20_branch_id_product_id_snapsho_idx2;


--
-- Name: inventory_daily_snapshots_p20_branch_id_product_id_snapsho_idx3; Type: INDEX ATTACH; Schema: public; Owner: -
--

ALTER INDEX public.idx_inventory_daily_snapshots__branch_product ATTACH PARTITION public.inventory_daily_snapshots_p20_branch_id_product_id_snapsho_idx3;


--
-- Name: inventory_daily_snapshots_p20_branch_id_product_id_snapshot_idx; Type: INDEX ATTACH; Schema: public; Owner: -
--

ALTER INDEX public.idx_inventory_daily_snapshots__branch_product ATTACH PARTITION public.inventory_daily_snapshots_p20_branch_id_product_id_snapshot_idx;


--
-- Name: events_default_event_id_occurred_at_key; Type: INDEX ATTACH; Schema: tracking; Owner: -
--

ALTER INDEX tracking.uq_events__event ATTACH PARTITION tracking.events_default_event_id_occurred_at_key;


--
-- Name: events_default_event_name_occurred_at_idx; Type: INDEX ATTACH; Schema: tracking; Owner: -
--

ALTER INDEX tracking.idx_events__name_occurred ATTACH PARTITION tracking.events_default_event_name_occurred_at_idx;


--
-- Name: events_default_pkey; Type: INDEX ATTACH; Schema: tracking; Owner: -
--

ALTER INDEX tracking.pk_events ATTACH PARTITION tracking.events_default_pkey;


--
-- Name: events_p202610_event_id_occurred_at_key; Type: INDEX ATTACH; Schema: tracking; Owner: -
--

ALTER INDEX tracking.uq_events__event ATTACH PARTITION tracking.events_p202610_event_id_occurred_at_key;


--
-- Name: events_p202610_event_name_occurred_at_idx; Type: INDEX ATTACH; Schema: tracking; Owner: -
--

ALTER INDEX tracking.idx_events__name_occurred ATTACH PARTITION tracking.events_p202610_event_name_occurred_at_idx;


--
-- Name: events_p202610_pkey; Type: INDEX ATTACH; Schema: tracking; Owner: -
--

ALTER INDEX tracking.pk_events ATTACH PARTITION tracking.events_p202610_pkey;


--
-- Name: events_p202611_event_id_occurred_at_key; Type: INDEX ATTACH; Schema: tracking; Owner: -
--

ALTER INDEX tracking.uq_events__event ATTACH PARTITION tracking.events_p202611_event_id_occurred_at_key;


--
-- Name: events_p202611_event_name_occurred_at_idx; Type: INDEX ATTACH; Schema: tracking; Owner: -
--

ALTER INDEX tracking.idx_events__name_occurred ATTACH PARTITION tracking.events_p202611_event_name_occurred_at_idx;


--
-- Name: events_p202611_pkey; Type: INDEX ATTACH; Schema: tracking; Owner: -
--

ALTER INDEX tracking.pk_events ATTACH PARTITION tracking.events_p202611_pkey;


--
-- Name: events_p202612_event_id_occurred_at_key; Type: INDEX ATTACH; Schema: tracking; Owner: -
--

ALTER INDEX tracking.uq_events__event ATTACH PARTITION tracking.events_p202612_event_id_occurred_at_key;


--
-- Name: events_p202612_event_name_occurred_at_idx; Type: INDEX ATTACH; Schema: tracking; Owner: -
--

ALTER INDEX tracking.idx_events__name_occurred ATTACH PARTITION tracking.events_p202612_event_name_occurred_at_idx;


--
-- Name: events_p202612_pkey; Type: INDEX ATTACH; Schema: tracking; Owner: -
--

ALTER INDEX tracking.pk_events ATTACH PARTITION tracking.events_p202612_pkey;


--
-- Name: events_p202701_event_id_occurred_at_key; Type: INDEX ATTACH; Schema: tracking; Owner: -
--

ALTER INDEX tracking.uq_events__event ATTACH PARTITION tracking.events_p202701_event_id_occurred_at_key;


--
-- Name: events_p202701_event_name_occurred_at_idx; Type: INDEX ATTACH; Schema: tracking; Owner: -
--

ALTER INDEX tracking.idx_events__name_occurred ATTACH PARTITION tracking.events_p202701_event_name_occurred_at_idx;


--
-- Name: events_p202701_pkey; Type: INDEX ATTACH; Schema: tracking; Owner: -
--

ALTER INDEX tracking.pk_events ATTACH PARTITION tracking.events_p202701_pkey;


--
-- Name: product_events_default_event_id_occurred_at_key; Type: INDEX ATTACH; Schema: tracking; Owner: -
--

ALTER INDEX tracking.uq_product_events__event ATTACH PARTITION tracking.product_events_default_event_id_occurred_at_key;


--
-- Name: product_events_default_pkey; Type: INDEX ATTACH; Schema: tracking; Owner: -
--

ALTER INDEX tracking.pk_product_events ATTACH PARTITION tracking.product_events_default_pkey;


--
-- Name: product_events_default_product_id_event_type_occurred_at_idx; Type: INDEX ATTACH; Schema: tracking; Owner: -
--

ALTER INDEX tracking.idx_product_events__product_type ATTACH PARTITION tracking.product_events_default_product_id_event_type_occurred_at_idx;


--
-- Name: product_events_default_session_id_idx; Type: INDEX ATTACH; Schema: tracking; Owner: -
--

ALTER INDEX tracking.idx_product_events__session ATTACH PARTITION tracking.product_events_default_session_id_idx;


--
-- Name: product_events_p202610_event_id_occurred_at_key; Type: INDEX ATTACH; Schema: tracking; Owner: -
--

ALTER INDEX tracking.uq_product_events__event ATTACH PARTITION tracking.product_events_p202610_event_id_occurred_at_key;


--
-- Name: product_events_p202610_pkey; Type: INDEX ATTACH; Schema: tracking; Owner: -
--

ALTER INDEX tracking.pk_product_events ATTACH PARTITION tracking.product_events_p202610_pkey;


--
-- Name: product_events_p202610_product_id_event_type_occurred_at_idx; Type: INDEX ATTACH; Schema: tracking; Owner: -
--

ALTER INDEX tracking.idx_product_events__product_type ATTACH PARTITION tracking.product_events_p202610_product_id_event_type_occurred_at_idx;


--
-- Name: product_events_p202610_session_id_idx; Type: INDEX ATTACH; Schema: tracking; Owner: -
--

ALTER INDEX tracking.idx_product_events__session ATTACH PARTITION tracking.product_events_p202610_session_id_idx;


--
-- Name: product_events_p202611_event_id_occurred_at_key; Type: INDEX ATTACH; Schema: tracking; Owner: -
--

ALTER INDEX tracking.uq_product_events__event ATTACH PARTITION tracking.product_events_p202611_event_id_occurred_at_key;


--
-- Name: product_events_p202611_pkey; Type: INDEX ATTACH; Schema: tracking; Owner: -
--

ALTER INDEX tracking.pk_product_events ATTACH PARTITION tracking.product_events_p202611_pkey;


--
-- Name: product_events_p202611_product_id_event_type_occurred_at_idx; Type: INDEX ATTACH; Schema: tracking; Owner: -
--

ALTER INDEX tracking.idx_product_events__product_type ATTACH PARTITION tracking.product_events_p202611_product_id_event_type_occurred_at_idx;


--
-- Name: product_events_p202611_session_id_idx; Type: INDEX ATTACH; Schema: tracking; Owner: -
--

ALTER INDEX tracking.idx_product_events__session ATTACH PARTITION tracking.product_events_p202611_session_id_idx;


--
-- Name: product_events_p202612_event_id_occurred_at_key; Type: INDEX ATTACH; Schema: tracking; Owner: -
--

ALTER INDEX tracking.uq_product_events__event ATTACH PARTITION tracking.product_events_p202612_event_id_occurred_at_key;


--
-- Name: product_events_p202612_pkey; Type: INDEX ATTACH; Schema: tracking; Owner: -
--

ALTER INDEX tracking.pk_product_events ATTACH PARTITION tracking.product_events_p202612_pkey;


--
-- Name: product_events_p202612_product_id_event_type_occurred_at_idx; Type: INDEX ATTACH; Schema: tracking; Owner: -
--

ALTER INDEX tracking.idx_product_events__product_type ATTACH PARTITION tracking.product_events_p202612_product_id_event_type_occurred_at_idx;


--
-- Name: product_events_p202612_session_id_idx; Type: INDEX ATTACH; Schema: tracking; Owner: -
--

ALTER INDEX tracking.idx_product_events__session ATTACH PARTITION tracking.product_events_p202612_session_id_idx;


--
-- Name: product_events_p202701_event_id_occurred_at_key; Type: INDEX ATTACH; Schema: tracking; Owner: -
--

ALTER INDEX tracking.uq_product_events__event ATTACH PARTITION tracking.product_events_p202701_event_id_occurred_at_key;


--
-- Name: product_events_p202701_pkey; Type: INDEX ATTACH; Schema: tracking; Owner: -
--

ALTER INDEX tracking.pk_product_events ATTACH PARTITION tracking.product_events_p202701_pkey;


--
-- Name: product_events_p202701_product_id_event_type_occurred_at_idx; Type: INDEX ATTACH; Schema: tracking; Owner: -
--

ALTER INDEX tracking.idx_product_events__product_type ATTACH PARTITION tracking.product_events_p202701_product_id_event_type_occurred_at_idx;


--
-- Name: product_events_p202701_session_id_idx; Type: INDEX ATTACH; Schema: tracking; Owner: -
--

ALTER INDEX tracking.idx_product_events__session ATTACH PARTITION tracking.product_events_p202701_session_id_idx;


--
-- Name: search_events_default_event_id_occurred_at_key; Type: INDEX ATTACH; Schema: tracking; Owner: -
--

ALTER INDEX tracking.uq_search_events__event ATTACH PARTITION tracking.search_events_default_event_id_occurred_at_key;


--
-- Name: search_events_default_model_id_version_id_vehicle_year_idx; Type: INDEX ATTACH; Schema: tracking; Owner: -
--

ALTER INDEX tracking.idx_search_events__vehicle ATTACH PARTITION tracking.search_events_default_model_id_version_id_vehicle_year_idx;


--
-- Name: search_events_default_occurred_at_query_hash_idx; Type: INDEX ATTACH; Schema: tracking; Owner: -
--

ALTER INDEX tracking.idx_search_events__zero_results ATTACH PARTITION tracking.search_events_default_occurred_at_query_hash_idx;


--
-- Name: search_events_default_pkey; Type: INDEX ATTACH; Schema: tracking; Owner: -
--

ALTER INDEX tracking.pk_search_events ATTACH PARTITION tracking.search_events_default_pkey;


--
-- Name: search_events_default_session_id_idx; Type: INDEX ATTACH; Schema: tracking; Owner: -
--

ALTER INDEX tracking.idx_search_events__session ATTACH PARTITION tracking.search_events_default_session_id_idx;


--
-- Name: search_events_p202610_event_id_occurred_at_key; Type: INDEX ATTACH; Schema: tracking; Owner: -
--

ALTER INDEX tracking.uq_search_events__event ATTACH PARTITION tracking.search_events_p202610_event_id_occurred_at_key;


--
-- Name: search_events_p202610_model_id_version_id_vehicle_year_idx; Type: INDEX ATTACH; Schema: tracking; Owner: -
--

ALTER INDEX tracking.idx_search_events__vehicle ATTACH PARTITION tracking.search_events_p202610_model_id_version_id_vehicle_year_idx;


--
-- Name: search_events_p202610_occurred_at_query_hash_idx; Type: INDEX ATTACH; Schema: tracking; Owner: -
--

ALTER INDEX tracking.idx_search_events__zero_results ATTACH PARTITION tracking.search_events_p202610_occurred_at_query_hash_idx;


--
-- Name: search_events_p202610_pkey; Type: INDEX ATTACH; Schema: tracking; Owner: -
--

ALTER INDEX tracking.pk_search_events ATTACH PARTITION tracking.search_events_p202610_pkey;


--
-- Name: search_events_p202610_session_id_idx; Type: INDEX ATTACH; Schema: tracking; Owner: -
--

ALTER INDEX tracking.idx_search_events__session ATTACH PARTITION tracking.search_events_p202610_session_id_idx;


--
-- Name: search_events_p202611_event_id_occurred_at_key; Type: INDEX ATTACH; Schema: tracking; Owner: -
--

ALTER INDEX tracking.uq_search_events__event ATTACH PARTITION tracking.search_events_p202611_event_id_occurred_at_key;


--
-- Name: search_events_p202611_model_id_version_id_vehicle_year_idx; Type: INDEX ATTACH; Schema: tracking; Owner: -
--

ALTER INDEX tracking.idx_search_events__vehicle ATTACH PARTITION tracking.search_events_p202611_model_id_version_id_vehicle_year_idx;


--
-- Name: search_events_p202611_occurred_at_query_hash_idx; Type: INDEX ATTACH; Schema: tracking; Owner: -
--

ALTER INDEX tracking.idx_search_events__zero_results ATTACH PARTITION tracking.search_events_p202611_occurred_at_query_hash_idx;


--
-- Name: search_events_p202611_pkey; Type: INDEX ATTACH; Schema: tracking; Owner: -
--

ALTER INDEX tracking.pk_search_events ATTACH PARTITION tracking.search_events_p202611_pkey;


--
-- Name: search_events_p202611_session_id_idx; Type: INDEX ATTACH; Schema: tracking; Owner: -
--

ALTER INDEX tracking.idx_search_events__session ATTACH PARTITION tracking.search_events_p202611_session_id_idx;


--
-- Name: search_events_p202612_event_id_occurred_at_key; Type: INDEX ATTACH; Schema: tracking; Owner: -
--

ALTER INDEX tracking.uq_search_events__event ATTACH PARTITION tracking.search_events_p202612_event_id_occurred_at_key;


--
-- Name: search_events_p202612_model_id_version_id_vehicle_year_idx; Type: INDEX ATTACH; Schema: tracking; Owner: -
--

ALTER INDEX tracking.idx_search_events__vehicle ATTACH PARTITION tracking.search_events_p202612_model_id_version_id_vehicle_year_idx;


--
-- Name: search_events_p202612_occurred_at_query_hash_idx; Type: INDEX ATTACH; Schema: tracking; Owner: -
--

ALTER INDEX tracking.idx_search_events__zero_results ATTACH PARTITION tracking.search_events_p202612_occurred_at_query_hash_idx;


--
-- Name: search_events_p202612_pkey; Type: INDEX ATTACH; Schema: tracking; Owner: -
--

ALTER INDEX tracking.pk_search_events ATTACH PARTITION tracking.search_events_p202612_pkey;


--
-- Name: search_events_p202612_session_id_idx; Type: INDEX ATTACH; Schema: tracking; Owner: -
--

ALTER INDEX tracking.idx_search_events__session ATTACH PARTITION tracking.search_events_p202612_session_id_idx;


--
-- Name: search_events_p202701_event_id_occurred_at_key; Type: INDEX ATTACH; Schema: tracking; Owner: -
--

ALTER INDEX tracking.uq_search_events__event ATTACH PARTITION tracking.search_events_p202701_event_id_occurred_at_key;


--
-- Name: search_events_p202701_model_id_version_id_vehicle_year_idx; Type: INDEX ATTACH; Schema: tracking; Owner: -
--

ALTER INDEX tracking.idx_search_events__vehicle ATTACH PARTITION tracking.search_events_p202701_model_id_version_id_vehicle_year_idx;


--
-- Name: search_events_p202701_occurred_at_query_hash_idx; Type: INDEX ATTACH; Schema: tracking; Owner: -
--

ALTER INDEX tracking.idx_search_events__zero_results ATTACH PARTITION tracking.search_events_p202701_occurred_at_query_hash_idx;


--
-- Name: search_events_p202701_pkey; Type: INDEX ATTACH; Schema: tracking; Owner: -
--

ALTER INDEX tracking.pk_search_events ATTACH PARTITION tracking.search_events_p202701_pkey;


--
-- Name: search_events_p202701_session_id_idx; Type: INDEX ATTACH; Schema: tracking; Owner: -
--

ALTER INDEX tracking.idx_search_events__session ATTACH PARTITION tracking.search_events_p202701_session_id_idx;


--
-- Name: sessions_default_pkey; Type: INDEX ATTACH; Schema: tracking; Owner: -
--

ALTER INDEX tracking.pk_sessions ATTACH PARTITION tracking.sessions_default_pkey;


--
-- Name: sessions_default_session_id_idx; Type: INDEX ATTACH; Schema: tracking; Owner: -
--

ALTER INDEX tracking.idx_sessions__session_id ATTACH PARTITION tracking.sessions_default_session_id_idx;


--
-- Name: sessions_p202610_pkey; Type: INDEX ATTACH; Schema: tracking; Owner: -
--

ALTER INDEX tracking.pk_sessions ATTACH PARTITION tracking.sessions_p202610_pkey;


--
-- Name: sessions_p202610_session_id_idx; Type: INDEX ATTACH; Schema: tracking; Owner: -
--

ALTER INDEX tracking.idx_sessions__session_id ATTACH PARTITION tracking.sessions_p202610_session_id_idx;


--
-- Name: sessions_p202611_pkey; Type: INDEX ATTACH; Schema: tracking; Owner: -
--

ALTER INDEX tracking.pk_sessions ATTACH PARTITION tracking.sessions_p202611_pkey;


--
-- Name: sessions_p202611_session_id_idx; Type: INDEX ATTACH; Schema: tracking; Owner: -
--

ALTER INDEX tracking.idx_sessions__session_id ATTACH PARTITION tracking.sessions_p202611_session_id_idx;


--
-- Name: sessions_p202612_pkey; Type: INDEX ATTACH; Schema: tracking; Owner: -
--

ALTER INDEX tracking.pk_sessions ATTACH PARTITION tracking.sessions_p202612_pkey;


--
-- Name: sessions_p202612_session_id_idx; Type: INDEX ATTACH; Schema: tracking; Owner: -
--

ALTER INDEX tracking.idx_sessions__session_id ATTACH PARTITION tracking.sessions_p202612_session_id_idx;


--
-- Name: sessions_p202701_pkey; Type: INDEX ATTACH; Schema: tracking; Owner: -
--

ALTER INDEX tracking.pk_sessions ATTACH PARTITION tracking.sessions_p202701_pkey;


--
-- Name: sessions_p202701_session_id_idx; Type: INDEX ATTACH; Schema: tracking; Owner: -
--

ALTER INDEX tracking.idx_sessions__session_id ATTACH PARTITION tracking.sessions_p202701_session_id_idx;


--
-- Name: holidays trg_holidays_updated_at; Type: TRIGGER; Schema: analytics; Owner: -
--

CREATE TRIGGER trg_holidays_updated_at BEFORE UPDATE ON analytics.holidays FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();


--
-- Name: model_versions trg_model_versions_updated_at; Type: TRIGGER; Schema: ml; Owner: -
--

CREATE TRIGGER trg_model_versions_updated_at BEFORE UPDATE ON ml.model_versions FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();


--
-- Name: models trg_models_updated_at; Type: TRIGGER; Schema: ml; Owner: -
--

CREATE TRIGGER trg_models_updated_at BEFORE UPDATE ON ml.models FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();


--
-- Name: predictions trg_predictions_append_only; Type: TRIGGER; Schema: ml; Owner: -
--

CREATE TRIGGER trg_predictions_append_only BEFORE DELETE OR UPDATE ON ml.predictions FOR EACH ROW EXECUTE FUNCTION public.forbid_update_delete();


--
-- Name: account_deletion_requests trg_account_deletion_requests_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_account_deletion_requests_updated_at BEFORE UPDATE ON public.account_deletion_requests FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();


--
-- Name: account_sessions trg_account_sessions_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_account_sessions_updated_at BEFORE UPDATE ON public.account_sessions FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();


--
-- Name: account_tokens trg_account_tokens_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_account_tokens_updated_at BEFORE UPDATE ON public.account_tokens FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();


--
-- Name: accounts trg_accounts__state_domain; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_accounts__state_domain BEFORE INSERT OR UPDATE OF state_id ON public.accounts FOR EACH ROW EXECUTE FUNCTION public.tg_state__domain_check('state_id', 'ACCOUNT');


--
-- Name: accounts trg_accounts_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_accounts_updated_at BEFORE UPDATE ON public.accounts FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();


--
-- Name: audit_logs trg_audit_logs_append_only; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_audit_logs_append_only BEFORE DELETE OR UPDATE ON public.audit_logs FOR EACH ROW EXECUTE FUNCTION public.forbid_update_delete('account_id:null');


--
-- Name: audit_logs trg_audit_logs_append_only_truncate; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_audit_logs_append_only_truncate BEFORE TRUNCATE ON public.audit_logs FOR EACH STATEMENT EXECUTE FUNCTION public.forbid_update_delete();


--
-- Name: audit_logs trg_audit_logs_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_audit_logs_updated_at BEFORE UPDATE ON public.audit_logs FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();


--
-- Name: branches trg_branches__state_domain; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_branches__state_domain BEFORE INSERT OR UPDATE OF state ON public.branches FOR EACH ROW EXECUTE FUNCTION public.tg_state__domain_check('state', 'BRANCH');


--
-- Name: branches trg_branches__store_immutable; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_branches__store_immutable BEFORE UPDATE ON public.branches FOR EACH ROW WHEN ((old.store_id IS DISTINCT FROM new.store_id)) EXECUTE FUNCTION public.tg_tenant_key__immutable('store_id');


--
-- Name: branches_collaborators trg_branches_collaborators__same_store; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_branches_collaborators__same_store BEFORE INSERT OR UPDATE ON public.branches_collaborators FOR EACH ROW EXECUTE FUNCTION public.tg_branches_collaborators__same_store();


--
-- Name: branches trg_branches_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_branches_updated_at BEFORE UPDATE ON public.branches FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();


--
-- Name: cancellation_reasons trg_cancellation_reasons_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_cancellation_reasons_updated_at BEFORE UPDATE ON public.cancellation_reasons FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();


--
-- Name: cart_items trg_cart_items__consistency_ins; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_cart_items__consistency_ins BEFORE INSERT ON public.cart_items FOR EACH ROW WHEN ((new.customer_vehicle_id IS NOT NULL)) EXECUTE FUNCTION public.tg_cart_items__consistency();


--
-- Name: cart_items trg_cart_items__consistency_upd; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_cart_items__consistency_upd BEFORE UPDATE ON public.cart_items FOR EACH ROW WHEN (((old.customer_vehicle_id IS DISTINCT FROM new.customer_vehicle_id) OR (old.cart_id IS DISTINCT FROM new.cart_id))) EXECUTE FUNCTION public.tg_cart_items__consistency();


--
-- Name: cart_items trg_cart_items_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_cart_items_updated_at BEFORE UPDATE ON public.cart_items FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();


--
-- Name: carts trg_carts__consistency_ins; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_carts__consistency_ins BEFORE INSERT ON public.carts FOR EACH ROW WHEN ((new.converted_order_id IS NOT NULL)) EXECUTE FUNCTION public.tg_carts__consistency();


--
-- Name: carts trg_carts__consistency_upd; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_carts__consistency_upd BEFORE UPDATE ON public.carts FOR EACH ROW WHEN (((old.converted_order_id IS DISTINCT FROM new.converted_order_id) OR (old.person_id IS DISTINCT FROM new.person_id))) EXECUTE FUNCTION public.tg_carts__consistency();


--
-- Name: carts trg_carts__person_immutable; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_carts__person_immutable BEFORE UPDATE ON public.carts FOR EACH ROW WHEN ((old.person_id IS DISTINCT FROM new.person_id)) EXECUTE FUNCTION public.tg_tenant_key__immutable('person_id', 'allow_from_null');


--
-- Name: carts trg_carts_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_carts_updated_at BEFORE UPDATE ON public.carts FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();


--
-- Name: categories trg_categories_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_categories_updated_at BEFORE UPDATE ON public.categories FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();


--
-- Name: claims trg_claims__order_consistency; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_claims__order_consistency BEFORE INSERT OR UPDATE ON public.claims FOR EACH ROW EXECUTE FUNCTION public.tg_order_person_store__consistency();


--
-- Name: claims trg_claims__state_domain; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_claims__state_domain BEFORE INSERT OR UPDATE OF state_id ON public.claims FOR EACH ROW EXECUTE FUNCTION public.tg_state__domain_check('state_id', 'CLAIM');


--
-- Name: claims trg_claims_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_claims_updated_at BEFORE UPDATE ON public.claims FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();


--
-- Name: collaborators trg_collaborators__state_domain; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_collaborators__state_domain BEFORE INSERT OR UPDATE OF state ON public.collaborators FOR EACH ROW EXECUTE FUNCTION public.tg_state__domain_check('state', 'COLLABORATOR');


--
-- Name: collaborators trg_collaborators__store_immutable; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_collaborators__store_immutable BEFORE UPDATE ON public.collaborators FOR EACH ROW WHEN ((old.collab_store_id IS DISTINCT FROM new.collab_store_id)) EXECUTE FUNCTION public.tg_tenant_key__immutable('collab_store_id');


--
-- Name: collaborators trg_collaborators_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_collaborators_updated_at BEFORE UPDATE ON public.collaborators FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();


--
-- Name: consent_purposes trg_consent_purposes_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_consent_purposes_updated_at BEFORE UPDATE ON public.consent_purposes FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();


--
-- Name: customer_vehicles trg_customer_vehicles__person_immutable; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_customer_vehicles__person_immutable BEFORE UPDATE ON public.customer_vehicles FOR EACH ROW WHEN ((old.person_id IS DISTINCT FROM new.person_id)) EXECUTE FUNCTION public.tg_tenant_key__immutable('person_id');


--
-- Name: customer_vehicles trg_customer_vehicles_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_customer_vehicles_updated_at BEFORE UPDATE ON public.customer_vehicles FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();


--
-- Name: geo_departments trg_geo_departments_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_geo_departments_updated_at BEFORE UPDATE ON public.geo_departments FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();


--
-- Name: geo_municipalities trg_geo_municipalities_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_geo_municipalities_updated_at BEFORE UPDATE ON public.geo_municipalities FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();


--
-- Name: inventory trg_inventory__capture_movement_ins; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_inventory__capture_movement_ins AFTER INSERT ON public.inventory FOR EACH ROW WHEN ((new.stock > 0)) EXECUTE FUNCTION public.tg_inventory__capture_movement();


--
-- Name: inventory trg_inventory__capture_movement_upd; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_inventory__capture_movement_upd AFTER UPDATE OF stock ON public.inventory FOR EACH ROW WHEN ((old.stock IS DISTINCT FROM new.stock)) EXECUTE FUNCTION public.tg_inventory__capture_movement();


--
-- Name: inventory trg_inventory__capture_price_ins; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_inventory__capture_price_ins AFTER INSERT ON public.inventory FOR EACH ROW EXECUTE FUNCTION public.tg_inventory__capture_price();


--
-- Name: inventory trg_inventory__capture_price_upd; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_inventory__capture_price_upd AFTER UPDATE OF price, unit_cost ON public.inventory FOR EACH ROW WHEN (((old.price IS DISTINCT FROM new.price) OR (old.unit_cost IS DISTINCT FROM new.unit_cost))) EXECUTE FUNCTION public.tg_inventory__capture_price();


--
-- Name: inventory trg_inventory__same_store_ins; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_inventory__same_store_ins BEFORE INSERT ON public.inventory FOR EACH ROW EXECUTE FUNCTION public.tg_inventory__same_store();


--
-- Name: inventory trg_inventory__same_store_upd; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_inventory__same_store_upd BEFORE UPDATE ON public.inventory FOR EACH ROW WHEN (((old.branch_id IS DISTINCT FROM new.branch_id) OR (old.product_id IS DISTINCT FROM new.product_id))) EXECUTE FUNCTION public.tg_inventory__same_store();


--
-- Name: inventory trg_inventory__touch_last_movement_ins; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_inventory__touch_last_movement_ins BEFORE INSERT ON public.inventory FOR EACH ROW WHEN ((new.stock > 0)) EXECUTE FUNCTION public.tg_inventory__touch_last_movement();


--
-- Name: inventory trg_inventory__touch_last_movement_upd; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_inventory__touch_last_movement_upd BEFORE UPDATE OF stock ON public.inventory FOR EACH ROW WHEN ((old.stock IS DISTINCT FROM new.stock)) EXECUTE FUNCTION public.tg_inventory__touch_last_movement();


--
-- Name: inventory_movement_reasons trg_inventory_movement_reasons_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_inventory_movement_reasons_updated_at BEFORE UPDATE ON public.inventory_movement_reasons FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();


--
-- Name: inventory_movements trg_inventory_movements__order_detail_match; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_inventory_movements__order_detail_match BEFORE INSERT ON public.inventory_movements FOR EACH ROW EXECUTE FUNCTION public.tg_inventory_movements__order_detail_match();


--
-- Name: inventory_movements trg_inventory_movements__reason_direction; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_inventory_movements__reason_direction BEFORE INSERT ON public.inventory_movements FOR EACH ROW EXECUTE FUNCTION public.tg_inventory_movements__reason_direction();


--
-- Name: inventory_movements trg_inventory_movements_append_only; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_inventory_movements_append_only BEFORE DELETE OR UPDATE ON public.inventory_movements FOR EACH ROW EXECUTE FUNCTION public.forbid_update_delete('actor_account_id:null');


--
-- Name: inventory_movements trg_inventory_movements_append_only_truncate; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_inventory_movements_append_only_truncate BEFORE TRUNCATE ON public.inventory_movements FOR EACH STATEMENT EXECUTE FUNCTION public.forbid_update_delete();


--
-- Name: inventory_movements trg_inventory_movements_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_inventory_movements_updated_at BEFORE UPDATE ON public.inventory_movements FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();


--
-- Name: inventory_price_history trg_inventory_price_history__consistency; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_inventory_price_history__consistency BEFORE INSERT ON public.inventory_price_history FOR EACH ROW EXECUTE FUNCTION public.tg_inventory_price_history__consistency();


--
-- Name: inventory_price_history trg_inventory_price_history_append_only; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_inventory_price_history_append_only BEFORE DELETE OR UPDATE ON public.inventory_price_history FOR EACH ROW EXECUTE FUNCTION public.forbid_update_delete('valid_to', 'changed_by_account_id:null');


--
-- Name: inventory_price_history trg_inventory_price_history_append_only_truncate; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_inventory_price_history_append_only_truncate BEFORE TRUNCATE ON public.inventory_price_history FOR EACH STATEMENT EXECUTE FUNCTION public.forbid_update_delete();


--
-- Name: inventory_reorder_policies trg_inventory_reorder_policies__consistency_ins; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_inventory_reorder_policies__consistency_ins BEFORE INSERT ON public.inventory_reorder_policies FOR EACH ROW EXECUTE FUNCTION public.tg_inventory_reorder_policies__consistency();


--
-- Name: inventory_reorder_policies trg_inventory_reorder_policies__consistency_upd; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_inventory_reorder_policies__consistency_upd BEFORE UPDATE ON public.inventory_reorder_policies FOR EACH ROW WHEN (((old.inventory_id IS DISTINCT FROM new.inventory_id) OR (old.store_id IS DISTINCT FROM new.store_id))) EXECUTE FUNCTION public.tg_inventory_reorder_policies__consistency();


--
-- Name: inventory_reorder_policies trg_inventory_reorder_policies_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_inventory_reorder_policies_updated_at BEFORE UPDATE ON public.inventory_reorder_policies FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();


--
-- Name: inventory trg_inventory_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_inventory_updated_at BEFORE UPDATE ON public.inventory FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();


--
-- Name: locations trg_locations_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_locations_updated_at BEFORE UPDATE ON public.locations FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();


--
-- Name: login_attempts trg_login_attempts_append_only; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_login_attempts_append_only BEFORE DELETE OR UPDATE ON public.login_attempts FOR EACH ROW EXECUTE FUNCTION public.forbid_update_delete();


--
-- Name: login_attempts trg_login_attempts_append_only_truncate; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_login_attempts_append_only_truncate BEFORE TRUNCATE ON public.login_attempts FOR EACH STATEMENT EXECUTE FUNCTION public.forbid_update_delete();


--
-- Name: login_attempts trg_login_attempts_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_login_attempts_updated_at BEFORE UPDATE ON public.login_attempts FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();


--
-- Name: make trg_make_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_make_updated_at BEFORE UPDATE ON public.make FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();


--
-- Name: manufacturers trg_manufacturers_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_manufacturers_updated_at BEFORE UPDATE ON public.manufacturers FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();


--
-- Name: model trg_model_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_model_updated_at BEFORE UPDATE ON public.model FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();


--
-- Name: notifications trg_notifications_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_notifications_updated_at BEFORE UPDATE ON public.notifications FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();


--
-- Name: order_addresses trg_order_addresses_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_order_addresses_updated_at BEFORE UPDATE ON public.order_addresses FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();


--
-- Name: order_details trg_order_details__consistency_ins; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_order_details__consistency_ins BEFORE INSERT ON public.order_details FOR EACH ROW EXECUTE FUNCTION public.tg_order_details__consistency();


--
-- Name: order_details trg_order_details__consistency_upd; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_order_details__consistency_upd BEFORE UPDATE ON public.order_details FOR EACH ROW WHEN (((old.sale_id IS DISTINCT FROM new.sale_id) OR (old.order_id IS DISTINCT FROM new.order_id) OR (old.inventory_id IS DISTINCT FROM new.inventory_id))) EXECUTE FUNCTION public.tg_order_details__consistency();


--
-- Name: order_details trg_order_details__vehicle_consistency_ins; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_order_details__vehicle_consistency_ins BEFORE INSERT ON public.order_details FOR EACH ROW WHEN ((new.customer_vehicle_id IS NOT NULL)) EXECUTE FUNCTION public.tg_order_details__vehicle_consistency();


--
-- Name: order_details trg_order_details__vehicle_consistency_upd; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_order_details__vehicle_consistency_upd BEFORE UPDATE ON public.order_details FOR EACH ROW WHEN (((old.customer_vehicle_id IS DISTINCT FROM new.customer_vehicle_id) OR (old.order_id IS DISTINCT FROM new.order_id))) EXECUTE FUNCTION public.tg_order_details__vehicle_consistency();


--
-- Name: order_details trg_order_details_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_order_details_updated_at BEFORE UPDATE ON public.order_details FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();


--
-- Name: order_invoices trg_order_invoices_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_order_invoices_updated_at BEFORE UPDATE ON public.order_invoices FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();


--
-- Name: order_status_history trg_order_status_history_append_only; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_order_status_history_append_only BEFORE DELETE OR UPDATE ON public.order_status_history FOR EACH ROW EXECUTE FUNCTION public.forbid_update_delete('actor_account_id:null');


--
-- Name: order_status_history trg_order_status_history_append_only_truncate; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_order_status_history_append_only_truncate BEFORE TRUNCATE ON public.order_status_history FOR EACH STATEMENT EXECUTE FUNCTION public.forbid_update_delete();


--
-- Name: orders trg_orders__capture_status_ins; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_orders__capture_status_ins AFTER INSERT ON public.orders FOR EACH ROW EXECUTE FUNCTION public.tg_orders__capture_status();


--
-- Name: orders trg_orders__capture_status_upd; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_orders__capture_status_upd AFTER UPDATE OF state_id ON public.orders FOR EACH ROW WHEN ((old.state_id IS DISTINCT FROM new.state_id)) EXECUTE FUNCTION public.tg_orders__capture_status();


--
-- Name: orders trg_orders__stamp_cancelled; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_orders__stamp_cancelled BEFORE UPDATE OF state_id ON public.orders FOR EACH ROW WHEN ((old.state_id IS DISTINCT FROM new.state_id)) EXECUTE FUNCTION public.tg_orders__stamp_cancelled();


--
-- Name: orders trg_orders__state_domain; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_orders__state_domain BEFORE INSERT OR UPDATE OF state_id ON public.orders FOR EACH ROW EXECUTE FUNCTION public.tg_state__domain_check('state_id', 'ORDER');


--
-- Name: orders trg_orders_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_orders_updated_at BEFORE UPDATE ON public.orders FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();


--
-- Name: payment_events trg_payment_events_append_only; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_payment_events_append_only BEFORE DELETE OR UPDATE ON public.payment_events FOR EACH ROW EXECUTE FUNCTION public.forbid_update_delete();


--
-- Name: payment_events trg_payment_events_append_only_truncate; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_payment_events_append_only_truncate BEFORE TRUNCATE ON public.payment_events FOR EACH STATEMENT EXECUTE FUNCTION public.forbid_update_delete();


--
-- Name: payment_events trg_payment_events_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_payment_events_updated_at BEFORE UPDATE ON public.payment_events FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();


--
-- Name: payment_methods trg_payment_methods_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_payment_methods_updated_at BEFORE UPDATE ON public.payment_methods FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();


--
-- Name: payment_provider_events trg_payment_provider_events_append_only; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_payment_provider_events_append_only BEFORE DELETE OR UPDATE ON public.payment_provider_events FOR EACH ROW EXECUTE FUNCTION public.forbid_update_delete();


--
-- Name: payment_provider_events trg_payment_provider_events_append_only_truncate; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_payment_provider_events_append_only_truncate BEFORE TRUNCATE ON public.payment_provider_events FOR EACH STATEMENT EXECUTE FUNCTION public.forbid_update_delete();


--
-- Name: payment_risk_assessments trg_payment_risk_assessments__consistency_ins; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_payment_risk_assessments__consistency_ins BEFORE INSERT ON public.payment_risk_assessments FOR EACH ROW EXECUTE FUNCTION public.tg_payment_risk_assessments__consistency();


--
-- Name: payment_risk_assessments trg_payment_risk_assessments__consistency_upd; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_payment_risk_assessments__consistency_upd BEFORE UPDATE ON public.payment_risk_assessments FOR EACH ROW WHEN (((old.payment_id IS DISTINCT FROM new.payment_id) OR (old.order_id IS DISTINCT FROM new.order_id))) EXECUTE FUNCTION public.tg_payment_risk_assessments__consistency();


--
-- Name: payment_risk_assessments trg_payment_risk_assessments_append_only; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_payment_risk_assessments_append_only BEFORE DELETE OR UPDATE ON public.payment_risk_assessments FOR EACH ROW EXECUTE FUNCTION public.forbid_update_delete('outcome', 'outcome_at', 'outcome_source', 'reviewed_by_account_id', 'ip_address:null');


--
-- Name: payment_risk_assessments trg_payment_risk_assessments_append_only_truncate; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_payment_risk_assessments_append_only_truncate BEFORE TRUNCATE ON public.payment_risk_assessments FOR EACH STATEMENT EXECUTE FUNCTION public.forbid_update_delete();


--
-- Name: payment_statuses trg_payment_statuses_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_payment_statuses_updated_at BEFORE UPDATE ON public.payment_statuses FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();


--
-- Name: payments trg_payments__order_immutable; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_payments__order_immutable BEFORE UPDATE ON public.payments FOR EACH ROW WHEN ((old.order_id IS DISTINCT FROM new.order_id)) EXECUTE FUNCTION public.tg_tenant_key__immutable('order_id');


--
-- Name: payments trg_payments__single_approved_ins; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_payments__single_approved_ins BEFORE INSERT ON public.payments FOR EACH ROW EXECUTE FUNCTION public.tg_payments__single_approved();


--
-- Name: payments trg_payments__single_approved_upd; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_payments__single_approved_upd BEFORE UPDATE ON public.payments FOR EACH ROW WHEN (((old.payment_status_id IS DISTINCT FROM new.payment_status_id) OR (old.order_id IS DISTINCT FROM new.order_id))) EXECUTE FUNCTION public.tg_payments__single_approved();


--
-- Name: payments trg_payments_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_payments_updated_at BEFORE UPDATE ON public.payments FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();


--
-- Name: permissions trg_permissions_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_permissions_updated_at BEFORE UPDATE ON public.permissions FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();


--
-- Name: person_addresses trg_person_addresses_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_person_addresses_updated_at BEFORE UPDATE ON public.person_addresses FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();


--
-- Name: person_consents trg_person_consents_append_only; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_person_consents_append_only BEFORE DELETE OR UPDATE ON public.person_consents FOR EACH ROW EXECUTE FUNCTION public.forbid_update_delete('ip_address:null', 'user_agent:null');


--
-- Name: person_consents trg_person_consents_append_only_truncate; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_person_consents_append_only_truncate BEFORE TRUNCATE ON public.person_consents FOR EACH STATEMENT EXECUTE FUNCTION public.forbid_update_delete();


--
-- Name: persons trg_persons_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_persons_updated_at BEFORE UPDATE ON public.persons FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();


--
-- Name: product_vehicle_rules trg_product_vehicle_rules_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_product_vehicle_rules_updated_at BEFORE UPDATE ON public.product_vehicle_rules FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();


--
-- Name: products trg_products__state_domain; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_products__state_domain BEFORE INSERT OR UPDATE OF state_id ON public.products FOR EACH ROW EXECUTE FUNCTION public.tg_state__domain_check('state_id', 'PRODUCT');


--
-- Name: products trg_products__store_immutable; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_products__store_immutable BEFORE UPDATE ON public.products FOR EACH ROW WHEN ((old.store_id IS DISTINCT FROM new.store_id)) EXECUTE FUNCTION public.tg_tenant_key__immutable('store_id', 'allow_from_null');


--
-- Name: products trg_products_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_products_updated_at BEFORE UPDATE ON public.products FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();


--
-- Name: promotions trg_promotions__product_same_store_ins; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_promotions__product_same_store_ins BEFORE INSERT ON public.promotions FOR EACH ROW EXECUTE FUNCTION public.tg_promotions__product_same_store();


--
-- Name: promotions trg_promotions__product_same_store_upd; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_promotions__product_same_store_upd BEFORE UPDATE ON public.promotions FOR EACH ROW WHEN (((old.target_id IS DISTINCT FROM new.target_id) OR ((old.target_type)::text IS DISTINCT FROM (new.target_type)::text) OR (old.store_id IS DISTINCT FROM new.store_id) OR ((old.scope)::text IS DISTINCT FROM (new.scope)::text))) EXECUTE FUNCTION public.tg_promotions__product_same_store();


--
-- Name: promotions trg_promotions_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_promotions_updated_at BEFORE UPDATE ON public.promotions FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();


--
-- Name: purchase_order_items trg_purchase_order_items__consistency_ins; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_purchase_order_items__consistency_ins BEFORE INSERT ON public.purchase_order_items FOR EACH ROW EXECUTE FUNCTION public.tg_purchase_order_items__consistency();


--
-- Name: purchase_order_items trg_purchase_order_items__consistency_upd; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_purchase_order_items__consistency_upd BEFORE UPDATE ON public.purchase_order_items FOR EACH ROW WHEN (((old.purchase_order_id IS DISTINCT FROM new.purchase_order_id) OR (old.product_id IS DISTINCT FROM new.product_id) OR (old.inventory_id IS DISTINCT FROM new.inventory_id))) EXECUTE FUNCTION public.tg_purchase_order_items__consistency();


--
-- Name: purchase_order_items trg_purchase_order_items__purchase_order_immutable; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_purchase_order_items__purchase_order_immutable BEFORE UPDATE ON public.purchase_order_items FOR EACH ROW WHEN ((old.purchase_order_id IS DISTINCT FROM new.purchase_order_id)) EXECUTE FUNCTION public.tg_tenant_key__immutable('purchase_order_id');


--
-- Name: purchase_order_items trg_purchase_order_items_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_purchase_order_items_updated_at BEFORE UPDATE ON public.purchase_order_items FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();


--
-- Name: purchase_orders trg_purchase_orders__consistency_ins; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_purchase_orders__consistency_ins BEFORE INSERT ON public.purchase_orders FOR EACH ROW EXECUTE FUNCTION public.tg_purchase_orders__consistency();


--
-- Name: purchase_orders trg_purchase_orders__consistency_upd; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_purchase_orders__consistency_upd BEFORE UPDATE ON public.purchase_orders FOR EACH ROW WHEN (((old.store_id IS DISTINCT FROM new.store_id) OR (old.branch_id IS DISTINCT FROM new.branch_id) OR (old.supplier_id IS DISTINCT FROM new.supplier_id))) EXECUTE FUNCTION public.tg_purchase_orders__consistency();


--
-- Name: purchase_orders trg_purchase_orders_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_purchase_orders_updated_at BEFORE UPDATE ON public.purchase_orders FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();


--
-- Name: purchase_receipt_items trg_purchase_receipt_items__consistency_ins; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_purchase_receipt_items__consistency_ins BEFORE INSERT ON public.purchase_receipt_items FOR EACH ROW EXECUTE FUNCTION public.tg_purchase_receipt_items__consistency();


--
-- Name: purchase_receipt_items trg_purchase_receipt_items__consistency_upd; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_purchase_receipt_items__consistency_upd BEFORE UPDATE ON public.purchase_receipt_items FOR EACH ROW WHEN (((old.purchase_receipt_id IS DISTINCT FROM new.purchase_receipt_id) OR (old.purchase_order_item_id IS DISTINCT FROM new.purchase_order_item_id) OR (old.inventory_movement_id IS DISTINCT FROM new.inventory_movement_id))) EXECUTE FUNCTION public.tg_purchase_receipt_items__consistency();


--
-- Name: purchase_receipts trg_purchase_receipts__consistency; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_purchase_receipts__consistency BEFORE INSERT OR UPDATE ON public.purchase_receipts FOR EACH ROW EXECUTE FUNCTION public.tg_purchase_receipts__consistency();


--
-- Name: purchase_receipts trg_purchase_receipts__purchase_order_immutable; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_purchase_receipts__purchase_order_immutable BEFORE UPDATE ON public.purchase_receipts FOR EACH ROW WHEN ((old.purchase_order_id IS DISTINCT FROM new.purchase_order_id)) EXECUTE FUNCTION public.tg_tenant_key__immutable('purchase_order_id');


--
-- Name: receipts trg_receipts__payment_order_match; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_receipts__payment_order_match BEFORE INSERT OR UPDATE ON public.receipts FOR EACH ROW EXECUTE FUNCTION public.tg_receipts__payment_order_match();


--
-- Name: receipts trg_receipts_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_receipts_updated_at BEFORE UPDATE ON public.receipts FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();


--
-- Name: return_reasons trg_return_reasons_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_return_reasons_updated_at BEFORE UPDATE ON public.return_reasons FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();


--
-- Name: return_request_items trg_return_request_items__consistency; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_return_request_items__consistency BEFORE INSERT OR UPDATE ON public.return_request_items FOR EACH ROW EXECUTE FUNCTION public.tg_return_request_items__consistency();


--
-- Name: return_request_items trg_return_request_items_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_return_request_items_updated_at BEFORE UPDATE ON public.return_request_items FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();


--
-- Name: return_requests trg_return_requests__consistency_ins; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_return_requests__consistency_ins BEFORE INSERT ON public.return_requests FOR EACH ROW EXECUTE FUNCTION public.tg_return_requests__consistency();


--
-- Name: return_requests trg_return_requests__consistency_upd; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_return_requests__consistency_upd BEFORE UPDATE ON public.return_requests FOR EACH ROW WHEN (((old.sale_id IS DISTINCT FROM new.sale_id) OR (old.order_id IS DISTINCT FROM new.order_id) OR (old.store_id IS DISTINCT FROM new.store_id) OR (old.person_id IS DISTINCT FROM new.person_id) OR (old.customer_vehicle_id IS DISTINCT FROM new.customer_vehicle_id) OR (old.claim_id IS DISTINCT FROM new.claim_id))) EXECUTE FUNCTION public.tg_return_requests__consistency();


--
-- Name: return_requests trg_return_requests_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_return_requests_updated_at BEFORE UPDATE ON public.return_requests FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();


--
-- Name: return_status_history trg_return_status_history_append_only; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_return_status_history_append_only BEFORE DELETE OR UPDATE ON public.return_status_history FOR EACH ROW EXECUTE FUNCTION public.forbid_update_delete('actor_account_id:null');


--
-- Name: return_status_history trg_return_status_history_append_only_truncate; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_return_status_history_append_only_truncate BEFORE TRUNCATE ON public.return_status_history FOR EACH STATEMENT EXECUTE FUNCTION public.forbid_update_delete();


--
-- Name: roles trg_roles__store_immutable; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_roles__store_immutable BEFORE UPDATE ON public.roles FOR EACH ROW WHEN ((old.store_id IS DISTINCT FROM new.store_id)) EXECUTE FUNCTION public.tg_tenant_key__immutable('store_id');


--
-- Name: roles_collaborators trg_roles_collaborators__same_store; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_roles_collaborators__same_store BEFORE INSERT OR UPDATE ON public.roles_collaborators FOR EACH ROW EXECUTE FUNCTION public.tg_roles_collaborators__same_store();


--
-- Name: roles_permissions trg_roles_permissions_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_roles_permissions_updated_at BEFORE UPDATE ON public.roles_permissions FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();


--
-- Name: roles trg_roles_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_roles_updated_at BEFORE UPDATE ON public.roles FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();


--
-- Name: sale_status_history trg_sale_status_history__consistency; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_sale_status_history__consistency BEFORE INSERT ON public.sale_status_history FOR EACH ROW EXECUTE FUNCTION public.tg_sale_status_history__consistency();


--
-- Name: sale_status_history trg_sale_status_history_append_only; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_sale_status_history_append_only BEFORE DELETE OR UPDATE ON public.sale_status_history FOR EACH ROW EXECUTE FUNCTION public.forbid_update_delete('actor_account_id:null');


--
-- Name: sale_status_history trg_sale_status_history_append_only_truncate; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_sale_status_history_append_only_truncate BEFORE TRUNCATE ON public.sale_status_history FOR EACH STATEMENT EXECUTE FUNCTION public.forbid_update_delete();


--
-- Name: sales trg_sales__branch_immutable; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_sales__branch_immutable BEFORE UPDATE ON public.sales FOR EACH ROW WHEN ((old.branch_id IS DISTINCT FROM new.branch_id)) EXECUTE FUNCTION public.tg_tenant_key__immutable('branch_id');


--
-- Name: sales trg_sales__capture_status_ins; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_sales__capture_status_ins AFTER INSERT ON public.sales FOR EACH ROW EXECUTE FUNCTION public.tg_sales__capture_status('SYSTEM');


--
-- Name: sales trg_sales__capture_status_upd; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_sales__capture_status_upd AFTER UPDATE OF state_id ON public.sales FOR EACH ROW WHEN ((old.state_id IS DISTINCT FROM new.state_id)) EXECUTE FUNCTION public.tg_sales__capture_status('STORE');


--
-- Name: sales trg_sales__stamp_status_times; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_sales__stamp_status_times BEFORE UPDATE OF state_id ON public.sales FOR EACH ROW WHEN ((old.state_id IS DISTINCT FROM new.state_id)) EXECUTE FUNCTION public.tg_sales__stamp_status_times();


--
-- Name: sales trg_sales__state_domain; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_sales__state_domain BEFORE INSERT OR UPDATE OF state_id ON public.sales FOR EACH ROW EXECUTE FUNCTION public.tg_state__domain_check('state_id', 'SALE');


--
-- Name: sales trg_sales_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_sales_updated_at BEFORE UPDATE ON public.sales FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();


--
-- Name: seller_application_documents trg_seller_application_documents_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_seller_application_documents_updated_at BEFORE UPDATE ON public.seller_application_documents FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();


--
-- Name: seller_applications trg_seller_applications__store_immutable; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_seller_applications__store_immutable BEFORE UPDATE ON public.seller_applications FOR EACH ROW WHEN ((old.store_id IS DISTINCT FROM new.store_id)) EXECUTE FUNCTION public.tg_tenant_key__immutable('store_id');


--
-- Name: seller_applications trg_seller_applications_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_seller_applications_updated_at BEFORE UPDATE ON public.seller_applications FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();


--
-- Name: seller_collaborator_invitations trg_seller_collaborator_invitations__role_same_store_ins; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_seller_collaborator_invitations__role_same_store_ins BEFORE INSERT ON public.seller_collaborator_invitations FOR EACH ROW EXECUTE FUNCTION public.tg_invitations__role_same_store();


--
-- Name: seller_collaborator_invitations trg_seller_collaborator_invitations__role_same_store_upd; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_seller_collaborator_invitations__role_same_store_upd BEFORE UPDATE ON public.seller_collaborator_invitations FOR EACH ROW WHEN (((old.role_id IS DISTINCT FROM new.role_id) OR (old.store_id IS DISTINCT FROM new.store_id))) EXECUTE FUNCTION public.tg_invitations__role_same_store();


--
-- Name: seller_collaborator_invitations trg_seller_collaborator_invitations__store_immutable; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_seller_collaborator_invitations__store_immutable BEFORE UPDATE ON public.seller_collaborator_invitations FOR EACH ROW WHEN ((old.store_id IS DISTINCT FROM new.store_id)) EXECUTE FUNCTION public.tg_tenant_key__immutable('store_id');


--
-- Name: seller_payments trg_seller_payments_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_seller_payments_updated_at BEFORE UPDATE ON public.seller_payments FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();


--
-- Name: seller_plans trg_seller_plans_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_seller_plans_updated_at BEFORE UPDATE ON public.seller_plans FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();


--
-- Name: seller_subscription_events trg_seller_subscription_events__append_only; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_seller_subscription_events__append_only BEFORE DELETE OR UPDATE ON public.seller_subscription_events FOR EACH ROW EXECUTE FUNCTION public.forbid_update_delete();


--
-- Name: service_bookings trg_service_bookings_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_service_bookings_updated_at BEFORE UPDATE ON public.service_bookings FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();


--
-- Name: shipment_events trg_shipment_events__fill_transition; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_shipment_events__fill_transition BEFORE INSERT ON public.shipment_events FOR EACH ROW EXECUTE FUNCTION public.tg_shipment_events__fill_transition();


--
-- Name: shipment_events trg_shipment_events_append_only; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_shipment_events_append_only BEFORE DELETE OR UPDATE ON public.shipment_events FOR EACH ROW EXECUTE FUNCTION public.forbid_update_delete('actor_account_id:null');


--
-- Name: shipment_events trg_shipment_events_append_only_truncate; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_shipment_events_append_only_truncate BEFORE TRUNCATE ON public.shipment_events FOR EACH STATEMENT EXECUTE FUNCTION public.forbid_update_delete();


--
-- Name: shipment_events trg_shipment_events_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_shipment_events_updated_at BEFORE UPDATE ON public.shipment_events FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();


--
-- Name: shipment_statuses trg_shipment_statuses_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_shipment_statuses_updated_at BEFORE UPDATE ON public.shipment_statuses FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();


--
-- Name: shipments trg_shipments_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_shipments_updated_at BEFORE UPDATE ON public.shipments FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();


--
-- Name: states trg_states_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_states_updated_at BEFORE UPDATE ON public.states FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();


--
-- Name: stock_reservations trg_stock_reservations__consistency_ins; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_stock_reservations__consistency_ins BEFORE INSERT ON public.stock_reservations FOR EACH ROW EXECUTE FUNCTION public.tg_stock_reservations__consistency();


--
-- Name: stock_reservations trg_stock_reservations__consistency_upd; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_stock_reservations__consistency_upd BEFORE UPDATE ON public.stock_reservations FOR EACH ROW WHEN (((old.order_detail_id IS DISTINCT FROM new.order_detail_id) OR (old.inventory_id IS DISTINCT FROM new.inventory_id))) EXECUTE FUNCTION public.tg_stock_reservations__consistency();


--
-- Name: stock_reservations trg_stock_reservations_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_stock_reservations_updated_at BEFORE UPDATE ON public.stock_reservations FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();


--
-- Name: stock_transfer_items trg_stock_transfer_items__consistency; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_stock_transfer_items__consistency BEFORE INSERT ON public.stock_transfer_items FOR EACH ROW EXECUTE FUNCTION public.tg_stock_transfer_items__consistency();


--
-- Name: stock_transfer_items trg_stock_transfer_items_append_only; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_stock_transfer_items_append_only BEFORE DELETE OR UPDATE ON public.stock_transfer_items FOR EACH ROW EXECUTE FUNCTION public.forbid_update_delete();


--
-- Name: stock_transfer_items trg_stock_transfer_items_append_only_truncate; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_stock_transfer_items_append_only_truncate BEFORE TRUNCATE ON public.stock_transfer_items FOR EACH STATEMENT EXECUTE FUNCTION public.forbid_update_delete();


--
-- Name: stock_transfers trg_stock_transfers__same_store; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_stock_transfers__same_store BEFORE INSERT ON public.stock_transfers FOR EACH ROW EXECUTE FUNCTION public.tg_stock_transfers__same_store();


--
-- Name: stock_transfers trg_stock_transfers_append_only; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_stock_transfers_append_only BEFORE DELETE OR UPDATE ON public.stock_transfers FOR EACH ROW EXECUTE FUNCTION public.forbid_update_delete('actor_account_id:null');


--
-- Name: stock_transfers trg_stock_transfers_append_only_truncate; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_stock_transfers_append_only_truncate BEFORE TRUNCATE ON public.stock_transfers FOR EACH STATEMENT EXECUTE FUNCTION public.forbid_update_delete();


--
-- Name: store trg_store__state_domain; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_store__state_domain BEFORE INSERT OR UPDATE OF state ON public.store FOR EACH ROW EXECUTE FUNCTION public.tg_state__domain_check('state', 'STORE');


--
-- Name: store_reviews trg_store_reviews__order_consistency; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_store_reviews__order_consistency BEFORE INSERT OR UPDATE ON public.store_reviews FOR EACH ROW EXECUTE FUNCTION public.tg_order_person_store__consistency();


--
-- Name: store_reviews trg_store_reviews_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_store_reviews_updated_at BEFORE UPDATE ON public.store_reviews FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();


--
-- Name: store trg_store_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_store_updated_at BEFORE UPDATE ON public.store FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();


--
-- Name: supplier_products trg_supplier_products__consistency_ins; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_supplier_products__consistency_ins BEFORE INSERT ON public.supplier_products FOR EACH ROW EXECUTE FUNCTION public.tg_supplier_products__consistency();


--
-- Name: supplier_products trg_supplier_products__consistency_upd; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_supplier_products__consistency_upd BEFORE UPDATE ON public.supplier_products FOR EACH ROW WHEN (((old.supplier_id IS DISTINCT FROM new.supplier_id) OR (old.product_id IS DISTINCT FROM new.product_id))) EXECUTE FUNCTION public.tg_supplier_products__consistency();


--
-- Name: supplier_products trg_supplier_products_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_supplier_products_updated_at BEFORE UPDATE ON public.supplier_products FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();


--
-- Name: suppliers trg_suppliers_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_suppliers_updated_at BEFORE UPDATE ON public.suppliers FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();


--
-- Name: types_accounts trg_types_accounts_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_types_accounts_updated_at BEFORE UPDATE ON public.types_accounts FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();


--
-- Name: units trg_units_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_units_updated_at BEFORE UPDATE ON public.units FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();


--
-- Name: vehicle_odometer_readings trg_vehicle_odometer_readings_append_only; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_vehicle_odometer_readings_append_only BEFORE DELETE OR UPDATE ON public.vehicle_odometer_readings FOR EACH ROW EXECUTE FUNCTION public.forbid_update_delete('is_suspect');


--
-- Name: versions trg_versions_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_versions_updated_at BEFORE UPDATE ON public.versions FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();


--
-- Name: events trg_events_append_only; Type: TRIGGER; Schema: tracking; Owner: -
--

CREATE TRIGGER trg_events_append_only BEFORE DELETE OR UPDATE ON tracking.events FOR EACH ROW EXECUTE FUNCTION public.forbid_update_delete();


--
-- Name: product_events trg_product_events_append_only; Type: TRIGGER; Schema: tracking; Owner: -
--

CREATE TRIGGER trg_product_events_append_only BEFORE DELETE OR UPDATE ON tracking.product_events FOR EACH ROW EXECUTE FUNCTION public.forbid_update_delete();


--
-- Name: search_events trg_search_events_append_only; Type: TRIGGER; Schema: tracking; Owner: -
--

CREATE TRIGGER trg_search_events_append_only BEFORE DELETE OR UPDATE ON tracking.search_events FOR EACH ROW EXECUTE FUNCTION public.forbid_update_delete();


--
-- Name: batch_runs fk_batch_runs__model_version_id; Type: FK CONSTRAINT; Schema: ml; Owner: -
--

ALTER TABLE ONLY ml.batch_runs
    ADD CONSTRAINT fk_batch_runs__model_version_id FOREIGN KEY (model_version_id) REFERENCES ml.model_versions(id) ON DELETE RESTRICT;


--
-- Name: model_versions fk_model_versions__model_id; Type: FK CONSTRAINT; Schema: ml; Owner: -
--

ALTER TABLE ONLY ml.model_versions
    ADD CONSTRAINT fk_model_versions__model_id FOREIGN KEY (model_id) REFERENCES ml.models(id) ON DELETE RESTRICT;


--
-- Name: model_versions fk_model_versions__training_dataset_id; Type: FK CONSTRAINT; Schema: ml; Owner: -
--

ALTER TABLE ONLY ml.model_versions
    ADD CONSTRAINT fk_model_versions__training_dataset_id FOREIGN KEY (training_dataset_id) REFERENCES ml.datasets(id) ON DELETE RESTRICT;


--
-- Name: prediction_outcomes fk_prediction_outcomes__predicted_at_prediction_id; Type: FK CONSTRAINT; Schema: ml; Owner: -
--

ALTER TABLE ONLY ml.prediction_outcomes
    ADD CONSTRAINT fk_prediction_outcomes__predicted_at_prediction_id FOREIGN KEY (predicted_at, prediction_id) REFERENCES ml.predictions(predicted_at, id) ON DELETE CASCADE;


--
-- Name: predictions fk_predictions__batch_run_id; Type: FK CONSTRAINT; Schema: ml; Owner: -
--

ALTER TABLE ml.predictions
    ADD CONSTRAINT fk_predictions__batch_run_id FOREIGN KEY (batch_run_id) REFERENCES ml.batch_runs(id) ON DELETE RESTRICT;


--
-- Name: predictions fk_predictions__model_version_id; Type: FK CONSTRAINT; Schema: ml; Owner: -
--

ALTER TABLE ml.predictions
    ADD CONSTRAINT fk_predictions__model_version_id FOREIGN KEY (model_version_id) REFERENCES ml.model_versions(id) ON DELETE RESTRICT;


--
-- Name: subject_pseudonyms fk_subject_pseudonyms__person_id; Type: FK CONSTRAINT; Schema: privacy; Owner: -
--

ALTER TABLE ONLY privacy.subject_pseudonyms
    ADD CONSTRAINT fk_subject_pseudonyms__person_id FOREIGN KEY (person_id) REFERENCES public.persons(id) ON DELETE CASCADE;


--
-- Name: account_deletion_requests account_deletion_requests_account_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.account_deletion_requests
    ADD CONSTRAINT account_deletion_requests_account_id_fkey FOREIGN KEY (account_id) REFERENCES public.accounts(id);


--
-- Name: account_deletion_requests account_deletion_requests_processed_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.account_deletion_requests
    ADD CONSTRAINT account_deletion_requests_processed_by_fkey FOREIGN KEY (processed_by) REFERENCES public.accounts(id);


--
-- Name: account_identities account_identities_account_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.account_identities
    ADD CONSTRAINT account_identities_account_id_fkey FOREIGN KEY (account_id) REFERENCES public.accounts(id);


--
-- Name: account_sessions account_sessions_account_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.account_sessions
    ADD CONSTRAINT account_sessions_account_id_fkey FOREIGN KEY (account_id) REFERENCES public.accounts(id);


--
-- Name: account_tokens account_tokens_account_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.account_tokens
    ADD CONSTRAINT account_tokens_account_id_fkey FOREIGN KEY (account_id) REFERENCES public.accounts(id);


--
-- Name: accounts accounts_id_person_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.accounts
    ADD CONSTRAINT accounts_id_person_fkey FOREIGN KEY (id_person) REFERENCES public.persons(id);


--
-- Name: accounts accounts_state_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.accounts
    ADD CONSTRAINT accounts_state_id_fkey FOREIGN KEY (state_id) REFERENCES public.states(id);


--
-- Name: accounts accounts_type_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.accounts
    ADD CONSTRAINT accounts_type_id_fkey FOREIGN KEY (type_id) REFERENCES public.types_accounts(id);


--
-- Name: ad_campaign_products ad_campaign_products_campaign_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ad_campaign_products
    ADD CONSTRAINT ad_campaign_products_campaign_id_fkey FOREIGN KEY (campaign_id) REFERENCES public.ad_campaigns(id) ON DELETE CASCADE;


--
-- Name: ad_campaign_products ad_campaign_products_product_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ad_campaign_products
    ADD CONSTRAINT ad_campaign_products_product_id_fkey FOREIGN KEY (product_id) REFERENCES public.products(id) ON DELETE RESTRICT;


--
-- Name: ad_campaigns ad_campaigns_created_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ad_campaigns
    ADD CONSTRAINT ad_campaigns_created_by_fkey FOREIGN KEY (created_by) REFERENCES public.accounts(id) ON DELETE RESTRICT;


--
-- Name: ad_campaigns ad_campaigns_store_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ad_campaigns
    ADD CONSTRAINT ad_campaigns_store_id_fkey FOREIGN KEY (store_id) REFERENCES public.store(id) ON DELETE RESTRICT;


--
-- Name: ad_events ad_events_campaign_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ad_events
    ADD CONSTRAINT ad_events_campaign_id_fkey FOREIGN KEY (campaign_id) REFERENCES public.ad_campaigns(id) ON DELETE CASCADE;


--
-- Name: ad_payments ad_payments_campaign_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ad_payments
    ADD CONSTRAINT ad_payments_campaign_id_fkey FOREIGN KEY (campaign_id) REFERENCES public.ad_campaigns(id) ON DELETE RESTRICT;


--
-- Name: ad_payments ad_payments_requested_by_account_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ad_payments
    ADD CONSTRAINT ad_payments_requested_by_account_id_fkey FOREIGN KEY (requested_by_account_id) REFERENCES public.accounts(id) ON DELETE SET NULL;


--
-- Name: alert_preferences alert_preferences_store_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.alert_preferences
    ADD CONSTRAINT alert_preferences_store_id_fkey FOREIGN KEY (store_id) REFERENCES public.store(id) ON DELETE CASCADE;


--
-- Name: analytics_model_runs analytics_model_runs_scope_store_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.analytics_model_runs
    ADD CONSTRAINT analytics_model_runs_scope_store_id_fkey FOREIGN KEY (scope_store_id) REFERENCES public.store(id) ON DELETE CASCADE;


--
-- Name: branches branches_location_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.branches
    ADD CONSTRAINT branches_location_id_fkey FOREIGN KEY (location_id) REFERENCES public.locations(id);


--
-- Name: branches branches_state_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.branches
    ADD CONSTRAINT branches_state_fkey FOREIGN KEY (state) REFERENCES public.states(id);


--
-- Name: branches branches_store_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.branches
    ADD CONSTRAINT branches_store_id_fkey FOREIGN KEY (store_id) REFERENCES public.store(id);


--
-- Name: claims claims_person_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.claims
    ADD CONSTRAINT claims_person_id_fkey FOREIGN KEY (person_id) REFERENCES public.persons(id);


--
-- Name: claims claims_state_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.claims
    ADD CONSTRAINT claims_state_id_fkey FOREIGN KEY (state_id) REFERENCES public.states(id);


--
-- Name: collaborators collaborators_collab_store_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.collaborators
    ADD CONSTRAINT collaborators_collab_store_id_fkey FOREIGN KEY (collab_store_id) REFERENCES public.store(id);


--
-- Name: collaborators collaborators_person_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.collaborators
    ADD CONSTRAINT collaborators_person_id_fkey FOREIGN KEY (person_id) REFERENCES public.persons(id);


--
-- Name: collaborators collaborators_state_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.collaborators
    ADD CONSTRAINT collaborators_state_fkey FOREIGN KEY (state) REFERENCES public.states(id);


--
-- Name: coverage_waitlist coverage_waitlist_notified_branch_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.coverage_waitlist
    ADD CONSTRAINT coverage_waitlist_notified_branch_id_fkey FOREIGN KEY (notified_branch_id) REFERENCES public.branches(id) ON DELETE SET NULL;


--
-- Name: audit_logs fk_audit_logs__account_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.audit_logs
    ADD CONSTRAINT fk_audit_logs__account_id FOREIGN KEY (account_id) REFERENCES public.accounts(id) ON DELETE SET NULL;


--
-- Name: branches_collaborators fk_branches_collaborators__branch_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.branches_collaborators
    ADD CONSTRAINT fk_branches_collaborators__branch_id FOREIGN KEY (branch_id) REFERENCES public.branches(id) ON DELETE CASCADE;


--
-- Name: branches_collaborators fk_branches_collaborators__collaborator_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.branches_collaborators
    ADD CONSTRAINT fk_branches_collaborators__collaborator_id FOREIGN KEY (collaborator_id) REFERENCES public.collaborators(id) ON DELETE CASCADE;


--
-- Name: cart_items fk_cart_items__cart_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cart_items
    ADD CONSTRAINT fk_cart_items__cart_id FOREIGN KEY (cart_id) REFERENCES public.carts(id) ON DELETE CASCADE;


--
-- Name: cart_items fk_cart_items__customer_vehicle_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cart_items
    ADD CONSTRAINT fk_cart_items__customer_vehicle_id FOREIGN KEY (customer_vehicle_id) REFERENCES public.customer_vehicles(id) ON DELETE SET NULL;


--
-- Name: cart_items fk_cart_items__inventory_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cart_items
    ADD CONSTRAINT fk_cart_items__inventory_id FOREIGN KEY (inventory_id) REFERENCES public.inventory(id) ON DELETE RESTRICT;


--
-- Name: carts fk_carts__converted_order_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.carts
    ADD CONSTRAINT fk_carts__converted_order_id FOREIGN KEY (converted_order_id) REFERENCES public.orders(id) ON DELETE RESTRICT;


--
-- Name: carts fk_carts__person_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.carts
    ADD CONSTRAINT fk_carts__person_id FOREIGN KEY (person_id) REFERENCES public.persons(id) ON DELETE RESTRICT;


--
-- Name: claims fk_claims__order_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.claims
    ADD CONSTRAINT fk_claims__order_id FOREIGN KEY (order_id) REFERENCES public.orders(id) ON DELETE SET NULL;


--
-- Name: claims fk_claims__store_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.claims
    ADD CONSTRAINT fk_claims__store_id FOREIGN KEY (store_id) REFERENCES public.store(id) ON DELETE SET NULL;


--
-- Name: customer_vehicles fk_customer_vehicles__make_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.customer_vehicles
    ADD CONSTRAINT fk_customer_vehicles__make_id FOREIGN KEY (make_id) REFERENCES public.make(id) ON DELETE RESTRICT;


--
-- Name: customer_vehicles fk_customer_vehicles__model_id_make_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.customer_vehicles
    ADD CONSTRAINT fk_customer_vehicles__model_id_make_id FOREIGN KEY (model_id, make_id) REFERENCES public.model(id, make_id) ON DELETE RESTRICT;


--
-- Name: customer_vehicles fk_customer_vehicles__person_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.customer_vehicles
    ADD CONSTRAINT fk_customer_vehicles__person_id FOREIGN KEY (person_id) REFERENCES public.persons(id) ON DELETE RESTRICT;


--
-- Name: customer_vehicles fk_customer_vehicles__version_id_model_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.customer_vehicles
    ADD CONSTRAINT fk_customer_vehicles__version_id_model_id FOREIGN KEY (version_id, model_id) REFERENCES public.versions(id, model_id) ON DELETE RESTRICT;


--
-- Name: geo_municipalities fk_geo_municipalities__department_code; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.geo_municipalities
    ADD CONSTRAINT fk_geo_municipalities__department_code FOREIGN KEY (department_code) REFERENCES public.geo_departments(code) ON DELETE RESTRICT;


--
-- Name: inventory fk_inventory__branch_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.inventory
    ADD CONSTRAINT fk_inventory__branch_id FOREIGN KEY (branch_id) REFERENCES public.branches(id) ON DELETE RESTRICT;


--
-- Name: inventory fk_inventory__product_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.inventory
    ADD CONSTRAINT fk_inventory__product_id FOREIGN KEY (product_id) REFERENCES public.products(id) ON DELETE RESTRICT;


--
-- Name: inventory_movements fk_inventory_movements__actor_account_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.inventory_movements
    ADD CONSTRAINT fk_inventory_movements__actor_account_id FOREIGN KEY (actor_account_id) REFERENCES public.accounts(id) ON DELETE SET NULL;


--
-- Name: inventory_movements fk_inventory_movements__inventory_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.inventory_movements
    ADD CONSTRAINT fk_inventory_movements__inventory_id FOREIGN KEY (inventory_id) REFERENCES public.inventory(id) ON DELETE RESTRICT;


--
-- Name: inventory_movements fk_inventory_movements__order_detail_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.inventory_movements
    ADD CONSTRAINT fk_inventory_movements__order_detail_id FOREIGN KEY (order_detail_id) REFERENCES public.order_details(id) ON DELETE RESTRICT;


--
-- Name: inventory_movements fk_inventory_movements__reason_code; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.inventory_movements
    ADD CONSTRAINT fk_inventory_movements__reason_code FOREIGN KEY (reason_code) REFERENCES public.inventory_movement_reasons(code) ON DELETE RESTRICT;


--
-- Name: inventory_price_history fk_inventory_price_history__branch_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.inventory_price_history
    ADD CONSTRAINT fk_inventory_price_history__branch_id FOREIGN KEY (branch_id) REFERENCES public.branches(id) ON DELETE RESTRICT;


--
-- Name: inventory_price_history fk_inventory_price_history__changed_by_account_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.inventory_price_history
    ADD CONSTRAINT fk_inventory_price_history__changed_by_account_id FOREIGN KEY (changed_by_account_id) REFERENCES public.accounts(id) ON DELETE SET NULL;


--
-- Name: inventory_price_history fk_inventory_price_history__inventory_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.inventory_price_history
    ADD CONSTRAINT fk_inventory_price_history__inventory_id FOREIGN KEY (inventory_id) REFERENCES public.inventory(id) ON DELETE RESTRICT;


--
-- Name: inventory_price_history fk_inventory_price_history__product_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.inventory_price_history
    ADD CONSTRAINT fk_inventory_price_history__product_id FOREIGN KEY (product_id) REFERENCES public.products(id) ON DELETE RESTRICT;


--
-- Name: inventory_price_history fk_inventory_price_history__store_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.inventory_price_history
    ADD CONSTRAINT fk_inventory_price_history__store_id FOREIGN KEY (store_id) REFERENCES public.store(id) ON DELETE RESTRICT;


--
-- Name: inventory_reorder_policies fk_inventory_reorder_policies__created_by_account_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.inventory_reorder_policies
    ADD CONSTRAINT fk_inventory_reorder_policies__created_by_account_id FOREIGN KEY (created_by_account_id) REFERENCES public.accounts(id) ON DELETE SET NULL;


--
-- Name: inventory_reorder_policies fk_inventory_reorder_policies__inventory_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.inventory_reorder_policies
    ADD CONSTRAINT fk_inventory_reorder_policies__inventory_id FOREIGN KEY (inventory_id) REFERENCES public.inventory(id) ON DELETE RESTRICT;


--
-- Name: inventory_reorder_policies fk_inventory_reorder_policies__model_version_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.inventory_reorder_policies
    ADD CONSTRAINT fk_inventory_reorder_policies__model_version_id FOREIGN KEY (model_version_id) REFERENCES ml.model_versions(id) ON DELETE RESTRICT;


--
-- Name: inventory_reorder_policies fk_inventory_reorder_policies__store_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.inventory_reorder_policies
    ADD CONSTRAINT fk_inventory_reorder_policies__store_id FOREIGN KEY (store_id) REFERENCES public.store(id) ON DELETE RESTRICT;


--
-- Name: locations fk_locations__municipality_code; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.locations
    ADD CONSTRAINT fk_locations__municipality_code FOREIGN KEY (municipality_code) REFERENCES public.geo_municipalities(code) ON DELETE RESTRICT;


--
-- Name: manufacturers fk_manufacturers__suggested_by_store_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.manufacturers
    ADD CONSTRAINT fk_manufacturers__suggested_by_store_id FOREIGN KEY (suggested_by_store_id) REFERENCES public.store(id) ON DELETE SET NULL;


--
-- Name: order_addresses fk_order_addresses__municipality_code; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.order_addresses
    ADD CONSTRAINT fk_order_addresses__municipality_code FOREIGN KEY (municipality_code) REFERENCES public.geo_municipalities(code) ON DELETE RESTRICT;


--
-- Name: order_addresses fk_order_addresses__order_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.order_addresses
    ADD CONSTRAINT fk_order_addresses__order_id FOREIGN KEY (order_id) REFERENCES public.orders(id) ON DELETE RESTRICT;


--
-- Name: order_attributions fk_order_attributions__order_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.order_attributions
    ADD CONSTRAINT fk_order_attributions__order_id FOREIGN KEY (order_id) REFERENCES public.orders(id) ON DELETE RESTRICT;


--
-- Name: order_details fk_order_details__category_id_snapshot; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.order_details
    ADD CONSTRAINT fk_order_details__category_id_snapshot FOREIGN KEY (category_id_snapshot) REFERENCES public.categories(id) ON DELETE RESTRICT;


--
-- Name: order_details fk_order_details__customer_vehicle_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.order_details
    ADD CONSTRAINT fk_order_details__customer_vehicle_id FOREIGN KEY (customer_vehicle_id) REFERENCES public.customer_vehicles(id) ON DELETE RESTRICT;


--
-- Name: order_details fk_order_details__inventory_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.order_details
    ADD CONSTRAINT fk_order_details__inventory_id FOREIGN KEY (inventory_id) REFERENCES public.inventory(id) ON DELETE RESTRICT;


--
-- Name: order_details fk_order_details__order_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.order_details
    ADD CONSTRAINT fk_order_details__order_id FOREIGN KEY (order_id) REFERENCES public.orders(id) ON DELETE RESTRICT;


--
-- Name: order_details fk_order_details__product_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.order_details
    ADD CONSTRAINT fk_order_details__product_id FOREIGN KEY (product_id) REFERENCES public.products(id) ON DELETE RESTRICT;


--
-- Name: order_details fk_order_details__promotion_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.order_details
    ADD CONSTRAINT fk_order_details__promotion_id FOREIGN KEY (promotion_id) REFERENCES public.promotions(id) ON DELETE RESTRICT;


--
-- Name: order_details fk_order_details__sale_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.order_details
    ADD CONSTRAINT fk_order_details__sale_id FOREIGN KEY (sale_id) REFERENCES public.sales(id) ON DELETE RESTRICT;


--
-- Name: order_status_history fk_order_status_history__actor_account_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.order_status_history
    ADD CONSTRAINT fk_order_status_history__actor_account_id FOREIGN KEY (actor_account_id) REFERENCES public.accounts(id) ON DELETE SET NULL;


--
-- Name: order_status_history fk_order_status_history__order_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.order_status_history
    ADD CONSTRAINT fk_order_status_history__order_id FOREIGN KEY (order_id) REFERENCES public.orders(id) ON DELETE RESTRICT;


--
-- Name: order_status_history fk_order_status_history__reason_code; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.order_status_history
    ADD CONSTRAINT fk_order_status_history__reason_code FOREIGN KEY (reason_code) REFERENCES public.cancellation_reasons(code) ON DELETE RESTRICT;


--
-- Name: orders fk_orders__cancellation_reason_code; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.orders
    ADD CONSTRAINT fk_orders__cancellation_reason_code FOREIGN KEY (cancellation_reason_code) REFERENCES public.cancellation_reasons(code) ON DELETE RESTRICT;


--
-- Name: payment_events fk_payment_events__from_status_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payment_events
    ADD CONSTRAINT fk_payment_events__from_status_id FOREIGN KEY (from_status_id) REFERENCES public.payment_statuses(id) ON DELETE RESTRICT;


--
-- Name: payment_events fk_payment_events__payment_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payment_events
    ADD CONSTRAINT fk_payment_events__payment_id FOREIGN KEY (payment_id) REFERENCES public.payments(id) ON DELETE RESTRICT;


--
-- Name: payment_risk_assessments fk_payment_risk_assessments__model_version_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payment_risk_assessments
    ADD CONSTRAINT fk_payment_risk_assessments__model_version_id FOREIGN KEY (model_version_id) REFERENCES ml.model_versions(id) ON DELETE RESTRICT;


--
-- Name: payment_risk_assessments fk_payment_risk_assessments__order_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payment_risk_assessments
    ADD CONSTRAINT fk_payment_risk_assessments__order_id FOREIGN KEY (order_id) REFERENCES public.orders(id) ON DELETE RESTRICT;


--
-- Name: payment_risk_assessments fk_payment_risk_assessments__payment_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payment_risk_assessments
    ADD CONSTRAINT fk_payment_risk_assessments__payment_id FOREIGN KEY (payment_id) REFERENCES public.payments(id) ON DELETE RESTRICT;


--
-- Name: payment_risk_assessments fk_payment_risk_assessments__reviewed_by_account_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payment_risk_assessments
    ADD CONSTRAINT fk_payment_risk_assessments__reviewed_by_account_id FOREIGN KEY (reviewed_by_account_id) REFERENCES public.accounts(id) ON DELETE SET NULL;


--
-- Name: payments fk_payments__order_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payments
    ADD CONSTRAINT fk_payments__order_id FOREIGN KEY (order_id) REFERENCES public.orders(id) ON DELETE RESTRICT;


--
-- Name: person_consents fk_person_consents__person_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.person_consents
    ADD CONSTRAINT fk_person_consents__person_id FOREIGN KEY (person_id) REFERENCES public.persons(id) ON DELETE RESTRICT;


--
-- Name: person_consents fk_person_consents__purpose_code; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.person_consents
    ADD CONSTRAINT fk_person_consents__purpose_code FOREIGN KEY (purpose_code) REFERENCES public.consent_purposes(code) ON DELETE RESTRICT;


--
-- Name: product_images fk_product_images__product_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.product_images
    ADD CONSTRAINT fk_product_images__product_id FOREIGN KEY (product_id) REFERENCES public.products(id) ON DELETE CASCADE;


--
-- Name: product_vehicle_rules fk_product_vehicle_rules__make_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.product_vehicle_rules
    ADD CONSTRAINT fk_product_vehicle_rules__make_id FOREIGN KEY (make_id) REFERENCES public.make(id);


--
-- Name: product_vehicle_rules fk_product_vehicle_rules__model_make; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.product_vehicle_rules
    ADD CONSTRAINT fk_product_vehicle_rules__model_make FOREIGN KEY (model_id, make_id) REFERENCES public.model(id, make_id);


--
-- Name: product_vehicle_rules fk_product_vehicle_rules__product_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.product_vehicle_rules
    ADD CONSTRAINT fk_product_vehicle_rules__product_id FOREIGN KEY (product_id) REFERENCES public.products(id) ON DELETE CASCADE;


--
-- Name: product_vehicle_rules fk_product_vehicle_rules__version_model; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.product_vehicle_rules
    ADD CONSTRAINT fk_product_vehicle_rules__version_model FOREIGN KEY (version_id, model_id) REFERENCES public.versions(id, model_id);


--
-- Name: purchase_order_items fk_purchase_order_items__inventory_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.purchase_order_items
    ADD CONSTRAINT fk_purchase_order_items__inventory_id FOREIGN KEY (inventory_id) REFERENCES public.inventory(id) ON DELETE RESTRICT;


--
-- Name: purchase_order_items fk_purchase_order_items__product_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.purchase_order_items
    ADD CONSTRAINT fk_purchase_order_items__product_id FOREIGN KEY (product_id) REFERENCES public.products(id) ON DELETE RESTRICT;


--
-- Name: purchase_order_items fk_purchase_order_items__purchase_order_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.purchase_order_items
    ADD CONSTRAINT fk_purchase_order_items__purchase_order_id FOREIGN KEY (purchase_order_id) REFERENCES public.purchase_orders(id) ON DELETE CASCADE;


--
-- Name: purchase_orders fk_purchase_orders__branch_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.purchase_orders
    ADD CONSTRAINT fk_purchase_orders__branch_id FOREIGN KEY (branch_id) REFERENCES public.branches(id) ON DELETE RESTRICT;


--
-- Name: purchase_orders fk_purchase_orders__created_by_account_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.purchase_orders
    ADD CONSTRAINT fk_purchase_orders__created_by_account_id FOREIGN KEY (created_by_account_id) REFERENCES public.accounts(id) ON DELETE SET NULL;


--
-- Name: purchase_orders fk_purchase_orders__store_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.purchase_orders
    ADD CONSTRAINT fk_purchase_orders__store_id FOREIGN KEY (store_id) REFERENCES public.store(id) ON DELETE RESTRICT;


--
-- Name: purchase_orders fk_purchase_orders__supplier_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.purchase_orders
    ADD CONSTRAINT fk_purchase_orders__supplier_id FOREIGN KEY (supplier_id) REFERENCES public.suppliers(id) ON DELETE RESTRICT;


--
-- Name: purchase_receipt_items fk_purchase_receipt_items__inventory_movement_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.purchase_receipt_items
    ADD CONSTRAINT fk_purchase_receipt_items__inventory_movement_id FOREIGN KEY (inventory_movement_id) REFERENCES public.inventory_movements(id) ON DELETE RESTRICT;


--
-- Name: purchase_receipt_items fk_purchase_receipt_items__purchase_order_item_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.purchase_receipt_items
    ADD CONSTRAINT fk_purchase_receipt_items__purchase_order_item_id FOREIGN KEY (purchase_order_item_id) REFERENCES public.purchase_order_items(id) ON DELETE RESTRICT;


--
-- Name: purchase_receipt_items fk_purchase_receipt_items__purchase_receipt_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.purchase_receipt_items
    ADD CONSTRAINT fk_purchase_receipt_items__purchase_receipt_id FOREIGN KEY (purchase_receipt_id) REFERENCES public.purchase_receipts(id) ON DELETE RESTRICT;


--
-- Name: purchase_receipts fk_purchase_receipts__branch_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.purchase_receipts
    ADD CONSTRAINT fk_purchase_receipts__branch_id FOREIGN KEY (branch_id) REFERENCES public.branches(id) ON DELETE RESTRICT;


--
-- Name: purchase_receipts fk_purchase_receipts__purchase_order_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.purchase_receipts
    ADD CONSTRAINT fk_purchase_receipts__purchase_order_id FOREIGN KEY (purchase_order_id) REFERENCES public.purchase_orders(id) ON DELETE RESTRICT;


--
-- Name: purchase_receipts fk_purchase_receipts__received_by_account_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.purchase_receipts
    ADD CONSTRAINT fk_purchase_receipts__received_by_account_id FOREIGN KEY (received_by_account_id) REFERENCES public.accounts(id) ON DELETE SET NULL;


--
-- Name: receipts fk_receipts__order_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.receipts
    ADD CONSTRAINT fk_receipts__order_id FOREIGN KEY (order_id) REFERENCES public.orders(id) ON DELETE RESTRICT;


--
-- Name: receipts fk_receipts__payment_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.receipts
    ADD CONSTRAINT fk_receipts__payment_id FOREIGN KEY (payment_id) REFERENCES public.payments(id) ON DELETE RESTRICT;


--
-- Name: return_request_items fk_return_request_items__inventory_movement_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.return_request_items
    ADD CONSTRAINT fk_return_request_items__inventory_movement_id FOREIGN KEY (inventory_movement_id) REFERENCES public.inventory_movements(id) ON DELETE RESTRICT;


--
-- Name: return_request_items fk_return_request_items__order_detail_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.return_request_items
    ADD CONSTRAINT fk_return_request_items__order_detail_id FOREIGN KEY (order_detail_id) REFERENCES public.order_details(id) ON DELETE RESTRICT;


--
-- Name: return_request_items fk_return_request_items__return_request_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.return_request_items
    ADD CONSTRAINT fk_return_request_items__return_request_id FOREIGN KEY (return_request_id) REFERENCES public.return_requests(id) ON DELETE CASCADE;


--
-- Name: return_requests fk_return_requests__claim_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.return_requests
    ADD CONSTRAINT fk_return_requests__claim_id FOREIGN KEY (claim_id) REFERENCES public.claims(id) ON DELETE SET NULL;


--
-- Name: return_requests fk_return_requests__customer_vehicle_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.return_requests
    ADD CONSTRAINT fk_return_requests__customer_vehicle_id FOREIGN KEY (customer_vehicle_id) REFERENCES public.customer_vehicles(id) ON DELETE SET NULL;


--
-- Name: return_requests fk_return_requests__order_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.return_requests
    ADD CONSTRAINT fk_return_requests__order_id FOREIGN KEY (order_id) REFERENCES public.orders(id) ON DELETE RESTRICT;


--
-- Name: return_requests fk_return_requests__person_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.return_requests
    ADD CONSTRAINT fk_return_requests__person_id FOREIGN KEY (person_id) REFERENCES public.persons(id) ON DELETE RESTRICT;


--
-- Name: return_requests fk_return_requests__reason_code; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.return_requests
    ADD CONSTRAINT fk_return_requests__reason_code FOREIGN KEY (reason_code) REFERENCES public.return_reasons(code) ON DELETE RESTRICT;


--
-- Name: return_requests fk_return_requests__resolved_by_account_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.return_requests
    ADD CONSTRAINT fk_return_requests__resolved_by_account_id FOREIGN KEY (resolved_by_account_id) REFERENCES public.accounts(id) ON DELETE SET NULL;


--
-- Name: return_requests fk_return_requests__sale_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.return_requests
    ADD CONSTRAINT fk_return_requests__sale_id FOREIGN KEY (sale_id) REFERENCES public.sales(id) ON DELETE RESTRICT;


--
-- Name: return_requests fk_return_requests__store_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.return_requests
    ADD CONSTRAINT fk_return_requests__store_id FOREIGN KEY (store_id) REFERENCES public.store(id) ON DELETE RESTRICT;


--
-- Name: return_status_history fk_return_status_history__actor_account_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.return_status_history
    ADD CONSTRAINT fk_return_status_history__actor_account_id FOREIGN KEY (actor_account_id) REFERENCES public.accounts(id) ON DELETE SET NULL;


--
-- Name: return_status_history fk_return_status_history__return_request_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.return_status_history
    ADD CONSTRAINT fk_return_status_history__return_request_id FOREIGN KEY (return_request_id) REFERENCES public.return_requests(id) ON DELETE RESTRICT;


--
-- Name: roles_collaborators fk_roles_collaborators__collaborator_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.roles_collaborators
    ADD CONSTRAINT fk_roles_collaborators__collaborator_id FOREIGN KEY (collaborator_id) REFERENCES public.collaborators(id) ON DELETE CASCADE;


--
-- Name: roles_collaborators fk_roles_collaborators__role_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.roles_collaborators
    ADD CONSTRAINT fk_roles_collaborators__role_id FOREIGN KEY (role_id) REFERENCES public.roles(id) ON DELETE CASCADE;


--
-- Name: roles_permissions fk_roles_permissions__permission_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.roles_permissions
    ADD CONSTRAINT fk_roles_permissions__permission_id FOREIGN KEY (permission_id) REFERENCES public.permissions(id) ON DELETE CASCADE;


--
-- Name: roles_permissions fk_roles_permissions__role_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.roles_permissions
    ADD CONSTRAINT fk_roles_permissions__role_id FOREIGN KEY (role_id) REFERENCES public.roles(id) ON DELETE CASCADE;


--
-- Name: sale_status_history fk_sale_status_history__actor_account_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sale_status_history
    ADD CONSTRAINT fk_sale_status_history__actor_account_id FOREIGN KEY (actor_account_id) REFERENCES public.accounts(id) ON DELETE SET NULL;


--
-- Name: sale_status_history fk_sale_status_history__reason_code; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sale_status_history
    ADD CONSTRAINT fk_sale_status_history__reason_code FOREIGN KEY (reason_code) REFERENCES public.cancellation_reasons(code) ON DELETE RESTRICT;


--
-- Name: sale_status_history fk_sale_status_history__sale_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sale_status_history
    ADD CONSTRAINT fk_sale_status_history__sale_id FOREIGN KEY (sale_id) REFERENCES public.sales(id) ON DELETE RESTRICT;


--
-- Name: sale_status_history fk_sale_status_history__store_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sale_status_history
    ADD CONSTRAINT fk_sale_status_history__store_id FOREIGN KEY (store_id) REFERENCES public.store(id) ON DELETE RESTRICT;


--
-- Name: sales fk_sales__branch_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sales
    ADD CONSTRAINT fk_sales__branch_id FOREIGN KEY (branch_id) REFERENCES public.branches(id) ON DELETE RESTRICT;


--
-- Name: sales fk_sales__cancellation_reason_code; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sales
    ADD CONSTRAINT fk_sales__cancellation_reason_code FOREIGN KEY (cancellation_reason_code) REFERENCES public.cancellation_reasons(code) ON DELETE RESTRICT;


--
-- Name: sales fk_sales__order_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sales
    ADD CONSTRAINT fk_sales__order_id FOREIGN KEY (order_id) REFERENCES public.orders(id) ON DELETE RESTRICT;


--
-- Name: seller_application_documents fk_seller_application_documents__application_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.seller_application_documents
    ADD CONSTRAINT fk_seller_application_documents__application_id FOREIGN KEY (application_id) REFERENCES public.seller_applications(id) ON DELETE RESTRICT;


--
-- Name: seller_applications fk_seller_applications__plan_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.seller_applications
    ADD CONSTRAINT fk_seller_applications__plan_id FOREIGN KEY (plan_id) REFERENCES public.seller_plans(id) ON DELETE RESTRICT;


--
-- Name: seller_applications fk_seller_applications__reviewed_by; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.seller_applications
    ADD CONSTRAINT fk_seller_applications__reviewed_by FOREIGN KEY (reviewed_by) REFERENCES public.accounts(id) ON DELETE SET NULL;


--
-- Name: seller_applications fk_seller_applications__selected_plan_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.seller_applications
    ADD CONSTRAINT fk_seller_applications__selected_plan_id FOREIGN KEY (selected_plan_id) REFERENCES public.seller_plans(id) ON DELETE RESTRICT;


--
-- Name: seller_applications fk_seller_applications__store_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.seller_applications
    ADD CONSTRAINT fk_seller_applications__store_id FOREIGN KEY (store_id) REFERENCES public.store(id) ON DELETE RESTRICT;


--
-- Name: seller_payments fk_seller_payments__application_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.seller_payments
    ADD CONSTRAINT fk_seller_payments__application_id FOREIGN KEY (application_id) REFERENCES public.seller_applications(id) ON DELETE RESTRICT;


--
-- Name: seller_payments fk_seller_payments__plan_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.seller_payments
    ADD CONSTRAINT fk_seller_payments__plan_id FOREIGN KEY (plan_id) REFERENCES public.seller_plans(id) ON DELETE RESTRICT;


--
-- Name: seller_subscription_events fk_seller_subscription_events__actor; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.seller_subscription_events
    ADD CONSTRAINT fk_seller_subscription_events__actor FOREIGN KEY (actor_account_id) REFERENCES public.accounts(id) ON DELETE SET NULL;


--
-- Name: seller_subscription_events fk_seller_subscription_events__application; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.seller_subscription_events
    ADD CONSTRAINT fk_seller_subscription_events__application FOREIGN KEY (application_id) REFERENCES public.seller_applications(id);


--
-- Name: seller_subscription_events fk_seller_subscription_events__payment; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.seller_subscription_events
    ADD CONSTRAINT fk_seller_subscription_events__payment FOREIGN KEY (payment_id) REFERENCES public.seller_payments(id);


--
-- Name: seller_subscription_events fk_seller_subscription_events__plan; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.seller_subscription_events
    ADD CONSTRAINT fk_seller_subscription_events__plan FOREIGN KEY (plan_id) REFERENCES public.seller_plans(id);


--
-- Name: seller_subscription_events fk_seller_subscription_events__previous_plan; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.seller_subscription_events
    ADD CONSTRAINT fk_seller_subscription_events__previous_plan FOREIGN KEY (previous_plan_id) REFERENCES public.seller_plans(id);


--
-- Name: seller_subscription_events fk_seller_subscription_events__store; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.seller_subscription_events
    ADD CONSTRAINT fk_seller_subscription_events__store FOREIGN KEY (store_id) REFERENCES public.store(id);


--
-- Name: shipment_events fk_shipment_events__actor_account_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.shipment_events
    ADD CONSTRAINT fk_shipment_events__actor_account_id FOREIGN KEY (actor_account_id) REFERENCES public.accounts(id) ON DELETE SET NULL;


--
-- Name: shipment_events fk_shipment_events__from_status_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.shipment_events
    ADD CONSTRAINT fk_shipment_events__from_status_id FOREIGN KEY (from_status_id) REFERENCES public.shipment_statuses(id) ON DELETE RESTRICT;


--
-- Name: shipment_events fk_shipment_events__municipality_code; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.shipment_events
    ADD CONSTRAINT fk_shipment_events__municipality_code FOREIGN KEY (municipality_code) REFERENCES public.geo_municipalities(code) ON DELETE RESTRICT;


--
-- Name: shipment_events fk_shipment_events__shipment_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.shipment_events
    ADD CONSTRAINT fk_shipment_events__shipment_id FOREIGN KEY (shipment_id) REFERENCES public.shipments(id) ON DELETE RESTRICT;


--
-- Name: shipments fk_shipments__destination_municipality_code; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.shipments
    ADD CONSTRAINT fk_shipments__destination_municipality_code FOREIGN KEY (destination_municipality_code) REFERENCES public.geo_municipalities(code) ON DELETE RESTRICT;


--
-- Name: shipments fk_shipments__origin_municipality_code; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.shipments
    ADD CONSTRAINT fk_shipments__origin_municipality_code FOREIGN KEY (origin_municipality_code) REFERENCES public.geo_municipalities(code) ON DELETE RESTRICT;


--
-- Name: shipments fk_shipments__sale_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.shipments
    ADD CONSTRAINT fk_shipments__sale_id FOREIGN KEY (sale_id) REFERENCES public.sales(id) ON DELETE RESTRICT;


--
-- Name: state_domains fk_state_domains__state_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.state_domains
    ADD CONSTRAINT fk_state_domains__state_id FOREIGN KEY (state_id) REFERENCES public.states(id) ON DELETE CASCADE;


--
-- Name: stock_reservations fk_stock_reservations__cart_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.stock_reservations
    ADD CONSTRAINT fk_stock_reservations__cart_id FOREIGN KEY (cart_id) REFERENCES public.carts(id) ON DELETE SET NULL;


--
-- Name: stock_reservations fk_stock_reservations__inventory_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.stock_reservations
    ADD CONSTRAINT fk_stock_reservations__inventory_id FOREIGN KEY (inventory_id) REFERENCES public.inventory(id) ON DELETE RESTRICT;


--
-- Name: stock_reservations fk_stock_reservations__order_detail_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.stock_reservations
    ADD CONSTRAINT fk_stock_reservations__order_detail_id FOREIGN KEY (order_detail_id) REFERENCES public.order_details(id) ON DELETE RESTRICT;


--
-- Name: stock_transfer_items fk_stock_transfer_items__from_inventory_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.stock_transfer_items
    ADD CONSTRAINT fk_stock_transfer_items__from_inventory_id FOREIGN KEY (from_inventory_id) REFERENCES public.inventory(id) ON DELETE RESTRICT;


--
-- Name: stock_transfer_items fk_stock_transfer_items__product_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.stock_transfer_items
    ADD CONSTRAINT fk_stock_transfer_items__product_id FOREIGN KEY (product_id) REFERENCES public.products(id) ON DELETE RESTRICT;


--
-- Name: stock_transfer_items fk_stock_transfer_items__to_inventory_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.stock_transfer_items
    ADD CONSTRAINT fk_stock_transfer_items__to_inventory_id FOREIGN KEY (to_inventory_id) REFERENCES public.inventory(id) ON DELETE RESTRICT;


--
-- Name: stock_transfer_items fk_stock_transfer_items__transfer_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.stock_transfer_items
    ADD CONSTRAINT fk_stock_transfer_items__transfer_id FOREIGN KEY (transfer_id) REFERENCES public.stock_transfers(id) ON DELETE RESTRICT;


--
-- Name: stock_transfers fk_stock_transfers__actor_account_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.stock_transfers
    ADD CONSTRAINT fk_stock_transfers__actor_account_id FOREIGN KEY (actor_account_id) REFERENCES public.accounts(id) ON DELETE SET NULL;


--
-- Name: stock_transfers fk_stock_transfers__from_branch_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.stock_transfers
    ADD CONSTRAINT fk_stock_transfers__from_branch_id FOREIGN KEY (from_branch_id) REFERENCES public.branches(id) ON DELETE RESTRICT;


--
-- Name: stock_transfers fk_stock_transfers__store_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.stock_transfers
    ADD CONSTRAINT fk_stock_transfers__store_id FOREIGN KEY (store_id) REFERENCES public.store(id) ON DELETE RESTRICT;


--
-- Name: stock_transfers fk_stock_transfers__to_branch_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.stock_transfers
    ADD CONSTRAINT fk_stock_transfers__to_branch_id FOREIGN KEY (to_branch_id) REFERENCES public.branches(id) ON DELETE RESTRICT;


--
-- Name: supplier_products fk_supplier_products__product_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.supplier_products
    ADD CONSTRAINT fk_supplier_products__product_id FOREIGN KEY (product_id) REFERENCES public.products(id) ON DELETE CASCADE;


--
-- Name: supplier_products fk_supplier_products__supplier_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.supplier_products
    ADD CONSTRAINT fk_supplier_products__supplier_id FOREIGN KEY (supplier_id) REFERENCES public.suppliers(id) ON DELETE CASCADE;


--
-- Name: suppliers fk_suppliers__municipality_code; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.suppliers
    ADD CONSTRAINT fk_suppliers__municipality_code FOREIGN KEY (municipality_code) REFERENCES public.geo_municipalities(code) ON DELETE RESTRICT;


--
-- Name: suppliers fk_suppliers__store_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.suppliers
    ADD CONSTRAINT fk_suppliers__store_id FOREIGN KEY (store_id) REFERENCES public.store(id) ON DELETE RESTRICT;


--
-- Name: vehicle_odometer_readings fk_vehicle_odometer_readings__customer_vehicle_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.vehicle_odometer_readings
    ADD CONSTRAINT fk_vehicle_odometer_readings__customer_vehicle_id FOREIGN KEY (customer_vehicle_id) REFERENCES public.customer_vehicles(id) ON DELETE CASCADE;


--
-- Name: login_attempts login_attempts_account_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.login_attempts
    ADD CONSTRAINT login_attempts_account_id_fkey FOREIGN KEY (account_id) REFERENCES public.accounts(id);


--
-- Name: marketplace_searches marketplace_searches_category_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.marketplace_searches
    ADD CONSTRAINT marketplace_searches_category_id_fkey FOREIGN KEY (category_id) REFERENCES public.categories(id) ON DELETE SET NULL;


--
-- Name: marketplace_searches marketplace_searches_make_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.marketplace_searches
    ADD CONSTRAINT marketplace_searches_make_id_fkey FOREIGN KEY (make_id) REFERENCES public.make(id) ON DELETE SET NULL;


--
-- Name: marketplace_searches marketplace_searches_model_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.marketplace_searches
    ADD CONSTRAINT marketplace_searches_model_id_fkey FOREIGN KEY (model_id) REFERENCES public.model(id) ON DELETE SET NULL;


--
-- Name: marketplace_searches marketplace_searches_version_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.marketplace_searches
    ADD CONSTRAINT marketplace_searches_version_id_fkey FOREIGN KEY (version_id) REFERENCES public.versions(id) ON DELETE SET NULL;


--
-- Name: model model_make_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.model
    ADD CONSTRAINT model_make_id_fkey FOREIGN KEY (make_id) REFERENCES public.make(id);


--
-- Name: notifications notifications_account_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.notifications
    ADD CONSTRAINT notifications_account_id_fkey FOREIGN KEY (account_id) REFERENCES public.accounts(id);


--
-- Name: order_invoices order_invoices_sale_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.order_invoices
    ADD CONSTRAINT order_invoices_sale_id_fkey FOREIGN KEY (sale_id) REFERENCES public.sales(id);


--
-- Name: order_invoices order_invoices_uploaded_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.order_invoices
    ADD CONSTRAINT order_invoices_uploaded_by_fkey FOREIGN KEY (uploaded_by) REFERENCES public.accounts(id);


--
-- Name: orders orders_person_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.orders
    ADD CONSTRAINT orders_person_id_fkey FOREIGN KEY (person_id) REFERENCES public.persons(id);


--
-- Name: orders orders_state_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.orders
    ADD CONSTRAINT orders_state_id_fkey FOREIGN KEY (state_id) REFERENCES public.states(id);


--
-- Name: payment_events payment_events_payment_status_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payment_events
    ADD CONSTRAINT payment_events_payment_status_id_fkey FOREIGN KEY (payment_status_id) REFERENCES public.payment_statuses(id);


--
-- Name: payments payments_payment_method_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payments
    ADD CONSTRAINT payments_payment_method_id_fkey FOREIGN KEY (payment_method_id) REFERENCES public.payment_methods(id);


--
-- Name: payments payments_payment_status_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payments
    ADD CONSTRAINT payments_payment_status_id_fkey FOREIGN KEY (payment_status_id) REFERENCES public.payment_statuses(id);


--
-- Name: person_addresses person_addresses_location_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.person_addresses
    ADD CONSTRAINT person_addresses_location_id_fkey FOREIGN KEY (location_id) REFERENCES public.locations(id);


--
-- Name: person_addresses person_addresses_person_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.person_addresses
    ADD CONSTRAINT person_addresses_person_id_fkey FOREIGN KEY (person_id) REFERENCES public.persons(id);


--
-- Name: platform_role_permissions platform_role_permissions_permission_code_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.platform_role_permissions
    ADD CONSTRAINT platform_role_permissions_permission_code_fkey FOREIGN KEY (permission_code) REFERENCES public.platform_permissions(code) ON DELETE CASCADE;


--
-- Name: platform_role_permissions platform_role_permissions_role_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.platform_role_permissions
    ADD CONSTRAINT platform_role_permissions_role_id_fkey FOREIGN KEY (role_id) REFERENCES public.platform_roles(id) ON DELETE CASCADE;


--
-- Name: platform_staff platform_staff_account_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.platform_staff
    ADD CONSTRAINT platform_staff_account_id_fkey FOREIGN KEY (account_id) REFERENCES public.accounts(id);


--
-- Name: platform_staff platform_staff_created_by_account_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.platform_staff
    ADD CONSTRAINT platform_staff_created_by_account_id_fkey FOREIGN KEY (created_by_account_id) REFERENCES public.accounts(id);


--
-- Name: platform_staff platform_staff_role_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.platform_staff
    ADD CONSTRAINT platform_staff_role_id_fkey FOREIGN KEY (role_id) REFERENCES public.platform_roles(id);


--
-- Name: product_associations product_associations_antecedent_product_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.product_associations
    ADD CONSTRAINT product_associations_antecedent_product_id_fkey FOREIGN KEY (antecedent_product_id) REFERENCES public.products(id) ON DELETE CASCADE;


--
-- Name: product_associations product_associations_consequent_product_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.product_associations
    ADD CONSTRAINT product_associations_consequent_product_id_fkey FOREIGN KEY (consequent_product_id) REFERENCES public.products(id) ON DELETE CASCADE;


--
-- Name: product_associations product_associations_store_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.product_associations
    ADD CONSTRAINT product_associations_store_id_fkey FOREIGN KEY (store_id) REFERENCES public.store(id) ON DELETE CASCADE;


--
-- Name: product_questions product_questions_answered_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.product_questions
    ADD CONSTRAINT product_questions_answered_by_fkey FOREIGN KEY (answered_by) REFERENCES public.accounts(id) ON DELETE SET NULL;


--
-- Name: product_questions product_questions_person_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.product_questions
    ADD CONSTRAINT product_questions_person_id_fkey FOREIGN KEY (person_id) REFERENCES public.persons(id) ON DELETE RESTRICT;


--
-- Name: product_questions product_questions_product_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.product_questions
    ADD CONSTRAINT product_questions_product_id_fkey FOREIGN KEY (product_id) REFERENCES public.products(id) ON DELETE RESTRICT;


--
-- Name: product_questions product_questions_store_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.product_questions
    ADD CONSTRAINT product_questions_store_id_fkey FOREIGN KEY (store_id) REFERENCES public.store(id) ON DELETE RESTRICT;


--
-- Name: product_review_aspects product_review_aspects_review_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.product_review_aspects
    ADD CONSTRAINT product_review_aspects_review_id_fkey FOREIGN KEY (review_id) REFERENCES public.product_reviews(id) ON DELETE CASCADE;


--
-- Name: product_reviews product_reviews_order_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.product_reviews
    ADD CONSTRAINT product_reviews_order_id_fkey FOREIGN KEY (order_id) REFERENCES public.orders(id) ON DELETE RESTRICT;


--
-- Name: product_reviews product_reviews_person_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.product_reviews
    ADD CONSTRAINT product_reviews_person_id_fkey FOREIGN KEY (person_id) REFERENCES public.persons(id) ON DELETE RESTRICT;


--
-- Name: product_reviews product_reviews_product_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.product_reviews
    ADD CONSTRAINT product_reviews_product_id_fkey FOREIGN KEY (product_id) REFERENCES public.products(id) ON DELETE RESTRICT;


--
-- Name: product_reviews product_reviews_replied_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.product_reviews
    ADD CONSTRAINT product_reviews_replied_by_fkey FOREIGN KEY (replied_by) REFERENCES public.accounts(id) ON DELETE SET NULL;


--
-- Name: product_reviews product_reviews_store_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.product_reviews
    ADD CONSTRAINT product_reviews_store_id_fkey FOREIGN KEY (store_id) REFERENCES public.store(id) ON DELETE RESTRICT;


--
-- Name: products products_category_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.products
    ADD CONSTRAINT products_category_id_fkey FOREIGN KEY (category_id) REFERENCES public.categories(id);


--
-- Name: products products_manufacturer_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.products
    ADD CONSTRAINT products_manufacturer_id_fkey FOREIGN KEY (manufacturer_id) REFERENCES public.manufacturers(id);


--
-- Name: products products_state_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.products
    ADD CONSTRAINT products_state_id_fkey FOREIGN KEY (state_id) REFERENCES public.states(id);


--
-- Name: products products_store_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.products
    ADD CONSTRAINT products_store_id_fkey FOREIGN KEY (store_id) REFERENCES public.store(id);


--
-- Name: promotion_exposures promotion_exposures_person_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.promotion_exposures
    ADD CONSTRAINT promotion_exposures_person_id_fkey FOREIGN KEY (person_id) REFERENCES public.persons(id) ON DELETE SET NULL;


--
-- Name: promotion_exposures promotion_exposures_product_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.promotion_exposures
    ADD CONSTRAINT promotion_exposures_product_id_fkey FOREIGN KEY (product_id) REFERENCES public.products(id) ON DELETE CASCADE;


--
-- Name: promotion_exposures promotion_exposures_promotion_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.promotion_exposures
    ADD CONSTRAINT promotion_exposures_promotion_id_fkey FOREIGN KEY (promotion_id) REFERENCES public.promotions(id) ON DELETE CASCADE;


--
-- Name: promotions promotions_store_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.promotions
    ADD CONSTRAINT promotions_store_id_fkey FOREIGN KEY (store_id) REFERENCES public.store(id);


--
-- Name: review_reminders review_reminders_sale_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.review_reminders
    ADD CONSTRAINT review_reminders_sale_id_fkey FOREIGN KEY (sale_id) REFERENCES public.sales(id);


--
-- Name: roles roles_store_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.roles
    ADD CONSTRAINT roles_store_id_fkey FOREIGN KEY (store_id) REFERENCES public.store(id);


--
-- Name: sales sales_state_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sales
    ADD CONSTRAINT sales_state_id_fkey FOREIGN KEY (state_id) REFERENCES public.states(id);


--
-- Name: search_clicks search_clicks_product_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.search_clicks
    ADD CONSTRAINT search_clicks_product_id_fkey FOREIGN KEY (product_id) REFERENCES public.products(id) ON DELETE CASCADE;


--
-- Name: search_clicks search_clicks_search_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.search_clicks
    ADD CONSTRAINT search_clicks_search_id_fkey FOREIGN KEY (search_id) REFERENCES public.marketplace_searches(id) ON DELETE CASCADE;


--
-- Name: search_listings search_listings_branch_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.search_listings
    ADD CONSTRAINT search_listings_branch_id_fkey FOREIGN KEY (branch_id) REFERENCES public.branches(id) ON DELETE CASCADE;


--
-- Name: search_listings search_listings_product_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.search_listings
    ADD CONSTRAINT search_listings_product_id_fkey FOREIGN KEY (product_id) REFERENCES public.products(id) ON DELETE CASCADE;


--
-- Name: search_listings search_listings_store_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.search_listings
    ADD CONSTRAINT search_listings_store_id_fkey FOREIGN KEY (store_id) REFERENCES public.store(id);


--
-- Name: search_query_category search_query_category_category_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.search_query_category
    ADD CONSTRAINT search_query_category_category_id_fkey FOREIGN KEY (category_id) REFERENCES public.categories(id) ON DELETE CASCADE;


--
-- Name: search_services search_services_branch_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.search_services
    ADD CONSTRAINT search_services_branch_id_fkey FOREIGN KEY (branch_id) REFERENCES public.branches(id) ON DELETE CASCADE;


--
-- Name: search_services search_services_service_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.search_services
    ADD CONSTRAINT search_services_service_id_fkey FOREIGN KEY (service_id) REFERENCES public.store_services(id) ON DELETE CASCADE;


--
-- Name: search_services search_services_store_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.search_services
    ADD CONSTRAINT search_services_store_id_fkey FOREIGN KEY (store_id) REFERENCES public.store(id) ON DELETE CASCADE;


--
-- Name: seller_applications seller_applications_applicant_account_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.seller_applications
    ADD CONSTRAINT seller_applications_applicant_account_id_fkey FOREIGN KEY (applicant_account_id) REFERENCES public.accounts(id);


--
-- Name: seller_collaborator_invitations seller_collaborator_invitations_invited_by_account_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.seller_collaborator_invitations
    ADD CONSTRAINT seller_collaborator_invitations_invited_by_account_id_fkey FOREIGN KEY (invited_by_account_id) REFERENCES public.accounts(id);


--
-- Name: seller_collaborator_invitations seller_collaborator_invitations_role_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.seller_collaborator_invitations
    ADD CONSTRAINT seller_collaborator_invitations_role_id_fkey FOREIGN KEY (role_id) REFERENCES public.roles(id);


--
-- Name: seller_collaborator_invitations seller_collaborator_invitations_store_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.seller_collaborator_invitations
    ADD CONSTRAINT seller_collaborator_invitations_store_id_fkey FOREIGN KEY (store_id) REFERENCES public.store(id);


--
-- Name: seller_payments seller_payments_requested_by_account_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.seller_payments
    ADD CONSTRAINT seller_payments_requested_by_account_id_fkey FOREIGN KEY (requested_by_account_id) REFERENCES public.accounts(id) ON DELETE SET NULL;


--
-- Name: service_bookings service_bookings_account_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.service_bookings
    ADD CONSTRAINT service_bookings_account_id_fkey FOREIGN KEY (account_id) REFERENCES public.accounts(id);


--
-- Name: service_bookings service_bookings_branch_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.service_bookings
    ADD CONSTRAINT service_bookings_branch_id_fkey FOREIGN KEY (branch_id) REFERENCES public.branches(id);


--
-- Name: service_bookings service_bookings_promotion_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.service_bookings
    ADD CONSTRAINT service_bookings_promotion_id_fkey FOREIGN KEY (promotion_id) REFERENCES public.promotions(id);


--
-- Name: service_bookings service_bookings_service_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.service_bookings
    ADD CONSTRAINT service_bookings_service_id_fkey FOREIGN KEY (service_id) REFERENCES public.store_services(id);


--
-- Name: service_bookings service_bookings_store_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.service_bookings
    ADD CONSTRAINT service_bookings_store_id_fkey FOREIGN KEY (store_id) REFERENCES public.store(id);


--
-- Name: shipment_events shipment_events_shipment_status_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.shipment_events
    ADD CONSTRAINT shipment_events_shipment_status_id_fkey FOREIGN KEY (shipment_status_id) REFERENCES public.shipment_statuses(id);


--
-- Name: shipments shipments_shipment_status_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.shipments
    ADD CONSTRAINT shipments_shipment_status_id_fkey FOREIGN KEY (shipment_status_id) REFERENCES public.shipment_statuses(id);


--
-- Name: store_alerts store_alerts_store_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.store_alerts
    ADD CONSTRAINT store_alerts_store_id_fkey FOREIGN KEY (store_id) REFERENCES public.store(id) ON DELETE CASCADE;


--
-- Name: store_review_aspects store_review_aspects_review_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.store_review_aspects
    ADD CONSTRAINT store_review_aspects_review_id_fkey FOREIGN KEY (review_id) REFERENCES public.store_reviews(id) ON DELETE CASCADE;


--
-- Name: store_reviews store_reviews_order_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.store_reviews
    ADD CONSTRAINT store_reviews_order_id_fkey FOREIGN KEY (order_id) REFERENCES public.orders(id);


--
-- Name: store_reviews store_reviews_person_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.store_reviews
    ADD CONSTRAINT store_reviews_person_id_fkey FOREIGN KEY (person_id) REFERENCES public.persons(id);


--
-- Name: store_reviews store_reviews_replied_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.store_reviews
    ADD CONSTRAINT store_reviews_replied_by_fkey FOREIGN KEY (replied_by) REFERENCES public.accounts(id) ON DELETE SET NULL;


--
-- Name: store_reviews store_reviews_store_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.store_reviews
    ADD CONSTRAINT store_reviews_store_id_fkey FOREIGN KEY (store_id) REFERENCES public.store(id);


--
-- Name: store_service_branches store_service_branches_branch_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.store_service_branches
    ADD CONSTRAINT store_service_branches_branch_id_fkey FOREIGN KEY (branch_id) REFERENCES public.branches(id) ON DELETE CASCADE;


--
-- Name: store_service_branches store_service_branches_service_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.store_service_branches
    ADD CONSTRAINT store_service_branches_service_id_fkey FOREIGN KEY (service_id) REFERENCES public.store_services(id) ON DELETE CASCADE;


--
-- Name: store_services store_services_store_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.store_services
    ADD CONSTRAINT store_services_store_id_fkey FOREIGN KEY (store_id) REFERENCES public.store(id);


--
-- Name: store store_state_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.store
    ADD CONSTRAINT store_state_fkey FOREIGN KEY (state) REFERENCES public.states(id);


--
-- Name: store_visibility_events store_visibility_events_branch_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.store_visibility_events
    ADD CONSTRAINT store_visibility_events_branch_id_fkey FOREIGN KEY (branch_id) REFERENCES public.branches(id);


--
-- Name: store_visibility_events store_visibility_events_product_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.store_visibility_events
    ADD CONSTRAINT store_visibility_events_product_id_fkey FOREIGN KEY (product_id) REFERENCES public.products(id);


--
-- Name: store_visibility_events store_visibility_events_service_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.store_visibility_events
    ADD CONSTRAINT store_visibility_events_service_id_fkey FOREIGN KEY (service_id) REFERENCES public.store_services(id);


--
-- Name: store_visibility_events store_visibility_events_store_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.store_visibility_events
    ADD CONSTRAINT store_visibility_events_store_id_fkey FOREIGN KEY (store_id) REFERENCES public.store(id);


--
-- Name: traffic_events traffic_events_account_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.traffic_events
    ADD CONSTRAINT traffic_events_account_id_fkey FOREIGN KEY (account_id) REFERENCES public.accounts(id);


--
-- Name: versions versions_model_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.versions
    ADD CONSTRAINT versions_model_id_fkey FOREIGN KEY (model_id) REFERENCES public.model(id);


--
-- Name: events fk_events__event_name; Type: FK CONSTRAINT; Schema: tracking; Owner: -
--

ALTER TABLE tracking.events
    ADD CONSTRAINT fk_events__event_name FOREIGN KEY (event_name) REFERENCES tracking.event_definitions(event_name) ON DELETE RESTRICT;


--
-- Name: dim_date; Type: ROW SECURITY; Schema: analytics; Owner: -
--

ALTER TABLE analytics.dim_date ENABLE ROW LEVEL SECURITY;

--
-- Name: fact_order_fulfillment; Type: ROW SECURITY; Schema: analytics; Owner: -
--

ALTER TABLE analytics.fact_order_fulfillment ENABLE ROW LEVEL SECURITY;

--
-- Name: fact_returns_daily; Type: ROW SECURITY; Schema: analytics; Owner: -
--

ALTER TABLE analytics.fact_returns_daily ENABLE ROW LEVEL SECURITY;

--
-- Name: fact_sales_daily; Type: ROW SECURITY; Schema: analytics; Owner: -
--

ALTER TABLE analytics.fact_sales_daily ENABLE ROW LEVEL SECURITY;

--
-- Name: fact_search_funnel_daily; Type: ROW SECURITY; Schema: analytics; Owner: -
--

ALTER TABLE analytics.fact_search_funnel_daily ENABLE ROW LEVEL SECURITY;

--
-- Name: fact_unmet_demand_daily; Type: ROW SECURITY; Schema: analytics; Owner: -
--

ALTER TABLE analytics.fact_unmet_demand_daily ENABLE ROW LEVEL SECURITY;

--
-- Name: fact_vehicle_demand_daily; Type: ROW SECURITY; Schema: analytics; Owner: -
--

ALTER TABLE analytics.fact_vehicle_demand_daily ENABLE ROW LEVEL SECURITY;

--
-- Name: holidays; Type: ROW SECURITY; Schema: analytics; Owner: -
--

ALTER TABLE analytics.holidays ENABLE ROW LEVEL SECURITY;

--
-- Name: account_deletion_requests; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.account_deletion_requests ENABLE ROW LEVEL SECURITY;

--
-- Name: account_identities; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.account_identities ENABLE ROW LEVEL SECURITY;

--
-- Name: account_sessions; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.account_sessions ENABLE ROW LEVEL SECURITY;

--
-- Name: account_tokens; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.account_tokens ENABLE ROW LEVEL SECURITY;

--
-- Name: accounts; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.accounts ENABLE ROW LEVEL SECURITY;

--
-- Name: ad_campaign_products; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.ad_campaign_products ENABLE ROW LEVEL SECURITY;

--
-- Name: ad_campaigns; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.ad_campaigns ENABLE ROW LEVEL SECURITY;

--
-- Name: ad_events; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.ad_events ENABLE ROW LEVEL SECURITY;

--
-- Name: ad_payments; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.ad_payments ENABLE ROW LEVEL SECURITY;

--
-- Name: ad_placement_prices; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.ad_placement_prices ENABLE ROW LEVEL SECURITY;

--
-- Name: alert_preferences; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.alert_preferences ENABLE ROW LEVEL SECURITY;

--
-- Name: analytics_model_runs; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.analytics_model_runs ENABLE ROW LEVEL SECURITY;

--
-- Name: audit_logs; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

--
-- Name: branches; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.branches ENABLE ROW LEVEL SECURITY;

--
-- Name: branches_collaborators; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.branches_collaborators ENABLE ROW LEVEL SECURITY;

--
-- Name: cancellation_reasons; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.cancellation_reasons ENABLE ROW LEVEL SECURITY;

--
-- Name: cart_items; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.cart_items ENABLE ROW LEVEL SECURITY;

--
-- Name: carts; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.carts ENABLE ROW LEVEL SECURITY;

--
-- Name: categories; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.categories ENABLE ROW LEVEL SECURITY;

--
-- Name: claims; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.claims ENABLE ROW LEVEL SECURITY;

--
-- Name: collaborators; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.collaborators ENABLE ROW LEVEL SECURITY;

--
-- Name: consent_purposes; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.consent_purposes ENABLE ROW LEVEL SECURITY;

--
-- Name: coverage_waitlist; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.coverage_waitlist ENABLE ROW LEVEL SECURITY;

--
-- Name: customer_vehicles; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.customer_vehicles ENABLE ROW LEVEL SECURITY;

--
-- Name: event_publication; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.event_publication ENABLE ROW LEVEL SECURITY;

--
-- Name: feature_flags; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.feature_flags ENABLE ROW LEVEL SECURITY;

--
-- Name: geo_departments; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.geo_departments ENABLE ROW LEVEL SECURITY;

--
-- Name: geo_municipalities; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.geo_municipalities ENABLE ROW LEVEL SECURITY;

--
-- Name: inventory; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.inventory ENABLE ROW LEVEL SECURITY;

--
-- Name: inventory_daily_snapshots; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.inventory_daily_snapshots ENABLE ROW LEVEL SECURITY;

--
-- Name: inventory_daily_snapshots_default; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.inventory_daily_snapshots_default ENABLE ROW LEVEL SECURITY;

--
-- Name: inventory_daily_snapshots_p202610; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.inventory_daily_snapshots_p202610 ENABLE ROW LEVEL SECURITY;

--
-- Name: inventory_daily_snapshots_p202611; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.inventory_daily_snapshots_p202611 ENABLE ROW LEVEL SECURITY;

--
-- Name: inventory_daily_snapshots_p202612; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.inventory_daily_snapshots_p202612 ENABLE ROW LEVEL SECURITY;

--
-- Name: inventory_daily_snapshots_p202701; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.inventory_daily_snapshots_p202701 ENABLE ROW LEVEL SECURITY;

--
-- Name: inventory_movement_reasons; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.inventory_movement_reasons ENABLE ROW LEVEL SECURITY;

--
-- Name: inventory_movements; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.inventory_movements ENABLE ROW LEVEL SECURITY;

--
-- Name: inventory_price_history; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.inventory_price_history ENABLE ROW LEVEL SECURITY;

--
-- Name: inventory_reorder_policies; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.inventory_reorder_policies ENABLE ROW LEVEL SECURITY;

--
-- Name: locations; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.locations ENABLE ROW LEVEL SECURITY;

--
-- Name: login_attempts; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.login_attempts ENABLE ROW LEVEL SECURITY;

--
-- Name: make; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.make ENABLE ROW LEVEL SECURITY;

--
-- Name: manufacturers; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.manufacturers ENABLE ROW LEVEL SECURITY;

--
-- Name: marketplace_searches; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.marketplace_searches ENABLE ROW LEVEL SECURITY;

--
-- Name: model; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.model ENABLE ROW LEVEL SECURITY;

--
-- Name: notifications; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;

--
-- Name: order_addresses; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.order_addresses ENABLE ROW LEVEL SECURITY;

--
-- Name: order_attributions; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.order_attributions ENABLE ROW LEVEL SECURITY;

--
-- Name: order_details; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.order_details ENABLE ROW LEVEL SECURITY;

--
-- Name: order_invoices; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.order_invoices ENABLE ROW LEVEL SECURITY;

--
-- Name: order_status_history; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.order_status_history ENABLE ROW LEVEL SECURITY;

--
-- Name: orders; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;

--
-- Name: outbox_events; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.outbox_events ENABLE ROW LEVEL SECURITY;

--
-- Name: payment_events; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.payment_events ENABLE ROW LEVEL SECURITY;

--
-- Name: payment_methods; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.payment_methods ENABLE ROW LEVEL SECURITY;

--
-- Name: payment_provider_events; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.payment_provider_events ENABLE ROW LEVEL SECURITY;

--
-- Name: payment_risk_assessments; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.payment_risk_assessments ENABLE ROW LEVEL SECURITY;

--
-- Name: payment_statuses; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.payment_statuses ENABLE ROW LEVEL SECURITY;

--
-- Name: payments; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.payments ENABLE ROW LEVEL SECURITY;

--
-- Name: permissions; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.permissions ENABLE ROW LEVEL SECURITY;

--
-- Name: person_addresses; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.person_addresses ENABLE ROW LEVEL SECURITY;

--
-- Name: person_consents; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.person_consents ENABLE ROW LEVEL SECURITY;

--
-- Name: persons; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.persons ENABLE ROW LEVEL SECURITY;

--
-- Name: platform_permissions; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.platform_permissions ENABLE ROW LEVEL SECURITY;

--
-- Name: platform_role_permissions; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.platform_role_permissions ENABLE ROW LEVEL SECURITY;

--
-- Name: platform_roles; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.platform_roles ENABLE ROW LEVEL SECURITY;

--
-- Name: platform_staff; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.platform_staff ENABLE ROW LEVEL SECURITY;

--
-- Name: product_associations; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.product_associations ENABLE ROW LEVEL SECURITY;

--
-- Name: product_images; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.product_images ENABLE ROW LEVEL SECURITY;

--
-- Name: product_questions; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.product_questions ENABLE ROW LEVEL SECURITY;

--
-- Name: product_review_aspects; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.product_review_aspects ENABLE ROW LEVEL SECURITY;

--
-- Name: product_reviews; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.product_reviews ENABLE ROW LEVEL SECURITY;

--
-- Name: product_vehicle_rules; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.product_vehicle_rules ENABLE ROW LEVEL SECURITY;

--
-- Name: products; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;

--
-- Name: promotion_exposures; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.promotion_exposures ENABLE ROW LEVEL SECURITY;

--
-- Name: promotions; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.promotions ENABLE ROW LEVEL SECURITY;

--
-- Name: purchase_order_items; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.purchase_order_items ENABLE ROW LEVEL SECURITY;

--
-- Name: purchase_orders; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.purchase_orders ENABLE ROW LEVEL SECURITY;

--
-- Name: purchase_receipt_items; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.purchase_receipt_items ENABLE ROW LEVEL SECURITY;

--
-- Name: purchase_receipts; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.purchase_receipts ENABLE ROW LEVEL SECURITY;

--
-- Name: receipts; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.receipts ENABLE ROW LEVEL SECURITY;

--
-- Name: return_reasons; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.return_reasons ENABLE ROW LEVEL SECURITY;

--
-- Name: return_request_items; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.return_request_items ENABLE ROW LEVEL SECURITY;

--
-- Name: return_requests; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.return_requests ENABLE ROW LEVEL SECURITY;

--
-- Name: return_status_history; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.return_status_history ENABLE ROW LEVEL SECURITY;

--
-- Name: review_reminders; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.review_reminders ENABLE ROW LEVEL SECURITY;

--
-- Name: roles; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.roles ENABLE ROW LEVEL SECURITY;

--
-- Name: roles_collaborators; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.roles_collaborators ENABLE ROW LEVEL SECURITY;

--
-- Name: roles_permissions; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.roles_permissions ENABLE ROW LEVEL SECURITY;

--
-- Name: sale_status_history; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.sale_status_history ENABLE ROW LEVEL SECURITY;

--
-- Name: sales; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.sales ENABLE ROW LEVEL SECURITY;

--
-- Name: search_clicks; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.search_clicks ENABLE ROW LEVEL SECURITY;

--
-- Name: search_listings; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.search_listings ENABLE ROW LEVEL SECURITY;

--
-- Name: search_query_category; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.search_query_category ENABLE ROW LEVEL SECURITY;

--
-- Name: search_services; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.search_services ENABLE ROW LEVEL SECURITY;

--
-- Name: search_suggestions; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.search_suggestions ENABLE ROW LEVEL SECURITY;

--
-- Name: search_synonyms; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.search_synonyms ENABLE ROW LEVEL SECURITY;

--
-- Name: seller_application_documents; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.seller_application_documents ENABLE ROW LEVEL SECURITY;

--
-- Name: seller_applications; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.seller_applications ENABLE ROW LEVEL SECURITY;

--
-- Name: seller_collaborator_invitations; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.seller_collaborator_invitations ENABLE ROW LEVEL SECURITY;

--
-- Name: seller_payments; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.seller_payments ENABLE ROW LEVEL SECURITY;

--
-- Name: seller_plans; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.seller_plans ENABLE ROW LEVEL SECURITY;

--
-- Name: seller_subscription_events; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.seller_subscription_events ENABLE ROW LEVEL SECURITY;

--
-- Name: service_bookings; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.service_bookings ENABLE ROW LEVEL SECURITY;

--
-- Name: shedlock; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.shedlock ENABLE ROW LEVEL SECURITY;

--
-- Name: shipment_events; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.shipment_events ENABLE ROW LEVEL SECURITY;

--
-- Name: shipment_statuses; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.shipment_statuses ENABLE ROW LEVEL SECURITY;

--
-- Name: shipments; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.shipments ENABLE ROW LEVEL SECURITY;

--
-- Name: state_domains; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.state_domains ENABLE ROW LEVEL SECURITY;

--
-- Name: states; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.states ENABLE ROW LEVEL SECURITY;

--
-- Name: stock_reservations; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.stock_reservations ENABLE ROW LEVEL SECURITY;

--
-- Name: stock_transfer_items; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.stock_transfer_items ENABLE ROW LEVEL SECURITY;

--
-- Name: stock_transfers; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.stock_transfers ENABLE ROW LEVEL SECURITY;

--
-- Name: store; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.store ENABLE ROW LEVEL SECURITY;

--
-- Name: store_alerts; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.store_alerts ENABLE ROW LEVEL SECURITY;

--
-- Name: store_review_aspects; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.store_review_aspects ENABLE ROW LEVEL SECURITY;

--
-- Name: store_reviews; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.store_reviews ENABLE ROW LEVEL SECURITY;

--
-- Name: store_service_branches; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.store_service_branches ENABLE ROW LEVEL SECURITY;

--
-- Name: store_services; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.store_services ENABLE ROW LEVEL SECURITY;

--
-- Name: store_visibility_events; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.store_visibility_events ENABLE ROW LEVEL SECURITY;

--
-- Name: supplier_products; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.supplier_products ENABLE ROW LEVEL SECURITY;

--
-- Name: suppliers; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.suppliers ENABLE ROW LEVEL SECURITY;

--
-- Name: traffic_events; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.traffic_events ENABLE ROW LEVEL SECURITY;

--
-- Name: types_accounts; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.types_accounts ENABLE ROW LEVEL SECURITY;

--
-- Name: units; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.units ENABLE ROW LEVEL SECURITY;

--
-- Name: vehicle_odometer_readings; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.vehicle_odometer_readings ENABLE ROW LEVEL SECURITY;

--
-- Name: versions; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.versions ENABLE ROW LEVEL SECURITY;

--
-- Name: web_vitals_daily; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.web_vitals_daily ENABLE ROW LEVEL SECURITY;

--
-- Name: event_definitions; Type: ROW SECURITY; Schema: tracking; Owner: -
--

ALTER TABLE tracking.event_definitions ENABLE ROW LEVEL SECURITY;

--
-- Name: events; Type: ROW SECURITY; Schema: tracking; Owner: -
--

ALTER TABLE tracking.events ENABLE ROW LEVEL SECURITY;

--
-- Name: events_default; Type: ROW SECURITY; Schema: tracking; Owner: -
--

ALTER TABLE tracking.events_default ENABLE ROW LEVEL SECURITY;

--
-- Name: events_p202610; Type: ROW SECURITY; Schema: tracking; Owner: -
--

ALTER TABLE tracking.events_p202610 ENABLE ROW LEVEL SECURITY;

--
-- Name: events_p202611; Type: ROW SECURITY; Schema: tracking; Owner: -
--

ALTER TABLE tracking.events_p202611 ENABLE ROW LEVEL SECURITY;

--
-- Name: events_p202612; Type: ROW SECURITY; Schema: tracking; Owner: -
--

ALTER TABLE tracking.events_p202612 ENABLE ROW LEVEL SECURITY;

--
-- Name: events_p202701; Type: ROW SECURITY; Schema: tracking; Owner: -
--

ALTER TABLE tracking.events_p202701 ENABLE ROW LEVEL SECURITY;

--
-- Name: identity_links; Type: ROW SECURITY; Schema: tracking; Owner: -
--

ALTER TABLE tracking.identity_links ENABLE ROW LEVEL SECURITY;

--
-- Name: product_events; Type: ROW SECURITY; Schema: tracking; Owner: -
--

ALTER TABLE tracking.product_events ENABLE ROW LEVEL SECURITY;

--
-- Name: product_events_default; Type: ROW SECURITY; Schema: tracking; Owner: -
--

ALTER TABLE tracking.product_events_default ENABLE ROW LEVEL SECURITY;

--
-- Name: product_events_p202610; Type: ROW SECURITY; Schema: tracking; Owner: -
--

ALTER TABLE tracking.product_events_p202610 ENABLE ROW LEVEL SECURITY;

--
-- Name: product_events_p202611; Type: ROW SECURITY; Schema: tracking; Owner: -
--

ALTER TABLE tracking.product_events_p202611 ENABLE ROW LEVEL SECURITY;

--
-- Name: product_events_p202612; Type: ROW SECURITY; Schema: tracking; Owner: -
--

ALTER TABLE tracking.product_events_p202612 ENABLE ROW LEVEL SECURITY;

--
-- Name: product_events_p202701; Type: ROW SECURITY; Schema: tracking; Owner: -
--

ALTER TABLE tracking.product_events_p202701 ENABLE ROW LEVEL SECURITY;

--
-- Name: search_events; Type: ROW SECURITY; Schema: tracking; Owner: -
--

ALTER TABLE tracking.search_events ENABLE ROW LEVEL SECURITY;

--
-- Name: search_events_default; Type: ROW SECURITY; Schema: tracking; Owner: -
--

ALTER TABLE tracking.search_events_default ENABLE ROW LEVEL SECURITY;

--
-- Name: search_events_p202610; Type: ROW SECURITY; Schema: tracking; Owner: -
--

ALTER TABLE tracking.search_events_p202610 ENABLE ROW LEVEL SECURITY;

--
-- Name: search_events_p202611; Type: ROW SECURITY; Schema: tracking; Owner: -
--

ALTER TABLE tracking.search_events_p202611 ENABLE ROW LEVEL SECURITY;

--
-- Name: search_events_p202612; Type: ROW SECURITY; Schema: tracking; Owner: -
--

ALTER TABLE tracking.search_events_p202612 ENABLE ROW LEVEL SECURITY;

--
-- Name: search_events_p202701; Type: ROW SECURITY; Schema: tracking; Owner: -
--

ALTER TABLE tracking.search_events_p202701 ENABLE ROW LEVEL SECURITY;

--
-- Name: sessions; Type: ROW SECURITY; Schema: tracking; Owner: -
--

ALTER TABLE tracking.sessions ENABLE ROW LEVEL SECURITY;

--
-- Name: sessions_default; Type: ROW SECURITY; Schema: tracking; Owner: -
--

ALTER TABLE tracking.sessions_default ENABLE ROW LEVEL SECURITY;

--
-- Name: sessions_p202610; Type: ROW SECURITY; Schema: tracking; Owner: -
--

ALTER TABLE tracking.sessions_p202610 ENABLE ROW LEVEL SECURITY;

--
-- Name: sessions_p202611; Type: ROW SECURITY; Schema: tracking; Owner: -
--

ALTER TABLE tracking.sessions_p202611 ENABLE ROW LEVEL SECURITY;

--
-- Name: sessions_p202612; Type: ROW SECURITY; Schema: tracking; Owner: -
--

ALTER TABLE tracking.sessions_p202612 ENABLE ROW LEVEL SECURITY;

--
-- Name: sessions_p202701; Type: ROW SECURITY; Schema: tracking; Owner: -
--

ALTER TABLE tracking.sessions_p202701 ENABLE ROW LEVEL SECURITY;

--
-- PostgreSQL database dump complete
--


