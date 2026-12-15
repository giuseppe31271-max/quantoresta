'use strict';
/* QuantoResta — condivisione risultato solo dopo consenso esplicito.
   Nessun dato viene inviato da QuantoResta: copia/WhatsApp/immagine
   partono solo se l'utente spunta il consenso e preme un pulsante. */
(function () {
  var BASE = 'https://giuseppe31271-max.github.io/quantoresta/';
  function txt(id) { var e = document.getElementById(id); return e ? e.textContent.trim() : ''; }
  function dati(tipo) {
    if (tipo === 'naspi') {
      return {
        titolo: 'La mia NASpI stimata con QuantoResta',
        righe: ['NASpI lorda iniziale stimata: ' + txt('importo-naspi'), txt('durata-naspi')],
        url: BASE + 'naspi.html?utm_source=condivisione&utm_medium=risultato&utm_campaign=naspi'
      };
    }
    return {
      titolo: 'Il mio stipendio netto stimato con QuantoResta',
      righe: ['Netto mensile stimato: ' + txt('netto-mensile'), 'Netto annuo stimato: ' + txt('netto-annuo')],
      url: BASE + '?utm_source=condivisione&utm_medium=risultato&utm_campaign=stipendio-netto'
    };
  }
  function testo(tipo) {
    var d = dati(tipo);
    return d.titolo + '\n' + d.righe.join('\n') + '\nStima gratuita, senza registrazione: ' + d.url;
  }
  function immagine(tipo) {
    var d = dati(tipo);
    var c = document.createElement('canvas'); c.width = 1080; c.height = 1080;
    var x = c.getContext('2d');
    x.fillStyle = '#14532d'; x.fillRect(0, 0, 1080, 1080);
    x.fillStyle = '#dcfce7'; x.font = '800 64px Arial'; x.fillText('QuantoResta', 72, 130);
    x.fillStyle = '#ffffff'; x.font = '700 52px Arial';
    wrap(x, d.titolo, 72, 250, 936, 66);
    x.font = '600 46px Arial';
    var y = 470;
    d.righe.forEach(function (r) { y = wrap(x, r, 72, y, 936, 60) + 36; });
    x.font = '500 36px Arial'; x.fillStyle = '#bbf7d0';
    x.fillText('Gratis · senza registrazione · dati sul dispositivo', 72, 930);
    x.fillText('giuseppe31271-max.github.io/quantoresta', 72, 990);
    c.toBlob(function (blob) {
      var a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'quantoresta-risultato.png';
      a.click();
      setTimeout(function () { URL.revokeObjectURL(a.href); }, 4000);
    }, 'image/png');
  }
  function wrap(x, text, left, top, maxWidth, lineHeight) {
    var words = String(text).split(' '), line = '', y = top;
    words.forEach(function (w) {
      var test = line ? line + ' ' + w : w;
      if (x.measureText(test).width > maxWidth && line) { x.fillText(line, left, y); y += lineHeight; line = w; }
      else line = test;
    });
    if (line) x.fillText(line, left, y);
    return y;
  }
  document.querySelectorAll('[data-condividi]').forEach(function (box) {
    var tipo = box.getAttribute('data-condividi');
    box.innerHTML =
      '<h3>Vuoi condividere il risultato?</h3>' +
      '<label class="consenso-condivisione"><input type="checkbox"> Sì, voglio condividere questi numeri. So che li vedrà chi riceve il messaggio.</label>' +
      '<div class="condividi-bottoni">' +
      '<button type="button" data-azione="copia" disabled>Copia risultato</button>' +
      '<button type="button" data-azione="whatsapp" disabled>WhatsApp</button>' +
      '<button type="button" data-azione="immagine" disabled>Scarica immagine</button>' +
      (navigator.share ? '<button type="button" data-azione="nativa" disabled>Condividi…</button>' : '') +
      '</div><p class="condividi-stato" aria-live="polite"></p>';
    var check = box.querySelector('input[type="checkbox"]');
    var stato = box.querySelector('.condividi-stato');
    check.addEventListener('change', function () {
      box.querySelectorAll('button').forEach(function (b) { b.disabled = !check.checked; });
      stato.textContent = check.checked ? 'Ora scegli come condividerlo.' : '';
    });
    box.querySelectorAll('button').forEach(function (btn) {
      btn.addEventListener('click', function () {
        if (!check.checked) return;
        var azione = btn.getAttribute('data-azione');
        if (azione === 'copia') {
          var t = testo(tipo);
          if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(t).then(function () { stato.textContent = '✅ Risultato copiato.'; },
              function () { stato.textContent = t; });
          } else stato.textContent = t;
        } else if (azione === 'whatsapp') {
          window.open('https://wa.me/?text=' + encodeURIComponent(testo(tipo)), '_blank', 'noopener');
        } else if (azione === 'immagine') {
          immagine(tipo); stato.textContent = '✅ Immagine creata sul tuo dispositivo.';
        } else if (azione === 'nativa') {
          navigator.share({ title: dati(tipo).titolo, text: testo(tipo), url: dati(tipo).url }).catch(function () {});
        }
      });
    });
  });
})();
