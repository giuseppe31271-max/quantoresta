'use strict';
/**
 * QuantoResta — motore di calcolo pensione netta stimata 2026.
 * Regole applicate (verificate il 13 dic 2026):
 *  - Pensione lorda annua = rata lorda mensile x 13 mensilità.
 *  - IRPEF 2026 (L. 199/2025): 23% fino a 28.000 €, 33% da 28.001 a
 *    50.000 €, 43% oltre.
 *  - Detrazione per redditi da pensione (art. 13, commi 3 e 3-bis, TUIR):
 *    1.955 € fino a 8.500 € di reddito (no tax area); 700 + 1.255 x
 *    (28.000 - R) / 19.500 tra 8.501 e 28.000 €; 700 x (50.000 - R) /
 *    22.000 tra 28.001 e 50.000 €; zero oltre. Maggiorazione di 50 € per
 *    redditi tra 25.000 e 29.000 €. Rapporti troncati alla 4ª cifra
 *    decimale (art. 13, comma 6, TUIR).
 *  - Addizionali regionale e comunale: indicative e modificabili
 *    (default 1,73% + 0,50%, come nel calcolatore stipendio), applicate
 *    sul reddito annuo se l'IRPEF netta è dovuta.
 * Ipotesi: la pensione è l'unico reddito, percepita per tutto l'anno,
 * senza familiari a carico né oneri deducibili/detraibili, senza
 * quattordicesima. Il risultato è una STIMA, non consulenza fiscale.
 */

function round2(x) {
  return Math.round(x * 100) / 100;
}

function tronca4(x) {
  return Math.floor(x * 10000) / 10000;
}

const SCAGLIONI_2026 = [
  { finoA: 28000, aliquota: 0.23 },
  { finoA: 50000, aliquota: 0.33 },
  { finoA: Infinity, aliquota: 0.43 },
];

function irpefLorda(reddito) {
  let imposta = 0;
  let precedente = 0;
  for (const s of SCAGLIONI_2026) {
    if (reddito <= precedente) break;
    imposta += (Math.min(reddito, s.finoA) - precedente) * s.aliquota;
    precedente = s.finoA;
  }
  return imposta;
}

function detrazionePensione(reddito) {
  let detrazione = 0;
  if (reddito <= 8500) detrazione = 1955;
  else if (reddito <= 28000) detrazione = 700 + 1255 * tronca4((28000 - reddito) / 19500);
  else if (reddito <= 50000) detrazione = 700 * tronca4((50000 - reddito) / 22000);
  if (reddito > 25000 && reddito <= 29000) detrazione += 50;
  return detrazione;
}

/**
 * @param {object} input
 * @param {number} input.lordaMensile pensione lorda mensile (rata ordinaria)
 * @param {number} [input.addRegionale] aliquota % addizionale regionale (default 1.73)
 * @param {number} [input.addComunale] aliquota % addizionale comunale (default 0.50)
 */
function calcolaPensioneNetta(input) {
  const lordaMensile = Math.max(Number(input.lordaMensile) || 0, 0);
  const addRegionale = input.addRegionale != null ? Number(input.addRegionale) : 1.73;
  const addComunale = input.addComunale != null ? Number(input.addComunale) : 0.50;

  const lordaAnnua = lordaMensile * 13;
  const impostaLorda = irpefLorda(lordaAnnua);
  const detrazione = Math.min(detrazionePensione(lordaAnnua), impostaLorda);
  const irpefNetta = Math.max(impostaLorda - detrazione, 0);
  const addizionali = irpefNetta > 0 ? lordaAnnua * (addRegionale + addComunale) / 100 : 0;
  const nettaAnnua = lordaAnnua - irpefNetta - addizionali;

  return {
    lordaMensile: round2(lordaMensile),
    lordaAnnua: round2(lordaAnnua),
    irpefLorda: round2(impostaLorda),
    detrazione: round2(detrazione),
    irpefNetta: round2(irpefNetta),
    addizionali: round2(addizionali),
    nettaAnnua: round2(nettaAnnua),
    nettaMensile: round2(nettaAnnua / 13),
  };
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { calcolaPensioneNetta, detrazionePensione, irpefLorda };
}

// ---- Collegamento alla pagina (solo nel browser) ----
if (typeof document !== 'undefined') {
  const $ = (id) => document.getElementById(id);
  const fmt = (n) => n.toLocaleString('it-IT', { style: 'currency', currency: 'EUR' });

  function aggiorna() {
    const lorda = parseFloat(String($('lorda-pensione').value).replace(',', '.'));
    if (!lorda || lorda <= 0) {
      $('risultato-pensione').classList.add('vuoto');
      return;
    }
    const r = calcolaPensioneNetta({ lordaMensile: lorda });
    $('risultato-pensione').classList.remove('vuoto');
    $('netta-pensione').textContent = fmt(r.nettaMensile) + ' / mese';
    $('annua-pensione').innerHTML = 'Netta annua stimata: <strong>' + fmt(r.nettaAnnua) +
      '</strong> su 13 mensilità (lorda annua ' + fmt(r.lordaAnnua) + ')';
    $('dettaglio-pensione').innerHTML =
      '<div class="riga"><span>Pensione lorda annua (13 mensilità)</span><strong>' + fmt(r.lordaAnnua) + '</strong></div>' +
      '<div class="riga neg"><span>IRPEF lorda 2026</span><strong>− ' + fmt(r.irpefLorda) + '</strong></div>' +
      '<div class="riga pos"><span>Detrazione per redditi da pensione</span><strong>+ ' + fmt(r.detrazione) + '</strong></div>' +
      '<div class="riga neg"><span>IRPEF netta</span><strong>− ' + fmt(r.irpefNetta) + '</strong></div>' +
      '<div class="riga neg"><span>Addizionali regionale e comunale (stima 2,23%)</span><strong>− ' + fmt(r.addizionali) + '</strong></div>' +
      '<div class="riga tot"><span>Pensione netta annua stimata</span><strong>' + fmt(r.nettaAnnua) + '</strong></div>';
  }

  document.addEventListener('DOMContentLoaded', () => {
    $('lorda-pensione').addEventListener('input', aggiorna);
    document.querySelectorAll('[data-lorda]').forEach((btn) => {
      btn.addEventListener('click', () => {
        $('lorda-pensione').value = btn.getAttribute('data-lorda');
        aggiorna();
      });
    });
    aggiorna();
  });
}
