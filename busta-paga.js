/* QuantoResta — lettura busta paga 100% in locale.
 *
 * REGOLA FERREA PRIVACY: il file scelto dall'utente NON viene mai inviato
 * a nessun server, non viene salvato e non viene analizzato da servizi
 * esterni. PDF e foto vengono letti solo nel browser, sul dispositivo
 * dell'utente. Le uniche richieste di rete possibili sono il download,
 * solo quando serve, delle librerie di lettura (pdf.js / Tesseract.js)
 * da CDN pubblici: il contenuto del file non le accompagna mai.
 *
 * Le funzioni di estrazione sono pure e testabili con Node
 * (vedi test-busta-paga.js). I valori trovati vengono sempre mostrati
 * all'utente per conferma/correzione: mai compilazione in silenzio.
 */
'use strict';

/* ---------- Parsing numeri in formato italiano ---------- */

// Converte "1.234,56" / "1234,56" / "1.234" / "1234.56" in numero.
// Restituisce null se non è un numero plausibile.
function parseNumeroItaliano(testo) {
  if (typeof testo !== 'string') return null;
  let s = testo.trim().replace(/[€\s]/g, '');
  if (!/^-?\d[\d.,]*$/.test(s)) return null;
  const negativo = s.startsWith('-');
  if (negativo) s = s.slice(1);
  let valore;
  if (s.includes(',')) {
    // Virgola decimale: i punti sono separatori delle migliaia.
    valore = parseFloat(s.replace(/\./g, '').replace(',', '.'));
  } else if (/^\d{1,3}(\.\d{3})+$/.test(s)) {
    // Solo punti in gruppi da tre: separatori delle migliaia.
    valore = parseFloat(s.replace(/\./g, ''));
  } else {
    valore = parseFloat(s);
  }
  if (!isFinite(valore)) return null;
  return negativo ? -valore : valore;
}

// Trova i numeri in una riga, escludendo percentuali, anni e date.
function numeriInRiga(riga) {
  const trovati = [];
  const re = /-?\d{1,3}(?:[.\s]\d{3})+(?:,\d{1,2})?|-?\d+(?:[.,]\d{1,2})?/g;
  let m;
  while ((m = re.exec(riga)) !== null) {
    const dopo = riga.slice(m.index + m[0].length, m.index + m[0].length + 3);
    if (dopo.trimStart().startsWith('%')) continue; // percentuale, non un importo
    const valore = parseNumeroItaliano(m[0]);
    if (valore === null) continue;
    // Anni (2024, 2025...) e piccoli interi senza decimali: quasi mai importi.
    if (Number.isInteger(valore) && valore >= 1990 && valore <= 2100 && !/[.,]/.test(m[0])) continue;
    trovati.push({ valore, indice: m.index, testo: m[0] });
  }
  return trovati;
}

/* ---------- Estrazione valori da testo busta paga ---------- */

// Etichette cercate, dalla più specifica alla più generica.
// confidenza: 'alta' = etichetta esplicita, 'media' = etichetta generica.
const ETICHETTE_BUSTA = [
  { campo: 'lordoAnnuale', confidenza: 'alta', min: 5000, max: 500000,
    pattern: /retribuzione\s+(annua\s+lorda|lorda\s+annua)|reddito\s+annuo\s+lordo|\bRAL\b/i },
  { campo: 'nettoMensile', confidenza: 'alta', min: 100, max: 30000,
    pattern: /netto\s+(in\s+busta|da\s+pagare|a\s+pagare|del\s+mese|mensile)|totale\s+netto|importo\s+netto|netto\s+in\s+busta\s+paga/i },
  { campo: 'lordoMensile', confidenza: 'alta', min: 300, max: 30000,
    pattern: /retribuzione\s+lorda\s+mensile|lordo\s+mensile|totale\s+lordo|retribuzione\s+lorda(?!\s+annua)/i },
  { campo: 'lordoMensile', confidenza: 'media', min: 300, max: 30000,
    pattern: /totale\s+competenze|imponibile\s+(inps|previdenziale|contributivo)/i },
  { campo: 'contributiInps', confidenza: 'alta', min: 1, max: 10000,
    pattern: /contributi\s+(inps|previdenziali)|trattenute\s+inps|ritenute\s+(inps|previdenziali)/i },
  { campo: 'tfr', confidenza: 'media', min: 1, max: 500000,
    pattern: /\bTFR\b|trattamento\s+di\s+fine\s+rapporto/i },
];

// Estrae i valori utili dal testo di una busta paga.
// Restituisce { campo: { valore, etichetta, confidenza } } solo per i
// campi trovati con un'etichetta riconosciuta: mai numeri "a intuito".
function estraiValoriBustaPaga(testo) {
  const risultato = {};
  if (!testo || typeof testo !== 'string') return risultato;
  const righe = testo.split(/\r?\n/).map((r) => r.trim()).filter(Boolean);

  for (const def of ETICHETTE_BUSTA) {
    if (risultato[def.campo]) continue; // già trovato con etichetta migliore
    for (let i = 0; i < righe.length; i++) {
      const riga = righe[i];
      const match = riga.match(def.pattern);
      if (!match) continue;
      // Numeri dopo l'etichetta nella stessa riga; se non ce ne sono,
      // guarda la riga successiva (layout a colonne dei PDF).
      let candidati = numeriInRiga(riga.slice(match.index + match[0].length));
      if (candidati.length === 0 && righe[i + 1]) {
        candidati = numeriInRiga(righe[i + 1]);
      }
      const plausibili = candidati.filter(
        (c) => c.valore >= def.min && c.valore <= def.max
      );
      if (plausibili.length === 0) continue;
      // In busta paga l'importo è di solito l'ultimo numero della riga
      // (prima ci sono quantità, ore, aliquote).
      const scelto = plausibili[plausibili.length - 1];
      risultato[def.campo] = {
        valore: Math.round(scelto.valore * 100) / 100,
        etichetta: match[0],
        confidenza: def.confidenza,
      };
      break;
    }
  }

  // Mensilità: "13 mensilità", "mensilità: 14", "14ma mensilità" esclusa.
  const mMens = testo.match(/\b(12|13|14)\s*mensilità/i) ||
    testo.match(/mensilità\s*[:=]?\s*(12|13|14)\b/i);
  if (mMens) {
    risultato.mensilita = {
      valore: parseInt(mMens[1], 10),
      etichetta: mMens[0],
      confidenza: 'alta',
    };
  }
  return risultato;
}

const NOMI_CAMPI_BUSTA = {
  lordoAnnuale: 'Lordo annuo (RAL)',
  lordoMensile: 'Lordo mensile',
  nettoMensile: 'Netto in busta (solo per controllo)',
  contributiInps: 'Contributi INPS del mese (solo per controllo)',
  tfr: 'TFR (solo per controllo)',
  mensilita: 'Mensilità',
};

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { parseNumeroItaliano, numeriInRiga, estraiValoriBustaPaga, NOMI_CAMPI_BUSTA };
}

/* ---------- Parte browser: lettura file in locale ---------- */

if (typeof document !== 'undefined') {
  const CDN_PDFJS = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js';
  const CDN_PDFJS_WORKER = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
  const CDN_TESSERACT = 'https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js';
  const MAX_BYTE = 20 * 1024 * 1024;

  function caricaScript(url) {
    return new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = url;
      s.onload = resolve;
      s.onerror = () => reject(new Error('libreria non caricata'));
      document.head.appendChild(s);
    });
  }

  // Legge il testo di un PDF con pdf.js, tutto in locale.
  async function testoDaPdf(file) {
    if (!window.pdfjsLib) await caricaScript(CDN_PDFJS);
    window.pdfjsLib.GlobalWorkerOptions.workerSrc = CDN_PDFJS_WORKER;
    const dati = await file.arrayBuffer();
    const pdf = await window.pdfjsLib.getDocument({ data: dati }).promise;
    let testo = '';
    for (let p = 1; p <= pdf.numPages; p++) {
      const pagina = await pdf.getPage(p);
      const contenuto = await pagina.getTextContent();
      // Ricostruisci le righe usando la coordinata Y degli elementi.
      let ultimaY = null;
      for (const item of contenuto.items) {
        const y = Math.round(item.transform[5]);
        if (ultimaY !== null && Math.abs(y - ultimaY) > 2) testo += '\n';
        testo += item.str + ' ';
        ultimaY = y;
      }
      testo += '\n';
    }
    return testo;
  }

  // OCR di una foto con Tesseract.js, tutto in locale.
  // La prima volta scarica i dati della lingua italiana (qualche MB):
  // il file dell'utente non viene mai inviato.
  async function testoDaImmagine(file, onProgresso) {
    if (!window.Tesseract) await caricaScript(CDN_TESSERACT);
    const worker = await window.Tesseract.createWorker('ita', 1, {
      logger: (m) => {
        if (m.status === 'recognizing text' && onProgresso) {
          onProgresso(Math.round((m.progress || 0) * 100));
        }
      },
    });
    try {
      const { data } = await worker.recognize(file);
      return data.text || '';
    } finally {
      await worker.terminate();
    }
  }

  function fmtEuro(v) {
    return v.toLocaleString('it-IT', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' €';
  }

  function impostaCampo(id, valore) {
    const el = document.getElementById(id);
    if (!el) return false;
    el.value = String(Math.round(valore * 100) / 100).replace('.', ',');
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
    return true;
  }

  // Applica i valori confermati ai campi della pagina corrente.
  function applicaValori(pagina, valori) {
    const note = [];
    if (pagina === 'index') {
      const mens = valori.mensilita ? valori.mensilita.valore : 13;
      if (valori.mensilita) {
        const radio = document.querySelector(
          'input[name="mensilita"][value="' + mens + '"]'
        );
        if (radio) {
          radio.checked = true;
          radio.dispatchEvent(new Event('change', { bubbles: true }));
        }
      }
      if (valori.lordoAnnuale) {
        impostaCampo('ral', valori.lordoAnnuale.valore);
      } else if (valori.lordoMensile) {
        const ralStimata = valori.lordoMensile.valore * mens;
        impostaCampo('ral', ralStimata);
        note.push('RAL stimata dal lordo mensile × ' + mens + ' mensilità: controlla che sia giusta, straordinari e premi possono cambiarla.');
      }
    } else if (pagina === 'tredicesima') {
      if (valori.lordoMensile) impostaCampo('lordo-mensile', valori.lordoMensile.valore);
      else if (valori.lordoAnnuale) {
        const mens = valori.mensilita ? valori.mensilita.valore : 13;
        impostaCampo('lordo-mensile', valori.lordoAnnuale.valore / mens);
        note.push('Lordo mensile ricavato dalla RAL ÷ ' + mens + ': controlla che sia giusto.');
      }
    } else if (pagina === 'naspi') {
      if (valori.lordoMensile) {
        impostaCampo('media-naspi', valori.lordoMensile.valore);
        note.push('Attenzione: questa è la retribuzione di un solo mese. La media ufficiale NASpI è quella degli ultimi 4 anni (estratto conto INPS): usala come punto di partenza e correggila se sai la media vera.');
      } else if (valori.lordoAnnuale) {
        const mens = valori.mensilita ? valori.mensilita.valore : 13;
        impostaCampo('media-naspi', valori.lordoAnnuale.valore / mens);
        note.push('Media stimata dalla RAL ÷ ' + mens + '. La media ufficiale NASpI è quella degli ultimi 4 anni (estratto conto INPS).');
      }
    }
    return note;
  }

  function initBustaPaga(box) {
    const pagina = box.getAttribute('data-pagina') || 'index';
    const inputFile = box.querySelector('input[type="file"]');
    const stato = box.querySelector('.busta-stato');
    const pannello = box.querySelector('.busta-conferma');
    if (!inputFile || !stato || !pannello) return;

    function mostraStato(html) {
      stato.innerHTML = html;
      stato.hidden = !html;
    }

    function mostraConferma(valori) {
      const campi = Object.keys(valori);
      if (campi.length === 0) {
        pannello.hidden = true;
        mostraStato('🤖 Non sono riuscito a trovare i numeri in questo file: le buste paga hanno formati molto diversi e a volte la foto è poco leggibile. Nessun problema: compila i campi a mano qui sopra, con gli aiuti «Dove trovo questo numero?» — ci vuole un minuto.');
        return;
      }
      mostraStato('');
      let html = '<p><strong>Ho trovato questi valori.</strong> Controllali: se uno è sbagliato, correggilo o togli la spunta. Poi premi il pulsante per usarli nel calcolatore.</p>';
      for (const campo of campi) {
        const v = valori[campo];
        const isMens = campo === 'mensilita';
        html += '<label class="busta-riga">' +
          '<input type="checkbox" data-campo="' + campo + '" checked> ' +
          '<span>' + (NOMI_CAMPI_BUSTA[campo] || campo) +
          (v.confidenza === 'media' ? ' <em>(da verificare)</em>' : '') + '</span>' +
          '<input type="text" inputmode="decimal" data-valore="' + campo + '" value="' +
          (isMens ? v.valore : String(v.valore).replace('.', ',')) + '">' +
          (isMens ? '' : '<span>€</span>') +
          '</label>';
      }
      html += '<button type="button" class="busta-usa">Usa questi valori nel calcolatore</button>' +
        '<p class="busta-nota">Il file è stato letto solo sul tuo dispositivo e non è stato salvato da nessuna parte.</p>';
      pannello.innerHTML = html;
      pannello.hidden = false;

      pannello.querySelector('.busta-usa').addEventListener('click', () => {
        const scelti = {};
        pannello.querySelectorAll('input[data-campo]').forEach((chk) => {
          if (!chk.checked) return;
          const campo = chk.getAttribute('data-campo');
          const inputVal = pannello.querySelector('input[data-valore="' + campo + '"]');
          const numero = parseNumeroItaliano(inputVal.value);
          if (numero !== null && numero > 0) {
            scelti[campo] = { valore: numero, confidenza: valori[campo].confidenza };
          }
        });
        const note = applicaValori(pagina, scelti);
        pannello.hidden = true;
        mostraStato('✅ Fatto: ho compilato i campi qui sopra e il risultato si è aggiornato.' +
          (note.length ? '<br>' + note.join('<br>') : '') +
          '<br>Se un numero non ti convince, puoi sempre cambiarlo a mano.');
      });
    }

    inputFile.addEventListener('change', async () => {
      const file = inputFile.files && inputFile.files[0];
      inputFile.value = ''; // non tenere riferimenti al file
      if (!file) return;
      pannello.hidden = true;
      if (file.size > MAX_BYTE) {
        mostraStato('Il file è troppo grande (oltre 20 MB). Prova con il PDF della busta paga o una foto più leggera.');
        return;
      }
      const isPdf = file.type === 'application/pdf' || /\.pdf$/i.test(file.name);
      const isImg = /^image\//.test(file.type);
      if (!isPdf && !isImg) {
        mostraStato('Questo tipo di file non va bene: carica il PDF della busta paga oppure una foto (JPG o PNG).');
        return;
      }
      try {
        let testo;
        if (isPdf) {
          mostraStato('⏳ Leggo il PDF sul tuo dispositivo…');
          testo = await testoDaPdf(file);
          if (!testo || testo.replace(/\s/g, '').length < 40) {
            mostraStato('🤖 Questo PDF sembra una scansione senza testo leggibile. Prova a caricarlo come foto, oppure compila i campi a mano con gli aiuti «Dove trovo questo numero?».');
            return;
          }
        } else {
          mostraStato('⏳ Leggo la foto sul tuo dispositivo… la prima volta può volerci un minuto (scarico i dati per leggere l’italiano). Il file resta sul tuo telefono/computer: non viene inviato da nessuna parte.');
          testo = await testoDaImmagine(file, (pct) => {
            mostraStato('⏳ Lettura foto in corso: ' + pct + '%… il file resta sul tuo dispositivo.');
          });
        }
        mostraConferma(estraiValoriBustaPaga(testo));
      } catch (e) {
        mostraStato('🤖 Qualcosa è andato storto nella lettura del file. Può succedere con formati particolari: compila i campi a mano qui sopra, con gli aiuti «Dove trovo questo numero?» — ci vuole un minuto.');
      }
    });
  }

  document.addEventListener('DOMContentLoaded', () => {
    document.querySelectorAll('[data-busta-paga]').forEach(initBustaPaga);
  });
}
