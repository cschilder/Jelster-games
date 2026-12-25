/* Jelster Games - kleurenschema.
 *
 * Dit kleine script staat bovenaan elke pagina en wordt als eerste
 * uitgevoerd, zodat de gekozen kleuren er meteen zijn (geen flits van het
 * standaardschema). De kleuren zelf staan in jelster.css, onder "Kleurenschema's".
 * Het keuzemenu wordt in kern.js gemaakt.
 *
 * Een schema toevoegen? Zet het hier in de lijst en maak in jelster.css een
 * blok [data-thema="<naam>"] met de kleuren.
 */
(function () {
  'use strict';
  var KEY = 'jelster.thema';
  var THEMAS = [
    { naam: 'jelle', titel: 'Jelle (amber)' },
    { naam: 'witwasser', titel: 'Witwasser (oranje)' },
    { naam: 'yellow', titel: 'Yellow Jelster (geel)' },
    { naam: 'wijvenbier', titel: 'Wijvenbier (roze)' },
    { naam: 'minimango', titel: 'Mini Mango (limoen)' },
    { naam: 'blacksmith', titel: 'Bionic Blacksmith (ijsblauw)' }
  ];

  function known(naam) {
    for (var i = 0; i < THEMAS.length; i += 1) {
      if (THEMAS[i].naam === naam) { return true; }
    }
    return false;
  }

  function current() {
    var naam = null;
    try { naam = window.localStorage.getItem(KEY); } catch (e) { naam = null; }
    return known(naam) ? naam : THEMAS[0].naam;
  }

  function apply(naam) {
    if (!known(naam)) { naam = THEMAS[0].naam; }
    document.documentElement.setAttribute('data-thema', naam);
    return naam;
  }

  apply(current());

  window.JGThema = {
    lijst: THEMAS,
    huidig: current,
    kies: function (naam) {
      naam = apply(naam);
      var select = document.getElementById('jg-thema');
      if (select) { select.value = naam; }
      try { window.localStorage.setItem(KEY, naam); } catch (e) { /* dan alleen voor deze pagina */ }
    }
  };
}());
