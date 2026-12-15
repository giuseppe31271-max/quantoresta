'use strict';
/**
 * QuantoResta — motore di calcolo stipendio netto 2026 (v2).
 * Regole fiscali applicate (fonti: TUIR artt. 11, 12 e 13, L. 199/2025, L. 207/2024):
 *  - Contributi INPS a carico del dipendente: 9,19% della RAL.
 *  - IRPEF 2026: 23% fino a 28.000 €, 33% da 28.001 a 50.000 €, 43% oltre 50.000 €.
 *  - Detrazione lavoro dipendente (art. 13 TUIR): 1.955 € fino a 15.000 € di reddito;
 *    1.910 + 1.190 x (28.000 - reddito)/13.000 tra 15.001 e 28.000 €;
 *    1.910 x (50.000 - reddito)/22.000 tra 28.001 e 50.000 €; zero oltre 50.000 €.
 *    + 65 € se il reddito è tra 25.000 e 35.000 €. I rapporti si troncano alla 4ª cifra.
 *  - Taglio del cuneo fiscale (L. 207/2024): reddito <= 20.000 € -> somma esente in
 *    busta paga (7,1% fino a 8.500 €, 5,3% fino a 15.000 €, 4,8% fino a 20.000 €);
 *    reddito 20.001-32.000 € -> ulteriore detrazione 1.000 €; 32.001-40.000 € ->
 *    1.000 x (40.000 - reddito)/8.000; oltre 40.000 € -> zero.
 *  - Trattamento integrativo (ex bonus Renzi, D.L. 3/2020): 1.200 €/anno se il reddito
 *    complessivo è <= 15.000 € e l'IRPEF lorda supera la detrazione meno 75 €.
 *    Nella fascia 15.001-28.000 € spetterebbe in misura decrescente solo se ricorrono
 *    le condizioni del D.L. 3/2020: questo calcolatore non la modella in quella fascia
 *    (stima prudente: lì vale zero).
 *  - Detrazioni per familiari a carico (art. 12 TUIR, v2):
 *    coniuge a carico: max 800 € con formula per fasce di reddito (800 - 110xR/15.000
 *    fino a 15.000 €; 690 € tra 15.001 e 40.000 € con piccoli scatti a 29.200/34.700/
 *    35.100 €; 690 x (80.000 - R)/40.000 tra 40.001 e 80.000 €; zero oltre 80.000 €);
 *    figli a carico di 21-29 anni: 950 € per figlio, formula 950 x (soglia - R)/soglia
 *    con soglia 95.000 € + 15.000 € per ogni figlio oltre il primo (i figli fino a 20
 *    anni NON danno detrazione: dal 2022 c'è l'Assegno Unico INPS al loro posto);
 *    ascendenti conviventi a carico: 750 € per ascendente, formula
 *    750 x (80.000 - R)/80.000. Le detrazioni non possono superare l'IRPEF lorda:
 *    l'eccedenza va persa (incapienza).
 *  - Addizionali regionali e comunali: stimate con aliquote modificabili dall'utente
 *    (default: regionale 1,73% + comunale 0,5% = 2,23% sull'imponibile).
 * Il risultato è una STIMA, non una consulenza fiscale.
 */

/** Tronca alla quarta cifra decimale (art. 13, comma 6 TUIR). */
function trunc4(x) {
  return Math.floor(x * 10000) / 10000;
}

function round2(x) {
  return Math.round(x * 100) / 100;
}

/** IRPEF lorda 2026 sugli scaglioni 23% / 33% / 43%. */
function calcolaIrpefLorda(imponibile) {
  if (imponibile <= 0) return 0;
  const prima = Math.min(imponibile, 28000) * 0.23;
  const seconda = Math.max(Math.min(imponibile, 50000) - 28000, 0) * 0.33;
  const terza = Math.max(imponibile - 50000, 0) * 0.43;
  return prima + seconda + terza;
}

/** Detrazione per lavoro dipendente (art. 13 TUIR). R = reddito complessivo. */
function calcolaDetrazioneLavoroDipendente(R) {
  if (R <= 0) return 0;
  let d = 0;
  if (R <= 15000) {
    d = 1955;
  } else if (R <= 28000) {
    d = 1910 + 1190 * trunc4((28000 - R) / 13000);
  } else if (R <= 50000) {
    d = 1910 * trunc4((50000 - R) / 22000);
  } else {
    d = 0;
  }
  if (R > 25000 && R <= 35000) d += 65;
  return d;
}

/** Ulteriore detrazione del taglio del cuneo (20.001-40.000 €). */
function calcolaUlterioreDetrazioneCuneo(R) {
  if (R > 20000 && R <= 32000) return 1000;
  if (R > 32000 && R < 40000) return 1000 * ((40000 - R) / 8000);
  return 0;
}

/** Somma esente in busta paga (reddito <= 20.000 €). */
function calcolaSommaEsente(R) {
  if (R <= 0) return 0;
  if (R <= 8500) return R * 0.071;
  if (R <= 15000) return R * 0.053;
  if (R <= 20000) return R * 0.048;
  return 0;
}

/** Trattamento integrativo (ex bonus Renzi), 1.200 €/anno, solo fascia bassa. */
function calcolaTrattamentoIntegrativo(R, irpefLorda, detrazione) {
  if (R > 0 && R <= 15000 && irpefLorda > detrazione - 75) return 1200;
  return 0;
}

/** Detrazione per coniuge a carico (art. 12 TUIR). R = reddito complessivo. */
function calcolaDetrazioneConiuge(R) {
  if (R <= 0) return 0;
  if (R <= 15000) return 800 - (110 * R) / 15000;
  if (R <= 29000) return 690;
  if (R <= 29200) return 700;
  if (R <= 34700) return 710;
  if (R <= 35000) return 720;
  if (R <= 35100) return 710;
  if (R <= 35200) return 700;
  if (R <= 40000) return 690;
  if (R < 80000) return 690 * ((80000 - R) / 40000);
  return 0;
}

/**
 * Detrazione per figli a carico di 21-29 anni (art. 12 TUIR).
 * 950 € per figlio, formula 950 x (soglia - R)/soglia; soglia = 95.000 € +
 * 15.000 € per ogni figlio oltre il primo. Oltre la soglia: zero.
 * I figli fino a 20 anni NON danno detrazione (Assegno Unico INPS dal 2022).
 */
function calcolaDetrazioneFigli(R, numeroFigli) {
  const n = Math.max(Math.floor(Number(numeroFigli) || 0), 0);
  if (n === 0 || R <= 0) return 0;
  const soglia = 95000 + 15000 * (n - 1);
  if (R >= soglia) return 0;
  return 950 * n * ((soglia - R) / soglia);
}

/** Detrazione per ascendenti conviventi a carico (art. 12 TUIR): 750 € ciascuno. */
function calcolaDetrazioneAscendenti(R, numeroAscendenti) {
  const n = Math.max(Math.floor(Number(numeroAscendenti) || 0), 0);
  if (n === 0 || R <= 0) return 0;
  if (R >= 80000) return 0;
  return 750 * n * ((80000 - R) / 80000);
}

/**
 * Calcolo completo. Input: { ral, mensilita (13|14), addRegionale %, addComunale %,
 *   coniuge (true/false), figli (n. figli 21-29 anni a carico), ascendenti (n.) }.
 * Restituisce il dettaglio voce per voce, arrotondato a 2 decimali.
 */
function calcolaStipendioNetto(opts) {
  const ral = Math.max(Number(opts.ral) || 0, 0);
  const mensilita = opts.mensilita === 14 ? 14 : 13;
  const addRegionale = Number(opts.addRegionale) || 0;
  const addComunale = Number(opts.addComunale) || 0;
  const haConiuge = !!opts.coniuge;
  const figli = Math.max(Math.floor(Number(opts.figli) || 0), 0);
  const ascendenti = Math.max(Math.floor(Number(opts.ascendenti) || 0), 0);

  const inps = ral * 0.0919;
  const imponibile = ral - inps;
  const irpefLorda = calcolaIrpefLorda(imponibile);
  const detrazione = calcolaDetrazioneLavoroDipendente(imponibile);
  const ulterioreDetrazione = calcolaUlterioreDetrazioneCuneo(imponibile);
  const detrazioneConiuge = haConiuge ? calcolaDetrazioneConiuge(imponibile) : 0;
  const detrazioneFigli = calcolaDetrazioneFigli(imponibile, figli);
  const detrazioneAscendenti = calcolaDetrazioneAscendenti(imponibile, ascendenti);
  const detrazioniFamiliari = detrazioneConiuge + detrazioneFigli + detrazioneAscendenti;
  const detrazioniTotali = detrazione + ulterioreDetrazione + detrazioniFamiliari;
  const irpefNetta = Math.max(irpefLorda - detrazioniTotali, 0);
  const detrazioniPerse = Math.max(detrazioniTotali - irpefLorda, 0);
  const sommaEsente = calcolaSommaEsente(imponibile);
  const trattamentoIntegrativo = calcolaTrattamentoIntegrativo(imponibile, irpefLorda, detrazione);
  const addizionaleRegionale = imponibile * (addRegionale / 100);
  const addizionaleComunale = imponibile * (addComunale / 100);
  const addizionali = addizionaleRegionale + addizionaleComunale;

  const nettoAnnuo = ral - inps - irpefNetta - addizionali + sommaEsente + trattamentoIntegrativo;
  const nettoMensile = nettoAnnuo / mensilita;
  const lordoMensile = ral / mensilita;
  const trattenuteTotali = inps + irpefNetta + addizionali;
  const cuneoPercentuale = ral > 0 ? ((ral - nettoAnnuo) / ral) * 100 : 0;

  return {
    ral: round2(ral),
    mensilita,
    inps: round2(inps),
    imponibile: round2(imponibile),
    irpefLorda: round2(irpefLorda),
    detrazione: round2(detrazione),
    ulterioreDetrazione: round2(ulterioreDetrazione),
    detrazioneConiuge: round2(detrazioneConiuge),
    detrazioneFigli: round2(detrazioneFigli),
    detrazioneAscendenti: round2(detrazioneAscendenti),
    detrazioniFamiliari: round2(detrazioniFamiliari),
    detrazioniPerse: round2(detrazioniPerse),
    irpefNetta: round2(irpefNetta),
    sommaEsente: round2(sommaEsente),
    trattamentoIntegrativo: round2(trattamentoIntegrativo),
    addizionaleRegionale: round2(addizionaleRegionale),
    addizionaleComunale: round2(addizionaleComunale),
    addizionali: round2(addizionali),
    nettoAnnuo: round2(nettoAnnuo),
    nettoMensile: round2(nettoMensile),
    lordoMensile: round2(lordoMensile),
    trattenuteTotali: round2(trattenuteTotali),
    cuneoPercentuale: round2(cuneoPercentuale),
  };
}

/**
 * Calcolatore inverso: da netto mensile desiderato -> RAL lorda stimata.
 * Ricerca per bisezione sulle stesse formule di calcolaStipendioNetto.
 * opts: stesse opzioni di calcolaStipendioNetto (mensilita, addizionali, familiari).
 * Restituisce { ral, nettoMensile, nettoAnnuo } oppure null se il netto non è
 * raggiungibile nemmeno con RAL molto alte.
 */
function calcolaRalDaNetto(nettoMensileTarget, opts) {
  const target = Math.max(Number(nettoMensileTarget) || 0, 0);
  if (target <= 0) return { ral: 0, nettoMensile: 0, nettoAnnuo: 0 };
  const mensilita = opts.mensilita === 14 ? 14 : 13;
  const targetAnnuo = target * mensilita;

  const nettoAnnuoDi = (ral) => calcolaStipendioNetto(Object.assign({}, opts, { ral })).nettoAnnuo;

  let hi = 200000;
  while (nettoAnnuoDi(hi) < targetAnnuo && hi < 5000000) hi *= 2;
  if (nettoAnnuoDi(hi) < targetAnnuo) return null;

  let lo = 0;
  for (let i = 0; i < 60; i++) {
    const mid = (lo + hi) / 2;
    if (nettoAnnuoDi(mid) < targetAnnuo) lo = mid;
    else hi = mid;
  }
  const ral = round2((lo + hi) / 2);
  const verifica = calcolaStipendioNetto(Object.assign({}, opts, { ral }));
  return { ral, nettoMensile: verifica.nettoMensile, nettoAnnuo: verifica.nettoAnnuo };
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    calcolaStipendioNetto,
    calcolaRalDaNetto,
    calcolaIrpefLorda,
    calcolaDetrazioneLavoroDipendente,
    calcolaUlterioreDetrazioneCuneo,
    calcolaSommaEsente,
    calcolaTrattamentoIntegrativo,
    calcolaDetrazioneConiuge,
    calcolaDetrazioneFigli,
    calcolaDetrazioneAscendenti,
  };
}

/* ---------------- Collegamento con la pagina (solo nel browser) ---------------- */
if (typeof document !== 'undefined') {
  const fmt = new Intl.NumberFormat('it-IT', { style: 'currency', currency: 'EUR' });

  const $ = (id) => document.getElementById(id);

  function leggiInput() {
    return {
      ral: parseFloat(($('ral').value || '0').replace(/\./g, '').replace(',', '.')) || 0,
      mensilita: document.querySelector('input[name="mensilita"]:checked')
        ? parseInt(document.querySelector('input[name="mensilita"]:checked').value, 10)
        : 13,
      addRegionale: parseFloat(($('add-regionale').value || '0').replace(',', '.')) || 0,
      addComunale: parseFloat(($('add-comunale').value || '0').replace(',', '.')) || 0,
      coniuge: $('fam-coniuge') ? $('fam-coniuge').checked : false,
      figli: $('fam-figli') ? parseInt($('fam-figli').value, 10) || 0 : 0,
      ascendenti: $('fam-ascendenti') ? parseInt($('fam-ascendenti').value, 10) || 0 : 0,
    };
  }

  function render(r) {
    $('netto-mensile').textContent = fmt.format(r.nettoMensile);
    const rapido = $('netto-rapido');
    if (rapido) rapido.textContent = fmt.format(r.nettoMensile) + ' / mese';
    const rapidoAnnuo = $('netto-rapido-annuo');
    if (rapidoAnnuo) rapidoAnnuo.textContent = 'Netto annuo stimato ' + fmt.format(r.nettoAnnuo) + ' · RAL ' + fmt.format(r.ral) + ' · ' + r.mensilita + ' mensilità';
    $('netto-annuo').textContent = fmt.format(r.nettoAnnuo);
    $('lordo-mensile').textContent = fmt.format(r.lordoMensile);
    $('cuneo').textContent = r.cuneoPercentuale.toLocaleString('it-IT', { maximumFractionDigits: 1 }) + ' %';

    const righe = [
      ['Retribuzione annua lorda (RAL)', r.ral, ''],
      ['Contributi INPS a tuo carico (9,19%)', -r.inps, 'neg'],
      ['Reddito imponibile IRPEF', r.imponibile, 'sub'],
      ['IRPEF lorda', -r.irpefLorda, 'neg'],
      ['Detrazione per lavoro dipendente', r.detrazione, 'pos'],
      ['Ulteriore detrazione (taglio del cuneo)', r.ulterioreDetrazione, 'pos'],
      ['Detrazione coniuge a carico', r.detrazioneConiuge, 'pos'],
      ['Detrazione figli a carico (21-29 anni)', r.detrazioneFigli, 'pos'],
      ['Detrazione ascendenti a carico', r.detrazioneAscendenti, 'pos'],
      ['Detrazioni perse per incapienza', -r.detrazioniPerse, 'neg'],
      ['IRPEF netta da pagare', -r.irpefNetta, 'neg'],
      ['Addizionale regionale', -r.addizionaleRegionale, 'neg'],
      ['Addizionale comunale', -r.addizionaleComunale, 'neg'],
      ['Somma esente in busta paga (taglio del cuneo)', r.sommaEsente, 'pos'],
      ['Trattamento integrativo (ex bonus Renzi)', r.trattamentoIntegrativo, 'pos'],
      ['Stipendio netto annuo', r.nettoAnnuo, 'tot'],
    ];
    $('dettaglio').innerHTML = righe
      .filter(([etichetta, v, classe]) => v !== 0 || classe === 'sub' || classe === 'tot' || etichetta.indexOf('RAL') === 0)
      .map(([etichetta, valore, classe]) => {
        const segno = valore > 0 ? '+' : valore < 0 ? '−' : '';
        return `<div class="riga ${classe}"><span>${etichetta}</span><strong>${segno} ${fmt.format(Math.abs(valore))}</strong></div>`;
      })
      .join('');

    // Barra: dove finisce la RAL
    const pct = (v) => Math.max((v / (r.ral || 1)) * 100, 0);
    $('bar-netto').style.width = pct(r.nettoAnnuo - r.sommaEsente - r.trattamentoIntegrativo) + '%';
    $('bar-inps').style.width = pct(r.inps) + '%';
    $('bar-irpef').style.width = pct(r.irpefNetta) + '%';
    $('bar-add').style.width = pct(r.addizionali) + '%';
    $('legenda').innerHTML =
      `<span><i class="dot verde"></i>Netto ${pct(r.nettoAnnuo - r.sommaEsente - r.trattamentoIntegrativo).toFixed(1)}%</span>` +
      `<span><i class="dot blu"></i>INPS ${pct(r.inps).toFixed(1)}%</span>` +
      `<span><i class="dot rosso"></i>IRPEF ${pct(r.irpefNetta).toFixed(1)}%</span>` +
      `<span><i class="dot arancio"></i>Addizionali ${pct(r.addizionali).toFixed(1)}%</span>`;
    $('nota-bonus').style.display = r.sommaEsente + r.trattamentoIntegrativo > 0 ? 'block' : 'none';
    $('nota-bonus-valore').textContent = fmt.format(r.sommaEsente + r.trattamentoIntegrativo);
  }

  function aggiorna() {
    const input = leggiInput();
    if (!input.ral || input.ral <= 0) {
      $('risultato').classList.add('vuoto');
      return;
    }
    $('risultato').classList.remove('vuoto');
    render(calcolaStipendioNetto(input));
  }

  function aggiornaInverso() {
    const input = leggiInput();
    const target = parseFloat(($('netto-desiderato').value || '0').replace(/\./g, '').replace(',', '.')) || 0;
    const box = $('risultato-inverso');
    if (!target || target <= 0) {
      box.classList.add('vuoto');
      return;
    }
    box.classList.remove('vuoto');
    const stima = calcolaRalDaNetto(target, input);
    if (!stima) {
      $('ral-stimata').textContent = '—';
      $('netto-verifica').textContent = 'Netto non raggiungibile con una RAL realistica.';
      return;
    }
    $('ral-stimata').textContent = fmt.format(stima.ral);
    $('netto-verifica').textContent = 'Verifica: con questa RAL il netto mensile è ' + fmt.format(stima.nettoMensile) + ' (' + input.mensilita + ' mensilità).';
  }

  document.addEventListener('DOMContentLoaded', () => {
    ['ral', 'add-regionale', 'add-comunale'].forEach((id) => {
      $(id).addEventListener('input', aggiorna);
    });
    ['fam-figli', 'fam-ascendenti'].forEach((id) => {
      const el = $(id);
      if (el) el.addEventListener('input', aggiorna);
    });
    const coniuge = $('fam-coniuge');
    if (coniuge) coniuge.addEventListener('change', aggiorna);
    document.querySelectorAll('input[name="mensilita"]').forEach((el) => {
      el.addEventListener('change', () => { aggiorna(); aggiornaInverso(); });
    });
    document.querySelectorAll('[data-ral]').forEach((btn) => {
      btn.addEventListener('click', () => {
        $('ral').value = btn.getAttribute('data-ral');
        aggiorna();
        $('ral').focus();
      });
    });
    $('toggle-avanzate').addEventListener('click', () => {
      const box = $('opzioni-avanzate');
      const aperto = box.classList.toggle('aperto');
      $('toggle-avanzate').textContent = aperto
        ? 'Nascondi opzioni avanzate ▲'
        : 'Opzioni avanzate: familiari a carico e addizionali ▼';
    });
    const nettoDesiderato = $('netto-desiderato');
    if (nettoDesiderato) {
      nettoDesiderato.addEventListener('input', aggiornaInverso);
      ['add-regionale', 'add-comunale', 'fam-figli', 'fam-ascendenti'].forEach((id) => {
        const el = $(id);
        if (el) el.addEventListener('input', aggiornaInverso);
      });
      if (coniuge) coniuge.addEventListener('change', aggiornaInverso);
    }
    document.querySelectorAll('[data-vai]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const dove = btn.getAttribute('data-vai');
        const target = dove === 'busta' ? $('busta-paga-box') : dove === 'netto' ? $('calcolatore-inverso') : $('ral');
        if (target) target.scrollIntoView({ behavior: 'smooth', block: 'center' });
        const focus = dove === 'netto' ? $('netto-desiderato') : dove === 'ral' ? $('ral') : null;
        if (focus) setTimeout(() => focus.focus({ preventScroll: true }), 450);
      });
    });
    aggiorna();
    aggiornaInverso();
  });
}
