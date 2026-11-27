# MaDette — V1

Outil de mémoire partagée entre amis pour suivre qui doit combien, sans
signature électronique ni valeur légale (reporté en V2). Architecture conçue
pour qu'une V2 (signature électronique, plafond d'usure, document opposable)
puisse se greffer dessus sans réécrire le modèle de données.

## Démarrer

```bash
npm install
npm run dev        # serveur de dev avec rechargement, http://localhost:3000
npm test           # tests (propriétés, rejeu, hostiles)
npm run typecheck
```

La base SQLite (`madette.sqlite`) est créée automatiquement au premier
démarrage. Les SMS (OTP, invitations) sont simplement affichés dans la
console du serveur (`FournisseurSmsConsole`) — brancher un vrai fournisseur
(Orange CI, Africa's Talking, Twilio...) est une étape de configuration
ultérieure, pas une question d'architecture.

## Structure

```
src/domain/        logique métier pure (pas de HTTP, pas de SQL direct hors events.ts)
  types.ts          Montant entier FCFA, types du domaine
  events.ts         journal d'événements append-only, chaîné par hash
  stateMachine.ts    les 6 états de la dette + toutes les commandes
  moteurCalcul.ts    arithmétique entière, échéancier, solde net, double calcul
  recap.ts           document récapitulatif + hash de vérification
  personnes.ts       comptes et OTP (pas une signature légale)
src/db/             schéma SQLite + ouverture de connexion
src/sms/            abstraction d'envoi SMS (mock console en dev)
src/http/           serveur Express, vues HTML pures (sans JS client), routes
tests/              tests par propriétés (fast-check) + tests de la machine à états
```

## Règle d'or

Aucune table métier n'est jamais modifiée en place. La seule source de
vérité est le journal d'événements (`events`, append-only). Le solde, l'état
et l'historique affichés sont toujours recalculés en rejouant ce journal —
jamais stockés puis édités.

## Ce qui n'est pas encore là (V2)

Signature électronique (OTP a une valeur d'identification, pas de signature
légale), horodatage qualifié tiers, PDF/A, plafond d'usure bloquant, régime
commercial. Voir les 8 documents de spécification du projet.
