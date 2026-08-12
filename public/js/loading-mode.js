// Decide que variante de pantalla de carga corresponde, antes del primer
// pintado (por eso se carga sin defer, justo despues del <link> de estilos):
// "brand" (huella + imprinting Now) en un F5 o al entrar al menu inicial;
// "generic" (spinner) en cualquier otra navegacion interna.
//
// No puede ir inline en el <head>: la CSP del server exige script-src 'self',
// asi que un <script> sin src no ejecuta. Por eso partials/head.ejs deja la
// mitad "servidor" de la decision (que ruta es inicio) en un atributo
// data-home-route sobre <html>, y este archivo la combina con la mitad
// "cliente" (si esto es un reload), que solo se sabe via la Navigation Timing
// API.
;(function () {
  var isHomeRoute = document.documentElement.dataset.homeRoute === '1'
  var nav = window.performance && performance.getEntriesByType && performance.getEntriesByType('navigation')[0]
  var isReload = nav ? nav.type === 'reload' : false
  document.documentElement.dataset.loading = isReload || isHomeRoute ? 'brand' : 'generic'
})()
