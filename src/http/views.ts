// Vues serveur, HTML pur. JavaScript client limité à de l'amélioration progressive
// (bascule de rôle, aperçu de phrase, affichage conditionnel du champ téléphone) :
// chaque écran reste pleinement utilisable sans JS (livrable 7 §3).

export function escapeHtml(s: string): string {
  return String(s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function fmt(n: number): string {
  return n.toLocaleString("fr-FR");
}

export function fmtHistDate(iso: string): string {
  const d = new Date(iso);
  const jour = d.toLocaleDateString("fr-FR", { day: "numeric", month: "long" });
  const heure = d.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
  return `${jour} · ${heure}`;
}

const CSS = `
:root{
  --bg:#f7f5f0; --card:#ffffff; --ink:#1b1d22; --ink-soft:#5b6058;
  --border:#e3ddcd;
  --green:#1f4a3b; --green-hover:#163a2e; --on-green:#f4f2e9;
  --amber-bg:#f7e8bd; --amber-ink:#7a5712; --amber-strong:#8a5a12;
  --confirm-bg:#e4efe6; --confirm-ink:#1f4a3b;
  --owed-to-me:#1f6e4f; --i-owe:#ad4f2b;
  --danger:#ad4f2b; --danger-bg:#f7e6dd;
}
:root:not([data-theme="light"]) {
  @media (prefers-color-scheme: dark) {
    --bg:#13181a; --card:#1b2420; --ink:#eceae1; --ink-soft:#a9ab9f;
    --border:#30392f;
    --green:#3a7a60; --green-hover:#468f70; --on-green:#f4f2e9;
    --amber-bg:#3a3014; --amber-ink:#e8c878; --amber-strong:#f0d58f;
    --confirm-bg:#1d2e21; --confirm-ink:#8fd6ae;
    --owed-to-me:#7bc99a; --i-owe:#e0926a;
    --danger:#e0926a; --danger-bg:#3a2317;
  }
}
:root[data-theme="dark"]{
  --bg:#13181a; --card:#1b2420; --ink:#eceae1; --ink-soft:#a9ab9f;
  --border:#30392f;
  --green:#3a7a60; --green-hover:#468f70; --on-green:#f4f2e9;
  --amber-bg:#3a3014; --amber-ink:#e8c878; --amber-strong:#f0d58f;
  --confirm-bg:#1d2e21; --confirm-ink:#8fd6ae;
  --owed-to-me:#7bc99a; --i-owe:#e0926a;
  --danger:#e0926a; --danger-bg:#3a2317;
}
*{box-sizing:border-box;}
body{margin:0; background:var(--bg); color:var(--ink); font-family:ui-sans-serif,-apple-system,"Segoe UI",Helvetica,Arial,sans-serif; line-height:1.5; font-variant-numeric:tabular-nums;}
.page{max-width:480px; margin:0 auto; padding:0 1rem 3rem;}
.topbar{display:flex; align-items:center; justify-content:space-between; padding:1rem 0; margin-bottom:.4rem;}
.wordmark{font-size:1.05rem; font-weight:800; letter-spacing:-.01em;}
.pill-ghost{font-size:.82rem; font-weight:600; padding:.45rem .9rem; border-radius:999px; border:1px solid var(--border); color:var(--ink); text-decoration:none; background:var(--card);}
h1{font-size:1.4rem; margin:.3rem 0 .2rem; font-weight:800;}
h2{font-size:.95rem; margin:1.4rem 0 .6rem; font-weight:700; display:flex; justify-content:space-between; align-items:baseline;}
.lede{color:var(--ink-soft); font-size:.9rem; margin:0 0 1rem;}
.card{background:var(--card); border:1px solid var(--border); border-radius:14px; padding:1.1rem; margin-bottom:.8rem;}
label{display:block; font-size:.82rem; font-weight:600; color:var(--ink-soft); margin-bottom:.35rem; margin-top:.9rem;}
label:first-child{margin-top:0;}
input,select,textarea{width:100%; font-size:1.05rem; padding:.7rem .8rem; border:1px solid var(--border); border-radius:10px; background:var(--card); color:var(--ink); font-family:inherit;}
input::placeholder{color:var(--ink-soft); opacity:.8;}
.btn{display:block; width:100%; text-align:center; font-size:1rem; font-weight:700; padding:.8rem 1rem; border-radius:999px; border:none; min-height:48px; margin-top:1rem; cursor:pointer; text-decoration:none;}
.btn-primary{background:var(--green); color:var(--on-green);}
.btn-primary:hover{background:var(--green-hover);}
.btn-secondary{background:var(--card); color:var(--ink); border:1px solid var(--border);}
.btn-danger{background:var(--card); color:var(--danger); border:1px solid var(--danger);}
.btn-sm{margin-top:.6rem; font-size:.88rem; padding:.6rem 1rem; min-height:40px;}
fieldset{border:none; padding:0; margin:0;}
.toggle-group{display:flex; gap:.5rem; margin-top:.4rem;}
.toggle-input{position:absolute; opacity:0; width:1px; height:1px;}
.toggle-label{flex:1; text-align:center; padding:.7rem .6rem; border-radius:10px; border:1px solid var(--border); font-weight:600; font-size:.92rem; cursor:pointer; background:var(--card); color:var(--ink);}
.toggle-input:checked + .toggle-label{background:var(--green); border-color:var(--green); color:var(--on-green);}
.toggle-input:focus-visible + .toggle-label{outline:2px solid var(--green); outline-offset:2px;}
.chip-row{display:flex; flex-wrap:wrap; gap:.5rem; margin-top:.5rem;}
.chip{font-size:.85rem; font-weight:600; padding:.45rem .9rem; border-radius:999px; border:1px solid var(--border); background:var(--card); color:var(--ink); cursor:pointer;}
.chip:hover{border-color:var(--green);}
.chip[aria-pressed="true"]{background:var(--green); border-color:var(--green); color:var(--on-green);}
.summary-card{background:var(--green); color:var(--on-green); border-radius:16px; padding:1.2rem 1.3rem; margin-bottom:.9rem;}
.summary-card .eyebrow{font-size:.7rem; font-weight:700; letter-spacing:.08em; opacity:.85; text-transform:uppercase;}
.summary-row{display:flex; justify-content:space-between; align-items:baseline; padding:.5rem 0;}
.summary-row + .summary-row{border-top:1px solid rgba(244,242,233,.18);}
.summary-amount{font-size:1.3rem; font-weight:800;}
.summary-foot{font-size:.78rem; opacity:.8; margin-top:.5rem;}
.pending-card{background:var(--amber-bg); color:var(--amber-ink); border-radius:14px; padding:1rem 1.1rem; margin-bottom:.7rem; text-decoration:none; display:block;}
.pending-card .eyebrow{font-size:.68rem; font-weight:800; letter-spacing:.07em; color:var(--amber-strong);}
.pending-card .amount{font-size:1.15rem; font-weight:800; color:var(--amber-strong); margin:.15rem 0;}
.pending-card .sub{font-size:.8rem; opacity:.85;}
.confirm-box{background:var(--confirm-bg); color:var(--confirm-ink); border-radius:12px; padding:.9rem 1rem; font-size:.86rem; margin-top:1rem;}
.confirm-box strong{display:block; margin-bottom:.2rem; font-size:.95rem;}
.accord-card{display:flex; justify-content:space-between; align-items:center; padding:.95rem 0; border-bottom:1px solid var(--border); text-decoration:none; color:inherit;}
.accord-card:last-child{border-bottom:none;}
.accord-card .nom{font-weight:700;}
.accord-card .sub{color:var(--ink-soft); font-size:.8rem; margin-top:.1rem;}
.accord-card .amount{font-weight:700; text-align:right;}
.amount.owed-to-me{color:var(--owed-to-me);}
.amount.i-owe{color:var(--i-owe);}
.verify-card{background:var(--amber-bg); color:var(--amber-ink); border-radius:16px; padding:1.3rem; margin-bottom:1.1rem;}
.verify-card .eyebrow{font-size:.7rem; font-weight:800; letter-spacing:.08em; color:var(--amber-strong);}
.verify-card .who{font-size:1.1rem; font-weight:700; margin:.3rem 0 .1rem;}
.verify-card .amount{font-size:1.8rem; font-weight:800; color:var(--amber-strong); margin:.1rem 0;}
.verify-card .sub{font-size:.88rem; opacity:.85;}
.meta-row{display:flex; justify-content:space-between; padding:.5rem 0; border-bottom:1px solid var(--border); font-size:.9rem;}
.meta-row:last-child{border-bottom:none;}
.meta-row span:first-child{color:var(--ink-soft);}
.badge{display:inline-block; font-size:.72rem; font-weight:700; padding:.25rem .65rem; border-radius:999px;}
.badge-active{background:var(--confirm-bg); color:var(--confirm-ink);}
.badge-pending{background:var(--amber-bg); color:var(--amber-strong);}
.badge-dispute{background:var(--danger-bg); color:var(--danger);}
.muted{color:var(--ink-soft); font-size:.82rem;}
a{color:var(--green);}
.summary-card .who{font-weight:700; font-size:1.05rem; margin-top:.2rem;}
.summary-card .big-amount{font-size:1.8rem; font-weight:800; margin:.15rem 0;}
.summary-card .sub{font-size:.85rem; opacity:.85;}
.hist-list{display:flex; flex-direction:column; gap:.6rem; margin-bottom:1rem;}
.hist-card{background:var(--card); border:1px solid var(--border); border-radius:12px; padding:.8rem 1rem;}
.hist-card .titre{font-weight:700; font-size:.92rem;}
.hist-card .date{color:var(--ink-soft); font-size:.78rem; margin-top:.15rem;}
.reveal-link{display:inline-block; color:var(--ink-soft); font-size:.85rem; font-weight:600; text-decoration:underline; margin-top:.8rem; cursor:pointer;}
.footnote{color:var(--ink-soft); font-size:.78rem; text-align:center; margin-top:1.4rem; line-height:1.5;}
details.reveal summary{list-style:none; cursor:pointer;}
details.reveal summary::-webkit-details-marker{display:none;}
`;

const SCRIPT_UTIL = `
function madetteFormat(v){ v = String(v).replace(/[^0-9]/g,''); if(!v) return ''; return Number(v).toLocaleString('fr-FR'); }
`;

// Abonnement aux notifications push. Amélioration progressive totale : si le
// navigateur ne supporte rien de tout ça, le bouton se cache et le reste de la
// page fonctionne normalement (livrable 7 §3).
const SCRIPT_NOTIFICATIONS = `
(function(){
  var bouton = document.getElementById('bouton-notifications');
  if (!bouton) return;
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) {
    bouton.style.display = 'none';
    return;
  }
  function majEtat(abonne){
    bouton.textContent = abonne ? 'Notifications activées' : 'Activer les notifications';
    bouton.disabled = abonne;
  }
  function base64VersUint8Array(base64){
    var padding = '='.repeat((4 - base64.length % 4) % 4);
    var b64 = (base64 + padding).replace(/-/g, '+').replace(/_/g, '/');
    var brut = atob(b64);
    var tableau = new Uint8Array(brut.length);
    for (var i = 0; i < brut.length; i++) tableau[i] = brut.charCodeAt(i);
    return tableau;
  }
  navigator.serviceWorker.ready.then(function(reg){
    reg.pushManager.getSubscription().then(function(sub){ majEtat(!!sub); });
  });
  bouton.addEventListener('click', function(){
    Notification.requestPermission().then(function(permission){
      if (permission !== 'granted') return;
      return navigator.serviceWorker.ready
        .then(function(reg){ return reg.pushManager.getSubscription().then(function(s){ return [reg, s]; }); })
        .then(function(paire){
          var reg = paire[0], existant = paire[1];
          if (existant) return existant;
          return fetch('/notifications/cle-publique').then(function(r){ return r.text(); }).then(function(cle){
            return reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: base64VersUint8Array(cle) });
          });
        })
        .then(function(sub){
          return fetch('/notifications/abonner', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(sub),
          });
        })
        .then(function(){ majEtat(true); });
    }).catch(function(e){ console.error('Abonnement aux notifications impossible :', e); });
  });
})();
`;

export function page(titre: string, corps: string, script?: string): string {
  return `<!doctype html>
<html lang="fr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${titre} — MaDette</title>
<link rel="manifest" href="/manifest.webmanifest">
<link rel="icon" href="/icons/icon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="/icons/icon-192.png">
<meta name="theme-color" content="#1f4a3b">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-title" content="MaDette">
<style>${CSS}</style>
</head>
<body><div class="page">${corps}</div>
<script>if("serviceWorker" in navigator){navigator.serviceWorker.register("/sw.js");}</script>
${script ? `<script>${SCRIPT_UTIL}${script}</script>` : ""}
</body>
</html>`;
}

function topbarAccueil(): string {
  return `<div class="topbar"><span class="wordmark">MaDette</span><a href="/deconnexion" class="pill-ghost">Mon compte</a></div>`;
}

function topbarRetour(hrefRetour: string): string {
  return `<div class="topbar"><a href="${hrefRetour}" class="pill-ghost">&lsaquo; Retour</a><span class="wordmark">MaDette</span></div>`;
}

export function vueInscription(erreur?: string, retour?: string): string {
  return page(
    "Inscription",
    `${topbarRetour("/connexion")}
    <h1>Créer un compte</h1>
    ${erreur ? `<p class="badge badge-dispute">${escapeHtml(erreur)}</p>` : ""}
    <form method="post" action="/inscription" class="card">
      ${retour ? `<input type="hidden" name="retour" value="${escapeHtml(retour)}">` : ""}
      <label for="nom">Ton nom</label>
      <input id="nom" name="nom" required autofocus>
      <label for="telephone">Ton numéro de téléphone</label>
      <input id="telephone" name="telephone" type="tel" placeholder="07 00 00 00 00" required>
      <label for="username">Nom d'utilisateur</label>
      <input id="username" name="username" autocapitalize="off" autocorrect="off" required>
      <label for="motDePasse">Mot de passe &middot; 8 caractères minimum</label>
      <input id="motDePasse" name="motDePasse" type="password" minlength="8" required>
      <label for="motDePasseConfirmation">Confirme ton mot de passe</label>
      <input id="motDePasseConfirmation" name="motDePasseConfirmation" type="password" minlength="8" required>

      <label for="questionSecrete">Ta question de récupération</label>
      <input id="questionSecrete" name="questionSecrete" placeholder="ex: quel est le surnom que me donnait ma grand-mère ?" required>
      <label for="reponseSecrete">Ta réponse</label>
      <input id="reponseSecrete" name="reponseSecrete" required>
      <p class="muted" style="margin-top:-.5rem;">Choisis une question dont tes amis sur MaDette ne devineraient pas la réponse — pas "mon animal" ou "ma couleur préférée".</p>

      <button type="submit" class="btn btn-primary">Créer mon compte</button>
    </form>
    <p class="muted">Déjà un compte ? <a href="/connexion">Se connecter</a></p>`,
  );
}

export function vueConnexion(erreur?: string, retour?: string): string {
  return page(
    "Connexion",
    `<div class="topbar"><span class="wordmark">MaDette</span><span></span></div>
    <h1>Se connecter</h1>
    ${erreur ? `<p class="badge badge-dispute">${escapeHtml(erreur)}</p>` : ""}
    <form method="post" action="/connexion" class="card">
      ${retour ? `<input type="hidden" name="retour" value="${escapeHtml(retour)}">` : ""}
      <label for="username">Nom d'utilisateur</label>
      <input id="username" name="username" autocapitalize="off" autocorrect="off" required autofocus>
      <label for="motDePasse">Mot de passe</label>
      <input id="motDePasse" name="motDePasse" type="password" required>
      <button type="submit" class="btn btn-primary">Se connecter</button>
    </form>
    <p class="muted">Pas encore de compte ? <a href="/inscription">S'inscrire</a> &middot; <a href="/mot-de-passe-oublie">Mot de passe oublié ?</a></p>`,
  );
}

export function vueMotDePasseOublie(erreur?: string): string {
  return page(
    "Mot de passe oublié",
    `${topbarRetour("/connexion")}
    <h1>Mot de passe oublié</h1>
    <p class="lede">On te posera ta question de récupération.</p>
    ${erreur ? `<p class="badge badge-dispute">${escapeHtml(erreur)}</p>` : ""}
    <form method="post" action="/mot-de-passe-oublie" class="card">
      <label for="username">Nom d'utilisateur</label>
      <input id="username" name="username" autocapitalize="off" autocorrect="off" required autofocus>
      <button type="submit" class="btn btn-primary">Continuer</button>
    </form>`,
  );
}

export function vueReinitialiserMotDePasse(username: string, question: string, erreur?: string): string {
  return page(
    "Réinitialiser le mot de passe",
    `${topbarRetour("/mot-de-passe-oublie")}
    <h1>Réponds à ta question</h1>
    ${erreur ? `<p class="badge badge-dispute">${escapeHtml(erreur)}</p>` : ""}
    <form method="post" action="/mot-de-passe-oublie/reinitialiser" class="card">
      <input type="hidden" name="username" value="${escapeHtml(username)}">
      <label>${escapeHtml(question)}</label>
      <input name="reponse" required autofocus>
      <label for="motDePasse">Nouveau mot de passe &middot; 8 caractères minimum</label>
      <input id="motDePasse" name="motDePasse" type="password" minlength="8" required>
      <label for="motDePasseConfirmation">Confirme le nouveau mot de passe</label>
      <input id="motDePasseConfirmation" name="motDePasseConfirmation" type="password" minlength="8" required>
      <button type="submit" class="btn btn-primary">Changer mon mot de passe</button>
    </form>`,
  );
}

interface AccordLigne {
  id: string;
  autreNom: string;
  description: string;
  soldeAffiche: number;
}

interface ItemAConfirmer {
  detteId: string;
  autreNom: string;
  montant: number;
  description: string;
  sousTitre: string;
}

export function vueDashboard(args: {
  nomPersonne: string;
  totalOnMeDoit: number;
  totalJeDois: number;
  accordsConfirmes: number;
  aConfirmer: ItemAConfirmer[];
  accords: AccordLigne[];
  estAdmin?: boolean;
}): string {
  return page(
    "Accueil",
    `${topbarAccueil()}
    ${args.estAdmin ? `<a href="/admin" class="pill-ghost" style="margin-bottom:.6rem; display:inline-block;">Admin</a>` : ""}
    <h1>Bonjour, ${escapeHtml(args.nomPersonne)}</h1>
    <div class="summary-card">
      <div class="eyebrow">Le point entre amis</div>
      <div class="summary-row"><span>On me doit</span><span class="summary-amount">${fmt(args.totalOnMeDoit)} FCFA</span></div>
      <div class="summary-row"><span>Je dois</span><span class="summary-amount">${fmt(args.totalJeDois)} FCFA</span></div>
      <div class="summary-foot">${args.accordsConfirmes} accord${args.accordsConfirmes === 1 ? "" : "s"} confirmé${args.accordsConfirmes === 1 ? "" : "s"}</div>
    </div>
    <button type="button" id="bouton-notifications" class="btn btn-secondary btn-sm">Activer les notifications</button>
    ${args.aConfirmer
      .map(
        (p) => `<a href="/dettes/${p.detteId}" class="pending-card">
      <div class="eyebrow">À confirmer par toi</div>
      <div class="who">${escapeHtml(p.autreNom)} &middot; ${fmt(p.montant)} FCFA</div>
      <div class="sub">${escapeHtml(p.sousTitre)}</div>
    </a>`,
      )
      .join("")}
    <h2><span>Tes accords</span><span class="muted">${args.accords.length} confirmé${args.accords.length === 1 ? "" : "s"}</span></h2>
    ${
      args.accords.length === 0
        ? `<p class="muted">Pas encore d'accord confirmé.</p>`
        : `<div class="card">${args.accords
            .map(
              (l) => `<a href="/dettes/${l.id}" class="accord-card">
          <div><div class="nom">${escapeHtml(l.autreNom)}</div><div class="sub">${escapeHtml(l.description)}</div></div>
          <div class="amount ${l.soldeAffiche >= 0 ? "owed-to-me" : "i-owe"}">${
                l.soldeAffiche >= 0 ? `${fmt(l.soldeAffiche)} FCFA<br><span class="sub">te doit</span>` : `${fmt(-l.soldeAffiche)} FCFA<br><span class="sub">tu lui dois</span>`
              }</div>
        </a>`,
            )
            .join("")}</div>`
    }
    <a href="/dettes/nouvelle" class="btn btn-primary">+ Noter une dette</a>
    <p class="footnote">Juste une mémoire entre amis.<br>Aucun argent ne passe par MaDette.</p>`,
    SCRIPT_NOTIFICATIONS,
  );
}

export function vueNouvelleDette(amis: { nom: string }[]): string {
  const datalist = amis
    .map((a) => `<option value="${escapeHtml(a.nom)}">`)
    .join("");
  const nomsConnusJson = JSON.stringify(amis.map((a) => a.nom));
  return page(
    "Noter une dette",
    `${topbarRetour("/tableau-de-bord")}
    <h1>Noter une dette</h1>
    <p class="lede">Un montant clair, confirmé à deux.</p>
    <form method="post" action="/dettes" class="card">
      <label for="qui">Avec qui ?</label>
      <input id="qui" name="qui" list="amis-datalist" placeholder="Nom de la personne" required autocomplete="off">
      <datalist id="amis-datalist">${datalist}</datalist>
      ${
        amis.length > 0
          ? `<p class="muted" style="margin:.5rem 0 0;">Déjà noté avec :</p>
             <div class="chip-row" id="chips-amis">${amis
               .map((a) => `<button type="button" class="chip" data-nom="${escapeHtml(a.nom)}">${escapeHtml(a.nom)}</button>`)
               .join("")}</div>`
          : ""
      }

      <div id="bloc-telephone">
        <label for="telephoneAutre">Son numéro de téléphone (nouveau contact)</label>
        <input id="telephoneAutre" name="telephoneAutre" type="tel" placeholder="07 00 00 00 00">
      </div>

      <label>Qui doit à qui ?</label>
      <div class="toggle-group">
        <input class="toggle-input" type="radio" id="role-preteur" name="role" value="preteur" checked>
        <label class="toggle-label" for="role-preteur">Il me doit</label>
        <input class="toggle-input" type="radio" id="role-emprunteur" name="role" value="emprunteur">
        <label class="toggle-label" for="role-emprunteur">Je lui dois</label>
      </div>

      <label for="montant">Combien ?</label>
      <input id="montant" name="montant" type="number" step="1" min="1" inputmode="numeric" required>

      <label for="description">Pour quoi ? &middot; facultatif</label>
      <input id="description" name="description" placeholder="ex: trajet en taxi">

      <label for="dateRetourPrevu">Pour quand ? &middot; facultatif</label>
      <input id="dateRetourPrevu" name="dateRetourPrevu" type="date">

      <div id="apercu"></div>

      <button type="submit" class="btn btn-primary" id="bouton-envoyer">Envoyer</button>
    </form>`,
    `
    var amisConnus = ${nomsConnusJson};
    var qui = document.getElementById('qui');
    var bloc = document.getElementById('bloc-telephone');
    var montant = document.getElementById('montant');
    var apercu = document.getElementById('apercu');
    var bouton = document.getElementById('bouton-envoyer');

    function nomOuDefaut(){ return qui.value.trim() || 'cette personne'; }
    function roleActuel(){
      var r = document.querySelector('input[name="role"]:checked');
      return r ? r.value : 'preteur';
    }
    function maj(){
      var connu = amisConnus.indexOf(qui.value.trim()) !== -1;
      bloc.style.display = connu ? 'none' : 'block';
      var nom = nomOuDefaut();
      bouton.textContent = qui.value.trim() ? ('Envoyer à ' + nom) : 'Envoyer';
      if(montant.value){
        var m = madetteFormat(montant.value);
        var phrase = roleActuel() === 'preteur'
          ? (nom + ' te doit ' + m + ' FCFA.')
          : ('Tu dois ' + m + ' FCFA à ' + nom + '.');
        apercu.innerHTML = '<div class="confirm-box"><strong>' + phrase + '</strong>L\\'accord comptera dans vos totaux seulement après sa confirmation.</div>';
      } else {
        apercu.innerHTML = '';
      }
    }
    function majChips(){
      var chips = document.querySelectorAll('#chips-amis .chip');
      var valeur = qui.value.trim();
      chips.forEach(function(c){ c.setAttribute('aria-pressed', c.getAttribute('data-nom') === valeur ? 'true' : 'false'); });
    }
    document.querySelectorAll('#chips-amis .chip').forEach(function(chip){
      chip.addEventListener('click', function(){
        qui.value = chip.getAttribute('data-nom');
        maj();
        majChips();
        montant.focus();
      });
    });
    qui.addEventListener('input', function(){ maj(); majChips(); });
    montant.addEventListener('input', maj);
    document.querySelectorAll('input[name="role"]').forEach(function(r){ r.addEventListener('change', maj); });
    maj();
    majChips();
    `,
  );
}

export interface MessageSupport {
  titre: string;
  texte: string;
}

// Les vues admin ne réutilisent pas page()/.page (plafonné à 480px, pensé mobile) :
// c'est un outil interne, utilisé sur PC, qui mérite une mise en page large avec
// barre latérale plutôt que la colonne étroite de l'appli pour les amis.
const CSS_ADMIN = `
.admin-shell{display:flex; min-height:100vh; align-items:stretch;}
.admin-sidebar{width:230px; flex-shrink:0; background:var(--card); border-right:1px solid var(--border); padding:1.5rem 1.2rem; display:flex; flex-direction:column;}
.admin-sidebar .wordmark{font-size:1.05rem; font-weight:800; margin-bottom:.1rem; display:block;}
.admin-sidebar .eyebrow{font-size:.68rem; font-weight:700; letter-spacing:.08em; text-transform:uppercase; color:var(--ink-soft); margin-bottom:1.8rem; display:block;}
.admin-nav{display:flex; flex-direction:column; gap:.2rem; flex:1;}
.admin-nav a{padding:.65rem .9rem; border-radius:10px; color:var(--ink); text-decoration:none; font-weight:600; font-size:.92rem;}
.admin-nav a:hover{background:var(--bg);}
.admin-nav a.active{background:var(--green); color:var(--on-green);}
.admin-main{flex:1; padding:2.2rem 2.8rem; max-width:1200px; min-width:0;}
.admin-main h1{font-size:1.6rem; margin:0 0 .3rem;}
.admin-main .btn{width:auto; display:inline-block; margin-top:0;}
.admin-main .card{max-width:520px;}
.admin-table-wrap{overflow-x:auto; border:1px solid var(--border); border-radius:14px;}
.admin-table{width:100%; border-collapse:collapse; font-size:.9rem; background:var(--card);}
.admin-table th{text-align:left; font-size:.72rem; text-transform:uppercase; letter-spacing:.05em; color:var(--ink-soft); padding:.7rem .9rem; border-bottom:1px solid var(--border); white-space:nowrap;}
.admin-table td{padding:.75rem .9rem; border-bottom:1px solid var(--border); vertical-align:middle;}
.admin-table tr:last-child td{border-bottom:none;}
.admin-table tbody tr:hover td{background:var(--bg);}
.admin-table a{color:var(--ink); font-weight:600; text-decoration:none;}
.admin-table a:hover{text-decoration:underline;}
.admin-form-row{display:flex; gap:1rem; flex-wrap:wrap;}
.admin-form-row > div{flex:1; min-width:180px;}
.admin-actions{display:flex; gap:.6rem; flex-wrap:wrap; margin-top:.8rem;}
.admin-actions form{margin:0;}
.admin-section{margin-top:2.2rem;}
.admin-section h2{font-size:1rem; margin:0 0 .8rem;}
.dette-bloc{background:var(--card); border:1px solid var(--border); border-radius:14px; padding:1.1rem 1.2rem; margin-bottom:.9rem;}
.timeline{list-style:none; margin:.7rem 0 0; padding:0;}
.timeline li{padding:.45rem 0; border-top:1px solid var(--border); font-size:.86rem; display:flex; justify-content:space-between; gap:1rem;}
.timeline li:first-child{border-top:none;}
.timeline .date{color:var(--ink-soft); font-size:.78rem; white-space:nowrap;}
@media (max-width: 760px){
  .admin-shell{flex-direction:column;}
  .admin-sidebar{width:100%; flex-direction:row; align-items:center; gap:1rem; padding:1rem;}
  .admin-sidebar .eyebrow{display:none;}
  .admin-nav{flex-direction:row;}
  .admin-main{padding:1.5rem 1.2rem;}
}
`;

function pageAdmin(titre: string, navActif: "comptes" | "dettes", corps: string): string {
  return `<!doctype html>
<html lang="fr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${titre} — Admin MaDette</title>
<link rel="icon" href="/icons/icon.svg" type="image/svg+xml">
<style>${CSS}${CSS_ADMIN}</style>
</head>
<body>
<div class="admin-shell">
  <aside class="admin-sidebar">
    <span class="wordmark">MaDette</span>
    <span class="eyebrow">Admin</span>
    <nav class="admin-nav">
      <a href="/admin/comptes" class="${navActif === "comptes" ? "active" : ""}">Comptes</a>
      <a href="/admin/dettes" class="${navActif === "dettes" ? "active" : ""}">Dettes</a>
    </nav>
    <a href="/tableau-de-bord" class="pill-ghost" style="text-align:center;">&lsaquo; Retour à l'appli</a>
  </aside>
  <main class="admin-main">${corps}</main>
</div>
</body>
</html>`;
}

function messageSupportHtml(m?: MessageSupport): string {
  if (!m) return "";
  return `<div class="confirm-box"><strong>${escapeHtml(m.titre)}</strong>${escapeHtml(m.texte)}</div>`;
}

function badgesCompte(p: { estAdmin: boolean; bloqueeJusqua: string | null; username: string | null }): string {
  return [
    p.estAdmin ? `<span class="badge badge-active">admin</span>` : "",
    p.bloqueeJusqua ? `<span class="badge badge-dispute">bloqué</span>` : "",
    !p.username ? `<span class="badge badge-pending">fantôme</span>` : "",
  ]
    .filter(Boolean)
    .join(" ");
}

function badgeEtatDette(etat: string): string {
  const classe = etat === "ACTIVE" || etat === "SOLDEE" ? "badge-active" : etat === "LITIGE" ? "badge-dispute" : "badge-pending";
  return `<span class="badge ${classe}">${escapeHtml(etat)}</span>`;
}

export function vueAdminComptes(a: {
  personnes: {
    id: string;
    nom: string;
    username: string | null;
    telephone: string;
    creeLe: string;
    estAdmin: boolean;
    bloqueeJusqua: string | null;
  }[];
  messageSupport?: MessageSupport;
}): string {
  const lignes = a.personnes
    .map(
      (p) => `<tr>
        <td><a href="/admin/comptes/${p.id}">${escapeHtml(p.nom)}</a></td>
        <td>${p.username ? "@" + escapeHtml(p.username) : "—"}</td>
        <td>${escapeHtml(p.telephone)}</td>
        <td>${fmtHistDate(p.creeLe)}</td>
        <td>${badgesCompte(p) || "—"}</td>
      </tr>`,
    )
    .join("");

  return pageAdmin(
    "Comptes",
    "comptes",
    `<h1>Comptes</h1>
    <p class="lede">${a.personnes.length} compte${a.personnes.length === 1 ? "" : "s"}.</p>
    ${messageSupportHtml(a.messageSupport)}
    <div class="admin-table-wrap">
      <table class="admin-table">
        <thead><tr><th>Nom</th><th>Identifiant</th><th>Téléphone</th><th>Créé le</th><th>Statut</th></tr></thead>
        <tbody>${lignes || `<tr><td colspan="5" class="muted">Aucun compte.</td></tr>`}</tbody>
      </table>
    </div>`,
  );
}

export function vueAdminCompteDetail(a: {
  personne: {
    id: string;
    nom: string;
    username: string | null;
    telephone: string;
    creeLe: string;
    estAdmin: boolean;
    bloqueeJusqua: string | null;
  };
  estMoi: boolean;
  dettes: {
    id: string;
    autreNom: string;
    role: "prêteur" | "emprunteur";
    montant: number;
    soldeRestant: number;
    etat: string;
    incoherenceCalcul: boolean;
    description: string;
    historique: { texte: string; date: string }[];
  }[];
  messageSupport?: MessageSupport;
}): string {
  const p = a.personne;
  const dettesHtml = a.dettes
    .map((d) => {
      const annulable = d.etat === "PROPOSEE" || d.etat === "CONTESTEE";
      const timeline = d.historique
        .map((h) => `<li><span>${escapeHtml(h.texte)}</span><span class="date">${escapeHtml(h.date)}</span></li>`)
        .join("");
      return `<div class="dette-bloc">
        <div style="display:flex; justify-content:space-between; align-items:baseline; flex-wrap:wrap; gap:.5rem;">
          <strong>${escapeHtml(p.nom)} (${d.role}) &harr; ${escapeHtml(d.autreNom)}</strong>
          ${badgeEtatDette(d.etat)}
        </div>
        <p class="muted" style="margin:.3rem 0;">${fmt(d.montant)} FCFA${d.description ? " · " + escapeHtml(d.description) : ""} · solde restant ${fmt(d.soldeRestant)} FCFA</p>
        ${
          d.incoherenceCalcul
            ? `<p class="muted" style="color:var(--danger);">Incohérence de calcul détectée automatiquement (pas un vrai désaccord entre les deux parties) — corrige le montant total ci-dessous.</p>`
            : ""
        }
        <ul class="timeline">${timeline}</ul>
        ${
          annulable
            ? `<form method="post" action="/admin/dettes/${d.id}/annuler" class="admin-actions" onsubmit="return confirm('Annuler cette requête ? Les deux parties seront notifiées.');">
                 <button type="submit" class="btn btn-danger btn-sm">Annuler cette requête (support)</button>
               </form>`
            : ""
        }
        ${
          d.etat === "LITIGE"
            ? `<form method="post" action="/admin/dettes/${d.id}/corriger-montant" class="admin-actions">
                 <input type="hidden" name="retour" value="${p.id}">
                 <input type="number" name="nouveauMontant" min="0" step="1" placeholder="Montant total correct" required style="width:200px;">
                 <button type="submit" class="btn btn-secondary btn-sm">Corriger et résoudre le litige</button>
               </form>`
            : ""
        }
      </div>`;
    })
    .join("");

  return pageAdmin(
    p.nom,
    "comptes",
    `<p class="muted" style="margin-bottom:.3rem;"><a href="/admin/comptes">&lsaquo; Tous les comptes</a></p>
    <h1>${escapeHtml(p.nom)}</h1>
    <p class="lede">${badgesCompte(p) || "Compte standard"} · créé le ${fmtHistDate(p.creeLe)}</p>
    ${messageSupportHtml(a.messageSupport)}

    <div class="admin-section">
      <h2>Informations</h2>
      <form method="post" action="/admin/comptes/${p.id}/modifier" class="card">
        <div class="admin-form-row">
          <div><label for="nom">Nom</label><input id="nom" name="nom" value="${escapeHtml(p.nom)}" required></div>
          <div><label for="telephone">Téléphone</label><input id="telephone" name="telephone" value="${escapeHtml(p.telephone)}" required></div>
        </div>
        <label for="username">Nom d'utilisateur</label>
        <input id="username" name="username" value="${p.username ? escapeHtml(p.username) : ""}" placeholder="aucun (contact fantôme)">
        <button type="submit" class="btn btn-primary btn-sm">Enregistrer</button>
      </form>
    </div>

    <div class="admin-section">
      <h2>Support</h2>
      <div class="admin-actions">
        ${
          p.username
            ? `<form method="post" action="/admin/comptes/${p.id}/reinitialiser-mot-de-passe">
                 <button type="submit" class="btn btn-secondary btn-sm">Réinitialiser le mot de passe</button>
               </form>`
            : `<p class="muted">Pas encore de compte — rien à réinitialiser.</p>`
        }
        ${
          p.bloqueeJusqua
            ? `<form method="post" action="/admin/comptes/${p.id}/debloquer-recuperation">
                 <button type="submit" class="btn btn-secondary btn-sm">Débloquer la récupération</button>
               </form>`
            : ""
        }
      </div>
    </div>

    ${
      p.username && !a.estMoi
        ? `<div class="admin-section">
             <h2 style="color:var(--danger);">Zone dangereuse</h2>
             <form method="post" action="/admin/comptes/${p.id}/supprimer" onsubmit="return confirm('Supprimer ce compte ? Il ne pourra plus se connecter. Son historique de dettes reste visible par l\\'autre partie.');">
               <button type="submit" class="btn btn-danger btn-sm">Supprimer ce compte</button>
             </form>
           </div>`
        : ""
    }

    <div class="admin-section">
      <h2>Historique (${a.dettes.length} dette${a.dettes.length === 1 ? "" : "s"})</h2>
      ${dettesHtml || `<p class="muted">Aucune dette.</p>`}
    </div>`,
  );
}

export function vueAdminDettes(a: {
  dettes: {
    id: string;
    preteurNom: string;
    emprunteurNom: string;
    montant: number;
    soldeRestant: number;
    etat: string;
    incoherenceCalcul: boolean;
    description: string;
  }[];
  messageSupport?: MessageSupport;
}): string {
  const lignes = a.dettes
    .map((d) => {
      const annulable = d.etat === "PROPOSEE" || d.etat === "CONTESTEE";
      const action = annulable
        ? `<form method="post" action="/admin/dettes/${d.id}/annuler" onsubmit="return confirm('Annuler cette requête ? Les deux parties seront notifiées.');">
             <button type="submit" class="btn btn-danger btn-sm">Annuler</button>
           </form>`
        : d.etat === "LITIGE"
          ? `<form method="post" action="/admin/dettes/${d.id}/corriger-montant" style="display:flex; gap:.4rem;">
               <input type="number" name="nouveauMontant" min="0" step="1" placeholder="Montant correct" required style="width:140px;">
               <button type="submit" class="btn btn-secondary btn-sm">Corriger</button>
             </form>`
          : "—";
      return `<tr>
        <td>${escapeHtml(d.preteurNom)} &rarr; ${escapeHtml(d.emprunteurNom)}${d.incoherenceCalcul ? ` <span class="badge badge-dispute">incohérence</span>` : ""}</td>
        <td>${fmt(d.montant)} FCFA</td>
        <td>${fmt(d.soldeRestant)} FCFA</td>
        <td>${badgeEtatDette(d.etat)}</td>
        <td>${d.description ? escapeHtml(d.description) : "—"}</td>
        <td>${action}</td>
      </tr>`;
    })
    .join("");

  return pageAdmin(
    "Dettes",
    "dettes",
    `<h1>Dettes</h1>
    <p class="lede">${a.dettes.length} dette${a.dettes.length === 1 ? "" : "s"}.</p>
    ${messageSupportHtml(a.messageSupport)}
    <div class="admin-table-wrap">
      <table class="admin-table">
        <thead><tr><th>Dette</th><th>Montant</th><th>Solde restant</th><th>État</th><th>Description</th><th>Action</th></tr></thead>
        <tbody>${lignes || `<tr><td colspan="6" class="muted">Aucune dette.</td></tr>`}</tbody>
      </table>
    </div>`,
  );
}

export function vueVerifierAccord(a: {
  id: string;
  autreNom: string;
  montant: number;
  description: string;
  jeDoisALautre: boolean; // true = "Tu dois à {autre}", false = "{autre} te doit"
  proposePar: string;
  recuLe: string;
}): string {
  return page(
    "Vérifier un accord",
    `${topbarRetour("/tableau-de-bord")}
    <h1>Vérifier un accord</h1>
    <p class="lede">Prends un instant pour tout vérifier.</p>
    <div class="verify-card">
      <div class="eyebrow">À confirmer par toi</div>
      <div class="who">${a.jeDoisALautre ? `Tu dois à ${escapeHtml(a.autreNom)}` : `${escapeHtml(a.autreNom)} te doit`}</div>
      <div class="amount">${fmt(a.montant)} FCFA</div>
      <div class="sub">${escapeHtml(a.description || "Sans description")}</div>
    </div>
    <div class="meta-row"><span>Proposé par</span><span>${escapeHtml(a.proposePar)}</span></div>
    <div class="meta-row"><span>Reçu</span><span>${escapeHtml(a.recuLe)}</span></div>

    <h2>Vous êtes d'accord ?</h2>
    <p class="lede">Vérifie la personne, le montant et la raison. En confirmant, tu ajoutes cet accord à vos deux listes.</p>
    <p class="muted">Pour le moment, cette somme n'est pas comptée dans tes totaux.</p>

    <form method="post" action="/dettes/${a.id}/confirmer">
      <button type="submit" class="btn btn-primary">Oui, c'est correct</button>
    </form>

    <details class="reveal">
      <summary><span class="btn btn-secondary" style="margin-top:.6rem;">Ce n'est pas correct</span></summary>
      <form method="post" action="/dettes/${a.id}/contester" style="margin-top:.8rem;">
        <label for="motif">Qu'est-ce qui ne va pas ?</label>
        <input id="motif" name="motif" placeholder="ex: ce n'était pas ce montant">
        <label for="contre-montant">Tu proposes quel montant ? &middot; facultatif</label>
        <input id="contre-montant" name="montant" type="number" step="1" min="1" inputmode="numeric" placeholder="laisse vide si tu ne sais pas encore">
        <button type="submit" class="btn btn-danger" id="bouton-refus">Confirmer le refus</button>
      </form>
    </details>

    <p class="footnote">Confirmer ne déclenche aucun paiement.<br>Tu peux refuser si quelque chose ne va pas.</p>`,
    `
    var champMontant = document.getElementById('contre-montant');
    var boutonRefus = document.getElementById('bouton-refus');
    champMontant.addEventListener('input', function(){
      boutonRefus.textContent = champMontant.value
        ? 'Refuser et proposer ' + madetteFormat(champMontant.value) + ' FCFA'
        : 'Confirmer le refus';
    });
    `,
  );
}

export function vueNoterRemboursement(a: { id: string; autreNom: string; soldeRestant: number }): string {
  return page(
    "Noter un remboursement",
    `${topbarRetour(`/dettes/${a.id}`)}
    <h1>Noter un remboursement</h1>
    <p class="lede">Précise ce qui a déjà été rendu. Solde restant : ${fmt(a.soldeRestant)} FCFA.</p>
    <form method="post" action="/dettes/${a.id}/remboursements" class="card">
      <label for="montant">Combien ?</label>
      <input id="montant" name="montant" type="number" step="1" min="1" max="${a.soldeRestant}" inputmode="numeric" required autofocus>
      <label for="moyen">Moyen</label>
      <select id="moyen" name="moyen"><option>espèces</option><option>mobile money</option><option>autre</option></select>
      <label for="referenceMobileMoney">Référence Mobile Money &middot; facultatif, non vérifiée</label>
      <input id="referenceMobileMoney" name="referenceMobileMoney">
      <button type="submit" class="btn btn-primary">Envoyer à ${escapeHtml(a.autreNom)}</button>
    </form>
    <p class="footnote">${escapeHtml(a.autreNom)} devra confirmer avant que ça compte dans vos totaux.</p>`,
  );
}

interface VueDetteArgs {
  id: string;
  moi: string;
  autre: string;
  etat: string;
  description: string;
  dateRetourPrevu: string | null;
  soldeRestant: number;
  soldeAffiche: number;
  jeSuisPreteur: boolean;
  jeSuisProposeur: boolean;
  incoherenceCalcul: boolean;
  lienRappelWhatsapp?: string | undefined;
  lienInvitationWhatsapp?: string | undefined;
  propositionEnCours?: { montant: number; jEnSuisLAuteur: boolean } | undefined;
  remboursementsEnAttente: { id: string; montant: number; jEnSuisLAuteur: boolean }[];
  historique: { titre: string; date: string }[];
}

const LABEL_ETAT: Record<string, { texte: string; classe: string }> = {
  PROPOSEE: { texte: "en attente de confirmation", classe: "badge-pending" },
  ACTIVE: { texte: "actif", classe: "badge-active" },
  CONTESTEE: { texte: "contesté", classe: "badge-pending" },
  LITIGE: { texte: "désaccord", classe: "badge-dispute" },
  SOLDEE: { texte: "soldé", classe: "badge-active" },
  ANNULEE: { texte: "annulé", classe: "badge-pending" },
};

export function vueDette(a: VueDetteArgs): string {
  const etat = LABEL_ETAT[a.etat] ?? { texte: a.etat.toLowerCase(), classe: "badge-active" };

  const carteResume =
    a.etat === "ACTIVE"
      ? `<div class="summary-card">
      <div class="eyebrow">Confirmé ensemble</div>
      <div class="who">${a.soldeAffiche >= 0 ? `${escapeHtml(a.autre)} te doit` : `Tu dois à ${escapeHtml(a.autre)}`}</div>
      <div class="big-amount">${fmt(Math.abs(a.soldeAffiche))} FCFA</div>
      <div class="sub">${a.soldeAffiche >= 0 ? "Montant restant à te rendre" : "Montant restant à rendre"}</div>
    </div>
    <div class="meta-row"><span>Pour quoi ?</span><span>${escapeHtml(a.description || "Sans description")}</span></div>
    <div class="meta-row"><span>Retour prévu</span><span>${
      a.dateRetourPrevu
        ? escapeHtml(new Date(a.dateRetourPrevu).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" }))
        : "Aucune date fixée"
    }</span></div>`
      : `<div class="card">
      <p class="muted">${escapeHtml(a.description || "Sans description")}</p>
      <div class="big-amount">${a.soldeAffiche >= 0 ? "+" : ""}${fmt(a.soldeAffiche)} FCFA</div>
      <p><span class="badge ${etat.classe}">${etat.texte}</span></p>
    </div>`;

  let actions = "";

  if (a.propositionEnCours) {
    if (a.propositionEnCours.jEnSuisLAuteur) {
      actions += `<p class="muted">Ta contre-proposition (${fmt(a.propositionEnCours.montant)} FCFA) est en attente de réponse.</p>`;
    } else {
      actions += `<div class="card">
        <p>Nouvelle proposition reçue : <strong>${fmt(a.propositionEnCours.montant)} FCFA</strong></p>
        <form method="post" action="/dettes/${a.id}/contre-proposition/accepter"><button class="btn btn-primary btn-sm" type="submit">Accepter</button></form>
        <form method="post" action="/dettes/${a.id}/contre-proposition/refuser">
          <input name="motif" placeholder="pourquoi tu refuses">
          <button class="btn btn-danger btn-sm" type="submit">Refuser</button>
        </form>
      </div>`;
    }
  } else if (a.etat === "CONTESTEE" || a.etat === "LITIGE") {
    if (a.etat === "LITIGE" && a.incoherenceCalcul) {
      actions += `<p class="muted">Une incohérence de calcul a été détectée automatiquement sur cette dette (pas un désaccord entre vous deux) — proposez le bon montant total pour la corriger.</p>`;
    }
    actions += `<div class="card">
      <form method="post" action="/dettes/${a.id}/contre-proposition">
        <label>Proposer un autre montant (FCFA)</label>
        <input name="montant" type="number" step="1" min="1" inputmode="numeric" required>
        <button type="submit" class="btn btn-secondary btn-sm">Proposer</button>
      </form>
    </div>`;
    if (a.etat === "CONTESTEE") {
      actions += `<form method="post" action="/dettes/${a.id}/annuler"><button class="btn btn-secondary btn-sm" type="submit">Abandonner (les deux renoncent)</button></form>`;
    }
  }

  if (a.etat === "PROPOSEE" && a.jeSuisProposeur) {
    actions += `<p class="muted">En attente de confirmation par ${escapeHtml(a.autre)}.</p>`;
    if (a.lienInvitationWhatsapp) {
      actions += `<a href="${a.lienInvitationWhatsapp}" target="_blank" rel="noopener" class="btn btn-primary">Partager l'invitation</a>`;
    }
    actions += `<form method="post" action="/dettes/${a.id}/annuler"><button class="btn btn-secondary btn-sm" type="submit">Retirer ma proposition</button></form>`;
  }

  if (a.etat === "ACTIVE") {
    for (const r of a.remboursementsEnAttente) {
      if (!r.jEnSuisLAuteur) {
        actions += `<div class="card">
          <p>Remboursement déclaré : <strong>${fmt(r.montant)} FCFA</strong></p>
          <form method="post" action="/dettes/${a.id}/remboursements/${r.id}/confirmer"><button class="btn btn-primary btn-sm" type="submit">Confirmer réception</button></form>
          <form method="post" action="/dettes/${a.id}/remboursements/${r.id}/contester">
            <input name="motif" placeholder="pourquoi tu contestes">
            <button class="btn btn-danger btn-sm" type="submit">Je n'ai rien reçu</button>
          </form>
        </div>`;
      } else {
        actions += `<form method="post" action="/dettes/${a.id}/remboursements/${r.id}/annuler"><button class="btn btn-secondary btn-sm" type="submit">Retirer ma déclaration</button></form>`;
      }
    }

    actions += `<a href="/dettes/${a.id}/remboursements/nouveau" class="btn btn-primary">Noter un remboursement</a>`;
    if (a.lienRappelWhatsapp) {
      actions += `<a href="${a.lienRappelWhatsapp}" target="_blank" rel="noopener" class="btn btn-secondary">Partager un rappel</a>`;
    }

    actions += `<details class="reveal">
      <summary><span class="reveal-link">Proposer un autre montant</span></summary>
      <form method="post" action="/dettes/${a.id}/contre-proposition" style="margin-top:.6rem;">
        <label>Nouveau montant (FCFA)</label>
        <input name="montant" type="number" step="1" min="1" inputmode="numeric" required>
        <button type="submit" class="btn btn-secondary btn-sm">Proposer</button>
      </form>
    </details>`;
    if (a.jeSuisPreteur) {
      actions += `<details class="reveal">
        <summary><span class="reveal-link">Pardonner cette dette</span></summary>
        <form method="post" action="/dettes/${a.id}/pardonner" style="margin-top:.6rem;">
          <button type="submit" class="btn btn-danger btn-sm">Confirmer le pardon</button>
        </form>
      </details>`;
    }
  }
  if (a.etat === "LITIGE") {
    actions += `<p class="muted">Désaccord non résolu — à régler entre vous.</p>
    <form method="post" action="/dettes/${a.id}/litige/resoudre"><button class="btn btn-primary btn-sm" type="submit">On est d'accord maintenant</button></form>`;
  }
  if (a.etat === "SOLDEE") {
    actions += `<details class="reveal">
      <summary><span class="btn btn-secondary btn-sm">Contester cette dette soldée</span></summary>
      <form method="post" action="/dettes/${a.id}/contester-soldee" style="margin-top:.6rem;">
        <input name="motif" placeholder="pourquoi tu n'es pas d'accord">
        <button type="submit" class="btn btn-danger btn-sm">Confirmer la contestation</button>
      </form>
    </details>
    <a href="/dettes/${a.id}/export" class="btn btn-secondary btn-sm">Voir le récapitulatif</a>`;
  }

  const footnote =
    a.etat === "ACTIVE"
      ? a.soldeAffiche >= 0
        ? `Note seulement ce que ${escapeHtml(a.autre)} t'a déjà rendu.<br>Aucun argent ne passe par MaDette.`
        : `Note seulement ce que tu as déjà rendu à ${escapeHtml(a.autre)}.<br>Aucun argent ne passe par MaDette.`
      : "";

  return page(
    "Dette",
    `${topbarRetour("/tableau-de-bord")}
    <h1>${a.etat === "ACTIVE" ? "Détail de l'accord" : escapeHtml(a.autre)}</h1>
    ${a.etat === "ACTIVE" ? `<p class="lede">La même information pour vous deux.</p>` : ""}
    ${carteResume}
    ${actions}
    <h2>${a.etat === "ACTIVE" ? "L'histoire de cet accord" : "Historique"}</h2>
    <div class="hist-list">
      ${a.historique.map((h) => `<div class="hist-card"><div class="titre">${h.titre}</div><div class="date">${h.date}</div></div>`).join("")}
    </div>
    ${footnote ? `<p class="footnote">${footnote}</p>` : ""}
    <a href="/tableau-de-bord">&larr; Retour au tableau de bord</a>`,
  );
}

export function vueRecap(r: {
  parties: { preteur: string; emprunteur: string };
  capitalInitial: number;
  soldeRestant: number;
  etat: string;
  genereLe: string;
  evenements: { type: string; auteur: string; horodatage: string }[];
  hashExport: string;
  hashJournal: string;
  mentionDePortee: string;
}): string {
  return page(
    "Récapitulatif",
    `${topbarRetour("/tableau-de-bord")}
    <h1>Récapitulatif</h1>
    <div class="card">
      <p class="muted">Exporté le ${new Date(r.genereLe).toLocaleString("fr-FR")}</p>
      <div class="meta-row"><span>Prêteur</span><span>${escapeHtml(r.parties.preteur)}</span></div>
      <div class="meta-row"><span>Emprunteur</span><span>${escapeHtml(r.parties.emprunteur)}</span></div>
      <div class="meta-row"><span>Montant initial</span><span>${fmt(r.capitalInitial)} FCFA</span></div>
      <div class="meta-row"><strong>Solde restant</strong><strong>${fmt(r.soldeRestant)} FCFA</strong></div>
    </div>
    <h2>Historique</h2>
    <div class="card">
      ${r.evenements
        .map((e) => `<div class="hist">${new Date(e.horodatage).toLocaleString("fr-FR")} — ${escapeHtml(e.type)} (${escapeHtml(e.auteur)})</div>`)
        .join("")}
    </div>
    <div class="card muted" style="word-break:break-all; font-size:.72rem;">
      hash_export&nbsp;: ${r.hashExport}<br>
      hash_journal : ${r.hashJournal}
    </div>
    <p class="muted" style="font-style:italic;">${escapeHtml(r.mentionDePortee)}</p>
    <a href="/tableau-de-bord">&larr; Retour</a>`,
  );
}
