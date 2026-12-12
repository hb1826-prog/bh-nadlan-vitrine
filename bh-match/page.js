/* BH Match · Chasseur de biens : calculateur et demande en 3 étapes.

   Aucun taux ni barème n'est écrit ici. Tout vient de `bareme.js`, fabriqué par
   fabriquer.py à partir de fiscalite.py, credit.py, change.py et loyers_moyens.py :
   - les frais et la taxe sont donnés PRIX PAR PRIX sur une grille qui contient
     toutes les bornes de tranches ; entre deux points, la fonction est affine,
     donc l'interpolation est exacte (même méthode que le simulateur du site) ;
   - le courtage et la mensualité sont proportionnels au montant emprunté : on
     reçoit ce qu'ils valent pour 1 shekel emprunté.
   La demande part au guichet des leads (B.site.guichet, page « recherche-sur-mesure ») :
   fiche CRM, rappel et alerte d'Hillel, comme tout lead du site. */
(function () {
  'use strict';
  var B = window.BAREME, TX = window.TEXTES;
  var langue = 'fr';
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };

  function t(cle, vars) {
    var s = (TX[langue] && TX[langue][cle]) || TX.fr[cle] || '';
    if (vars) Object.keys(vars).forEach(function (k) { s = s.split('{' + k + '}').join(vars[k]); });
    return s;
  }

  /* --- nombres : le point entre les milliers (règle d'Hillel, identite.milliers) --- */
  function milliers(n) {
    var s = String(Math.round(Math.abs(n)));
    var sortie = s.replace(/\B(?=(\d{3})+(?!\d))/g, langue === 'en' ? ',' : '.');
    return (n < 0 ? '-' : '') + sortie;
  }
  function shek(n) { return langue === 'en' ? '₪' + milliers(n) : milliers(n) + ' ₪'; }
  function eur(n) { var v = n / B.change.eur; return langue === 'en' ? '€' + milliers(v) : milliers(v) + ' €'; }
  function deux(n) { return shek(n) + ' (' + eur(n) + ')'; }
  function lireMontant(el) {
    var v = String(el.value || '').replace(/[^\d]/g, '');
    return v ? parseInt(v, 10) : 0;
  }
  function formaterChamp(el) {
    var n = lireMontant(el);
    el.value = n ? milliers(n) : '';
  }

  /* --- interpolation sur la grille des prix --- */
  function valeur(tableau, prix) {
    var g = B.grille, n = g.length;
    if (prix <= 0) return 0;
    var i = 1;
    while (i < n - 1 && g[i] < prix) i++;
    var x0 = g[i - 1], x1 = g[i], y0 = tableau[i - 1], y1 = tableau[i];
    if (x1 === x0) return y1;
    return y0 + (y1 - y0) * (prix - x0) / (x1 - x0);   // au-delà du dernier point : même pente (tranche du haut)
  }

  /* --- état --- */
  var E = { prix: 0, type: 'neuf', ville: '', pieces: 0, profil: B.profils[0], avocat: true,
            courtier: false, emprunt: 0, duree: B.duree_defaut };

  function villeCbs(code) { return B.loyers.villes[code] || null; }
  function nomVille(code) {
    var v = B.villes_noms[code];
    return v ? (v[langue] || v.fr) : '';
  }
  function textePieces(p) {
    return p >= 5 ? t('pieces_plus', { n: 5 }) : t('pieces_n', { n: p });
  }
  function taillePour(p) { return p <= 2 ? '1-2' : p <= 3 ? '2.5-3' : p <= 4 ? '3.5-4' : '4.5+'; }

  /* WhatsApp (jamais de téléphone direct) : message pré-rempli dans la langue de la page. */
  function lienWa() { return 'https://wa.me/' + B.site.wa + '?text=' + encodeURIComponent(t('wa_msg')); }

  function appelHtml(sombre) {
    return '<div class="appel"><p>' + t('appel') + '</p><div class="btns">' +
      '<a class="btn btn-or" href="#demande" data-vers-demande>' + t('appel_btn') + '</a>' +
      '<a class="btn btn-ligne-encre btn-wa" href="' + lienWa() + '" data-wa target="_blank" rel="noopener" aria-label="' + t('wa') + '">' + B.icone_wa + '</a></div></div>';
  }

  /* --- le calcul --- */
  function calculer() {
    var prix = E.prix, revente = E.type === 'ancien';
    var accHt = valeur(revente ? B.acc_ancien_ht : B.acc_neuf_ht, prix);
    var accTtc = valeur(revente ? B.acc_ancien_ttc : B.acc_neuf_ttc, prix);
    var avHt = E.avocat ? valeur(B.avocat_ht, prix) : 0;
    var avTtc = E.avocat ? valeur(B.avocat_ttc, prix) : 0;
    var coHt = (E.courtier && E.emprunt) ? E.emprunt * B.courtier_ht_par_shekel : 0;
    var coTtc = (E.courtier && E.emprunt) ? E.emprunt * B.courtier_ttc_par_shekel : 0;
    var taxe = valeur(B.taxe[E.profil], prix);
    return { accHt: accHt, accTtc: accTtc, avHt: avHt, avTtc: avTtc, coHt: coHt, coTtc: coTtc, taxe: taxe,
             totHt: accHt + avHt + coHt + taxe, totTtc: accTtc + avTtc + coTtc + taxe };
  }

  function ligne(lib, sous, ht, ttc, total) {
    return '<tr' + (total ? ' class="total"' : '') + '><td>' + lib + (sous ? '<small>' + sous + '</small>' : '') + '</td>' +
      '<td>' + shek(ht) + '<span class="eur">' + eur(ht) + '</span></td>' +
      '<td>' + shek(ttc) + '<span class="eur">' + eur(ttc) + '</span></td></tr>';
  }

  function afficher() {
    var r1 = $('#r-frais'), r2 = $('#r-credit'), r3 = $('#r-loyer');
    /* bloc 1 : les frais */
    if (!E.prix) {
      r1.innerHTML = '<div class="overline">' + t('calc_over') + '</div><h3>' + t('r1_t') + '</h3><p class="vide">' + t('vide_prix') + '</p>' + appelHtml(false);
    } else {
      var c = calculer();
      var statut = t('st_' + E.profil);
      var html = '<div class="overline">' + t('calc_over') + '</div><h3>' + t('r1_t') + '</h3><p class="sous">' + t('r1_sous') + '</p>' +
        '<table class="tab"><thead><tr><th></th><th>' + t('col_ht') + '</th><th>' + t('col_ttc') + '</th></tr></thead><tbody>' +
        ligne(t('acc_t'), (E.type === 'ancien' ? B.pct.acc_ancien : B.pct.acc_neuf).toLocaleString(langue) + ' % HT', c.accHt, c.accTtc);
      if (E.avocat) html += ligne(t('av_t'), '', c.avHt, c.avTtc);
      if (E.courtier) {
        if (E.emprunt) html += ligne(t('co_t'), '', c.coHt, c.coTtc);
        else html += '<tr><td colspan=3><small>' + t('co_manque') + '</small></td></tr>';
      }
      html += ligne(t('taxe_t'), t('taxe_s', { statut: statut }), c.taxe, c.taxe) +
        ligne(t('total'), '', c.totHt, c.totTtc, true) + '</tbody></table>';
      r1.innerHTML = html + appelHtml(false);
    }
    /* bloc 2 : la mensualité */
    var h2 = '<div class="overline">' + t('l_duree') + '</div><h3>' + t('r2_t') + '</h3>';
    if (E.emprunt) {
      var m = E.emprunt * B.mensualite_par_shekel[E.duree];
      h2 += '<div class="gros">' + shek(m) + '<small>' + t('par_mois') + '</small></div>' +
        '<div class="gros-eur">' + eur(m) + ' ' + t('par_mois') + '</div>' +
        '<p class="note">' + t('r2_sur', { n: E.duree, montant: deux(E.emprunt) }) + ' ' + B.taux_note[langue] + ' ' + t('r2_note') + '</p>';
    } else {
      h2 += '<p class="vide">' + t('r2_vide') + '</p>';
    }
    r2.innerHTML = h2 + appelHtml(true);
    /* bloc 3 : le loyer qui rembourse le crédit */
    var h3 = '<div class="overline">' + t('l_ville') + '</div><h3>' + t('r3_t') + '</h3>';
    var v = villeCbs(E.ville), taille = E.pieces ? taillePour(E.pieces) : null;
    var loyer = (v && taille) ? v.loyers[taille] : null;
    if (!E.ville || !E.pieces) {
      h3 += '<p class="vide">' + t('r3_vide') + '</p>';
    } else if (!loyer) {
      h3 += '<p class="vide">' + t('r3_absent') + '</p>';
    } else {
      var loyerArrondi = Math.round(loyer / 50) * 50;
      h3 += '<p class="phrase">' + t('r3_loyer', { pieces: textePieces(E.pieces), ville: nomVille(E.ville), loyer: deux(loyerArrondi) }) + '</p>';
      if (E.prix) {
        var capital = loyer / B.mensualite_par_shekel[E.duree];
        var apport = E.prix - capital;
        if (apport > 0) {
          apport = Math.round(apport / 1000) * 1000;
          h3 += '<p class="phrase">' + t('r3_phrase', { apport: deux(apport) }) + '</p>';
        } else {
          apport = 0;
          h3 += '<p class="phrase">' + t('r3_couvre') + '</p>';
        }
        var pctMin = B.apport_min_pct[E.profil];
        var mini = E.prix * pctMin / 100;
        if (apport < mini) {
          h3 += '<p class="note fort">' +
            t('r3_banque', { pct: pctMin, montant: deux(Math.round(mini / 1000) * 1000) }) + '</p>';
        }
        h3 += '<p class="note">' + t('r3_frais') + '</p>';
      } else {
        h3 += '<p class="vide">' + t('vide_prix') + '</p>';
      }
      h3 += '<p class="note">' + t('r3_source', { n: E.duree }) + '</p>';
    }
    r3.innerHTML = h3 + appelHtml(true);
  }

  /* --- lecture du calculateur --- */
  function lireCalc() {
    E.prix = lireMontant($('#c-prix'));
    E.type = ($('input[name=c-type]:checked') || {}).value || 'neuf';
    E.ville = $('#c-ville').value;
    var p = $('input[name=c-pieces]:checked');
    E.pieces = p ? parseInt(p.value, 10) : 0;
    E.profil = $('#c-statut').value;
    E.avocat = $('#c-avocat').checked;
    E.courtier = $('#c-courtier').checked;
    E.emprunt = lireMontant($('#c-emprunt'));
    E.duree = parseInt((($('input[name=c-duree]:checked') || {}).value) || B.duree_defaut, 10);
    $('#acc-sous').textContent = t(E.type === 'ancien' ? 'acc_s_ancien' : 'acc_s_neuf',
      { pct: (E.type === 'ancien' ? B.pct.acc_ancien : B.pct.acc_neuf).toLocaleString(langue) });
    afficher();
  }

  /* --- la demande en 3 étapes --- */
  var etape = 1;
  function montrerEtape(n) {
    etape = n;
    $$('.pas').forEach(function (el) { el.classList.toggle('cache', +el.dataset.pas !== n); });
    $$('.progres li').forEach(function (li, i) {
      li.classList.toggle('actif', i + 1 === n);
      li.classList.toggle('fait', i + 1 < n);
    });
    $('#f-retour').classList.toggle('cache', n === 1);
    $('#f-suivant').textContent = n === 3 ? t('envoyer') : t('suivant');
    $('#f-erreur').textContent = '';
  }
  function verifier(n) {
    if (n === 1) {
      var ville = $('#f-ville').value === 'autre' ? $('#f-ville-autre').value.trim() : $('#f-ville').value;
      if (!ville) return t('err_ville');
      if (!lireMontant($('#f-budget'))) return t('err_budget');
    }
    if (n === 2 && !$('input[name=f-pieces]:checked')) return t('err_pieces');
    if (n === 3) {
      if (!$('#f-prenom').value.trim() || !$('#f-nom').value.trim()) return t('err_nom');
      if ($('#f-tel').value.replace(/[^\d]/g, '').length < 8) return t('err_tel');
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test($('#f-mail').value.trim())) return t('err_mail');
    }
    return '';
  }
  function suivant() {
    var err = verifier(etape);
    if (err) { $('#f-erreur').textContent = err; return; }
    if (etape < 3) { montrerEtape(etape + 1); $('#demande').scrollIntoView({ behavior: 'smooth', block: 'start' }); return; }
    envoyer();
  }

  /* --- l'envoi au guichet des leads --- */
  var DEPART = Date.now();
  function provenance() {
    try { var p = JSON.parse(localStorage.getItem('bh-provenance') || 'null');
      if (p && p.t && Date.now() - p.t < 30 * 864e5) return p; } catch (e) {}
    var q = new URLSearchParams(location.search), u = function (k) { return (q.get('utm_' + k) || '').slice(0, 120); };
    if (u('source') || q.get('fbclid') || q.get('gclid')) {
      return { source: u('source') || (q.get('gclid') ? 'google' : 'facebook'), support: u('medium') || (q.get('gclid') ? 'cpc' : 'lien'),
               campagne: u('campaign'), contenu: u('content'), fbclid: (q.get('fbclid') || '').slice(0, 255),
               gclid: (q.get('gclid') || '').slice(0, 255), arrivee: location.pathname.slice(0, 120),
               vu_le: new Date().toISOString().slice(0, 16), t: Date.now() };
    }
    try { if (document.referrer) { var h = new URL(document.referrer).hostname.replace(/^www\./, '');
      if (h && !/(^|\.)bh-nadlan\.com$|github\.io$|sslip\.io$/.test(h))
        return { source: h, support: 'lien', campagne: '', contenu: '', arrivee: location.pathname.slice(0, 120),
                 vu_le: new Date().toISOString().slice(0, 16), t: Date.now() }; } } catch (e) {}
    return {};
  }
  function cookie(n) { var m = document.cookie.match('(?:^|; )' + n + '=([^;]*)'); return m ? decodeURIComponent(m[1]) : ''; }
  function eid() { try { if (crypto.randomUUID) return crypto.randomUUID(); } catch (e) {}
    return Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 12); }
  /* Les critères, en français pour la fiche d'Hillel (quelle que soit la langue du visiteur). */
  function criteres() {
    var choix = $('#f-ville').value, ville = choix === 'autre' ? $('#f-ville-autre').value.trim()
      : ((B.villes_noms[choix] || {}).fr || choix);
    var pieces = ($('input[name=f-pieces]:checked') || {}).value || '';
    var type = ($('input[name=f-type]:checked') || {}).value || '';
    var types = { 'neuf': 'neuf', 'ancien': 'ancien', 'les-deux': 'neuf ou ancien' };
    var budget = lireMontant($('#f-budget'));
    var mot = 'BH Match · recherche sur mesure : ' + (pieces ? (pieces === '6' ? '6 pièces ou plus' : pieces + ' pièces') : 'pièces non précisées') +
      ', ' + (types[type] || 'neuf ou ancien') + ', ' + ville + ', budget maximum ' + String(budget).replace(/\B(?=(\d{3})+(?!\d))/g, '.') + ' ₪.';
    return { ville: ville, budget: budget, mot: mot };
  }
  function envoyer() {
    var bouton = $('#f-suivant'), libelle = bouton.textContent, c = criteres();
    var prenom = $('#f-prenom').value.trim();
    bouton.disabled = true; bouton.textContent = t('envoi');
    var id = eid();
    var corps = JSON.stringify({
      prenom: prenom, nom: $('#f-nom').value.trim(),
      tel: '+' + $('#f-indicatif').value + ' ' + $('#f-tel').value.trim(), mail: $('#f-mail').value.trim(),
      ville: c.ville, budget: c.budget || '', mot: c.mot, page: B.site.page, langue: langue,
      societe: $('#f-pot').value, t: Date.now() - DEPART, provenance: provenance(),
      meta: { eid: id, fbp: cookie('_fbp'), fbc: cookie('_fbc') },
      url: location.href.slice(0, 500), test: /[?&]test=1\b/.test(location.search) ? 1 : 0 });
    /* Deux nouvelles tentatives si le réseau lâche ; une réponse du guichet n'est jamais relancée. */
    function poster(n) {
      return fetch(B.site.guichet + '/lead', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: corps })
        .catch(function (e) { if (n >= 2) throw e; return new Promise(function (ok) { setTimeout(ok, n ? 4000 : 1500); }).then(function () { return poster(n + 1); }); });
    }
    poster(0)
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { return { ok: r.ok, j: j }; }); })
      .then(function (x) {
        if (!x.ok) throw new Error('refus');
        var j = x.j || {};
        try { if (j.compte && j.eid && window.fbq) fbq('track', 'Lead', { content_name: 'bh-match' }, { eventID: j.eid }); } catch (e) {}
        merci(prenom, j);
      })
      .catch(function () { bouton.disabled = false; bouton.textContent = libelle; $('#f-erreur').textContent = t('envoi_ko'); });
  }
  /* La vraie confirmation : le formulaire laisse place au merci. */
  function merci(prenom, j) {
    var f = $('#demande-form'), bloc = document.createElement('div');
    bloc.className = 'formulaire merci'; bloc.setAttribute('role', 'status');
    var h = document.createElement('h3'); h.textContent = t('merci', { prenom: prenom });
    var p1 = document.createElement('p'); p1.textContent = j.retenu ? t('retenu') : (j.rappel || t('merci_texte'));
    var p2 = document.createElement('p'); p2.textContent = t('merci_suite');
    bloc.appendChild(h); bloc.appendChild(p1); bloc.appendChild(p2);
    f.replaceWith(bloc);
    $('#demande').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
  /* Ce que le visiteur a déjà dit au calculateur remplit la demande. */
  function preremplir() {
    if (E.ville && !$('#f-ville').value) $('#f-ville').value = E.ville;
    if (E.prix && !lireMontant($('#f-budget'))) $('#f-budget').value = milliers(E.prix);
    if (E.pieces && !$('input[name=f-pieces]:checked')) {
      var r = $('input[name=f-pieces][value="' + E.pieces + '"]'); if (r) r.checked = true;
    }
    var type = $('input[name=f-type][value="' + E.type + '"]');
    if (type && !$('input[name=f-type]:checked')) type.checked = true;
  }

  /* --- langues --- */
  function appliquerLangue(l) {
    langue = l;
    document.documentElement.lang = l;
    document.documentElement.dir = l === 'he' ? 'rtl' : 'ltr';
    document.title = TX.nom + ' · ' + t('sous_nom');
    $$('[data-t]').forEach(function (el) { el.textContent = t(el.dataset.t); });
    $$('[data-th]').forEach(function (el) { el.innerHTML = t(el.dataset.th); });
    $$('[data-ph]').forEach(function (el) { el.placeholder = t(el.dataset.ph); });
    $$('[data-ville]').forEach(function (el) { el.textContent = nomVille(el.dataset.ville); });
    $$('[data-ans]').forEach(function (el) { el.textContent = t('ans', { n: el.dataset.ans }); });
    $$('.langues button').forEach(function (b) { b.classList.toggle('actif', b.dataset.l === l); });
    $('#change').textContent = t('change', { taux: B.change.eur.toLocaleString(l === 'en' ? 'en' : 'fr', { minimumFractionDigits: 4 }), date: B.change.date_txt });
    $('#av-sous').textContent = t('av_s', { pct: B.pct.avocat.toLocaleString(l) });
    $('#co-sous').textContent = t('co_s', { pct: B.pct.courtier.toLocaleString(l) });
    var fs = $('#f-suivant'); if (fs) fs.textContent = etape === 3 ? t('envoyer') : t('suivant');
    $$('[data-wa]').forEach(function (a) { a.href = lienWa(); });
    $$('[data-t-aria]').forEach(function (el) { el.setAttribute('aria-label', t(el.dataset.tAria)); });
    /* L'indicatif proposé selon la langue, tant que le visiteur n'y a pas touché. */
    var ind = $('#f-indicatif');
    if (ind && !ind.dataset.touche) {
      var iso = B.site.indicatif_defaut[l] || 'FR', o = $('#f-indicatif option[data-iso="' + iso + '"]');
      if (o) ind.value = o.value;
      try { if (window.Intl && Intl.DisplayNames) { var noms = new Intl.DisplayNames([l], { type: 'region' });
        $$('#f-indicatif option').forEach(function (op) { try { op.textContent = noms.of(op.dataset.iso) + ' +' + op.value; } catch (e) {} }); } } catch (e) {}
    }
    ['#c-prix', '#c-emprunt', '#f-budget'].forEach(function (s) { formaterChamp($(s)); });
    lireCalc();
  }

  function toast(msg) {
    var el = $('#toast'); el.textContent = msg; el.classList.add('on');
    clearTimeout(toast.h); toast.h = setTimeout(function () { el.classList.remove('on'); }, 2600);
  }

  /* --- branchements --- */
  document.addEventListener('DOMContentLoaded', function () {
    $$('#calc input, #calc select').forEach(function (el) {
      el.addEventListener('input', lireCalc); el.addEventListener('change', lireCalc);
    });
    ['#c-prix', '#c-emprunt', '#f-budget'].forEach(function (s) {
      $(s).addEventListener('input', function () { formaterChamp(this); });
    });
    $('#c-courtier').addEventListener('change', function () {
      if (this.checked && !lireMontant($('#c-emprunt'))) $('#c-emprunt').focus();
    });
    $('#f-ville').addEventListener('change', function () {
      $('#f-ville-autre-l').classList.toggle('cache', this.value !== 'autre');
    });
    $('#f-suivant').addEventListener('click', suivant);
    $('#f-retour').addEventListener('click', function () { montrerEtape(Math.max(1, etape - 1)); });
    $('#f-indicatif').addEventListener('change', function () { this.dataset.touche = '1'; });
    var burger = $('.burger');
    burger.addEventListener('click', function () {
      var ouvert = $('#entete').classList.toggle('menu-ouvert');
      burger.setAttribute('aria-expanded', ouvert ? 'true' : 'false');
    });
    document.addEventListener('click', function (ev) {
      if (ev.target.closest('#entete nav a')) $('#entete').classList.remove('menu-ouvert');
      var d = ev.target.closest('[data-vers-demande]');
      if (d) { preremplir(); }
    });
    $$('.langues button').forEach(function (b) { b.addEventListener('click', function () { appliquerLangue(b.dataset.l); }); });
    /* La barre du bas s'efface quand la demande est à l'écran : sa propre barre
       « Suivant » prend le relais, toujours visible. */
    var barre = $('#barre');
    if ('IntersectionObserver' in window) {
      new IntersectionObserver(function (es) {
        es.forEach(function (e) { barre.classList.toggle('masquee', e.isIntersecting); });
      }, { threshold: 0.05 }).observe($('#demande'));
    }
    /* Les comportements de la refonte, à l'identique : en-tête qui devient plein
       au défilement, trois images du hero qui se fondent, blocs qui apparaissent. */
    var ent = $('#entete');
    function majEntete() { ent.classList.toggle('solide', window.scrollY > 60); }
    addEventListener('scroll', majEntete, { passive: true }); majEntete();
    if (location.search.indexOf('capture') > -1) {
      document.documentElement.classList.add('capture');
      $$('.apparait').forEach(function (n) { n.classList.add('vu'); });
    } else if ('IntersectionObserver' in window) {
      var io = new IntersectionObserver(function (es) { es.forEach(function (x) { if (x.isIntersecting) { x.target.classList.add('vu'); io.unobserve(x.target); } }); }, { rootMargin: '0px 0px -8% 0px' });
      $$('.apparait').forEach(function (n) { io.observe(n); });
    } else { $$('.apparait').forEach(function (n) { n.classList.add('vu'); }); }
    var dia = $$('.hero .diapo'), pts = $$('.hero .points i'), di = 0;
    if (dia.length > 1 && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setInterval(function () { dia[di].classList.remove('on'); pts[di] && pts[di].classList.remove('on'); di = (di + 1) % dia.length; dia[di].classList.add('on'); pts[di] && pts[di].classList.add('on'); }, 7000);
    }
    var q = new URLSearchParams(location.search);
    var l = (q.get('lang') || 'fr').toLowerCase();
    /* Lien pré-rempli (publicité, message) : ?prix=&ville=&pieces=&statut=&type=&emprunt=&duree= */
    if (q.get('prix')) $('#c-prix').value = q.get('prix');
    if (q.get('ville') && $('#c-ville option[value="' + q.get('ville') + '"]')) $('#c-ville').value = q.get('ville');
    if (q.get('pieces')) { var rp = $('#c-pieces-' + q.get('pieces')); if (rp) rp.checked = true; }
    if (q.get('statut') && $('#c-statut option[value="' + q.get('statut') + '"]')) $('#c-statut').value = q.get('statut');
    if (q.get('type') === 'ancien') $('#t-ancien').checked = true;
    if (q.get('emprunt')) $('#c-emprunt').value = q.get('emprunt');
    if (q.get('courtier') === '1') $('#c-courtier').checked = true;
    if (q.get('duree')) { var rd = $('#d-' + q.get('duree')); if (rd) rd.checked = true; }
    if (q.get('etape')) montrerEtape(Math.min(3, Math.max(1, +q.get('etape'))));
    else montrerEtape(1);
    appliquerLangue(TX[l] ? l : 'fr');
  });
})();
