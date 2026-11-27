// GlassTube: Liquid-Glass-Look für die YouTube-TV-Oberfläche (muTube/Cobalt).
// Nur CSS. Cobalt kennt kein backdrop-filter, daher wird Glas über
// durchscheinende Verläufe, helle Kanten-Lichter und weiche Schatten gebaut.
(function () {
  if (window.__glasstube) return;
  window.__glasstube = true;

  // Bausteine
  var GLASS = 'background: linear-gradient(160deg, rgba(255,255,255,0.16) 0%, rgba(255,255,255,0.06) 45%, rgba(255,255,255,0.10) 100%) !important;' +
    'border: 0.0625rem solid rgba(255,255,255,0.22) !important;' +
    'box-shadow: inset 0 0.0625rem 0 rgba(255,255,255,0.35), 0 0.75rem 2rem rgba(0,0,0,0.35) !important;';
  var GLASS_FOCUS = 'background: linear-gradient(160deg, rgba(255,255,255,0.95) 0%, rgba(235,240,255,0.88) 100%) !important;' +
    'border: 0.0625rem solid rgba(255,255,255,0.9) !important;' +
    'box-shadow: inset 0 0.0625rem 0 #fff, 0 0 2rem rgba(150,190,255,0.35), 0 0.75rem 2rem rgba(0,0,0,0.4) !important;';
  var EASE = 'transition: transform 0.25s cubic-bezier(.2,.8,.2,1), box-shadow 0.25s ease, background 0.25s ease, border-color 0.25s ease !important;';

  var css = [
    // Hintergrund: tiefes, leicht farbiges Dunkel statt flachem Grau
    'body, ytlr-app { background: radial-gradient(ellipse at 20% 0%, #1d2540 0%, #0d0f18 55%, #07080c 100%) !important; }',
    'ytlr-app-background-container { opacity: 0.55 !important; }',
    'ytlr-surface-page, ytlr-classic-search-page, ytlr-search-container, ytlr-tv-browse-renderer, ytlr-search-results { background: transparent !important; }',

    // Seitenleiste als schwebende Glasleiste
    'ytlr-guide-response .XnIXw { border-radius: 2rem !important; ' + GLASS + ' margin: 1rem 0 1rem 0.5rem !important; }',
    'ytlr-guide-entry-renderer ytlr-button { border-radius: 1.5rem !important; ' + EASE + ' }',
    'ytlr-guide-entry-renderer ytlr-button.zylon-focus { ' + GLASS_FOCUS + ' }',
    'ytlr-guide-entry-renderer ytlr-button.zylon-focus * { color: #0b0d14 !important; }',

    // Suchfeld und Knöpfe als Glas-Pillen
    'ytlr-text-box { border-radius: 2rem !important; ' + GLASS + EASE + ' }',
    'ytlr-text-box.zylon-focus, ytlr-search-text-box.zylon-focus ytlr-text-box { ' + GLASS_FOCUS + ' color: #0b0d14 !important; }',
    'yt-button-container, ytlr-button { border-radius: 2rem !important; ' + EASE + ' }',
    'ytlr-button-renderer yt-button-container, ytlr-about-results-button yt-button-container { ' + GLASS + ' }',
    'yt-button-container.zylon-focus, ytlr-button-renderer.zylon-focus yt-button-container, ytlr-button.zylon-focus { ' + GLASS_FOCUS + ' }',
    'yt-button-container.zylon-focus *, ytlr-button-renderer.zylon-focus yt-button-container * { color: #0b0d14 !important; fill: #0b0d14 !important; }',
    'ytlr-search-suggestions-chip > * { border-radius: 2rem !important; ' + GLASS + ' }',

    // Kacheln: runde Ecken, Fokus hebt sich mit Glas-Glanz an
    'ytlr-tile-renderer { ' + EASE + ' }',
    'ytlr-tile-header-renderer, ytlr-tile-header-renderer .aGDbqb, ytlr-tile-header-renderer ytlr-thumbnail-details { border-radius: 1.25rem !important; overflow: hidden !important; }',
    'ytlr-tile-header-renderer { box-shadow: 0 0.5rem 1.5rem rgba(0,0,0,0.45) !important; ' + EASE + ' }',
    'ytlr-tile-renderer.zylon-focus { transform: scale(1.06) !important; }',
    'ytlr-tile-renderer.zylon-focus ytlr-tile-header-renderer { box-shadow: 0 0 0 0.1875rem rgba(255,255,255,0.85), 0 0 2.5rem rgba(140,180,255,0.45), 0 1.25rem 2.5rem rgba(0,0,0,0.55) !important; }',
    'ytlr-thumbnail-overlay-time-status-renderer span { border-radius: 0.75rem !important; background: rgba(20,22,30,0.55) !important; border: 0.0625rem solid rgba(255,255,255,0.25) !important; }',
    'ytlr-avatar-lockup-renderer yt-avatar-icon, yt-avatar-icon .iDezQc { border-radius: 50% !important; }',

    // Overlays, Dialoge, Menüs, TizenTube-Einstellungen
    'ytlr-overlay-message-renderer > *, ytlr-dialog-renderer, ytlr-popup-renderer, ytlr-menu-renderer, ytlr-legend, ytlr-feed-nudge-renderer { border-radius: 1.75rem !important; ' + GLASS + ' }',
    'ytlr-menu-item-renderer, ytlr-menu-service-item-renderer { border-radius: 1.25rem !important; ' + EASE + ' }',
    'ytlr-menu-item-renderer.zylon-focus, ytlr-menu-service-item-renderer.zylon-focus { ' + GLASS_FOCUS + ' color: #0b0d14 !important; }',

    // Player: Steuerleiste als Glas, runde Fortschrittsleiste
    'ytlr-transport-controls-renderer, ytlr-player-controls, ytlr-watch-metadata, ytlr-overlay-panel-renderer { border-radius: 2rem !important; }',
    'ytlr-progress-bar, ytlr-progress-bar > div, ytlr-progress-bar * { border-radius: 1rem !important; }',
    'ytlr-transport-controls-renderer ytlr-button.zylon-focus, ytlr-player-controls ytlr-button.zylon-focus { ' + GLASS_FOCUS + ' }'
  ].join('\n');

  function inject() {
    if (document.getElementById('glasstube-css')) return;
    var head = document.head || document.getElementsByTagName('head')[0];
    if (!head) return;
    var s = document.createElement('style');
    s.id = 'glasstube-css';
    s.textContent = css;
    head.appendChild(s);
  }
  inject();
  document.addEventListener('DOMContentLoaded', inject);
  setInterval(inject, 3000);
})();
