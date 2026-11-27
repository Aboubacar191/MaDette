# MaDette — V1

Outil de mémoire partagée entre amis pour suivre qui doit combien, sans
signature électronique ni valeur légale (reporté en V2). Architecture conçue
pour qu'une V2 (signature électronique, plafond d'usure, document opposable)
puisse se greffer dessus sans réécrire le modèle de données.

PWA installable : manifeste + service worker (qui ne met en cache que les
fichiers statiques — jamais une page de dette ou un solde, voir `public/sw.js`).

## Démarrer

```bash
npm install
npm run dev        # serveur de dev avec rechargement, http://localhost:3000
npm test           # tests (propriétés, rejeu, hostiles)
npm run typecheck
npm run icons      # régénère les PNG d'icône depuis public/icons/icon.svg (sharp, dev only)
```

La base SQLite (`madette.sqlite`) est créée automatiquement au premier
démarrage. Comptes par identifiant + mot de passe (pas de SMS — ça a un coût,
un mot de passe non) avec récupération par question personnelle. Invitations
et rappels envoyés via un lien WhatsApp que l'utilisateur partage lui-même
(`wa.me/...`), pas via un fournisseur SMS payant.

## Déploiement (Docker)

```bash
docker compose up -d --build
```

Le `Dockerfile` installe `python3 make g++` avant `npm ci` : `better-sqlite3`
n'a pas de binaire précompilé pour cette image et compile depuis les sources.
La base SQLite vit sur un volume Docker nommé (`madette_data`), donc elle
survit à une reconstruction du conteneur. Penser à mettre à jour
`MADETTE_BASE_URL` dans `docker-compose.yml` si l'adresse du serveur change —
c'est ce qui rend les liens WhatsApp cliquables.

## Structure

```
src/domain/        logique métier pure (pas de HTTP, pas de SQL direct hors events.ts)
  types.ts          Montant entier FCFA, types du domaine
  events.ts         journal d'événements append-only, chaîné par hash
  stateMachine.ts    les 6 états de la dette + toutes les commandes
  moteurCalcul.ts    arithmétique entière, échéancier, solde net, double calcul
  recap.ts           document récapitulatif + hash de vérification
  personnes.ts       comptes (identifiant/mot de passe) + récupération par question
src/db/             schéma SQLite + ouverture de connexion
src/http/           serveur Express, vues HTML pures (sans JS client), routes
public/             manifeste PWA, icônes, service worker, page hors-ligne
scripts/            génération des icônes (ponctuel, pas au runtime)
tests/              tests par propriétés (fast-check) + tests de la machine à états
```

## Règle d'or

Aucune table métier n'est jamais modifiée en place. La seule source de
vérité est le journal d'événements (`events`, append-only). Le solde, l'état
et l'historique affichés sont toujours recalculés en rejouant ce journal —
jamais stockés puis édités.

## Ce qui n'est pas encore là (V2)

Signature électronique, horodatage qualifié tiers, PDF/A, plafond d'usure
bloquant, régime commercial. Voir les 8 documents de spécification du projet.
