// Visite virtuelle BH Nadlan : un moteur, un scenes.json par appartement.
// Le défilement fait avancer la visite station par station (GSAP ScrollTrigger,
// avec un léger retard qui suit la main et un arrêt sur chaque pièce).
// Chaque station : une image (ou le plan zoomé sur la pièce), une carte de
// texte, des points cliquables ; un mini-plan au trait indique où l'on est.
/* global gsap, ScrollTrigger */
const el = (t, c, h) => { const n = document.createElement(t); if (c) n.className = c; if (h != null) n.innerHTML = h; return n; };
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const br = s => esc(s).replace(/\n/g, '<br>');
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const doux = f => (f = clamp(f), f < .5 ? 4 * f * f * f : 1 - Math.pow(-2 * f + 2, 3) / 2);

const ICONES = {
  arbre: '<path d="M12 22v-7"/><path d="M7 15h10l-5-11z"/>',
  rue: '<path d="M4 21V9l5-3v15M9 21V4l6 3v14M15 21v-9l5 2v7"/><path d="M2 21h20"/>',
  porte: '<rect x="6" y="3" width="12" height="18" rx="1"/><circle cx="14.5" cy="12" r=".8"/>',
  ville: '<path d="M3 21h18"/><path d="M5 21V9l4-2v14"/><path d="M9 21V4l6 3v14"/><path d="M15 21V11l4 2v8"/>',
  fenetre: '<rect x="4" y="3" width="16" height="18" rx="1"/><path d="M12 3v18M4 12h16"/>',
  plan: '<rect x="3" y="3" width="18" height="18" rx="1"/><path d="M3 12h8v9M11 3v5M15 12h6M15 12v4"/>',
  loupe: '<circle cx="11" cy="11" r="6"/><path d="M20 20l-4.5-4.5"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  fermer: '<path d="M6 6l12 12M18 6L6 18"/>',
  bas: '<path d="M6 9l6 6 6-6"/>',
  retour: '<path d="M4 12a8 8 0 1 0 2.3-5.7"/><path d="M4 4v5h5"/>',
  wa: '<path d="M4 20l1.3-3.9A8 8 0 1 1 8 19z"/><path d="M9 9.5c0 3 2.5 5.5 5.5 5.5l1-1.5-2-1-1 .8a4 4 0 0 1-1.8-1.8l.8-1-1-2z"/>',
  mail: '<rect x="3" y="5" width="18" height="14" rx="1.5"/><path d="M3 7l9 6 9-6"/>',
};
const icone = n => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONES[n] || ICONES.loupe}</svg>`;

export async function lancerVisite(racine, url) {
  const C = await (await fetch(url, { cache: 'no-cache' })).json();
  const ST = C.stations, N = ST.length, enAvant = C.transition === 'avance', sobre = C.style === 'sobre';
  if (sobre) document.documentElement.classList.add('sobre');
  const mobile = () => matchMedia('(max-width: 760px)').matches;
  document.title = C.titre;

  // ---------- la piste qu'on fait défiler ----------
  const piste = el('div', 'piste'); piste.style.height = `${N * 100}vh`; racine.append(piste);
  const scene = el('div', 'scene'); racine.append(scene);

  // ---------- les calques (un par station) ----------
  ST.forEach((s, i) => {
    const m = s.media || {};
    const L = el('div', `calque calque--${m.type}`); L.style.zIndex = 1 + i; s.calque = L;
    if (m.type === 'image') {
      const im = el('img', 'photo'); im.src = m.src; im.alt = ''; im.decoding = 'async';
      if (i > 1) im.loading = 'lazy';
      im.style.objectPosition = m.focus || '50% 50%'; s.media.el = im; L.append(im);
    } else if (m.type === 'plan') {
      const boite = el('div', 'planboite'), cam = el('div', 'plancam'), im = el('img', 'planimg');
      im.src = m.src; im.alt = "Plan de l'appartement"; cam.append(im); boite.append(cam); L.append(boite);
      Object.assign(s.media, { boite, cam, im });
      im.addEventListener('load', () => cadrerPlan(s));
      if (m.entier) { boite.classList.add('planboite--entier'); boite.addEventListener('click', () => ouvrir(m.src, "Le plan de l'appartement", true)); }
    }
    if (!(s.intro || s.fin) && !sobre) L.append(el('div', 'voile'));
    (s.spots || []).forEach(sp => {
      const b = el('button', 'spot', `<i>${sobre ? '' : icone(sp.icone)}</i><span>${esc(sp.label)}</span>`);
      b.style.left = `${sp.x * 100}%`; b.style.top = `${sp.y * 100}%`; b.type = 'button';
      b.setAttribute('aria-label', sp.label);
      b.addEventListener('click', () => ouvrir(sp.image, sp.label, !!sp.estPlan));
      L.append(b);
    });
    scene.append(L);
  });

  // ---------- les cartes de texte ----------
  const cartes = el('div', 'cartes'); scene.append(cartes);
  ST.forEach((s, i) => {
    let k;
    if (s.intro) {
      const I = s.intro;
      k = el('section', 'carte carte--intro', `<div class="intro__bloc">
        <img class="intro__logo" src="${esc(C.logo)}" alt="BH Nadlan">
        <p class="intro__kicker">${esc(I.kicker)}</p>
        <h1>${br(I.titre)}</h1>
        <p class="intro__lieu">${esc(I.lieu)}</p>
        <ul class="chiffres">${I.chiffres.map(([a, b]) => `<li><b>${esc(a)}</b><span>${esc(b)}</span></li>`).join('')}</ul>
        <button class="intro__suite" type="button">${icone('bas')}<span>${sobre ? 'Faire défiler pour visiter' : 'Faites défiler pour visiter'}</span></button>
        <p class="mention">${esc(C.avertissement)}</p></div>`);
      k.querySelector('.intro__suite').addEventListener('click', () => aller(1));
    } else if (s.fin) {
      const F = s.fin;
      k = el('section', 'carte carte--fin', `<div class="fin__bloc">
        <span class="surtitre">${esc(F.surtitre)}</span><h2>${br(F.titre)}</h2><p>${esc(F.texte)}</p>
        <div class="actions">
          <a class="bouton" href="${esc(C.contact.whatsapp)}" target="_blank" rel="noopener">${icone('wa')}<span>Écrire à Hillel sur WhatsApp</span></a>
          <a class="bouton bouton--clair" href="mailto:${esc(C.contact.mail)}">${icone('mail')}<span>${esc(C.contact.mail)}</span></a>
          <button class="lien" type="button">${icone('retour')}<span>Revoir la visite</span></button>
        </div>
        <p class="mention">${esc(C.avertissement)}</p>
        <a class="site" href="${esc(C.contact.site)}">bh-nadlan.com</a></div>`);
      k.querySelector('.lien').addEventListener('click', () => aller(0));
    } else {
      k = el('section', `carte carte--${s.cote === 'droite' ? 'droite' : 'gauche'}`, `
        <span class="surtitre">${esc(s.surtitre)}</span>${s.titre ? `<h2>${br(s.titre)}</h2>` : ''}<p>${esc(s.texte)}</p>
        ${s.legende ? `<p class="legende">${esc(s.legende)}</p>` : ''}
        ${(s.spots || []).length && !sobre ? `<p class="astuce">${icone('loupe')}<span>Touchez les points dorés pour en voir plus</span></p>` : ''}`);
    }
    s.carte = k; cartes.append(k);
  });

  // ---------- la barre du haut : logo, étapes, avancement ----------
  const barre = el('header', 'barre', `<a class="barre__logo" href="#" aria-label="Retour au début"><img src="${esc(C.logo)}" alt="BH Nadlan"></a>`);
  const rail = el('nav', 'rail'); rail.setAttribute('aria-label', 'Pièces de la visite');
  ST.forEach((s, i) => { if (s.rail === false) return; const b = el('button', 'rail__b', esc(s.label)); b.type = 'button'; b.onclick = () => aller(i); s.railB = b; rail.append(b); });
  const avance = el('i', 'barre__avance');
  barre.append(rail, avance); racine.append(barre);
  barre.querySelector('.barre__logo').addEventListener('click', e => { e.preventDefault(); aller(0); });

  // ---------- le mini-plan au trait ----------
  const P = C.miniplan, [x0, y0, x1, y1] = P.cadre;
  const parPiece = {}; ST.forEach((s, i) => { if (s.piece) parPiece[s.piece] = i; });
  const svg = `<svg viewBox="${x0 - 8} ${y0 - 8} ${x1 - x0 + 16} ${y1 - y0 + 16}" role="img" aria-label="Mini-plan">
    <rect class="mp__mur" x="${x0}" y="${y0}" width="${x1 - x0}" height="${y1 - y0}" rx="4"/>
    ${P.pieces.map(p => { const [a, b, c, d] = p.r; return `<g class="mp__piece" data-p="${esc(p.id)}">
      <rect x="${a}" y="${b}" width="${c - a}" height="${d - b}" rx="3"/>
      <text x="${(a + c) / 2}" y="${(b + d) / 2 + (parPiece[p.id] != null ? 30 : 6)}">${esc(p.nom)}</text>
      ${parPiece[p.id] != null ? `<circle class="mp__point" cx="${(a + c) / 2}" cy="${(b + d) / 2 - 6}" r="14"/>` : ''}</g>`; }).join('')}
  </svg>`;
  const mini = el('aside', 'mini', `<button class="mini__titre" type="button">${icone('plan')}<span>Plan</span></button><div class="mini__svg">${svg}</div>`);
  mini.querySelector('.mini__titre').onclick = () => mini.classList.toggle('ouvert');
  if (!mobile()) mini.classList.add('ouvert');
  mini.querySelectorAll('.mp__piece').forEach(g => {
    const i = parPiece[g.dataset.p]; if (i == null) return;
    g.classList.add('mp__piece--lien'); g.setAttribute('tabindex', '0');
    g.addEventListener('click', () => aller(i));
    g.addEventListener('keydown', e => { if (e.key === 'Enter') aller(i); });
  });
  racine.append(mini);
  if (C.badge) racine.append(el('p', 'badge', esc(C.badge)));

  // ---------- la loupe (image ou plan en grand) ----------
  const loupe = el('div', 'loupe', `<figure><img alt=""><figcaption></figcaption></figure><button class="loupe__x" type="button" aria-label="Fermer">${icone('fermer')}</button>`);
  racine.append(loupe);
  function ouvrir(src, legende, estPlan) {
    const im = loupe.querySelector('img'); im.src = src; im.alt = legende;
    loupe.querySelector('figcaption').textContent = legende;
    loupe.classList.toggle('loupe--plan', !!estPlan); loupe.classList.add('ouverte');
  }
  const fermer = () => loupe.classList.remove('ouverte');
  loupe.addEventListener('click', e => { if (e.target === loupe || e.target.closest('.loupe__x')) fermer(); });
  addEventListener('keydown', e => {
    if (e.key === 'Escape') return fermer();
    if (loupe.classList.contains('ouverte')) return;
    if (e.key === 'ArrowDown' || e.key === 'PageDown' || e.key === 'ArrowRight') { e.preventDefault(); aller(Math.min(N - 1, Math.round(etat.t) + 1)); }
    if (e.key === 'ArrowUp' || e.key === 'PageUp' || e.key === 'ArrowLeft') { e.preventDefault(); aller(Math.max(0, Math.round(etat.t) - 1)); }
  });

  // ---------- le plan zoomé sur une pièce ----------
  function cadrerPlan(s) {
    const m = s.media, im = m.im; if (!im.naturalWidth) return;
    const W = m.boite.clientWidth, H = m.boite.clientHeight;
    if (m.entier) {
      const gauche = mobile() ? 0 : Math.min(460, W * .38);
      const bas = mobile() ? H * .42 : 0;
      const aw = W - gauche - 32, ah = H - bas - 32;
      const e = Math.min(aw / im.naturalWidth, ah / im.naturalHeight);
      const w = im.naturalWidth * e, h = im.naturalHeight * e;
      Object.assign(im.style, { width: `${w}px`, height: `${h}px` });
      m.base = { x: gauche + 16 + (aw - w) / 2, y: 16 + (ah - h) / 2, e: 1 };
      return;
    }
    const e0 = Math.min(W / im.naturalWidth, H / im.naturalHeight);
    const w = im.naturalWidth * e0, h = im.naturalHeight * e0;
    Object.assign(im.style, { width: `${w}px`, height: `${h}px` });
    const z = (m.zoom || 2) * (mobile() && W < H ? 1.7 : 1);
    const visee = mobile() ? [W / 2, H * .3] : [s.cote === 'droite' ? W * .36 : W * .64, H / 2];
    m.base = { vx: visee[0], vy: visee[1], e: z };
  }
  const recadrer = () => ST.forEach(s => { if (s.media && s.media.type === 'plan') cadrerPlan(s); });
  addEventListener('resize', () => { recadrer(); rendu(); });

  // ---------- le rendu, piloté par l'avancement t (0 .. N-1) ----------
  const etat = { t: 0 };
  let actif = -1;
  function rendu() {
    const t = etat.t;
    ST.forEach((s, i) => {
      // un calque apparaît en fondu pendant la seconde moitié du trajet qui y mène
      const entree = i === 0 ? 1 : doux((t - (i - 1) - .25) / .6);
      const proche = 1 - clamp(Math.abs(t - i));
      s.calque.style.opacity = entree;
      s.calque.style.visibility = entree > 0.001 && t < i + 1.2 ? 'visible' : 'hidden';
      const m = s.media || {};
      const derive = 1 + (t - i) * .04;
      if (m.type === 'image' && m.el) {
        let z = (m.zoom || 1) * (1.1 - .1 * entree) * clamp(derive, .96, 1.06);
        // « on avance » : la pièce qu'on quitte grossit, comme si l'on passait la porte
        // « on avance » : en quittant la pièce, la caméra s'approche de la porte ou de la baie
        if (enAvant && t > i) {
          const f = doux(clamp((t - i) / .85));
          z *= 1 + (m.porte ? .45 : .18) * f;
          m.el.style.transformOrigin = m.porte ? `${m.porte[0]}% ${m.porte[1]}%` : '50% 50%';
        }
        m.el.style.transform = `scale(${z.toFixed(4)})`;
        if (m.pan) {  // travelling lent pendant l'arrêt sur la pièce
          const f = doux((t - i + .7) / 1.4), [a, b] = m.pan.de, [c, d] = m.pan.a;
          m.el.style.objectPosition = `${(a + (c - a) * f).toFixed(2)}% ${(b + (d - b) * f).toFixed(2)}%`;
        }
      } else if (m.type === 'plan' && m.base) {
        const b = m.base, im = m.im, w = parseFloat(im.style.width), h = parseFloat(im.style.height);
        if (m.entier) m.cam.style.transform = `translate(${b.x.toFixed(1)}px, ${b.y.toFixed(1)}px)`;
        else {
          const z = b.e * (1.12 - .12 * entree), dx = b.vx - m.cx * w * z;
          let dy = b.vy - m.cy * h * z;
          // jamais la bande du bas coupée en plein écran : le bas de la page reste au bord
          const bas = m.boite.clientHeight * (mobile() ? .76 : 1);
          if (m.part && m.part * h * z > bas) dy = Math.max(dy, bas - m.part * h * z);
          m.cam.style.transform = `translate(${dx.toFixed(1)}px, ${dy.toFixed(1)}px) scale(${z.toFixed(4)})`;
        }
      }
      const k = s.carte, o = clamp(1 - Math.abs(t - i) * 2.4);
      k.style.opacity = o; k.style.visibility = o > 0.01 ? 'visible' : 'hidden';
      k.style.transform = `translateY(${((i - t) * 60).toFixed(1)}px)`;
      s.calque.classList.toggle('calque--actif', proche > .8);
    });
    const a = Math.round(t);
    if (a !== actif) {
      actif = a;
      ST.forEach((s, i) => s.railB && s.railB.classList.toggle('actif', i === a));
      const cour = ST[a];
      if (cour.railB) cour.railB.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' });
      mini.querySelectorAll('.mp__piece').forEach(g => g.classList.toggle('mp__piece--ici', g.dataset.p === cour.piece));
      racine.classList.toggle('a-l-accueil', a === 0);
      racine.classList.toggle('a-la-fin', a === N - 1);
    }
    avance.style.transform = `scaleX(${(t / (N - 1)).toFixed(4)})`;
  }

  // ---------- défilement ----------
  gsap.registerPlugin(ScrollTrigger);
  const fin = () => piste.offsetHeight - innerHeight;
  gsap.to(etat, {
    t: N - 1, ease: 'none', onUpdate: rendu,
    scrollTrigger: {
      trigger: piste, start: 'top top', end: 'bottom bottom', scrub: .7,
      snap: { snapTo: v => (cible != null ? cible : Math.round(v * (N - 1))) / (N - 1), inertia: false,
              duration: { min: .35, max: .9 }, delay: .12, ease: 'power2.inOut' },
    },
  });
  // aller à une station (rail, mini-plan, clavier) : la cible prime sur l'aimantation
  let cible = null, minuteur = 0;
  function aller(i) {
    cible = i; clearTimeout(minuteur); minuteur = setTimeout(() => { cible = null; }, 1600);
    scrollTo({ top: Math.round(fin() * i / (N - 1)), behavior: 'smooth' });
  }

  recadrer(); rendu();
  window.visite = { aller, etat };
  // la première image chargée, on retire l'écran d'attente
  const premiere = ST[0].media && ST[0].media.el;
  const pret = () => document.documentElement.classList.add('pret');
  if (premiere && !premiere.complete) { premiere.addEventListener('load', pret); premiere.addEventListener('error', pret); setTimeout(pret, 2500); } else pret();
  // une adresse avec #piece ouvre directement la bonne station
  const h = location.hash.slice(1); const j = ST.findIndex(s => s.id === h);
  if (j > 0) setTimeout(() => scrollTo({ top: Math.round(fin() * j / (N - 1)) }), 50);
}
