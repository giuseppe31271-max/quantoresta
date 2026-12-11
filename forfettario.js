'use strict';
/**
 * QuantoResta — motore di calcolo regime forfettario 2026.
 * Regole fiscali applicate (fonti verificate l'11 dic 2026: L. 190/2014, L. 197/2022,
 * L. 199/2025; circolari INPS n. 8/2026 e n. 14/2026):
 *  - Limite ricavi/compensi: 85.000 €. Tra 85.001 e 100.000 € uscita dal regime
 *    dall'anno successivo; oltre 100.000 € uscita immediata nello stesso anno
 *    (IVA dovuta e tassazione IRPEF ordinaria sull'intero anno).
 *  - Imposta sostitutiva: 15% ordinaria; 5% per i primi 5 periodi d'imposta di una
 *    nuova attività (requisiti: nessuna attività nei 3 anni precedenti, non mera
 *    prosecuzione, se subentro ricavi del cedente <= 85.000 €).
 *  - Reddito imponibile = ricavi incassati (cassa) x coefficiente di redditività.
 *    Coefficienti (Allegato 4, L. 190/2014): commercio al dettaglio e all'ingrosso
 *    40% (incluso e-commerce), commercio ambulante alimentare 40%, ambulante altri
 *    prodotti 54%, intermediari del commercio / agenti 62%, alloggio e ristorazione
 *    40%, professionisti e consulenti 78%, costruzioni 86%, altre attività 67%
 *    (residuale: artigiani in generale e servizi alla persona), industrie alimentari
 *    e bevande 40%.
 *  - Base imponibile = reddito imponibile - contributi previdenziali versati nell'anno.
 *    Imposta = base x 15% (o 5%). Le detrazioni IRPEF (familiari, mutuo, spese) NON
 *    si applicano all'imposta sostitutiva.
 *  - INPS Gestione Separata (professionisti senza cassa): 26,07% sul reddito
 *    imponibile (24% se già iscritti ad altra previdenza o pensionati); nessun
 *    contributo minimo; massimale 122.295 €.
 *  - INPS Artigiani/Commercianti: minimale di reddito 18.808 €; contributo minimo
 *    annuo artigiani 4.521,36 € (di cui IVS 4.513,92 € + maternità 7,44 €),
 *    commercianti 4.611,64 € (IVS 4.604,20 € + 7,44 €); aliquote sull'eccedenza
 *    oltre il minimale: artigiani 24%, commercianti 24,48% fino a 56.224 €, poi
 *    25% / 25,48%; massimale 122.295 € (93.707 € per chi ha anzianità ante 1996).
 *  - Riduzione 35% (solo artigiani/commercianti in forfettario, facoltativa su
 *    domanda): si paga il 65% della quota IVS, maternità intera. Aliquote effettive
 *    15,60% / 15,912%; minimi ridotti artigiani 2.941,49 €, commercianti 3.000,17 €.
 *    Contropartita: si accreditano meno mesi di anzianità pensionistica.
 * Il risultato è una STIMA, non una consulenza fiscale.
 */

function round2(x) {
  return Math.round(x * 100) / 100;
}

/** Coefficienti di redditività (Allegato 4, L. 190/2014). */
const COEFFICIENTI = {
  commercio: 0.40, // commercio al dettaglio e all'ingrosso, incluso e-commerce
  alimentari: 0.40, // industrie alimentari e bevande
  ambulanteAlimentare: 0.40, // commercio ambulante alimentare e bevande
  ambulanteAltri: 0.54, // commercio ambulante di altri prodotti
  intermediari: 0.62, // intermediari del commercio, agenti e rappresentanti
  ristorazione: 0.40, // servizi di alloggio e ristorazione
  professionisti: 0.78, // attività professionali, scientifiche, tecniche, sanitarie, istruzione, finanziarie
  costruzioni: 0.86, // costruzioni e attività immobiliari
  altri: 0.67, // altre attività economiche (residuale: artigiani in generale, servizi alla persona)
};

/** Parametri INPS 2026. */
const INPS = {
  gestioneSeparata: { aliquota: 0.2607, aliquotaRidotta: 0.24, massimale: 122295 },
  artigiani: {
    minimale: 18808,
    ivsMinimo: 4513.92,
    maternita: 7.44,
    aliquota1: 0.24,
    aliquota2: 0.25,
    sogliaAliquota2: 56224,
    massimale: 122295,
  },
  commercianti: {
    minimale: 18808,
    ivsMinimo: 4604.2,
    maternita: 7.44,
    aliquota1: 0.2448,
    aliquota2: 0.2548,
    sogliaAliquota2: 56224,
    massimale: 122295,
  },
};

/** Contributi Gestione Separata: aliquota sul reddito imponibile, senza minimo. */
function contributiGestioneSeparata(imponibile, giaIscritto) {
  const p = INPS.gestioneSeparata;
  const base = Math.min(Math.max(imponibile, 0), p.massimale);
  return base * (giaIscritto ? p.aliquotaRidotta : p.aliquota);
}

/** Contributi Artigiani/Commercianti: minimo sul minimale + aliquote sull'eccedenza. */
function contributiArtigianiCommercianti(imponibile, tipo, riduzione35) {
  const p = INPS[tipo];
  const reddito = Math.min(Math.max(imponibile, 0), p.massimale);
  let ivs;
  if (reddito <= p.minimale) {
    ivs = p.ivsMinimo;
  } else {
    const eccedenza = reddito - p.minimale;
    const primaFascia = Math.min(eccedenza, p.sogliaAliquota2 - p.minimale);
    const secondaFascia = Math.max(reddito - p.sogliaAliquota2, 0);
    ivs = p.ivsMinimo + primaFascia * p.aliquota1 + secondaFascia * p.aliquota2;
  }
  if (riduzione35) ivs = ivs * 0.65;
  return ivs + p.maternita;
}

/**
 * Calcolo completo regime forfettario.
 * Input: { ricavi, attivita (chiave di COEFFICIENTI), gestione ('separata' |
 *   'artigiani' | 'commercianti'), nuovaAttivita (true/false, 5%),
 *   riduzione35 (true/false, solo artigiani/commercianti),
 *   giaIscritto (true/false, Gestione Separata al 24%) }.
 */
function calcolaForfettario(opts) {
  const ricavi = Math.max(Number(opts.ricavi) || 0, 0);
  const coefficiente = COEFFICIENTI[opts.attivita] !== undefined
    ? COEFFICIENTI[opts.attivita]
    : COEFFICIENTI.altri;
  const gestione = opts.gestione === 'artigiani' || opts.gestione === 'commercianti'
    ? opts.gestione
    : 'separata';
  const nuovaAttivita = !!opts.nuovaAttivita;
  const riduzione35 = !!opts.riduzione35 && gestione !== 'separata';
  const giaIscritto = !!opts.giaIscritto;

  const imponibile = ricavi * coefficiente;
  let contributi = 0;
  if (gestione === 'separata') {
    contributi = contributiGestioneSeparata(imponibile, giaIscritto);
  } else {
    contributi = contributiArtigianiCommercianti(imponibile, gestione, riduzione35);
  }
  const baseImponibile = Math.max(imponibile - contributi, 0);
  const aliquota = nuovaAttivita ? 0.05 : 0.15;
  const imposta = baseImponibile * aliquota;
  const totaleTasse = contributi + imposta;
  const netto = ricavi - totaleTasse;
  const nettoMensile = netto / 12;
  const pressioneFiscale = ricavi > 0 ? (totaleTasse / ricavi) * 100 : 0;

  // Stato rispetto al limite di 85.000 €.
  let stato = 'ok';
  if (ricavi > 100000) stato = 'uscita-immediata';
  else if (ricavi > 85000) stato = 'uscita-anno-successivo';

  return {
    ricavi: round2(ricavi),
    coefficiente,
    imponibile: round2(imponibile),
    contributi: round2(contributi),
    baseImponibile: round2(baseImponibile),
    aliquota,
    imposta: round2(imposta),
    totaleTasse: round2(totaleTasse),
    netto: round2(netto),
    nettoMensile: round2(nettoMensile),
    pressioneFiscale: round2(pressioneFiscale),
    stato,
  };
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    calcolaForfettario,
    COEFFICIENTI,
    contributiGestioneSeparata,
    contributiArtigianiCommercianti,
  };
}

/* ---------------- Collegamento con la pagina (solo nel browser) ---------------- */
if (typeof document !== 'undefined') {
  const fmt = new Intl.NumberFormat('it-IT', { style: 'currency', currency: 'EUR' });

  const $ = (id) => document.getElementById(id);

  function leggiInput() {
    return {
      ricavi: parseFloat(($('ricavi').value || '0').replace(/\./g, '').replace(',', '.')) || 0,
      attivita: $('attivita') ? $('attivita').value : 'altri',
      gestione: document.querySelector('input[name="gestione"]:checked')
        ? document.querySelector('input[name="gestione"]:checked').value
        : 'separata',
      nuovaAttivita: $('nuova-attivita') ? $('nuova-attivita').checked : false,
      riduzione35: $('riduzione-35') ? $('riduzione-35').checked : false,
      giaIscritto: $('gia-iscritto') ? $('gia-iscritto').checked : false,
    };
  }

  function render(r) {
    $('netto-mensile-forf').textContent = fmt.format(r.nettoMensile);
    $('netto-annuo-forf').textContent = fmt.format(r.netto);
    $('pressione-fiscale').textContent = r.pressioneFiscale.toLocaleString('it-IT', { maximumFractionDigits: 1 }) + ' % dei ricavi';

    const righe = [
      ['Ricavi annui incassati', r.ricavi, ''],
      ['Reddito imponibile (ricavi × ' + Math.round(r.coefficiente * 100) + '%)', r.imponibile, 'sub'],
      ['Contributi INPS', -r.contributi, 'neg'],
      ['Base per l\'imposta sostitutiva', r.baseImponibile, 'sub'],
      ['Imposta sostitutiva (' + Math.round(r.aliquota * 100) + '%)', -r.imposta, 'neg'],
      ['Totale tasse e contributi', -r.totaleTasse, 'neg'],
      ['Netto annuo stimato', r.netto, 'tot'],
    ];
    $('dettaglio-forf').innerHTML = righe
      .filter(([etichetta, v, classe]) => v !== 0 || classe === 'sub' || classe === 'tot' || etichetta.indexOf('Ricavi') === 0)
      .map(([etichetta, valore, classe]) => {
        const segno = valore > 0 ? '+' : valore < 0 ? '−' : '';
        return `<div class="riga ${classe}"><span>${etichetta}</span><strong>${segno} ${fmt.format(Math.abs(valore))}</strong></div>`;
      })
      .join('');

    // Barra: dove finiscono i ricavi
    const pct = (v) => Math.max((v / (r.ricavi || 1)) * 100, 0);
    $('bar-netto-forf').style.width = pct(Math.max(r.netto, 0)) + '%';
    $('bar-inps-forf').style.width = pct(r.contributi) + '%';
    $('bar-irpef-forf').style.width = pct(r.imposta) + '%';
    $('legenda-forf').innerHTML =
      `<span><i class="dot verde"></i>Netto ${pct(Math.max(r.netto, 0)).toFixed(1)}%</span>` +
      `<span><i class="dot blu"></i>INPS ${pct(r.contributi).toFixed(1)}%</span>` +
      `<span><i class="dot rosso"></i>Imposta sostitutiva ${pct(r.imposta).toFixed(1)}%</span>`;

    // Avvisi sul limite di 85.000 €
    const avviso = $('avviso-limite');
    if (r.stato === 'uscita-immediata') {
      avviso.style.display = 'block';
      avviso.className = 'avviso avviso-rosso';
      avviso.innerHTML = '<strong>Attenzione: oltre 100.000 € esci subito dal regime forfettario.</strong> Da quest\'anno la tassazione diventa IRPEF ordinaria con IVA: il calcolo forfettario qui sopra NON si applica più a questi ricavi. Rivolgiti a un commercialista.';
    } else if (r.stato === 'uscita-anno-successivo') {
      avviso.style.display = 'block';
      avviso.className = 'avviso avviso-arancio';
      avviso.innerHTML = '<strong>Attenzione: hai superato gli 85.000 €.</strong> Quest\'anno resti nel forfettario, ma dall\'anno prossimo ne esci e passi al regime ordinario (IRPEF + IVA).';
    } else {
      avviso.style.display = 'none';
    }

    // La riduzione 35% vale solo per artigiani/commercianti; l'aliquota 24%
    // della Gestione Separata solo per chi è già iscritto ad altra previdenza.
    const gestioneScelta = document.querySelector('input[name="gestione"]:checked').value;
    const rid = $('riga-riduzione-35');
    if (rid) rid.style.display = gestioneScelta !== 'separata' ? 'block' : 'none';
    const gia = $('riga-gia-iscritto');
    if (gia) gia.style.display = gestioneScelta === 'separata' ? 'block' : 'none';
  }

  function aggiorna() {
    const input = leggiInput();
    if (!input.ricavi || input.ricavi <= 0) {
      $('risultato-forf').classList.add('vuoto');
      return;
    }
    $('risultato-forf').classList.remove('vuoto');
    render(calcolaForfettario(input));
  }

  document.addEventListener('DOMContentLoaded', () => {
    ['ricavi'].forEach((id) => {
      $(id).addEventListener('input', aggiorna);
    });
    const att = $('attivita');
    if (att) att.addEventListener('change', aggiorna);
    document.querySelectorAll('input[name="gestione"]').forEach((el) => {
      el.addEventListener('change', aggiorna);
    });
    ['nuova-attivita', 'riduzione-35', 'gia-iscritto'].forEach((id) => {
      const el = $(id);
      if (el) el.addEventListener('change', aggiorna);
    });
    aggiorna();
  });
}
