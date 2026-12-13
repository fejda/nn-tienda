/* Pantalla de venta: escaneo de código de barras, carrito, total y vueltas.
 * IMPORTANTE: aquí los números son solo para mostrar. El total y las vueltas REALES
 * los calcula el servidor al cobrar, con los precios de la base de datos. */
(function () {
  'use strict';

  var csrfToken = (document.querySelector('meta[name="_csrf"]') || {}).content || '';
  var csrfHeader = (document.querySelector('meta[name="_csrf_header"]') || {}).content || 'X-CSRF-TOKEN';

  function $(id) { return document.getElementById(id); }

  var carrito = new Map();     // id -> { id, nombre, centavos, stock, cantidad }
  var productoActual = null;
  var enviando = false;

  var formato = new Intl.NumberFormat('es-CO', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
  function pesos(centavos) { return '$ ' + formato.format(centavos / 100); }
  function pesosNumero(n) { return '$ ' + formato.format(Number(n)); }
  function aCentavos(valor) { return Math.round(Number(valor) * 100); }

  // ---------- avisos ----------
  function aviso(texto, tipo) {
    var p = $('aviso');
    p.textContent = texto;
    p.className = 'mensaje ' + (tipo || 'error');
    p.hidden = false;
  }
  function limpiarAviso() { $('aviso').hidden = true; }

  async function mensajeError(res) {
    try {
      var j = await res.json();
      if (j && j.error) return j.error;
    } catch (e) { /* sin cuerpo JSON */ }
    return 'Ocurrió un error. Intenta de nuevo.';
  }

  // ---------- búsqueda por código de barras ----------
  async function buscarProducto(codigo) {
    var res = await fetch('/api/productos/barras?codigo=' + encodeURIComponent(codigo), {
      headers: { 'Accept': 'application/json' },
      credentials: 'same-origin'
    });
    if (res.redirected) { window.location.href = '/login'; return null; }   // sesión vencida
    if (res.status === 404) { aviso('No hay ningún producto con el código ' + codigo, 'error'); return null; }
    if (!res.ok) { aviso(await mensajeError(res), 'error'); return null; }
    return res.json();
  }

  async function procesarCodigo(codigo) {
    codigo = (codigo || '').trim();
    if (!codigo) return;
    limpiarAviso();
    $('resultado').hidden = true;

    var p;
    try {
      p = await buscarProducto(codigo);
    } catch (e) {
      aviso('No se pudo conectar con el servidor.', 'error');
      return;
    }
    if (!p) return;

    if ($('autoAgregar').checked) {
      agregar(p);
      cerrarFicha();
    } else {
      mostrarFicha(p);
    }
  }

  // ---------- ficha del producto (ver detalles) ----------
  function mostrarFicha(p) {
    productoActual = p;
    $('fichaNombre').textContent = p.nombre;
    $('fichaPrecio').textContent = pesosNumero(p.precio);
    $('fichaSirve').textContent = p.paraQueSirve ? 'Sirve para: ' + p.paraQueSirve : '';
    $('fichaCarac').textContent = p.caracteristicas ? 'Características: ' + p.caracteristicas : '';
    $('fichaStock').textContent = 'En stock: ' + p.stock;
    $('fichaImg').src = p.imagen ? '/media/productos/' + encodeURIComponent(p.imagen) : '/img/sin-imagen.svg';
    $('btnAgregar').disabled = p.stock <= 0;
    $('ficha').hidden = false;
  }

  function cerrarFicha() {
    productoActual = null;
    $('ficha').hidden = true;
    $('codigo').focus();
  }

  // ---------- carrito ----------
  function agregar(p) {
    var item = carrito.get(p.id);
    var cantidadActual = item ? item.cantidad : 0;
    if (cantidadActual + 1 > p.stock) {
      aviso('Stock insuficiente de "' + p.nombre + '": solo quedan ' + p.stock + '.', 'error');
      return false;
    }
    if (item) {
      item.cantidad++;
      item.stock = p.stock;
    } else {
      carrito.set(p.id, { id: p.id, nombre: p.nombre, centavos: aCentavos(p.precio), stock: p.stock, cantidad: 1 });
    }
    render();
    return true;
  }

  function cambiarCantidad(id, delta) {
    var item = carrito.get(id);
    if (!item) return;
    var nueva = item.cantidad + delta;
    if (nueva <= 0) { carrito.delete(id); }
    else if (nueva > item.stock) { aviso('Solo quedan ' + item.stock + ' de "' + item.nombre + '".', 'error'); return; }
    else { item.cantidad = nueva; }
    render();
  }

  function totalCentavos() {
    var t = 0;
    carrito.forEach(function (i) { t += i.centavos * i.cantidad; });
    return t;
  }

  function boton(texto, clase, alClic) {
    var b = document.createElement('button');
    b.type = 'button';
    b.textContent = texto;
    b.className = clase;
    b.addEventListener('click', alClic);
    return b;
  }

  function render() {
    var lista = $('lista');
    lista.textContent = '';

    carrito.forEach(function (i) {
      var li = document.createElement('li');
      li.className = 'linea';

      var info = document.createElement('div');
      info.className = 'linea-info';
      var nombre = document.createElement('strong');
      nombre.textContent = i.nombre;
      var detalle = document.createElement('small');
      detalle.className = 'suave';
      detalle.textContent = pesos(i.centavos) + ' c/u';
      info.append(nombre, detalle);

      var control = document.createElement('div');
      control.className = 'linea-control';
      var cant = document.createElement('span');
      cant.className = 'cant';
      cant.textContent = String(i.cantidad);
      control.append(
        boton('−', 'boton-suave mini', function () { cambiarCantidad(i.id, -1); }),
        cant,
        boton('+', 'boton-suave mini', function () { cambiarCantidad(i.id, 1); })
      );

      var sub = document.createElement('strong');
      sub.className = 'linea-subtotal';
      sub.textContent = pesos(i.centavos * i.cantidad);

      var quitar = boton('✕', 'boton-suave mini', function () { carrito.delete(i.id); render(); });
      quitar.setAttribute('aria-label', 'Quitar ' + i.nombre);

      li.append(info, control, sub, quitar);
      lista.append(li);
    });

    $('carritoVacio').hidden = carrito.size > 0;
    $('total').textContent = pesos(totalCentavos());
    actualizarPago();
  }

  function actualizarPago() {
    var total = totalCentavos();
    var texto = $('pagado').value;
    var pagado = texto === '' ? 0 : aCentavos(texto);
    var dif = pagado - total;

    if (dif >= 0) {
      $('etiquetaVueltas').textContent = 'Vueltas';
      $('vueltas').textContent = pesos(dif);
    } else {
      $('etiquetaVueltas').textContent = 'Faltan';
      $('vueltas').textContent = pesos(-dif);
    }

    var valido = texto !== '' && isFinite(pagado) && dif >= 0 && carrito.size > 0;
    $('btnCobrar').disabled = enviando || !valido;
  }

  // ---------- cobrar ----------
  async function cobrar() {
    if (enviando || carrito.size === 0) return;
    var texto = $('pagado').value;
    if (texto === '') return;

    enviando = true;
    actualizarPago();
    limpiarAviso();

    var cuerpo = {
      lineas: Array.from(carrito.values()).map(function (i) { return { productoId: i.id, cantidad: i.cantidad }; }),
      montoPagado: Number(texto)
    };
    var cabeceras = { 'Content-Type': 'application/json', 'Accept': 'application/json' };
    cabeceras[csrfHeader] = csrfToken;

    try {
      var res = await fetch('/api/ventas', {
        method: 'POST',
        headers: cabeceras,
        credentials: 'same-origin',
        body: JSON.stringify(cuerpo)
      });
      if (res.redirected) { window.location.href = '/login'; return; }
      if (!res.ok) { aviso(await mensajeError(res), 'error'); return; }

      var datos = await res.json();
      mostrarResultado(datos);
    } catch (e) {
      aviso('No se pudo confirmar la venta. Revisa el inventario antes de repetirla.', 'error');
    } finally {
      enviando = false;
      actualizarPago();
    }
  }

  function mostrarResultado(d) {
    $('resTotal').textContent = pesosNumero(d.total);
    $('resPagado').textContent = pesosNumero(d.montoPagado);
    $('resVueltas').textContent = pesosNumero(d.vueltas);
    carrito.clear();               // vacía el carrito: un doble clic no puede repetir la venta
    $('pagado').value = '';
    render();
    cerrarFicha();
    $('resultado').hidden = false;
    $('resultado').scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  function nuevaVenta() {
    $('resultado').hidden = true;
    limpiarAviso();
    $('codigo').focus();
  }

  // ---------- eventos ----------
  $('codigo').addEventListener('keydown', function (e) {
    if (e.key === 'Enter') {
      e.preventDefault();                  // el lector USB termina con Enter
      var c = $('codigo').value;
      $('codigo').value = '';
      procesarCodigo(c);
    }
  });
  $('btnBuscar').addEventListener('click', function () {
    var c = $('codigo').value;
    $('codigo').value = '';
    procesarCodigo(c);
  });

  $('btnAgregar').addEventListener('click', function () {
    if (productoActual && agregar(productoActual)) cerrarFicha();
  });
  $('btnCerrarFicha').addEventListener('click', cerrarFicha);

  $('pagado').addEventListener('input', actualizarPago);
  $('pagado').addEventListener('keydown', function (e) {
    if (e.key === 'Enter') { e.preventDefault(); cobrar(); }
  });
  $('btnExacto').addEventListener('click', function () {
    $('pagado').value = String(totalCentavos() / 100);
    actualizarPago();
  });
  $('btnCobrar').addEventListener('click', cobrar);
  $('btnVaciar').addEventListener('click', function () { carrito.clear(); render(); limpiarAviso(); });
  $('btnNueva').addEventListener('click', nuevaVenta);

  $('btnCamara').addEventListener('click', async function () {
    var caja = $('lector');
    var btn = $('btnCamara');
    limpiarAviso();

    if (Lector.activo()) {
      await Lector.detener();
      caja.hidden = true;
      btn.textContent = 'Usar cámara';
      return;
    }
    caja.hidden = false;
    btn.textContent = 'Cerrar cámara';
    try {
      await Lector.iniciar('lector', procesarCodigo);
    } catch (e) {
      caja.hidden = true;
      btn.textContent = 'Usar cámara';
      aviso(e.message, 'error');
    }
  });

  render();
  $('codigo').focus();
})();
