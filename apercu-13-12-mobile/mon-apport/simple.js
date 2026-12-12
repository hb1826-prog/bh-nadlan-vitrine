/* Les deux pages simples de BH Match (12/12/2026).
   A (data-page="a") : « dites-nous ce que vous cherchez » -> guichet des leads, page
   « recherche-sur-mesure ». B (data-page="b") : apport + devise + situation -> budget,
   puis vers A pré-remplie. Aucun taux ici : tout vient de donnees.js (fiscalite,
   credit, change, loyers_moyens via fabriquer.py). */
(function () {
  'use strict';
  var B = window.BAREME, TX = window.TEXTES, langue = 'fr', devise = 'ils';
  var PAGE = document.body.dataset.page;
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  function t(cle, vars) {
    var s = (TX[langue] && TX[langue][cle]) || TX.fr[cle] || '';
    if (vars) Object.keys(vars).forEach(function (k) { s = s.split('{' + k + '}').join(vars[k]); });
    return s;
  }
  var SYM = { ils: '₪', eur: '€', usd: '$' };
  function taux(d) { return d === 'eur' ? B.change.eur : d === 'usd' ? B.change.usd : 1; }
  function milliers(n) { return String(Math.round(Math.abs(n))).replace(/\B(?=(\d{3})+(?!\d))/g, langue === 'en' ? ',' : '.'); }
  function pt(n) { return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, '.'); }
  function fmt(nShek, d) { var v = nShek / taux(d); return langue === 'en' ? SYM[d] + milliers(v) : milliers(v) + ' ' + SYM[d]; }
  function montant(n) { return fmt(n, devise); }
  function equiv(n) { return devise === 'ils' ? fmt(n, 'eur') : fmt(n, 'ils'); }
  function lire(el) { var v = String(el.value || '').replace(/[^\d]/g, ''); return v ? parseInt(v, 10) : 0; }
  function formater(el) { var n = lire(el); el.value = n ? milliers(n) : ''; }
  function valeur(tab, prix) {
    var g = B.grille, n = g.length, i = 1;
    if (prix <= 0) return 0;
    while (i < n - 1 && g[i] < prix) i++;
    var x0 = g[i - 1], x1 = g[i], y0 = tab[i - 1], y1 = tab[i];
    return x1 === x0 ? y1 : y0 + (y1 - y0) * (prix - x0) / (x1 - x0);
  }
  function lienWa() { return 'https://wa.me/' + B.site.wa + '?text=' + encodeURIComponent(t('wa_msg')); }
  function norm(x) { return String(x || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z֐-׿Ѐ-ӿ]/g, ''); }
  function codeVille(nom) {
    var n = norm(nom);
    for (var k in B.villes_noms) for (var l in B.villes_noms[k]) if (norm(B.villes_noms[k][l]) === n) return k;
    return null;
  }
  function nomVille(nom) { var k = codeVille(nom); return k ? (B.villes_noms[k][langue] || B.villes_noms[k].fr) : nom; }

  /* ---------- devise ---------- */
  function choisirDevise(d) {
    var avant = devise;
    $$('#f-montant, #c-apport').forEach(function (el) { var n = lire(el); if (n && d !== avant) el.value = milliers(Math.round(n * taux(avant) / taux(d))); });
    devise = d;
    $$('input[name$="-devise"]').forEach(function (r) { r.checked = r.value === d; });
    $$('.sym').forEach(function (i) { i.textContent = SYM[d]; });
    if (PAGE === 'b' && !$('#res').classList.contains('cache')) calculer();
  }

  /* ---------- page B : le budget que l'apport permet ----------
     P le plus haut tel que : part non financée (100 % - credit.LTV du statut) + taxe
     + accompagnement TTC + avocat TTC + courtage TTC (sur l'emprunt) <= apport. */
  function budgetMax(A, profil) {
    var apmin = B.apport_min_pct[profil] / 100, g = B.grille, haut = g[g.length - 1];
    function cout(P) {
      return P * apmin + valeur(B.taxe[profil], P) + valeur(B.acc_neuf_ttc, P) + valeur(B.avocat_ttc, P) +
        B.courtier_ttc_par_shekel * P * (1 - apmin);
    }
    var bas = 0, h = haut;
    if (cout(h) <= A) bas = h; else for (var i = 0; i < 60; i++) { var m = (bas + h) / 2; if (cout(m) <= A) bas = m; else h = m; }
    var P = Math.floor(bas / 1000) * 1000, E = P * (1 - apmin);
    return { prix: P, emprunt: E,
      lignes: [['taxe_t', valeur(B.taxe[profil], P), valeur(B.taxe[profil], P)],
               ['acc_t', valeur(B.acc_neuf_ht, P), valeur(B.acc_neuf_ttc, P), B.pct.acc_neuf],
               ['av_t', valeur(B.avocat_ht, P), valeur(B.avocat_ttc, P), B.pct.avocat],
               ['co_t', B.courtier_ht_par_shekel * E, B.courtier_ttc_par_shekel * E, B.pct.courtier]] };
  }
  var dernier = null;
  function calculer() {
    var A = Math.round(lire($('#c-apport')) * taux(devise)), profil = $('#c-statut').value;
    if (!A) { $('#c-erreur').textContent = t('ap_vide'); return; }
    $('#c-erreur').textContent = '';
    var r = budgetMax(A, profil);
    dernier = { apport: A, saisi: lire($('#c-apport')), devise: devise, profil: profil, budget: r.prix };
    var m = r.emprunt * B.mensualite_par_shekel[B.duree_defaut];
    /* Exemples : 3 programmes du catalogue public au plus, un par ville, les plus proches du budget. */
    var vus = {}, ex = (B.programmes || []).map(function (p) {
      var ok = p.t.filter(function (x) { return x[1] <= r.prix; });
      return ok.length ? { p: p, ok: ok, min: p.t[0] ? Math.min.apply(null, p.t.map(function (x) { return x[1]; })) : 0,
                           proche: Math.max.apply(null, ok.map(function (x) { return x[1]; })) } : null;
    }).filter(Boolean).sort(function (a, b) { return b.proche - a.proche; })
      .filter(function (x) { if (vus[x.p.ville]) return false; vus[x.p.ville] = 1; return true; }).slice(0, 3);
    /* Loyer estimé (neuf, CBS + majoration) : la plus grande typologie accessible du premier exemple qui a un chiffre. */
    var loyer = '';
    if (B.afficher_loyer) ex.some(function (x) {
      var code = codeVille(x.p.ville), v = code && B.loyers.villes[code];
      if (!v) return false;
      var pieces = Math.max.apply(null, x.ok.map(function (y) { return y[0]; }));
      var taille = pieces <= 2 ? '1-2' : pieces <= 3 ? '2.5-3' : pieces <= 4 ? '3.5-4' : '4.5+';
      var l = v.loyers[taille];
      if (!l) return false;
      loyer = t('b_loyer', { pieces: t('pieces_n', { n: Math.min(pieces, 5) }), ville: nomVille(x.p.ville), loyer: montant(Math.round(l / 50) * 50) });
      return true;
    });
    var lignes = r.lignes.map(function (l) {
      return '<tr><td>' + t(l[0]) + (l[3] ? ' <small>(' + l[3].toLocaleString(langue) + ' % HT)</small>' : '') + '</td><td>' + montant(l[1]) + '</td><td>' + montant(l[2]) + '</td></tr>';
    }).join('');
    var totHt = r.lignes.reduce(function (s, l) { return s + l[1]; }, 0), totTtc = r.lignes.reduce(function (s, l) { return s + l[2]; }, 0);
    var h = '<p class="petit-titre">' + t('b_res') + '</p><p class="gros">' + fmt(Math.floor(r.prix / taux(devise) / 1000) * 1000 * taux(devise), devise) + '</p><p class="equiv">' + equiv(r.prix) + '</p>' +
      '<div class="lignes"><p>' + t('b_mens', { m: montant(m), n: B.duree_defaut, taux: B.taux_moyen_txt[langue === 'en' ? 'en' : 'autres'] }) + '</p>' + (loyer ? '<p>' + loyer + '</p>' : '') + '</div>' +
      '<details><summary>' + t('b_detail') + '</summary><table class="tab"><tbody>' +
      '<tr><td>' + t('ap_prix') + '</td><td colspan=2>' + montant(r.prix) + '</td></tr>' +
      '<tr><td>' + t('l_emprunt') + ' (' + B.ltv_pct[profil] + ' %)</td><td colspan=2>' + montant(r.emprunt) + '</td></tr>' +
      '<tr><td>' + t('b_apport') + '</td><td colspan=2>' + montant(A) + '</td></tr></tbody></table>' +
      '<table class="tab"><thead><tr><th></th><th>' + t('col_ht') + '</th><th>' + t('col_ttc') + '</th></tr></thead><tbody>' + lignes +
      '<tr class="total"><td>' + t('total') + '</td><td>' + montant(totHt) + '</td><td>' + montant(totTtc) + '</td></tr></tbody></table>' +
      '<p class="note">' + B.taux_note[langue] + ' ' + t('ap_note') + '</p></details>';
    if (ex.length) h += '<div class="exemples"><h3>' + t('b_ex') + '</h3><div class="ex">' + ex.map(function (x) {
      return '<a href="/#/' + encodeURIComponent(x.p.cle) + '" target="_blank" rel="noopener"><b>' + x.p.nom.replace(/[<>&"]/g, '') + '</b><span>' +
        nomVille(x.p.ville) + '</span><span>' + t('ex_partir', { prix: montant(x.min) }) + '</span></a>';
    }).join('') + '</div></div>';
    var q = '?apport=' + dernier.saisi + '&devise=' + devise + '&statut=' + profil + '&budget=' + r.prix + (langue !== 'fr' ? '&lang=' + langue : '');
    h += '<a class="btn btn-or plein" href="' + B.site.pages.a + q + '#demande">' + t('b_go') + '</a>';
    var res = $('#res'); res.innerHTML = h; res.classList.remove('cache');
  }

  /* ---------- page A : la demande ---------- */
  var DEPART = Date.now(), depuisB = null;
  function provenance() {
    try { var p = JSON.parse(localStorage.getItem('bh-provenance') || 'null'); if (p && p.t && Date.now() - p.t < 30 * 864e5) return p; } catch (e) {}
    var q = new URLSearchParams(location.search), u = function (k) { return (q.get('utm_' + k) || '').slice(0, 120); };
    if (u('source') || q.get('fbclid') || q.get('gclid')) return { source: u('source') || (q.get('gclid') ? 'google' : 'facebook'),
      support: u('medium') || (q.get('gclid') ? 'cpc' : 'lien'), campagne: u('campaign'), contenu: u('content'),
      fbclid: (q.get('fbclid') || '').slice(0, 255), gclid: (q.get('gclid') || '').slice(0, 255),
      arrivee: location.pathname.slice(0, 120), vu_le: new Date().toISOString().slice(0, 16), t: Date.now() };
    try { if (document.referrer) { var h = new URL(document.referrer).hostname.replace(/^www\./, '');
      if (h && !/(^|\.)bh-nadlan\.com$|github\.io$|sslip\.io$/.test(h)) return { source: h, support: 'lien', campagne: '', contenu: '',
        arrivee: location.pathname.slice(0, 120), vu_le: new Date().toISOString().slice(0, 16), t: Date.now() }; } } catch (e) {}
    return {};
  }
  function cookie(n) { var m = document.cookie.match('(?:^|; )' + n + '=([^;]*)'); return m ? decodeURIComponent(m[1]) : ''; }
  function eid() { try { if (crypto.randomUUID) return crypto.randomUUID(); } catch (e) {} return Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 12); }
  function coche(nom) { return ($('input[name=' + nom + ']:checked') || {}).value || ''; }
  function envoyer() {
    var err = $('#f-erreur'), villes = $('#f-villes').value.trim(), saisi = lire($('#f-montant')), shek = Math.round(saisi * taux(devise));
    var type = coche('f-type-montant') || 'budget';
    err.textContent = '';
    if (!villes && !saisi && !depuisB) { err.textContent = t('err_quoi'); return; }
    if (!$('#f-prenom').value.trim() || !$('#f-nom').value.trim()) { err.textContent = t('err_nom'); return; }
    if ($('#f-tel').value.replace(/[^\d]/g, '').length < 6) { err.textContent = t('err_tel'); return; }
    var mail = $('#f-mail').value.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(mail)) { err.textContent = t('err_mail'); return; }
    var usages = { habiter: 'pour y vivre', investir: 'pour investir', 'les-deux': 'pour y vivre ou investir' };
    var delais = { vite: 'dès que possible', '6': 'dans les 6 mois', '12': "dans l'année", plus: 'plus tard, se renseigne' };
    var p = coche('f-pieces'), u = coche('f-usage'), d = $('#f-delai').value, libre = $('#f-libre').value.trim();
    var morceaux = ['BH Match · ce que je cherche'];
    if (villes) morceaux.push('ville(s) : ' + villes);
    if (p) morceaux.push(p === '6' ? '6 pièces ou plus' : p + ' pièces');
    if (usages[u]) morceaux.push(usages[u]);
    if (saisi) morceaux.push((type === 'apport' ? 'apport ' : 'budget ') + pt(shek) + ' ₪' + (devise !== 'ils' ? ' (saisi : ' + pt(saisi) + ' ' + SYM[devise] + ')' : ''));
    if (delais[d]) morceaux.push('achat ' + delais[d]);
    if (libre) morceaux.push('ce qui compte : « ' + libre + ' »');
    var mot = morceaux.join(' ; ') + '.';
    if (depuisB) mot += ' Calculateur « Mon apport » : apport ' + pt(depuisB.saisi) + ' ' + SYM[depuisB.devise] +
      (depuisB.devise !== 'ils' ? ' (≈ ' + pt(depuisB.saisi * taux(depuisB.devise)) + ' ₪)' : '') + ', devise ' + SYM[depuisB.devise] +
      ', statut ' + (TX.fr['st_' + depuisB.statut] || depuisB.statut) + ', budget calculé ' + pt(depuisB.budget) + ' ₪.';
    var budget = type === 'budget' && saisi ? shek : (depuisB ? depuisB.budget : '');
    var b = $('#f-envoyer'), lib = b.textContent; b.disabled = true; b.textContent = t('envoi');
    var id = eid(), prenom = $('#f-prenom').value.trim();
    var corps = JSON.stringify({ prenom: prenom, nom: $('#f-nom').value.trim(), tel: '+' + $('#f-indicatif').value + ' ' + $('#f-tel').value.trim(),
      mail: mail, ville: villes.slice(0, 60), budget: budget, mot: mot.slice(0, 600), page: B.site.page, langue: langue,
      societe: $('#f-pot').value, t: Date.now() - DEPART, provenance: provenance(), meta: { eid: id, fbp: cookie('_fbp'), fbc: cookie('_fbc') },
      url: location.href.slice(0, 500), test: /[?&]test=1\b/.test(location.search) ? 1 : 0 });
    function poster(n) {
      return fetch(B.site.guichet + '/lead', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: corps })
        .catch(function (e) { if (n >= 2) throw e; return new Promise(function (ok) { setTimeout(ok, n ? 4000 : 1500); }).then(function () { return poster(n + 1); }); });
    }
    poster(0).then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { return { ok: r.ok, j: j }; }); })
      .then(function (x) {
        if (!x.ok) throw new Error('refus');
        var j = x.j || {};
        try { if (j.compte && j.eid && window.fbq) fbq('track', 'Lead', { content_name: 'bh-match' }, { eventID: j.eid }); } catch (e) {}
        var f = $('#f'), bloc = document.createElement('div'); bloc.className = 'carte merci'; bloc.setAttribute('role', 'status');
        var h = document.createElement('h2'); h.textContent = t('merci', { prenom: prenom });
        var p1 = document.createElement('p'); p1.textContent = j.retenu ? t('retenu') : (j.rappel || t('merci_texte'));
        var p2 = document.createElement('p'); p2.textContent = t('merci_suite');
        bloc.appendChild(h); bloc.appendChild(p1); bloc.appendChild(p2); f.replaceWith(bloc);
        $('#demande').scrollIntoView({ block: 'start' });
      })
      .catch(function () { b.disabled = false; b.textContent = lib; err.textContent = t('envoi_ko'); });
  }
  function afficherDepuis() {
    if (!depuisB || !$('#depuis')) return;
    $('#depuis').textContent = t('depuis_b', { apport: fmt(depuisB.saisi * taux(depuisB.devise), depuisB.devise), budget: montant(depuisB.budget) });
    $('#depuis').classList.remove('cache');
  }

  /* ---------- langues ---------- */
  function appliquerLangue(l) {
    langue = l;
    document.documentElement.lang = l; document.documentElement.dir = l === 'he' ? 'rtl' : 'ltr';
    $$('[data-t]').forEach(function (el) { el.textContent = t(el.dataset.t); });
    $$('[data-ph]').forEach(function (el) { el.placeholder = t(el.dataset.ph); });
    $$('[data-t-aria]').forEach(function (el) { el.setAttribute('aria-label', t(el.dataset.tAria)); });
    $$('.langues button').forEach(function (b) { b.classList.toggle('actif', b.dataset.l === l); });
    $$('[data-wa]').forEach(function (a) { a.href = lienWa(); });
    $$('a[href^="../"]').forEach(function (a) { var u = a.getAttribute('href').split('?')[0].split('#'); a.setAttribute('href', u[0] + (l !== 'fr' ? '?lang=' + l : '') + (u[1] ? '#' + u[1] : '')); });
    $$('#f-montant, #c-apport').forEach(formater);
    var ind = $('#f-indicatif');
    if (ind && !ind.dataset.touche) {
      var o = $('#f-indicatif option[data-iso="' + (B.site.indicatif_defaut[l] || 'FR') + '"]'); if (o) ind.value = o.value;
      try { var noms = new Intl.DisplayNames([l], { type: 'region' }); $$('#f-indicatif option').forEach(function (op) { op.textContent = noms.of(op.dataset.iso) + ' +' + op.value; }); } catch (e) {}
    }
    afficherDepuis();
    if (PAGE === 'b' && dernier) calculer();
  }

  document.addEventListener('DOMContentLoaded', function () {
    var q = new URLSearchParams(location.search);
    $$('.langues button').forEach(function (b) { b.addEventListener('click', function () { appliquerLangue(b.dataset.l); }); });
    $$('input[name$="-devise"]').forEach(function (r) { r.addEventListener('change', function () { choisirDevise(r.value); }); });
    $$('#f-montant, #c-apport').forEach(function (el) { el.addEventListener('input', function () { formater(el); }); });
    var bu = $('.burger');
    bu.addEventListener('click', function () { var o = $('#entete').classList.toggle('ouvert'); bu.setAttribute('aria-expanded', o ? 'true' : 'false'); });
    if (PAGE === 'b') {
      $('#calc').addEventListener('submit', calculer);
      if (q.get('statut') && $('#c-statut option[value="' + q.get('statut') + '"]')) $('#c-statut').value = q.get('statut');
    } else {
      $('#f').addEventListener('submit', envoyer);
      $('#f-indicatif').addEventListener('change', function () { this.dataset.touche = '1'; });
      var barre = $('#barre');
      if (barre && 'IntersectionObserver' in window) new IntersectionObserver(function (es) {
        es.forEach(function (x) { barre.classList.toggle('masquee', x.isIntersecting); }); }, { threshold: 0.02 }).observe($('#demande'));
      var bud = parseInt(q.get('budget') || '0', 10), ap = parseInt(String(q.get('apport') || '0').replace(/\D/g, ''), 10);
      if (bud > 0 && ap > 0 && SYM[q.get('devise') || 'ils']) {
        depuisB = { budget: bud, saisi: ap, devise: q.get('devise') || 'ils', statut: q.get('statut') || '' };
      }
    }
    var dv = q.get('devise'); if (SYM[dv]) choisirDevise(dv);
    if (depuisB) $('#f-montant').value = String(Math.round(depuisB.budget / taux(devise)));
    if (q.get('apport') && $('#c-apport')) $('#c-apport').value = q.get('apport');
    var l = (q.get('lang') || 'fr').toLowerCase();
    appliquerLangue(TX[l] ? l : 'fr');
    if (PAGE === 'b' && q.get('apport')) calculer();
  });
})();
