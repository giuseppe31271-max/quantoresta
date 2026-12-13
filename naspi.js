'use strict';
/**
 * QuantoResta — motore di calcolo NASpI 2026 (stima informativa).
 * Regole applicate (verificate il 13 dic 2026):
 *  - D.Lgs. 22/2015, artt. 3-5: indennità di disoccupazione per dipendenti
 *    che perdono involontariamente il lavoro, con almeno 13 settimane di
 *    contribuzione nei 4 anni precedenti.
 *  - Retribuzione media mensile = imponibile previdenziale degli ultimi
 *    4 anni / settimane di contribuzione x 4,33.
 *  - Importo iniziale: 75% della retribuzione media fino alla soglia 2026
 *    di 1.456,72 €; sopra la soglia si aggiunge il 25% dell'eccedenza.
 *    Massimale mensile 2026: 1.584,70 € (circolare INPS n. 4/2026).
 *  - Décalage: dal 6° mese di fruizione (8° per chi ha compiuto 55 anni
 *    alla data della domanda) l'importo si riduce del 3% ogni mese,
 *    applicato all'importo del mese precedente (L. 234/2021).
 *  - Durata: metà delle settimane di contribuzione degli ultimi 4 anni,
 *    escluse quelle già usate per precedenti NASpI, max 104 settimane.
 * Il risultato è una STIMA lorda: la NASpI è soggetta a IRPEF e il netto
 * dipende dalla situazione personale. Non è consulenza previdenziale.
 */

const NASPI_2026 = {
  soglia: 1456.72,
  massimale: 1584.70,
  percentualeBase: 0.75,
  percentualeEccedenza: 0.25,
  decalage: 0.03,
  meseDecalage: 6,
  meseDecalageOver55: 8,
  settimaneMinime: 13,
  settimaneMassimeDurata: 104,
};

function round2(x) {
  return Math.round(x * 100) / 100;
}

/**
 * @param {object} input
 * @param {number} input.retribuzioneMediaMensile media mensile imponibile ultimi 4 anni
 * @param {number} input.settimaneContributive settimane di contribuzione ultimi 4 anni
 * @param {boolean} [input.over55] 55 anni compiuti alla data della domanda
 */
function calcolaNaspi(input) {
  const media = Math.max(Number(input.retribuzioneMediaMensile) || 0, 0);
  const settimane = Math.max(Math.round(Number(input.settimaneContributive) || 0), 0);
  const over55 = Boolean(input.over55);
  const p = NASPI_2026;

  const requisitiOk = settimane >= p.settimaneMinime;
  let importoIniziale = 0;
  if (media > 0) {
    importoIniziale = media <= p.soglia
      ? media * p.percentualeBase
      : p.soglia * p.percentualeBase + (media - p.soglia) * p.percentualeEccedenza;
    importoIniziale = Math.min(importoIniziale, p.massimale);
  }

  const settimaneDurata = Math.min(Math.floor(settimane / 2), p.settimaneMassimeDurata);
  const mesiDurata = Math.ceil((settimaneDurata * 7) / 30);
  const meseInizioDecalage = over55 ? p.meseDecalageOver55 : p.meseDecalage;

  const pianoMensile = [];
  let importo = importoIniziale;
  for (let mese = 1; mese <= mesiDurata; mese++) {
    if (mese >= meseInizioDecalage) importo = importo * (1 - p.decalage);
    pianoMensile.push({ mese, importo: round2(importo) });
  }
  const totaleLordo = round2(pianoMensile.reduce((s, r) => s + r.importo, 0));

  return {
    requisitiOk,
    retribuzioneMediaMensile: round2(media),
    settimaneContributive: settimane,
    importoIniziale: round2(importoIniziale),
    alMassimale: importoIniziale >= p.massimale,
    settimaneDurata,
    mesiDurata,
    meseInizioDecalage,
    pianoMensile,
    totaleLordo,
  };
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { calcolaNaspi, NASPI_2026 };
}

// ---- Collegamento alla pagina (solo nel browser) ----
if (typeof document !== 'undefined') {
  const $ = (id) => document.getElementById(id);
  const fmt = (n) => n.toLocaleString('it-IT', { style: 'currency', currency: 'EUR' });

  function aggiorna() {
    const media = parseFloat(String($('media-naspi').value).replace(',', '.'));
    const settimane = parseInt($('settimane-naspi').value, 10);
    if (!media || media <= 0 || !settimane || settimane <= 0) {
      $('risultato-naspi').classList.add('vuoto');
      return;
    }
    const r = calcolaNaspi({
      retribuzioneMediaMensile: media,
      settimaneContributive: settimane,
      over55: $('over55-naspi').checked,
    });
    $('risultato-naspi').classList.remove('vuoto');
    $('importo-naspi').textContent = fmt(r.importoIniziale) + ' / mese';
    $('durata-naspi').textContent = r.requisitiOk
      ? 'Durata stimata: ' + r.settimaneDurata + ' settimane (circa ' + r.mesiDurata + ' mesi) · Totale lordo stimato: ' + fmt(r.totaleLordo)
      : '⚠️ Con meno di 13 settimane di contribuzione negli ultimi 4 anni la NASpI non spetta.';
    const righe = r.pianoMensile.map((m) =>
      '<div class="riga' + (m.mese >= r.meseInizioDecalage ? ' neg' : '') + '"><span>Mese ' + m.mese +
      (m.mese === r.meseInizioDecalage ? ' (inizia la riduzione del 3%)' : '') +
      '</span><strong>' + fmt(m.importo) + '</strong></div>').join('');
    $('dettaglio-naspi').innerHTML = righe +
      '<div class="riga tot"><span>Totale lordo stimato</span><strong>' + fmt(r.totaleLordo) + '</strong></div>';
  }

  document.addEventListener('DOMContentLoaded', () => {
    ['media-naspi', 'settimane-naspi'].forEach((id) => $(id).addEventListener('input', aggiorna));
    $('over55-naspi').addEventListener('change', aggiorna);
    document.querySelectorAll('[data-media]').forEach((btn) => {
      btn.addEventListener('click', () => {
        $('media-naspi').value = btn.getAttribute('data-media');
        aggiorna();
      });
    });
    aggiorna();
  });
}
