'use strict';
/**
 * QuantoResta — motore di calcolo tredicesima netta 2026.
 * Regole applicate (verificate il 12 dic 2026):
 *  - Tredicesima lorda = retribuzione lorda mensile x mesi maturati / 12.
 *    Matura in dodicesimi: un rateo per ogni mese di servizio nell'anno
 *    (il mese conta di norma se si sono lavorati almeno 15 giorni; la base
 *    esatta dipende dal CCNL: paga base, scatti, superminimo e voci fisse).
 *  - Contributi INPS a carico del lavoratore: 9,19% per la generalità dei
 *    dipendenti privati (9,49% nelle aziende soggette a CIGS; 8,80% nel
 *    pubblico impiego).
 *  - IRPEF: sulle mensilità aggiuntive il sostituto d'imposta applica le
 *    aliquote con gli scaglioni annui ragguagliati a mese (art. 23 DPR
 *    600/1973), SENZA detrazioni per lavoro dipendente e familiari a carico,
 *    già ripartite sulle 12 mensilità ordinarie. Scaglioni 2026 (L. 199/2025):
 *    23% fino a 28.000 € annui (2.333,33 € mensili di imponibile), 33% fino a
 *    50.000 € (4.166,67 € mensili), 43% oltre.
 *  - Addizionali regionale e comunale: non si trattengono sulla tredicesima;
 *    si calcolano sul reddito annuo e si pagano a rate l'anno successivo.
 *  - Il netto non è definitivo: a dicembre (o entro il 28 febbraio) il datore
 *    fa il conguaglio sull'intero reddito annuo con tutte le detrazioni.
 * Il risultato è una STIMA, non una consulenza fiscale.
 */

function round2(x) {
  return Math.round(x * 100) / 100;
}

// Scaglioni IRPEF 2026 ragguagliati a mese (annui / 12)
const SCAGLIONI_MENSILI_2026 = [
  { finoA: 28000 / 12, aliquota: 0.23 },
  { finoA: 50000 / 12, aliquota: 0.33 },
  { finoA: Infinity, aliquota: 0.43 },
];

function irpefMensile(imponibile) {
  let imposta = 0;
  let precedente = 0;
  for (const s of SCAGLIONI_MENSILI_2026) {
    if (imponibile <= precedente) break;
    const quota = Math.min(imponibile, s.finoA) - precedente;
    imposta += quota * s.aliquota;
    precedente = s.finoA;
  }
  return imposta;
}

/**
 * @param {object} input
 * @param {number} input.lordoMensile  retribuzione lorda mensile (base tredicesima)
 * @param {number} [input.mesi]        mesi maturati nell'anno (1-12, default 12)
 * @param {number} [input.aliquotaInps] aliquota contributi dipendente (default 0.0919)
 */
function calcolaTredicesima(input) {
  const lordoMensile = Math.max(Number(input.lordoMensile) || 0, 0);
  const mesi = Math.min(Math.max(Math.round(Number(input.mesi) || 12), 0), 12);
  const aliquotaInps = input.aliquotaInps != null ? Number(input.aliquotaInps) : 0.0919;

  const lorda = lordoMensile * mesi / 12;
  const inps = lorda * aliquotaInps;
  const imponibile = lorda - inps;
  const irpef = irpefMensile(imponibile);
  const netta = lorda - inps - irpef;

  return {
    lordoMensile: round2(lordoMensile),
    mesi,
    aliquotaInps,
    lorda: round2(lorda),
    inps: round2(inps),
    imponibile: round2(imponibile),
    irpef: round2(irpef),
    netta: round2(netta),
    trattenutePct: lorda > 0 ? round2((inps + irpef) / lorda * 100) : 0,
  };
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { calcolaTredicesima, irpefMensile, SCAGLIONI_MENSILI_2026 };
}

// ---- Collegamento alla pagina (solo nel browser) ----
if (typeof document !== 'undefined') {
  const $ = (id) => document.getElementById(id);
  const fmt = (n) => n.toLocaleString('it-IT', { style: 'currency', currency: 'EUR' });

  function leggiNumero(id) {
    const v = ($(id).value || '').replace(/\./g, '').replace(',', '.');
    const n = parseFloat(v);
    return isNaN(n) ? 0 : n;
  }

  function render(r) {
    $('netta-tred').textContent = fmt(r.netta);
    $('lorda-tred').textContent = fmt(r.lorda);
    $('trattenute-tred').textContent = r.trattenutePct.toLocaleString('it-IT') + '%';

    const pct = (v) => Math.max((v / (r.lorda || 1)) * 100, 0);
    $('bar-netto-tred').style.width = pct(Math.max(r.netta, 0)) + '%';
    $('bar-inps-tred').style.width = pct(r.inps) + '%';
    $('bar-irpef-tred').style.width = pct(r.irpef) + '%';
    $('legenda-tred').innerHTML =
      `<span><i class="dot verde"></i>Netto ${pct(Math.max(r.netta, 0)).toFixed(1)}%</span>` +
      `<span><i class="dot blu"></i>INPS ${pct(r.inps).toFixed(1)}%</span>` +
      `<span><i class="dot rosso"></i>IRPEF ${pct(r.irpef).toFixed(1)}%</span>`;

    const righe = [
      ['Tredicesima lorda (' + fmt(r.lordoMensile) + ' × ' + r.mesi + '/12)', fmt(r.lorda), 'sub'],
      ['Contributi INPS (' + (r.aliquotaInps * 100).toLocaleString('it-IT') + '%)', '− ' + fmt(r.inps), 'neg'],
      ['Imponibile fiscale', fmt(r.imponibile), ''],
      ['IRPEF (scaglioni mensili, senza detrazioni)', '− ' + fmt(r.irpef), 'neg'],
      ['Addizionali regionale e comunale', 'non trattenute sulla tredicesima', ''],
      ['Tredicesima netta stimata', fmt(r.netta), 'tot'],
    ];
    $('dettaglio-tred').innerHTML = righe
      .map(([voce, valore, cls]) =>
        `<div class="riga ${cls}"><span>${voce}</span><strong>${valore}</strong></div>`)
      .join('');
  }

  function aggiorna() {
    const lordoMensile = leggiNumero('lordo-mensile');
    if (!lordoMensile || lordoMensile <= 0) {
      $('risultato-tred').classList.add('vuoto');
      return;
    }
    $('risultato-tred').classList.remove('vuoto');
    const mesi = parseInt($('mesi-tred').value, 10) || 12;
    const aliquotaInps = parseFloat($('aliquota-inps-tred').value) || 0.0919;
    render(calcolaTredicesima({ lordoMensile, mesi, aliquotaInps }));
  }

  document.addEventListener('DOMContentLoaded', () => {
    $('lordo-mensile').addEventListener('input', aggiorna);
    $('mesi-tred').addEventListener('change', aggiorna);
    $('aliquota-inps-tred').addEventListener('change', aggiorna);
    document.querySelectorAll('[data-lordo]').forEach((btn) => {
      btn.addEventListener('click', () => {
        $('lordo-mensile').value = btn.getAttribute('data-lordo');
        aggiorna();
      });
    });
    aggiorna();
  });
}
