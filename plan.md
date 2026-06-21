## Objectif

Garder le site **exactement tel quel** (HTML/CSS/JS sous `public/client/` et `public/admin/`, mêmes polices, couleurs, structure) et remplacer **uniquement le backend** (PHP + Firebase Firestore + Firebase Auth) par **Lovable Cloud** (Postgres + Auth + Server Functions). CinetPay reste exclu.

## Backend Lovable Cloud

### 1. Activation
Activer Lovable Cloud (Postgres + Auth + Storage + Server Functions).

### 2. Schéma base de données (migration SQL)

**Table `tickets`** (200 billets pré-créés)
- `code` text PK (`PNACT2-0001` … `PNACT2-0200`)
- `status` text (`pending` | `issued` | `used`)
- `provider` text (`wave` | `orange` | `mtn` | `moov`), nullable
- `phone` text nullable
- `amount` int nullable
- `qr_secret` text nullable
- `qr_signature` text nullable
- `qr_code` text nullable
- `issued_at` timestamptz nullable
- `used_at` timestamptz nullable
- `created_at` / `updated_at` timestamptz
- RLS : `SELECT` anon (lecture publique du statut), `UPDATE`/`INSERT` **réservés au service_role** (jamais d'écriture côté client).
- Seed : insertion des 200 lignes `pending`.

**Table `audit_logs`** (traces admin)
- `id` uuid PK, `action` text, `target` text, `user_email` text, `meta` jsonb, `created_at`
- RLS : insert/select admin uniquement.

**Rôles admin** : pattern `user_roles` + `has_role()` (enum `app_role` = `admin`).

### 3. Server Functions (`createServerFn`)

Remplacent les endpoints PHP existants que le front appelle :

- `POST /tickets/create` → `createTicket.functions.ts`
  - Input : `{ provider, phone, amount }` (validé Zod)
  - Logique : `SELECT … FOR UPDATE SKIP LOCKED` du 1er ticket `pending`, génération `qr_secret` + `qr_signature` (HMAC-SHA256), passage en `issued`, retour DTO.
  - **Pas de vérification CinetPay** : le paiement est considéré confirmé côté client (mode "déclaration") — on pourra brancher un vrai provider plus tard. Cela respecte ta demande "pas de CinetPay".
- `GET /tickets/validate?code=…` → `validateTicket.functions.ts` (utilisé par le scanner admin) : vérifie signature, marque `used`.
- `GET /tickets/list` (admin) : liste paginée des billets pour dashboard.
- `GET /tickets/stats` (admin) : totaux `pending` / `issued` / `used`.

Toutes les fonctions admin passent par `requireSupabaseAuth` + `has_role(admin)`.

### 4. Auth admin
Remplacer Firebase Auth par Lovable Cloud Auth (email + password). Le formulaire admin existant (`#admin-login-input` / `#admin-password-input`) appellera `supabase.auth.signInWithPassword` via un petit shim JS — aucun changement visuel.

## Adaptations front (minimales, zéro changement visuel)

1. **`public/assets/js/config.js`** : remplace `API_BASE`/Firebase config par les vars Lovable Cloud injectées (`VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`). Expose `window.CONFIG.supabase` (client `@supabase/supabase-js` chargé en CDN).
2. **`public/assets/js/firebase-db.js`** : réécrit pour utiliser `supabase` (même API publique : `createTicket`, `getTickets`, `subscribeTickets` via Realtime). Le reste du code admin n'a rien à changer.
3. **`public/assets/js/client.js`** : `fetch('/api/tickets/create')` remplacé par `fetch('/_serverFn/createTicket', …)` — ou plus simple, appel direct via le SDK Supabase à une RPC Postgres `issue_ticket(provider, phone, amount)` (atomique). Choix : **RPC Postgres** = 1 seul aller-retour, plus simple, pas besoin de bearer.
4. **`public/assets/js/admin-auth.js`** : remplace `firebase.auth().signInWithEmailAndPassword` par `supabase.auth.signInWithPassword`.
5. **`public/assets/js/qr-gen.js`** : inchangé.

Les CSS, HTML, polices, layouts : **0 modification**.

## Structure technique

```text
supabase/migrations/
  20260616000000_init_tickets.sql      (tables + RLS + seed 200 tickets + RPC issue_ticket)
  20260616000001_user_roles.sql        (enum + table + has_role)

src/lib/
  tickets.functions.ts                 (createTicket, listTickets, validateTicket, stats)
  admin.functions.ts                   (promote, audit)

public/                                  (inchangé sauf 3 fichiers JS ci-dessus)
  client/index.html
  admin/index.html
  assets/css/*                         (intact)
  assets/js/config.js                  (réécrit)
  assets/js/firebase-db.js → supabase-db.js
  assets/js/client.js                  (1 fetch remplacé)
  assets/js/admin-auth.js              (1 appel auth remplacé)
```

## Périmètre exclu (à confirmer)

- CinetPay et tout provider de paiement réel → **non**, comme demandé. Le bouton de paiement déclenche `issue_ticket` directement (mode démo/déclaration).
- Migration des données existantes de Firestore → **non** par défaut (re-seed propre de 200 billets). Dis-le si tu veux importer l'historique.
- Email automatique du billet au client → **non** par défaut. À ajouter via Resend si tu veux.

## Étapes d'exécution

1. Activer Lovable Cloud.
2. Créer les migrations SQL (tables + RLS + seed + RPC + roles).
3. Créer un compte admin initial via migration (email à me donner).
4. Écrire les server functions et la RPC `issue_ticket`.
5. Réécrire les 4 fichiers JS du front (config, db, client, admin-auth).
6. Tester : achat d'un billet, scan QR admin, dashboard temps réel.

## Questions avant exécution

1. **Email admin initial** (pour créer le compte) ? Ex. `admin@polenord.ci`.
2. **Paiement** : on confirme bien le mode "déclaration" (pas de vérif provider) ? Sinon on garde la place d'un provider futur sans le brancher.
3. **Realtime admin** : tu veux que le dashboard se mette à jour en direct (Supabase Realtime) ou un simple refresh manuel suffit ?
