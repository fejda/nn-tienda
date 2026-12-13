/* Lector de CÓDIGOS DE BARRAS con la cámara (usa la librería html5-qrcode alojada en este mismo servidor).
 * Uso:  Lector.iniciar('idDelDiv', function (codigo) { ... });   Lector.detener();
 * La cámara del navegador solo funciona con HTTPS o en localhost. */
(function () {
  'use strict';

  var instancia = null;
  var activo = false;
  var ultimoCodigo = '';
  var ultimoMomento = 0;

  function formatos() {
    var F = window.Html5QrcodeSupportedFormats;
    return [F.EAN_13, F.EAN_8, F.UPC_A, F.UPC_E, F.CODE_128, F.CODE_39, F.ITF, F.CODABAR];
  }

  function mensajeDeError(e) {
    var texto = String(e && e.message ? e.message : e);
    if (!window.isSecureContext) {
      return 'La cámara solo funciona con HTTPS o en localhost.';
    }
    if (/NotAllowed|Permission/i.test(texto)) {
      return 'No diste permiso para usar la cámara. Actívalo en el navegador y vuelve a intentar.';
    }
    if (/NotFound|Requested device not found/i.test(texto)) {
      return 'No se encontró ninguna cámara en este dispositivo.';
    }
    return 'No se pudo abrir la cámara: ' + texto;
  }

  async function iniciar(idContenedor, alLeer) {
    if (activo) return;
    if (!window.Html5Qrcode) throw new Error('No se cargó la librería del lector.');

    instancia = new Html5Qrcode(idContenedor, {
      formatsToSupport: formatos(),
      verbose: false,
      experimentalFeatures: { useBarCodeDetectorIfSupported: true }
    });

    var config = {
      fps: 10,
      // Caja rectangular: los códigos de barras son anchos y bajos
      qrbox: function (ancho, alto) {
        return {
          width: Math.floor(Math.min(ancho * 0.9, 360)),
          height: Math.floor(Math.max(60, Math.min(alto * 0.5, 160)))
        };
      }
    };

    function alExito(texto) {
      var ahora = Date.now();
      // Ignora el mismo código leído varias veces seguidas (2,5 s)
      if (texto === ultimoCodigo && ahora - ultimoMomento < 2500) return;
      ultimoCodigo = texto;
      ultimoMomento = ahora;
      alLeer(texto);
    }

    try {
      await instancia.start({ facingMode: 'environment' }, config, alExito, function () { /* sin código en este cuadro */ });
      activo = true;
    } catch (e) {
      instancia = null;
      throw new Error(mensajeDeError(e));
    }
  }

  async function detener() {
    if (!instancia) { activo = false; return; }
    try {
      await instancia.stop();
      instancia.clear();
    } catch (e) { /* ya estaba detenida */ }
    instancia = null;
    activo = false;
  }

  window.Lector = {
    iniciar: iniciar,
    detener: detener,
    activo: function () { return activo; }
  };
})();
