/* Gedeeld scriptje: het uitklapmenu op kleine schermen.
   Vanilla levert alleen de opmaak; het open- en dichtklappen doen we zelf. */
(function () {
  'use strict';
  function init() {
    var button = document.querySelector('.js-menu-button');
    var navigation = document.getElementById('navigation');
    if (!button || !navigation) { return; }
    button.addEventListener('click', function () {
      var open = navigation.classList.toggle('has-menu-open');
      button.setAttribute('aria-expanded', open ? 'true' : 'false');
      button.textContent = open ? 'Sluit menu' : 'Menu';
    });
  }
  if (document.readyState === 'loading') { document.addEventListener('DOMContentLoaded', init); }
  else { init(); }
})();
