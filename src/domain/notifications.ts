// Notifications push Web (VAPID) — gratuites, contrairement à un SMS. Pas d'email
// non plus : ça demanderait un fournisseur et une boîte à surveiller en plus.
// Si l'abonnement a expiré (410 Gone), on le retire silencieusement : il redeviendra
// actif de lui-même la prochaine fois que la personne réactive les notifications.

import { randomUUID } from "node:crypto";
import type Database from "better-sqlite3";
import { sendNotification, setVapidDetails } from "web-push";
import type { PersonneId } from "./types.js";

export interface AbonnementPush {
  endpoint: string;
  keys: { p256dh: string; auth: string };
}

let vapidConfigure = false;

/** À appeler une seule fois au démarrage du serveur. */
export function configurerWebPush(args: { publicKey: string; privateKey: string; subject: string }) {
  setVapidDetails(args.subject, args.publicKey, args.privateKey);
  vapidConfigure = true;
}

export function cleVapidConfiguree(): boolean {
  return vapidConfigure;
}

export function enregistrerAbonnement(
  db: Database.Database,
  personneId: PersonneId,
  abonnement: AbonnementPush,
): void {
  db.prepare(
    `INSERT INTO push_subscriptions (id, personne_id, endpoint, p256dh, auth, cree_le)
     VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT(endpoint) DO UPDATE SET personne_id = excluded.personne_id, p256dh = excluded.p256dh, auth = excluded.auth`,
  ).run(randomUUID(), personneId, abonnement.endpoint, abonnement.keys.p256dh, abonnement.keys.auth, new Date().toISOString());
}

export function supprimerAbonnement(db: Database.Database, endpoint: string): void {
  db.prepare("DELETE FROM push_subscriptions WHERE endpoint = ?").run(endpoint);
}

export function listerAbonnements(
  db: Database.Database,
  personneId: PersonneId,
): { endpoint: string; p256dh: string; auth: string }[] {
  return db
    .prepare("SELECT endpoint, p256dh, auth FROM push_subscriptions WHERE personne_id = ?")
    .all(personneId) as { endpoint: string; p256dh: string; auth: string }[];
}

export interface NotificationPayload {
  titre: string;
  corps: string;
  url: string;
}

/**
 * Envoie une notification à tous les appareils abonnés d'une personne.
 * N'échoue jamais bruyamment : un envoi raté ne doit pas casser l'action
 * (contester, confirmer...) qui vient de réussir côté journal d'événements.
 */
export async function notifierPersonne(
  db: Database.Database,
  personneId: PersonneId,
  payload: NotificationPayload,
): Promise<void> {
  if (!vapidConfigure) return;
  const abonnements = listerAbonnements(db, personneId);
  const corpsJson = JSON.stringify(payload);

  await Promise.all(
    abonnements.map(async (a) => {
      try {
        await sendNotification(
          { endpoint: a.endpoint, keys: { p256dh: a.p256dh, auth: a.auth } },
          corpsJson,
        );
      } catch (e) {
        const statusCode = (e as { statusCode?: number }).statusCode;
        if (statusCode === 404 || statusCode === 410) {
          supprimerAbonnement(db, a.endpoint);
        }
        // Les autres erreurs (réseau, etc.) sont volontairement avalées ici :
        // une notification manquée ne doit jamais faire échouer l'action déclenchante.
      }
    }),
  );
}
