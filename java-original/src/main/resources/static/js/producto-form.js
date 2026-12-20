/* Formulario de producto: llenar el código de barras con lector USB o con la cámara. */
(function () {
  'use strict';

  var campo = document.getElementById('codigoBarras');
  if (!campo) return;

  // Los lectores USB terminan con Enter: sin esto, se enviaría el formulario a medias.
  campo.addEventListener('keydown', function (e) {
    if (e.key === 'Enter') e.preventDefault();
  });

  var boton = document.getElementById('btnEscanear');
  var caja = document.getElementById('lector');
  var aviso = document.getElementById('avisoLector');
  if (!boton || !caja) return;

  function mostrarAviso(texto) {
    aviso.textContent = texto;
    aviso.hidden = false;
  }

  async function cerrar() {
    await Lector.detener();
    caja.hidden = true;
    boton.textContent = 'Escanear con la cámara';
  }

  boton.addEventListener('click', async function () {
    aviso.hidden = true;
    if (Lector.activo()) { await cerrar(); return; }

    caja.hidden = false;
    boton.textContent = 'Cerrar cámara';
    try {
      await Lector.iniciar('lector', async function (codigo) {
        campo.value = codigo.trim();
        await cerrar();
        campo.focus();
      });
    } catch (e) {
      caja.hidden = true;
      boton.textContent = 'Escanear con la cámara';
      mostrarAviso(e.message);
    }
  });
})();
