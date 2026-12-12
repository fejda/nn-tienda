/* Botón "Imprimir": cualquier elemento con el atributo data-imprimir abre el diálogo de impresión. */
(function () {
  'use strict';
  document.querySelectorAll('[data-imprimir]').forEach(function (el) {
    el.addEventListener('click', function () { window.print(); });
  });
})();
