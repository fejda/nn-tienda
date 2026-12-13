package dev.fejda.nntienda.web;

/** Limpia el texto del buscador: sin caracteres de control y con un largo máximo. */
final class Busqueda {

    private Busqueda() {}

    static String limpiar(String q) {
        if (q == null) return "";
        String s = q.replaceAll("\\p{Cntrl}", "").trim();
        return s.length() > 100 ? s.substring(0, 100) : s;
    }
}
