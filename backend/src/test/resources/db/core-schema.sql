-- Esquema de PRUEBA (no es una migración) para las pruebas SQL de B2 sobre PostgreSQL 17 (Testcontainers).
-- Copia de producción (Supabase autopartco-dev, leído del catálogo el 2026-12-19) de las tablas que usan
-- OrderPlacement, OrderPayments, StockService, StoreAccess y ListingQueries: columnas, tipos, nulos, valores por
-- defecto, claves, CHECK e índices únicos. Se omiten las FK hacia tablas fuera de este archivo y los triggers que solo
-- capturan historia (inventory_movements, price history, order/sale status history). Se conservan los triggers que
-- imponen reglas: dominio de estados, mismo almacén en inventario, coherencia de líneas, un solo pago aprobado y
-- eventos de pago de solo inserción. Si producción cambia una columna que el código usa, actualizar aquí.
-- Se ejecuta como un solo script con el driver JDBC (entiende los cuerpos $$).

create extension if not exists unaccent;

create function public.immutable_unaccent(input text) returns text
    language sql immutable parallel safe strict
    as $$ select public.unaccent('public.unaccent'::regdictionary, input) $$;

-- Estados y dominios -------------------------------------------------------------------------------------------

create table states (
  id uuid not null default gen_random_uuid(),
  code character varying(100) not null,
  description character varying(255),
  created_at timestamp with time zone not null default now(),
  updated_at timestamp with time zone not null default now(),
  deleted_at timestamp with time zone,
  version bigint not null default 0,
  constraint states_code_key unique (code),
  constraint states_pkey primary key (id)
);

create table state_domains (
  state_id uuid not null references states (id),
  domain character varying(20) not null,
  created_at timestamp with time zone not null default now(),
  primary key (state_id, domain)
);

create function public.tg_state__domain_check() returns trigger language plpgsql as $$
declare
    state_value uuid := (to_jsonb(new) ->> tg_argv[0])::uuid;
begin
    if not exists (select 1 from state_domains where state_id = state_value and domain = tg_argv[1]) then
        raise exception 'El estado % no es válido para %', (select code from states where id = state_value), tg_argv[1]
            using errcode = '23514', constraint = format('chk_%s__state_domain', tg_table_name);
    end if;
    return new;
end;
$$;

-- Almacén y organización ---------------------------------------------------------------------------------------

create table store (
  id uuid not null default gen_random_uuid(),
  business_name character varying(255) not null,
  nit character varying(20) not null,
  business_email character varying(200) not null,
  state uuid not null,
  configuration jsonb not null default '{}'::jsonb,
  logo_path character varying(500),
  banner_path character varying(500),
  created_at timestamp with time zone not null default now(),
  updated_at timestamp with time zone not null default now(),
  deleted_at timestamp with time zone,
  version bigint not null default 0,
  data_origin character varying(10) not null default 'REAL'::character varying,
  business_type character varying(10) not null default 'PARTS'::character varying,
  constraint store_business_email_key unique (business_email),
  constraint store_business_name_key unique (business_name),
  constraint store_nit_key unique (nit),
  constraint store_pkey primary key (id),
  constraint store_state_fkey foreign key (state) references states(id),
  constraint chk_store__business_email_normalized check (((business_email)::text = lower(btrim((business_email)::text)))),
  constraint chk_store__business_type check (((business_type)::text = any ((array['PARTS'::character varying, 'SERVICES'::character varying, 'BOTH'::character varying])::text[]))),
  constraint chk_store__configuration_object check ((jsonb_typeof(configuration) = 'object'::text)),
  constraint chk_store__data_origin check (((data_origin)::text = any ((array['REAL'::character varying, 'DEMO'::character varying, 'SYNTHETIC'::character varying])::text[])))
);
create unique index uq_store__business_name_lower on public.store using btree (lower((business_name)::text));
create unique index uq_store__business_email_lower on public.store using btree (lower((business_email)::text));
create trigger trg_store__state_domain before insert or update of state on store
    for each row execute function tg_state__domain_check('state', 'STORE');

create table branches (
  id uuid not null default gen_random_uuid(),
  store_id uuid not null,
  name character varying(255) not null,
  location_id uuid not null,
  number_phone character varying(10) not null,
  state uuid not null,
  created_at timestamp with time zone not null default now(),
  updated_at timestamp with time zone not null default now(),
  deleted_at timestamp with time zone,
  version bigint not null default 0,
  whatsapp character varying(13),
  opening_hours jsonb,
  constraint branches_pkey primary key (id),
  constraint branches_state_fkey foreign key (state) references states(id),
  constraint branches_store_id_fkey foreign key (store_id) references store(id),
  constraint chk_branches__number_phone_format check (((number_phone)::text ~ '^[0-9]{7,10}$'::text)),
  constraint chk_branches__opening_hours_object check (((opening_hours is null) or (jsonb_typeof(opening_hours) = 'object'::text))),
  constraint chk_branches__whatsapp_format check (((whatsapp)::text ~ '^\+57\d{10}$'::text))
);
create unique index uq_branches__store_name_lower on public.branches using btree (store_id, lower((name)::text)) where (deleted_at is null);
create trigger trg_branches__state_domain before insert or update of state on branches
    for each row execute function tg_state__domain_check('state', 'BRANCH');

create table collaborators (
  id uuid not null default gen_random_uuid(),
  person_id uuid not null,
  collab_store_id uuid not null,
  state uuid not null,
  created_at timestamp with time zone not null default now(),
  updated_at timestamp with time zone not null default now(),
  deleted_at timestamp with time zone,
  version bigint not null default 0,
  constraint collaborators_pkey primary key (id),
  constraint collaborators_collab_store_id_fkey foreign key (collab_store_id) references store(id),
  constraint collaborators_state_fkey foreign key (state) references states(id)
);
create unique index uq_collaborators__person_store_active on public.collaborators using btree (person_id, collab_store_id) where (deleted_at is null);
create trigger trg_collaborators__state_domain before insert or update of state on collaborators
    for each row execute function tg_state__domain_check('state', 'COLLABORATOR');

create table branches_collaborators (
  collaborator_id uuid not null,
  branch_id uuid not null,
  created_at timestamp with time zone not null default now(),
  updated_at timestamp with time zone not null default now(),
  deleted_at timestamp with time zone,
  constraint branches_collaborators_pkey primary key (collaborator_id, branch_id),
  constraint fk_branches_collaborators__branch_id foreign key (branch_id) references branches(id) on delete cascade,
  constraint fk_branches_collaborators__collaborator_id foreign key (collaborator_id) references collaborators(id) on delete cascade
);

create table roles (
  id uuid not null default gen_random_uuid(),
  store_id uuid not null,
  code character varying(100) not null,
  name character varying(100) not null,
  created_at timestamp with time zone not null default now(),
  updated_at timestamp with time zone not null default now(),
  deleted_at timestamp with time zone,
  version bigint not null default 0,
  constraint roles_pkey primary key (id),
  constraint roles_store_id_fkey foreign key (store_id) references store(id)
);
create unique index uq_roles__store_code_active on public.roles using btree (store_id, code) where (deleted_at is null);

create table permissions (
  id uuid not null default gen_random_uuid(),
  code character varying(100) not null,
  description character varying(255) not null,
  created_at timestamp with time zone not null default now(),
  updated_at timestamp with time zone not null default now(),
  deleted_at timestamp with time zone,
  version bigint not null default 0,
  constraint permissions_code_key unique (code),
  constraint permissions_pkey primary key (id)
);

create table roles_permissions (
  id uuid not null default gen_random_uuid(),
  role_id uuid not null,
  permission_id uuid not null,
  created_at timestamp with time zone not null default now(),
  updated_at timestamp with time zone not null default now(),
  deleted_at timestamp with time zone,
  version bigint not null default 0,
  constraint uq_role_permission unique (role_id, permission_id),
  constraint roles_permissions_pkey primary key (id),
  constraint fk_roles_permissions__permission_id foreign key (permission_id) references permissions(id) on delete cascade,
  constraint fk_roles_permissions__role_id foreign key (role_id) references roles(id) on delete cascade
);

create table roles_collaborators (
  collaborator_id uuid not null,
  role_id uuid not null,
  created_at timestamp with time zone not null default now(),
  updated_at timestamp with time zone not null default now(),
  deleted_at timestamp with time zone,
  constraint roles_collaborators_pkey primary key (collaborator_id, role_id),
  constraint fk_roles_collaborators__collaborator_id foreign key (collaborator_id) references collaborators(id) on delete cascade,
  constraint fk_roles_collaborators__role_id foreign key (role_id) references roles(id) on delete cascade
);

create table seller_applications (
  id uuid not null default gen_random_uuid(),
  applicant_account_id uuid not null,
  store_id uuid not null,
  plan_id uuid not null,
  selected_plan_id uuid not null,
  legal_type character varying(30) not null,
  status character varying(30) not null,
  reviewed_by uuid,
  review_notes text,
  onboarding_token_hash character varying(64),
  onboarding_token_expires_at timestamp with time zone,
  configuration_completed_at timestamp with time zone,
  trial_starts_at timestamp with time zone,
  trial_ends_at timestamp with time zone,
  paid_through timestamp with time zone,
  created_at timestamp with time zone not null default now(),
  updated_at timestamp with time zone not null default now(),
  deleted_at timestamp with time zone,
  version bigint not null default 0,
  reviewed_at timestamp without time zone,
  constraint seller_applications_onboarding_token_hash_key unique (onboarding_token_hash),
  constraint seller_applications_store_id_key unique (store_id),
  constraint seller_applications_pkey primary key (id),
  constraint fk_seller_applications__store_id foreign key (store_id) references store(id) on delete restrict,
  constraint chk_seller_applications__onboarding_token_pair check (((onboarding_token_hash is null) = (onboarding_token_expires_at is null))),
  constraint chk_seller_applications__trial_period check (((trial_starts_at is null) or (trial_ends_at is null) or (trial_ends_at > trial_starts_at))),
  constraint seller_applications_legal_type_check check (((legal_type)::text = any ((array['NATURAL_PERSON'::character varying, 'LEGAL_ENTITY'::character varying])::text[]))),
  constraint seller_applications_status_check check (((status)::text = any ((array['PENDING_REVIEW'::character varying, 'CONFIGURATION_PENDING'::character varying, 'REJECTED'::character varying, 'ACTIVE'::character varying])::text[])))
);

-- Catálogo e inventario ----------------------------------------------------------------------------------------

create table categories (
  id uuid not null default gen_random_uuid(),
  code character varying(100) not null,
  created_at timestamp with time zone not null default now(),
  updated_at timestamp with time zone not null default now(),
  deleted_at timestamp with time zone,
  version bigint not null default 0,
  constraint categories_code_key unique (code),
  constraint categories_pkey primary key (id)
);
create unique index uq_categories__code_lower on public.categories using btree (lower((code)::text));

create table manufacturers (
  id uuid not null default gen_random_uuid(),
  name character varying(100) not null,
  logo_id uuid,
  created_at timestamp with time zone not null default now(),
  updated_at timestamp with time zone not null default now(),
  deleted_at timestamp with time zone,
  version bigint not null default 0,
  approved boolean not null default true,
  suggested_by_store_id uuid,
  constraint manufacturers_name_key unique (name),
  constraint manufacturers_pkey primary key (id),
  constraint fk_manufacturers__suggested_by_store_id foreign key (suggested_by_store_id) references store(id) on delete set null,
  constraint chk_manufacturers__pending_has_store check ((approved or (suggested_by_store_id is not null)))
);
create unique index uq_manufacturers__name_normalized on public.manufacturers using btree (immutable_unaccent(lower((name)::text))) where (deleted_at is null);
create unique index uq_manufacturers__name_lower on public.manufacturers using btree (lower((name)::text));

create table products (
  id uuid not null default gen_random_uuid(),
  store_id uuid,
  name character varying(200) not null,
  description text,
  sku character varying(100),
  part_number character varying(50),
  manufacturer_id uuid not null,
  category_id uuid not null,
  state_id uuid not null,
  created_at timestamp with time zone not null default now(),
  updated_at timestamp with time zone not null default now(),
  deleted_at timestamp with time zone,
  attributes jsonb not null default '{}'::jsonb,
  version bigint not null default 0,
  search_vector tsvector generated always as ((setweight(to_tsvector('spanish'::regconfig, immutable_unaccent((coalesce(name, ''::character varying))::text)), 'A'::"char") || setweight(to_tsvector('simple'::regconfig, immutable_unaccent((((coalesce(part_number, ''::character varying))::text || ' '::text) || (coalesce(sku, ''::character varying))::text))), 'A'::"char")) || setweight(to_tsvector('spanish'::regconfig, immutable_unaccent("left"(coalesce(description, ''::text), 20000))), 'C'::"char")) stored,
  part_number_normalized character varying(50) generated always as (nullif(upper(regexp_replace((part_number)::text, '[^A-Za-z0-9]'::text, ''::text, 'g'::text)), ''::text)) stored,
  is_universal boolean not null default false,
  constraint products_pkey primary key (id),
  constraint products_category_id_fkey foreign key (category_id) references categories(id),
  constraint products_manufacturer_id_fkey foreign key (manufacturer_id) references manufacturers(id),
  constraint products_state_id_fkey foreign key (state_id) references states(id),
  constraint products_store_id_fkey foreign key (store_id) references store(id),
  constraint chk_products__attributes_object check ((jsonb_typeof(attributes) = 'object'::text)),
  constraint chk_products__name_not_blank check ((btrim((name)::text) <> ''::text))
);
create trigger trg_products__state_domain before insert or update of state_id on products
    for each row execute function tg_state__domain_check('state_id', 'PRODUCT');

create table product_vehicle_rules (
  id uuid not null default gen_random_uuid(),
  product_id uuid not null,
  make_id uuid not null,
  model_id uuid,
  version_id uuid,
  created_at timestamp with time zone not null default now(),
  updated_at timestamp with time zone not null default now(),
  deleted_at timestamp with time zone,
  version bigint not null default 0,
  constraint pk_product_vehicle_rules primary key (id),
  constraint fk_product_vehicle_rules__product_id foreign key (product_id) references products(id) on delete cascade,
  constraint chk_product_vehicle_rules__version_needs_model check (((version_id is null) or (model_id is not null)))
);
create unique index uq_product_vehicle_rules__rule on public.product_vehicle_rules using btree (product_id, make_id, coalesce(model_id, '00000000-0000-0000-0000-000000000000'::uuid), coalesce(version_id, '00000000-0000-0000-0000-000000000000'::uuid)) where (deleted_at is null);

create table inventory (
  id uuid not null default gen_random_uuid(),
  branch_id uuid not null,
  product_id uuid not null,
  stock integer not null default 0,
  price numeric(12,2) not null,
  created_at timestamp with time zone not null default now(),
  updated_at timestamp with time zone not null default now(),
  deleted_at timestamp with time zone,
  version bigint not null default 0,
  reserved_stock integer not null default 0,
  unit_cost numeric(14,4),
  last_movement_at timestamp with time zone,
  last_counted_at timestamp with time zone,
  constraint uq_inventory_branch_product unique (branch_id, product_id),
  constraint inventory_pkey primary key (id),
  constraint fk_inventory__branch_id foreign key (branch_id) references branches(id) on delete restrict,
  constraint fk_inventory__product_id foreign key (product_id) references products(id) on delete restrict,
  constraint chk_inventory__price_positive check (((deleted_at is not null) or (price > (0)::numeric))),
  constraint chk_inventory__reserved check (((reserved_stock >= 0) and (reserved_stock <= stock))),
  constraint chk_inventory__unit_cost check ((unit_cost >= (0)::numeric)),
  constraint chk_inventory_price check ((price >= (0)::numeric)),
  constraint chk_inventory_stock check ((stock >= 0))
);

create function public.tg_inventory__same_store() returns trigger language plpgsql as $$
begin
    if not exists (
        select 1 from branches b join products p on p.store_id = b.store_id
        where b.id = new.branch_id and p.id = new.product_id
    ) then
        raise exception 'El producto % no pertenece al almacén de la sucursal % (o no tiene almacén)',
            new.product_id, new.branch_id
            using errcode = '23514', constraint = 'chk_inventory__same_store';
    end if;
    return new;
end;
$$;
create trigger trg_inventory__same_store_ins before insert on inventory
    for each row execute function tg_inventory__same_store();
create trigger trg_inventory__same_store_upd before update on inventory
    for each row when (((old.branch_id is distinct from new.branch_id) or (old.product_id is distinct from new.product_id)))
    execute function tg_inventory__same_store();

-- Pedidos y pagos ----------------------------------------------------------------------------------------------

create table orders (
  id uuid not null default gen_random_uuid(),
  order_number bigint generated always as identity,
  person_id uuid not null,
  state_id uuid not null,
  created_at timestamp with time zone not null default now(),
  updated_at timestamp with time zone not null default now(),
  deleted_at timestamp with time zone,
  version bigint not null default 0,
  channel character varying(20) not null default 'WEB'::character varying,
  session_id uuid,
  data_origin character varying(10) not null default 'REAL'::character varying,
  currency character(3) not null default 'COP'::bpchar,
  subtotal numeric(12,2),
  discount_total numeric(12,2),
  shipping_total numeric(12,2),
  total numeric(12,2),
  placed_at timestamp with time zone,
  cancelled_at timestamp with time zone,
  cancellation_reason_code character varying(40),
  constraint orders_order_number_key unique (order_number),
  constraint orders_pkey primary key (id),
  constraint orders_state_id_fkey foreign key (state_id) references states(id),
  constraint chk_orders__amounts check (((subtotal >= (0)::numeric) and (discount_total >= (0)::numeric) and (shipping_total >= (0)::numeric) and (total >= (0)::numeric))),
  constraint chk_orders__channel check (((channel)::text = any ((array['WEB'::character varying, 'MOBILE_WEB'::character varying, 'APP'::character varying, 'STORE_ASSISTED'::character varying, 'API'::character varying])::text[]))),
  constraint chk_orders__currency check ((currency ~ '^[A-Z]{3}$'::text)),
  constraint chk_orders__data_origin check (((data_origin)::text = any ((array['REAL'::character varying, 'DEMO'::character varying, 'SYNTHETIC'::character varying])::text[])))
);
create trigger trg_orders__state_domain before insert or update of state_id on orders
    for each row execute function tg_state__domain_check('state_id', 'ORDER');

create table order_addresses (
  id uuid not null default gen_random_uuid(),
  order_id uuid not null,
  address_line character varying(255) not null,
  address_complement character varying(255),
  city character varying(150) not null,
  department character varying(150) not null,
  country character varying(100) not null default 'Colombia'::character varying,
  postal_code character varying(20),
  latitude numeric(10,7),
  longitude numeric(10,7),
  created_at timestamp with time zone not null default now(),
  updated_at timestamp with time zone not null default now(),
  deleted_at timestamp with time zone,
  version bigint not null default 0,
  municipality_code character(5),
  constraint order_addresses_order_id_key unique (order_id),
  constraint order_addresses_pkey primary key (id),
  constraint fk_order_addresses__order_id foreign key (order_id) references orders(id) on delete restrict
);

create table order_attributions (
  order_id uuid not null,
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
  attribution_window_days smallint not null default 30,
  created_at timestamp with time zone not null default now(),
  constraint pk_order_attributions primary key (order_id),
  constraint fk_order_attributions__order_id foreign key (order_id) references orders(id) on delete restrict,
  constraint chk_order_attributions__device_type check (((device_type)::text = any ((array['DESKTOP'::character varying, 'MOBILE'::character varying, 'TABLET'::character varying, 'OTHER'::character varying, 'UNKNOWN'::character varying])::text[]))),
  constraint chk_order_attributions__landing_no_query check (((first_landing_path is null) or ((first_landing_path)::text !~ '\?(?!(utm_[a-z]+=[^&]*&?)+$)'::text))),
  constraint chk_order_attributions__touch_order check (((first_touch_at is null) or (last_touch_at is null) or (last_touch_at >= first_touch_at))),
  constraint chk_order_attributions__touches check ((touches_count >= 0)),
  constraint chk_order_attributions__window check (((attribution_window_days >= 1) and (attribution_window_days <= 365)))
);

create table sales (
  id uuid not null default gen_random_uuid(),
  order_id uuid not null,
  branch_id uuid not null,
  state_id uuid not null,
  subtotal numeric(12,2) not null default 0,
  shipping_cost numeric(12,2) not null default 0,
  total numeric(12,2) not null default 0,
  created_at timestamp with time zone not null default now(),
  updated_at timestamp with time zone not null default now(),
  deleted_at timestamp with time zone,
  version bigint not null default 0,
  fulfillment_type character varying(20),
  confirmed_at timestamp with time zone,
  ready_at timestamp with time zone,
  cancelled_at timestamp with time zone,
  cancellation_reason_code character varying(40),
  promised_ship_by timestamp with time zone,
  promised_delivery_by timestamp with time zone,
  discount_total numeric(12,2) not null default 0,
  constraint uq_sale_order_branch unique (order_id, branch_id),
  constraint sales_pkey primary key (id),
  constraint fk_sales__branch_id foreign key (branch_id) references branches(id) on delete restrict,
  constraint fk_sales__order_id foreign key (order_id) references orders(id) on delete restrict,
  constraint sales_state_id_fkey foreign key (state_id) references states(id),
  constraint chk_sale_shipping check ((shipping_cost >= (0)::numeric)),
  constraint chk_sale_subtotal check ((subtotal >= (0)::numeric)),
  constraint chk_sale_total check ((total >= (0)::numeric)),
  constraint chk_sales__discount_total check ((discount_total >= (0)::numeric)),
  constraint chk_sales__fulfillment_type check (((fulfillment_type)::text = any ((array['SHIPPING'::character varying, 'STORE_PICKUP'::character varying])::text[]))),
  constraint chk_sales__total_consistent check ((total = (subtotal + shipping_cost)))
);
create trigger trg_sales__state_domain before insert or update of state_id on sales
    for each row execute function tg_state__domain_check('state_id', 'SALE');

create table order_details (
  id uuid not null default gen_random_uuid(),
  order_id uuid not null,
  sale_id uuid not null,
  inventory_id uuid not null,
  units integer not null,
  unit_price numeric(12,2) not null,
  created_at timestamp with time zone not null default now(),
  updated_at timestamp with time zone not null default now(),
  deleted_at timestamp with time zone,
  version bigint not null default 0,
  product_id uuid not null,
  product_name_snapshot character varying(200),
  sku_snapshot character varying(100),
  category_id_snapshot uuid,
  list_unit_price numeric(12,2),
  discount_amount numeric(12,2) not null default 0,
  promotion_id uuid,
  unit_cost_snapshot numeric(14,4),
  vat_rate numeric(5,4),
  compatibility_status_shown character varying(20),
  customer_vehicle_id uuid,
  constraint order_details_pkey primary key (id),
  constraint fk_order_details__category_id_snapshot foreign key (category_id_snapshot) references categories(id) on delete restrict,
  constraint fk_order_details__inventory_id foreign key (inventory_id) references inventory(id) on delete restrict,
  constraint fk_order_details__order_id foreign key (order_id) references orders(id) on delete restrict,
  constraint fk_order_details__product_id foreign key (product_id) references products(id) on delete restrict,
  constraint fk_order_details__sale_id foreign key (sale_id) references sales(id) on delete restrict,
  constraint chk_order_detail_price check ((unit_price >= (0)::numeric)),
  constraint chk_order_detail_units check ((units > 0)),
  constraint chk_order_details__compatibility_status_shown check (((compatibility_status_shown)::text = any ((array['CONFIRMED'::character varying, 'SELLER_DECLARED'::character varying, 'SUGGESTED'::character varying, 'UNKNOWN'::character varying])::text[]))),
  constraint chk_order_details__discount_amount check ((discount_amount >= (0)::numeric)),
  constraint chk_order_details__list_unit_price check ((list_unit_price >= (0)::numeric)),
  constraint chk_order_details__unit_cost_snapshot check ((unit_cost_snapshot >= (0)::numeric)),
  constraint chk_order_details__vat_rate check (((vat_rate >= (0)::numeric) and (vat_rate <= (1)::numeric)))
);

create function public.tg_order_details__consistency() returns trigger language plpgsql as $$
begin
    if not exists (
        select 1 from sales s join inventory i on i.branch_id = s.branch_id
        where s.id = new.sale_id and s.order_id = new.order_id and i.id = new.inventory_id
    ) then
        raise exception 'Línea incoherente: la venta % no es del pedido % o el inventario % no es de su sucursal',
            new.sale_id, new.order_id, new.inventory_id
            using errcode = '23514', constraint = 'chk_order_details__consistency';
    end if;
    return new;
end;
$$;
create trigger trg_order_details__consistency_ins before insert on order_details
    for each row execute function tg_order_details__consistency();

create table payment_methods (
  id uuid not null default gen_random_uuid(),
  code character varying(50) not null,
  name character varying(100) not null,
  active boolean not null default true,
  created_at timestamp with time zone not null default now(),
  updated_at timestamp with time zone not null default now(),
  deleted_at timestamp with time zone,
  version bigint not null default 0,
  constraint payment_methods_code_key unique (code),
  constraint payment_methods_name_key unique (name),
  constraint payment_methods_pkey primary key (id)
);

create table payment_statuses (
  id uuid not null default gen_random_uuid(),
  code character varying(50) not null,
  description character varying(255),
  created_at timestamp with time zone not null default now(),
  updated_at timestamp with time zone not null default now(),
  deleted_at timestamp with time zone,
  version bigint not null default 0,
  constraint payment_statuses_code_key unique (code),
  constraint payment_statuses_pkey primary key (id)
);

create table payments (
  id uuid not null default gen_random_uuid(),
  order_id uuid not null,
  payment_method_id uuid not null,
  payment_status_id uuid not null,
  provider character varying(50) not null default 'SIMULATED'::character varying,
  provider_reference character varying(150),
  amount numeric(12,2) not null,
  currency character varying(3) not null default 'COP'::character varying,
  paid_at timestamp with time zone,
  created_at timestamp with time zone not null default now(),
  updated_at timestamp with time zone not null default now(),
  deleted_at timestamp with time zone,
  version bigint not null default 0,
  idempotency_key character varying(100),
  attempt_number smallint not null default 1,
  environment character varying(10) not null default 'SANDBOX'::character varying,
  failure_code character varying(50),
  failure_message character varying(255),
  failed_at timestamp with time zone,
  refunded_amount numeric(12,2) not null default 0,
  provider_transaction_id character varying(100),
  provider_status character varying(30),
  expires_at timestamp with time zone,
  requires_manual_refund boolean not null default false,
  constraint uq_payment_provider_reference unique (provider, provider_reference),
  constraint payments_pkey primary key (id),
  constraint fk_payments__order_id foreign key (order_id) references orders(id) on delete restrict,
  constraint payments_payment_method_id_fkey foreign key (payment_method_id) references payment_methods(id),
  constraint payments_payment_status_id_fkey foreign key (payment_status_id) references payment_statuses(id),
  constraint chk_payment_amount check ((amount >= (0)::numeric)),
  constraint chk_payments__amount_positive check ((amount > (0)::numeric)),
  constraint chk_payments__attempt_number check ((attempt_number >= 1)),
  constraint chk_payments__currency check (((currency)::text ~ '^[A-Z]{3}$'::text)),
  constraint chk_payments__environment check (((environment)::text = any ((array['SANDBOX'::character varying, 'PRODUCTION'::character varying])::text[]))),
  constraint chk_payments__provider check (((provider)::text = any ((array['SIMULATED'::character varying, 'WOMPI'::character varying])::text[]))),
  constraint chk_payments__provider_status_format check (((provider_status)::text ~ '^[A-Z_]{1,30}$'::text)),
  constraint chk_payments__refunded_amount check (((refunded_amount >= (0)::numeric) and (refunded_amount <= amount)))
);
create unique index uq_payments__provider_transaction on public.payments using btree (provider, provider_transaction_id) where (provider_transaction_id is not null);
create unique index uq_payments__idempotency_key on public.payments using btree (idempotency_key) where (idempotency_key is not null);

create function public.tg_payments__single_approved() returns trigger language plpgsql as $$
declare
    approved_id uuid;
begin
    select id into approved_id from payment_statuses where code = 'APPROVED';
    if approved_id is null or new.payment_status_id is distinct from approved_id then
        return new;
    end if;
    perform 1 from orders where id = new.order_id for update;
    if exists (
        select 1 from payments
        where order_id = new.order_id and payment_status_id = approved_id and id <> new.id
    ) then
        raise exception 'El pedido % ya tiene un pago aprobado', new.order_id
            using errcode = '23505', constraint = 'uq_payments__order_approved';
    end if;
    return new;
end;
$$;
create trigger trg_payments__single_approved_ins before insert on payments
    for each row execute function tg_payments__single_approved();
create trigger trg_payments__single_approved_upd before update on payments
    for each row when (((old.payment_status_id is distinct from new.payment_status_id) or (old.order_id is distinct from new.order_id)))
    execute function tg_payments__single_approved();

create table payment_events (
  id uuid not null default gen_random_uuid(),
  payment_id uuid not null,
  payment_status_id uuid not null,
  message character varying(255),
  created_at timestamp with time zone not null default now(),
  updated_at timestamp with time zone not null default now(),
  deleted_at timestamp with time zone,
  version bigint not null default 0,
  from_status_id uuid,
  source character varying(20),
  provider_event_id character varying(150),
  provider_status character varying(50),
  occurred_at timestamp with time zone not null default now(),
  constraint payment_events_pkey primary key (id),
  constraint fk_payment_events__from_status_id foreign key (from_status_id) references payment_statuses(id) on delete restrict,
  constraint fk_payment_events__payment_id foreign key (payment_id) references payments(id) on delete restrict,
  constraint payment_events_payment_status_id_fkey foreign key (payment_status_id) references payment_statuses(id),
  constraint chk_payment_events__source check (((source)::text = any ((array['CHECKOUT'::character varying, 'WEBHOOK'::character varying, 'RECONCILIATION'::character varying, 'ADMIN'::character varying, 'REDIRECT_SYNC'::character varying])::text[])))
);
create unique index uq_payment_events__payment_provider_event on public.payment_events using btree (payment_id, provider_event_id) where (provider_event_id is not null);

create function public.forbid_update_delete() returns trigger language plpgsql as $$
begin
    raise exception 'append-only table %: % no permitido', tg_table_name, tg_op using errcode = '42501';
end;
$$;
create trigger trg_payment_events_append_only before delete or update on payment_events
    for each row execute function forbid_update_delete();

-- Catálogos fijos (mismos códigos que producción) --------------------------------------------------------------

insert into states (code) values ('ACTIVE'), ('INACTIVE'), ('LOCKED'), ('PENDING'), ('AWAITING_PAYMENT'),
    ('CONFIRMED'), ('PREPARING'), ('SHIPPED'), ('DELIVERED'), ('CANCELLED'), ('REJECTED');

insert into state_domains (state_id, domain)
select s.id, d.domain
from states s
join (values
    ('ACTIVE', 'ACCOUNT'), ('ACTIVE', 'BRANCH'), ('ACTIVE', 'COLLABORATOR'), ('ACTIVE', 'PRODUCT'), ('ACTIVE', 'STORE'),
    ('INACTIVE', 'ACCOUNT'), ('INACTIVE', 'BRANCH'), ('INACTIVE', 'COLLABORATOR'), ('INACTIVE', 'PRODUCT'),
    ('INACTIVE', 'STORE'), ('LOCKED', 'ACCOUNT'), ('LOCKED', 'COLLABORATOR'),
    ('PENDING', 'ACCOUNT'), ('PENDING', 'CLAIM'), ('PENDING', 'ORDER'), ('PENDING', 'SALE'), ('PENDING', 'STORE'),
    ('AWAITING_PAYMENT', 'ORDER'),
    ('CONFIRMED', 'CLAIM'), ('CONFIRMED', 'ORDER'), ('CONFIRMED', 'SALE'),
    ('PREPARING', 'ORDER'), ('PREPARING', 'SALE'), ('SHIPPED', 'ORDER'), ('SHIPPED', 'SALE'),
    ('DELIVERED', 'ORDER'), ('DELIVERED', 'SALE'),
    ('CANCELLED', 'CLAIM'), ('CANCELLED', 'ORDER'), ('CANCELLED', 'SALE'),
    ('REJECTED', 'CLAIM'), ('REJECTED', 'ORDER'), ('REJECTED', 'SALE')
) as d(code, domain) on d.code = s.code;

insert into payment_statuses (code) values ('PENDING'), ('APPROVED'), ('DECLINED'), ('REJECTED'), ('CANCELLED'),
    ('EXPIRED'), ('REFUNDED');

insert into payment_methods (code, name) values ('CARD', 'Tarjeta'), ('NEQUI', 'Nequi'), ('PSE', 'PSE'),
    ('TRANSFER', 'Transferencia'), ('WOMPI', 'Wompi'), ('SIMULATED_CARD', 'Tarjeta simulada'),
    ('SIMULATED_CASH', 'Efectivo simulado'), ('SIMULATED_TRANSFER', 'Transferencia simulada');

-- Fundación T3 (copia de producción, 2026-12-20).
create table public.outbox_events (
  id uuid primary key,
  type text not null check (length(type) between 1 and 100),
  aggregate_id text not null check (length(aggregate_id) between 1 and 200),
  payload jsonb not null,
  attempts integer not null default 0 check (attempts >= 0),
  next_attempt_at timestamptz not null default now(),
  status text not null default 'PENDING' check (status in ('PENDING','DONE','DEAD')),
  last_error text check (last_error is null or length(last_error) <= 2000),
  created_at timestamptz not null default now(),
  processed_at timestamptz
);
create index ix_outbox_events__pending on public.outbox_events (next_attempt_at) where status = 'PENDING';
create index ix_outbox_events__aggregate on public.outbox_events (type, aggregate_id);

create table public.feature_flags (
  key text primary key check (key ~ '^[a-z0-9]+([._-][a-z0-9]+)*$' and length(key) <= 100),
  enabled boolean not null default false,
  audience jsonb not null default '{}'::jsonb check (jsonb_typeof(audience) = 'object'),
  description text check (description is null or length(description) <= 500),
  updated_by uuid,
  updated_at timestamptz not null default now()
);
