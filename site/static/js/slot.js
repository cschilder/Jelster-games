/* Jelster Games - drempel tegen meekijken in de broncode.
 *
 * Dit script zet de rechtermuisknop en de sneltoetsen voor "bron bekijken"
 * en de ontwikkelhulpmiddelen uit (F12, Ctrl+U, Ctrl+Shift+I/J/C, Ctrl+S).
 *
 * EERLIJK IS EERLIJK: dit is een drempel, geen slot. Wie wil, komt er
 * altijd omheen (via het menu van de browser, of door dit script uit te
 * zetten). Een browser MOET de pagina's, de opmaak en de scripts kunnen
 * ophalen om ze te tonen, dus ze zijn nooit echt te verbergen.
 * De echte beveiliging zit ergens anders: de antwoorden, de kaarten en de
 * ranglijst staan op de server en komen nooit in de browser.
 *
 * Uitzetten? Zet hieronder AAN op false.
 */
(function () {
  'use strict';
  var AAN = true;
  if (!AAN) { return; }

  /* In een invulveld blijft alles gewoon werken (plakken, kopieren). */
  function inField(node) {
    var tag = node && node.tagName ? node.tagName.toLowerCase() : '';
    return tag === 'input' || tag === 'textarea' || tag === 'select';
  }

  // Rechtermuisknop, en op een telefoon lang drukken.
  document.addEventListener('contextmenu', function (event) {
    if (!inField(event.target)) { event.preventDefault(); }
  });

  // Plaatjes niet naar het bureaublad kunnen slepen.
  document.addEventListener('dragstart', function (event) {
    if (event.target && event.target.tagName === 'IMG') { event.preventDefault(); }
  });

  // Sneltoetsen voor bron bekijken, opslaan en de ontwikkelhulpmiddelen.
  document.addEventListener('keydown', function (event) {
    var key = (event.key || '').toLowerCase();
    var ctrl = event.ctrlKey || event.metaKey;      // metaKey = Cmd op een Mac
    var blocked =
      key === 'f12' ||
      (ctrl && !event.shiftKey && !event.altKey && (key === 'u' || key === 's')) ||
      (ctrl && event.shiftKey && (key === 'i' || key === 'j' || key === 'c' || key === 'k')) ||
      (event.metaKey && event.altKey && (key === 'i' || key === 'j' || key === 'c' || key === 'u'));
    if (blocked) {
      event.preventDefault();
      event.stopPropagation();
    }
  }, true);
}());
