-- =====================================================================
-- nn-tienda · Esquema de base de datos (PostgreSQL / Neon)
--
-- Se puede ejecutar varias veces sin dañar nada (IF NOT EXISTS):
--     npm run db:setup
--
-- Idea central del inventario: el stock SIEMPRE se guarda en la unidad
-- más pequeña (una pasta, un jabón, un kilo). Una "caja" es solo una forma
-- de vender N unidades juntas a otro precio. La pantalla muestra el stock
-- como "3 cajas + 5 sueltas" dividiendo entre unidades_por_caja.
-- Así es imposible que el conteo de cajas y el de unidades se descuadren.
-- =====================================================================

-- ---------- Usuarios ----------
CREATE TABLE IF NOT EXISTS usuarios (
    id                BIGSERIAL PRIMARY KEY,
    username          VARCHAR(50)  NOT NULL UNIQUE,
    nombre_completo   VARCHAR(120) NOT NULL,
    password_hash     VARCHAR(100) NOT NULL,            -- hash bcrypt, NUNCA la clave
    rol               VARCHAR(10)  NOT NULL CHECK (rol IN ('ADMIN', 'CAJERO')),
    activo            BOOLEAN      NOT NULL DEFAULT TRUE,
    intentos_fallidos INT          NOT NULL DEFAULT 0,
    bloqueado_hasta   TIMESTAMPTZ,
    -- Sube en 1 cuando cambia la clave o se desactiva: invalida las sesiones abiertas
    sesion_version    INT          NOT NULL DEFAULT 1,
    creado_en         TIMESTAMPTZ  NOT NULL DEFAULT now()
);

-- ---------- Datos de la tienda (una sola fila, id = 1) ----------
CREATE TABLE IF NOT EXISTS ajustes (
    id          SMALLINT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
    nombre      VARCHAR(120) NOT NULL DEFAULT 'Mi tienda',
    nit         VARCHAR(40),
    direccion   VARCHAR(200),
    telefono    VARCHAR(40),
    pie_factura VARCHAR(300) DEFAULT '¡Gracias por su compra!'
);
INSERT INTO ajustes (id) VALUES (1) ON CONFLICT (id) DO NOTHING;

-- ---------- Categorías (aseo, comida, droguería, ...) ----------
CREATE TABLE IF NOT EXISTS categorias (
    id     BIGSERIAL PRIMARY KEY,
    nombre VARCHAR(60) NOT NULL UNIQUE
);

-- ---------- Productos ----------
CREATE TABLE IF NOT EXISTS productos (
    id                  BIGSERIAL PRIMARY KEY,
    nombre              VARCHAR(150) NOT NULL,
    categoria_id        BIGINT REFERENCES categorias(id) ON DELETE SET NULL,

    -- Código de la unidad. Opcional: hay productos sueltos sin código.
    codigo_barras       VARCHAR(64) UNIQUE,

    -- Cómo se mide la unidad: UND (pieza), KG, LB, L. Para granel se usan decimales.
    unidad_medida       VARCHAR(5)    NOT NULL DEFAULT 'UND'
                        CHECK (unidad_medida IN ('UND', 'KG', 'LB', 'L')),
    -- ¿Se puede vender una sola unidad (una pasta suelta)? Si es FALSE, solo se
    -- vende el empaque completo (el sobre, la caja...).
    vende_por_unidad    BOOLEAN       NOT NULL DEFAULT TRUE,
    precio_unidad       NUMERIC(12,2) CHECK (precio_unidad >= 0),     -- vacío si no se vende suelto
    costo_unidad        NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (costo_unidad >= 0),

    -- Empaque (opcional): caja, sobre, paquete... Si se llena, se vende completo.
    -- (Las columnas dicen "caja" por simplicidad, pero sirven para cualquier empaque.)
    nombre_empaque      VARCHAR(30)   NOT NULL DEFAULT 'caja',
    unidades_por_caja   INT           CHECK (unidades_por_caja IS NULL OR unidades_por_caja >= 2),
    precio_caja         NUMERIC(12,2) CHECK (precio_caja IS NULL OR precio_caja >= 0),
    codigo_barras_caja  VARCHAR(64) UNIQUE,              -- la caja suele traer otro código

    -- Stock en UNIDADES (admite decimales para granel).
    stock               NUMERIC(12,3) NOT NULL DEFAULT 0 CHECK (stock >= 0),
    umbral_stock_bajo   NUMERIC(12,3) NOT NULL DEFAULT 5 CHECK (umbral_stock_bajo >= 0),

    descripcion         TEXT,
    activo              BOOLEAN     NOT NULL DEFAULT TRUE,
    creado_en           TIMESTAMPTZ NOT NULL DEFAULT now(),
    actualizado_en      TIMESTAMPTZ NOT NULL DEFAULT now(),

    -- Caja completa o nada: si hay unidades por caja, debe haber precio de caja (y al revés)
    CONSTRAINT caja_completa CHECK (
        (unidades_por_caja IS NULL AND precio_caja IS NULL)
     OR (unidades_por_caja IS NOT NULL AND precio_caja IS NOT NULL)),
    -- Algo se tiene que poder vender: suelto o en empaque
    CONSTRAINT se_puede_vender CHECK (vende_por_unidad OR unidades_por_caja IS NOT NULL),
    CONSTRAINT precio_si_se_vende_suelto CHECK (NOT vende_por_unidad OR precio_unidad IS NOT NULL),
    -- La caja solo tiene sentido para productos que se cuentan por pieza
    CONSTRAINT caja_solo_por_unidad CHECK (unidades_por_caja IS NULL OR unidad_medida = 'UND'),
    -- El código de la unidad y el de la caja no pueden ser el mismo
    CONSTRAINT codigos_distintos CHECK (codigo_barras IS NULL OR codigo_barras <> codigo_barras_caja)
);
CREATE INDEX IF NOT EXISTS idx_productos_nombre ON productos (lower(nombre));

-- Foto del producto (opcional). Se guarda en esta misma base de datos para no depender de
-- otro servicio. El navegador la achica antes de subirla, así que pesa poco (máximo 500 KB).
-- imagen_version cambia con cada foto nueva para que el navegador no muestre la vieja.
ALTER TABLE productos ADD COLUMN IF NOT EXISTS imagen_version INT;
CREATE TABLE IF NOT EXISTS imagenes_producto (
    producto_id     BIGINT PRIMARY KEY REFERENCES productos(id) ON DELETE CASCADE,
    tipo            VARCHAR(20) NOT NULL CHECK (tipo IN ('image/jpeg', 'image/png', 'image/webp')),
    datos           BYTEA       NOT NULL CHECK (octet_length(datos) <= 512000),
    actualizado_en  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ---------- Cierres de caja ----------
CREATE TABLE IF NOT EXISTS cierres_caja (
    id                BIGSERIAL PRIMARY KEY,
    fecha             DATE          NOT NULL UNIQUE,     -- un cierre por día
    usuario_id        BIGINT        NOT NULL REFERENCES usuarios(id),
    num_transacciones INT           NOT NULL,
    total_ventas      NUMERIC(14,2) NOT NULL,
    total_costo       NUMERIC(14,2) NOT NULL,
    ganancia          NUMERIC(14,2) NOT NULL,
    efectivo_esperado NUMERIC(14,2) NOT NULL,            -- ventas pagadas en efectivo
    efectivo_contado  NUMERIC(14,2) NOT NULL,
    diferencia        NUMERIC(14,2) NOT NULL,            -- contado - esperado
    observaciones     VARCHAR(500),
    cerrado_en        TIMESTAMPTZ   NOT NULL DEFAULT now()
);

-- ---------- Ventas (las "cuentas") ----------
CREATE TABLE IF NOT EXISTS ventas (
    id            BIGSERIAL PRIMARY KEY,
    fecha_hora    TIMESTAMPTZ   NOT NULL DEFAULT now(),
    fecha         DATE          NOT NULL,                -- día de la tienda (zona horaria local)
    usuario_id    BIGINT        NOT NULL REFERENCES usuarios(id),
    estado        VARCHAR(12)   NOT NULL DEFAULT 'COMPLETADA'
                  CHECK (estado IN ('COMPLETADA', 'ANULADA')),
    total         NUMERIC(14,2) NOT NULL CHECK (total >= 0),
    metodo_pago   VARCHAR(15)   NOT NULL DEFAULT 'EFECTIVO'
                  CHECK (metodo_pago IN ('EFECTIVO', 'TRANSFERENCIA', 'TARJETA')),  -- Nequi/Daviplata = transferencia
    monto_pagado  NUMERIC(14,2) NOT NULL CHECK (monto_pagado >= 0),
    vueltas       NUMERIC(14,2) NOT NULL CHECK (vueltas >= 0),
    cliente       VARCHAR(120),                          -- opcional, para la cuenta impresa
    anulada_por   BIGINT REFERENCES usuarios(id),
    anulada_en    TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_ventas_fecha ON ventas (fecha);

CREATE TABLE IF NOT EXISTS detalle_venta (
    id                   BIGSERIAL PRIMARY KEY,
    venta_id             BIGINT        NOT NULL REFERENCES ventas(id) ON DELETE CASCADE,
    producto_id          BIGINT        NOT NULL REFERENCES productos(id),
    nombre_producto      VARCHAR(150)  NOT NULL,          -- nombre de ESE momento
    -- Se vendió por unidad o por caja
    presentacion         VARCHAR(6)    NOT NULL CHECK (presentacion IN ('UNIDAD', 'CAJA')),
    detalle_presentacion VARCHAR(60)   NOT NULL,          -- "und", "kg", "caja x12" (para la cuenta)
    cantidad             NUMERIC(12,3) NOT NULL CHECK (cantidad > 0),   -- cuántas unidades o cajas
    unidades_descontadas NUMERIC(12,3) NOT NULL CHECK (unidades_descontadas > 0),
    -- Precio y costo de ESE momento (si luego cambia el precio, la cuenta vieja no cambia)
    precio_aplicado      NUMERIC(12,2) NOT NULL,          -- precio de 1 unidad o de 1 caja
    costo_total          NUMERIC(14,2) NOT NULL,
    subtotal             NUMERIC(14,2) NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_detalle_venta ON detalle_venta (venta_id);

-- =====================================================================
-- Droguería y compras (diciembre 2026)
-- =====================================================================

-- Datos propios de droguería (todos opcionales: sirven para cualquier tienda)
ALTER TABLE productos ADD COLUMN IF NOT EXISTS laboratorio         VARCHAR(150);  -- laboratorio o marca
ALTER TABLE productos ADD COLUMN IF NOT EXISTS registro_sanitario  VARCHAR(60);   -- INVIMA ...
ALTER TABLE productos ADD COLUMN IF NOT EXISTS principio_activo    VARCHAR(300);
ALTER TABLE productos ADD COLUMN IF NOT EXISTS forma_farmaceutica  VARCHAR(100);
ALTER TABLE productos ADD COLUMN IF NOT EXISTS cum                 VARCHAR(30);   -- expediente-consecutivo
ALTER TABLE productos ADD COLUMN IF NOT EXISTS requiere_formula    BOOLEAN NOT NULL DEFAULT FALSE;
-- Ganancia de cada producto: % que se le suma al costo para sacar el precio de venta (vacío = sin definir)
ALTER TABLE productos ADD COLUMN IF NOT EXISTS margen NUMERIC(6,2)
    CHECK (margen IS NULL OR (margen >= 0 AND margen <= 1000));

-- Configuración extra de la tienda
ALTER TABLE ajustes ADD COLUMN IF NOT EXISTS dias_aviso_vencimiento INT NOT NULL DEFAULT 60
    CHECK (dias_aviso_vencimiento BETWEEN 1 AND 730);
ALTER TABLE ajustes ADD COLUMN IF NOT EXISTS margen_sugerido NUMERIC(5,2) NOT NULL DEFAULT 30
    CHECK (margen_sugerido >= 0 AND margen_sugerido <= 500);   -- % sobre el costo para productos nuevos
ALTER TABLE ajustes ADD COLUMN IF NOT EXISTS recibo_automatico BOOLEAN NOT NULL DEFAULT FALSE;

-- Documento del cliente para el recibo (cédula o NIT, opcional)
ALTER TABLE ventas ADD COLUMN IF NOT EXISTS cliente_documento VARCHAR(30);

-- ---------- Compras a proveedores (facturas que llegan) ----------
CREATE TABLE IF NOT EXISTS compras (
    id              BIGSERIAL PRIMARY KEY,
    proveedor       VARCHAR(150),
    numero_factura  VARCHAR(60),
    fecha_factura   DATE,
    total           NUMERIC(14,2) NOT NULL DEFAULT 0 CHECK (total >= 0),
    origen          VARCHAR(10)   NOT NULL DEFAULT 'MANUAL'
                    CHECK (origen IN ('MANUAL', 'FOTO', 'PDF', 'EXCEL', 'XML')),
    usuario_id      BIGINT        NOT NULL REFERENCES usuarios(id),
    creado_en       TIMESTAMPTZ   NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_compras_creado ON compras (creado_en DESC);

-- ---------- Lotes y fechas de vencimiento ----------
-- El stock oficial sigue en productos.stock. Los lotes dicen de qué fecha de vencimiento es
-- cada parte del stock; al vender se descuenta primero lo que vence antes.
CREATE TABLE IF NOT EXISTS lotes (
    id                 BIGSERIAL PRIMARY KEY,
    producto_id        BIGINT        NOT NULL REFERENCES productos(id) ON DELETE CASCADE,
    codigo             VARCHAR(60),                                  -- número de lote (opcional)
    vencimiento        DATE,                                         -- puede faltar si solo hay lote
    cantidad_inicial   NUMERIC(12,3) NOT NULL CHECK (cantidad_inicial > 0),   -- unidades
    cantidad           NUMERIC(12,3) NOT NULL CHECK (cantidad >= 0),          -- lo que queda
    compra_id          BIGINT REFERENCES compras(id) ON DELETE SET NULL,
    creado_en          TIMESTAMPTZ   NOT NULL DEFAULT now(),
    CONSTRAINT lote_con_dato CHECK (codigo IS NOT NULL OR vencimiento IS NOT NULL)
);
CREATE INDEX IF NOT EXISTS idx_lotes_producto ON lotes (producto_id, vencimiento);
CREATE INDEX IF NOT EXISTS idx_lotes_vencimiento ON lotes (vencimiento) WHERE cantidad > 0;

CREATE TABLE IF NOT EXISTS compra_detalle (
    id               BIGSERIAL PRIMARY KEY,
    compra_id        BIGINT        NOT NULL REFERENCES compras(id) ON DELETE CASCADE,
    producto_id      BIGINT        NOT NULL REFERENCES productos(id),
    descripcion      VARCHAR(200)  NOT NULL,            -- como venía en la factura
    nuevo            BOOLEAN       NOT NULL DEFAULT FALSE,  -- se creó el producto con esta compra
    unidades         NUMERIC(12,3) NOT NULL CHECK (unidades > 0),
    costo_unidad     NUMERIC(12,2) NOT NULL CHECK (costo_unidad >= 0),
    subtotal         NUMERIC(14,2) NOT NULL CHECK (subtotal >= 0),
    lote_id          BIGINT REFERENCES lotes(id) ON DELETE SET NULL
);
CREATE INDEX IF NOT EXISTS idx_compra_detalle ON compra_detalle (compra_id);

-- De qué lote salió cada venta, para devolverlo exacto si se anula
CREATE TABLE IF NOT EXISTS venta_lotes (
    venta_id   BIGINT        NOT NULL REFERENCES ventas(id) ON DELETE CASCADE,
    lote_id    BIGINT        NOT NULL REFERENCES lotes(id) ON DELETE CASCADE,
    cantidad   NUMERIC(12,3) NOT NULL CHECK (cantidad > 0),
    PRIMARY KEY (venta_id, lote_id)
);

-- Catálogo precargado de productos con código de barras (no es inventario: sin precio ni unidades).
-- Lo llena scripts/cargar-catalogo.mjs con datos abiertos de Open Food Facts, Open Beauty Facts y
-- Open Products Facts (licencia ODbL; fotos CC BY-SA). La foto se guarda como enlace, no como archivo.
CREATE TABLE IF NOT EXISTS catalogo_productos (
    codigo        VARCHAR(14)  PRIMARY KEY,
    nombre        VARCHAR(160) NOT NULL,
    marca         VARCHAR(80),
    presentacion  VARCHAR(40),
    imagen_url    VARCHAR(300),
    fuente        VARCHAR(30)  NOT NULL,
    busqueda      VARCHAR(260) NOT NULL,   -- nombre y marca en minúsculas y sin tildes, para buscar
    actualizado   TIMESTAMPTZ  NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_catalogo_busqueda
    ON catalogo_productos USING gin (to_tsvector('simple', busqueda));

-- Cuándo se cargó cada fuente del catálogo (ya no se carga al publicar: se carga a mano con npm run catalogo:cargar)
CREATE TABLE IF NOT EXISTS catalogo_cargas (
    fuente       VARCHAR(30) PRIMARY KEY,
    cargado_en   TIMESTAMPTZ NOT NULL,
    productos    INTEGER     NOT NULL,
    con_foto     INTEGER     NOT NULL
);

-- =====================================================================
-- Levantamiento de requerimientos (diciembre 2026): base de caja, auditoría,
-- factura electrónica opcional, % de ganancia por categoría y código interno.
-- Todo con ADD COLUMN IF NOT EXISTS / CREATE ... IF NOT EXISTS: no se pierde nada de lo que ya hay.
-- =====================================================================

-- Código interno (SKU) opcional, distinto del código de barras
ALTER TABLE productos ADD COLUMN IF NOT EXISTS sku VARCHAR(40);
CREATE UNIQUE INDEX IF NOT EXISTS idx_productos_sku ON productos (lower(sku)) WHERE sku IS NOT NULL;

-- % de ganancia de la categoría: se sugiere a los productos de esa categoría que no tengan uno propio
ALTER TABLE categorias ADD COLUMN IF NOT EXISTS margen NUMERIC(6,2)
    CHECK (margen IS NULL OR (margen >= 0 AND margen <= 1000));
ALTER TABLE categorias ADD COLUMN IF NOT EXISTS descripcion VARCHAR(200);

-- ---------- Base de caja (efectivo con el que abre la caja cada día) ----------
CREATE TABLE IF NOT EXISTS aperturas_caja (
    fecha        DATE          PRIMARY KEY,
    base         NUMERIC(14,2) NOT NULL CHECK (base >= 0),
    usuario_id   BIGINT        NOT NULL REFERENCES usuarios(id),
    creado_en    TIMESTAMPTZ   NOT NULL DEFAULT now(),
    cambiado_por BIGINT REFERENCES usuarios(id),
    cambiado_en  TIMESTAMPTZ
);
-- En el cierre: base + ventas en efectivo = efectivo esperado. Los cierres viejos quedan con base 0.
ALTER TABLE cierres_caja ADD COLUMN IF NOT EXISTS base_inicial   NUMERIC(14,2) NOT NULL DEFAULT 0;
ALTER TABLE cierres_caja ADD COLUMN IF NOT EXISTS ventas_efectivo NUMERIC(14,2);

-- ---------- Comprobante al cobrar: tirilla o factura electrónica ----------
ALTER TABLE ventas ADD COLUMN IF NOT EXISTS tipo_comprobante VARCHAR(12) NOT NULL DEFAULT 'TIRILLA';
ALTER TABLE ventas ADD COLUMN IF NOT EXISTS fe_estado VARCHAR(12);        -- PENDIENTE hasta que haya proveedor
ALTER TABLE ventas ADD COLUMN IF NOT EXISTS fe_referencia VARCHAR(80);    -- CUFE o número que dé el proveedor
ALTER TABLE ventas ADD COLUMN IF NOT EXISTS cliente_correo VARCHAR(120);
DO $$ BEGIN
    ALTER TABLE ventas ADD CONSTRAINT ventas_tipo_comprobante CHECK (tipo_comprobante IN ('TIRILLA', 'ELECTRONICA'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
    ALTER TABLE ventas ADD CONSTRAINT ventas_fe_estado CHECK (fe_estado IS NULL OR fe_estado IN ('PENDIENTE', 'ENVIADA', 'RECHAZADA'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- Costo de UNA unidad en el momento de la venta (además del costo total que ya se guardaba)
ALTER TABLE detalle_venta ADD COLUMN IF NOT EXISTS costo_unitario NUMERIC(12,2);
UPDATE detalle_venta SET costo_unitario = round(costo_total / NULLIF(unidades_descontadas, 0), 2)
 WHERE costo_unitario IS NULL;

-- ---------- Auditoría: quién cambió precios, costos o inventario, y cuándo ----------
CREATE TABLE IF NOT EXISTS auditoria (
    id           BIGSERIAL PRIMARY KEY,
    fecha_hora   TIMESTAMPTZ  NOT NULL DEFAULT now(),
    usuario_id   BIGINT REFERENCES usuarios(id),
    motivo       VARCHAR(30)  NOT NULL,     -- EDICION, ENTRADA, COMPRA, VENTA, ANULACION, CAJA, ...
    producto_id  BIGINT REFERENCES productos(id) ON DELETE SET NULL,
    venta_id     BIGINT REFERENCES ventas(id) ON DELETE SET NULL,
    descripcion  VARCHAR(300) NOT NULL,
    antes        JSONB,
    despues      JSONB
);
CREATE INDEX IF NOT EXISTS idx_auditoria_fecha ON auditoria (fecha_hora DESC);
CREATE INDEX IF NOT EXISTS idx_auditoria_producto ON auditoria (producto_id, fecha_hora DESC);

-- La base de datos anota sola cada cambio de precio, costo, % o inventario de un producto.
-- La aplicación dice quién y por qué con set_config('nn.usuario_id' / 'nn.motivo') dentro de la transacción.
-- Lo que se descuenta en una venta (o vuelve al anularla) no se anota aquí: la venta ya es el registro.
CREATE OR REPLACE FUNCTION auditar_producto() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
    motivo  TEXT := COALESCE(NULLIF(current_setting('nn.motivo', true), ''), 'SISTEMA');
    usuario BIGINT := NULLIF(current_setting('nn.usuario_id', true), '')::bigint;
    antes   JSONB := '{}'::jsonb;
    despues JSONB := '{}'::jsonb;
    campo   TEXT;
    viejo   JSONB;
    nuevo   JSONB;
BEGIN
    IF TG_OP = 'INSERT' THEN
        INSERT INTO auditoria (usuario_id, motivo, producto_id, descripcion, despues)
        VALUES (usuario, motivo, NEW.id, 'Creó el producto',
                jsonb_build_object('precio_unidad', NEW.precio_unidad, 'precio_caja', NEW.precio_caja,
                                   'costo_unidad', NEW.costo_unidad, 'margen', NEW.margen, 'stock', NEW.stock));
        RETURN NEW;
    END IF;
    viejo := to_jsonb(OLD);
    nuevo := to_jsonb(NEW);
    FOREACH campo IN ARRAY ARRAY['precio_unidad', 'precio_caja', 'costo_unidad', 'margen', 'stock', 'activo', 'unidades_por_caja'] LOOP
        IF viejo -> campo IS DISTINCT FROM nuevo -> campo THEN
            antes := antes || jsonb_build_object(campo, viejo -> campo);
            despues := despues || jsonb_build_object(campo, nuevo -> campo);
        END IF;
    END LOOP;
    IF despues = '{}'::jsonb THEN RETURN NEW; END IF;
    IF motivo IN ('VENTA', 'ANULACION') AND (SELECT array_agg(k) FROM jsonb_object_keys(despues) k) = ARRAY['stock'] THEN
        RETURN NEW;
    END IF;
    INSERT INTO auditoria (usuario_id, motivo, producto_id, descripcion, antes, despues)
    VALUES (usuario, motivo, NEW.id,
            CASE WHEN despues ? 'activo' AND NOT NEW.activo THEN 'Quitó el producto de la lista'
                 WHEN despues ? 'stock' AND (despues - 'stock') = '{}'::jsonb THEN 'Cambió el inventario'
                 ELSE 'Cambió precio, costo o inventario' END,
            antes, despues);
    RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS trg_auditar_producto ON productos;
CREATE TRIGGER trg_auditar_producto AFTER INSERT OR UPDATE ON productos
    FOR EACH ROW EXECUTE FUNCTION auditar_producto();

-- Cuentas de prueba que se muestran en la pantalla de ingreso (página de muestra).
-- No pueden cambiar su clave ni su usuario, ni tocar las cuentas de verdad.
ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS es_demo BOOLEAN NOT NULL DEFAULT FALSE;

-- ---------- Cambios de datos que se hacen una sola vez ----------
CREATE TABLE IF NOT EXISTS migraciones_hechas (
    nombre    VARCHAR(80) PRIMARY KEY,
    hecha_en  TIMESTAMPTZ NOT NULL DEFAULT now(),
    detalle   TEXT
);

-- Solo informa (no cambia nada): cuántos productos hay, para verlo en el registro de cada publicación
DO $$ BEGIN
  RAISE NOTICE 'Productos activos en la base: %', (SELECT count(*) FROM productos WHERE activo);
END $$;
