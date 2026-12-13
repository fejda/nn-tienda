-- =====================================================================
-- nn-tienda · Esquema de base de datos (PostgreSQL, p. ej. Neon)
-- Sirve para cualquiera de los dos caminos (Java o Next.js).
--
-- Idea central: el inventario SIEMPRE se guarda en la unidad más pequeña
-- (una pasta, un jabón, un gramo). Una "caja" es solo una forma de vender
-- N unidades a otro precio. Así nunca se descuadra el stock.
-- =====================================================================

-- ---------- Usuarios y roles ----------
CREATE TABLE usuarios (
    id                BIGSERIAL PRIMARY KEY,
    username          VARCHAR(50)  NOT NULL UNIQUE,
    nombre_completo   VARCHAR(120) NOT NULL,
    password_hash     VARCHAR(100) NOT NULL,            -- hash bcrypt, NUNCA la clave
    rol               VARCHAR(10)  NOT NULL CHECK (rol IN ('ADMIN', 'CAJERO')),
    activo            BOOLEAN      NOT NULL DEFAULT TRUE,
    intentos_fallidos INT          NOT NULL DEFAULT 0,
    bloqueado_hasta   TIMESTAMPTZ,
    creado_en         TIMESTAMPTZ  NOT NULL DEFAULT now()
);

-- ---------- Categorías (aseo, comida, droguería, ...) ----------
CREATE TABLE categorias (
    id     BIGSERIAL PRIMARY KEY,
    nombre VARCHAR(60) NOT NULL UNIQUE
);

-- ---------- Productos ----------
CREATE TABLE productos (
    id                  BIGSERIAL PRIMARY KEY,
    nombre              VARCHAR(150) NOT NULL,
    categoria_id        BIGINT REFERENCES categorias(id),

    -- Código de la unidad. Opcional: hay productos sueltos sin código.
    codigo_barras       VARCHAR(64) UNIQUE,

    -- Cómo se mide la unidad: UND (pieza), KG, LB, L. Para granel se usan decimales.
    unidad_medida       VARCHAR(5)    NOT NULL DEFAULT 'UND'
                        CHECK (unidad_medida IN ('UND', 'KG', 'LB', 'L')),
    precio_unidad       NUMERIC(12,2) NOT NULL CHECK (precio_unidad >= 0),
    costo_unidad        NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (costo_unidad >= 0),

    -- Presentación por caja (opcional). Si se llena, se puede vender la caja entera.
    unidades_por_caja   INT           CHECK (unidades_por_caja IS NULL OR unidades_por_caja >= 2),
    precio_caja         NUMERIC(12,2) CHECK (precio_caja IS NULL OR precio_caja >= 0),
    codigo_barras_caja  VARCHAR(64) UNIQUE,              -- la caja suele traer otro código

    -- Stock en UNIDADES (admite decimales para granel).
    stock               NUMERIC(12,3) NOT NULL DEFAULT 0 CHECK (stock >= 0),
    umbral_stock_bajo   NUMERIC(12,3) NOT NULL DEFAULT 5 CHECK (umbral_stock_bajo >= 0),

    descripcion         TEXT,
    imagen_url          VARCHAR(500),
    activo              BOOLEAN     NOT NULL DEFAULT TRUE,
    creado_en           TIMESTAMPTZ NOT NULL DEFAULT now(),
    actualizado_en      TIMESTAMPTZ NOT NULL DEFAULT now(),

    -- Caja completa o nada: si hay unidades por caja, debe haber precio de caja (y al revés)
    CONSTRAINT caja_completa CHECK (
        (unidades_por_caja IS NULL AND precio_caja IS NULL)
     OR (unidades_por_caja IS NOT NULL AND precio_caja IS NOT NULL))
);
CREATE INDEX idx_productos_nombre ON productos (lower(nombre));

-- ---------- Ventas (las "cuentas") ----------
CREATE TABLE cierres_caja (
    id                BIGSERIAL PRIMARY KEY,
    fecha             DATE          NOT NULL UNIQUE,     -- un cierre por día
    usuario_id        BIGINT        NOT NULL REFERENCES usuarios(id),
    num_transacciones INT           NOT NULL,
    total_ventas      NUMERIC(14,2) NOT NULL,
    total_costo       NUMERIC(14,2) NOT NULL,
    ganancia          NUMERIC(14,2) NOT NULL,
    efectivo_contado  NUMERIC(14,2) NOT NULL,
    diferencia        NUMERIC(14,2) NOT NULL,            -- contado - esperado
    observaciones     VARCHAR(500),
    cerrado_en        TIMESTAMPTZ   NOT NULL DEFAULT now()
);

CREATE TABLE ventas (
    id            BIGSERIAL PRIMARY KEY,
    fecha_hora    TIMESTAMPTZ   NOT NULL DEFAULT now(),
    usuario_id    BIGINT        NOT NULL REFERENCES usuarios(id),
    estado        VARCHAR(12)   NOT NULL DEFAULT 'COMPLETADA'
                  CHECK (estado IN ('COMPLETADA', 'ANULADA')),
    total         NUMERIC(14,2) NOT NULL CHECK (total >= 0),
    monto_pagado  NUMERIC(14,2) NOT NULL CHECK (monto_pagado >= 0),
    vueltas       NUMERIC(14,2) NOT NULL CHECK (vueltas >= 0),
    cliente       VARCHAR(120),                          -- opcional, para la factura
    cierre_id     BIGINT REFERENCES cierres_caja(id)
);
CREATE INDEX idx_ventas_fecha ON ventas (fecha_hora);

CREATE TABLE detalle_venta (
    id                   BIGSERIAL PRIMARY KEY,
    venta_id             BIGINT        NOT NULL REFERENCES ventas(id) ON DELETE CASCADE,
    producto_id          BIGINT        NOT NULL REFERENCES productos(id),
    -- Se vendió por unidad o por caja
    presentacion         VARCHAR(6)    NOT NULL CHECK (presentacion IN ('UNIDAD', 'CAJA')),
    cantidad             NUMERIC(12,3) NOT NULL CHECK (cantidad > 0),   -- cuántas unidades o cajas
    unidades_descontadas NUMERIC(12,3) NOT NULL CHECK (unidades_descontadas > 0),
    -- Precios y costo de ESE momento (si luego cambia el precio, la cuenta vieja no cambia)
    precio_aplicado      NUMERIC(12,2) NOT NULL,          -- precio de 1 unidad o de 1 caja
    costo_total          NUMERIC(14,2) NOT NULL,
    subtotal             NUMERIC(14,2) NOT NULL
);
