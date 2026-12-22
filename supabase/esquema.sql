-- Tablas de la web "Facturas a Tecnolar". Correr una sola vez en Supabase → SQL Editor.
create table if not exists proveedores (
  nombre text primary key,
  alias jsonb not null default '[]',
  incluye_iva text,
  uxb jsonb not null default '{}',
  iva jsonb not null default '{}',
  actualizado timestamptz not null default now()
);

create table if not exists historial (
  id text primary key,
  fecha timestamptz not null default now(),
  proveedor text not null,
  numero text,
  fecha_factura text,
  articulos int not null,
  archivo text not null,
  xls_base64 text not null
);

-- Solo el servidor (con la clave secreta) accede a estas tablas.
alter table proveedores enable row level security;
alter table historial enable row level security;
