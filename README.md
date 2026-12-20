# Agentic Factory

Tableau de bord de consultation et de lancement des workflows GitHub Actions et Agentic Workflows et de leurs exécutions. GitHub est la source de vérité.

## Configuration GitHub App

1. Créez une [GitHub App](https://github.com/settings/apps/new). Indiquez comme **Callback URL** `http://localhost:3000/api/auth/callback` pour le développement local, ou l'URL HTTPS publique correspondante en production. Désactivez les webhooks si vous n'en avez pas besoin.
2. Dans **Repository permissions**, accordez **Actions: Read and write** pour le lancement et **Contents: Read-only** pour lire les branches et les définitions de workflows (Metadata est accordé automatiquement). La consultation des workflows et exécutions reste possible avec Actions en lecture ; branches et paramètres nécessitent Contents en lecture. Après modification des permissions, faites approuver les nouvelles permissions aux installations concernées.
3. Installez l'application sur les comptes et dépôts concernés, puis autorisez-la avec le compte utilisateur. Les dépôts visibles sont l'intersection des droits de l'utilisateur et des dépôts de l'installation. Une organisation peut nécessiter l'approbation de l'application ou une session SAML SSO active.
4. Copiez le **Client ID** et générez un **Client secret** depuis les paramètres de l'application. Ne les commitez pas. Une clé privée GitHub App n'est pas nécessaire pour cette authentification utilisateur.
5. Si vous n'avez pas déjà de fichier `.env`, copiez l'exemple :

```sh
cp .env.example .env
```

Renseignez `GITHUB_CLIENT_ID` et `GITHUB_CLIENT_SECRET` dans `.env`, puis adaptez `APP_URL` si nécessaire. Ne copiez pas l'exemple par-dessus une configuration existante. `.env` et ses variantes locales sont ignorés par Git ; seul `.env.example`, sans secrets, est destiné à être versionné.

Next.js charge `.env` automatiquement. En développement et en production, `.env.local` peut remplacer ses valeurs ; les variables déjà définies dans l'environnement du processus restent prioritaires. En mode test, Next.js ne charge pas `.env.local`.

`APP_URL` doit être l'origine exacte utilisée par le navigateur, sans chemin ni barre oblique finale. HTTP est accepté uniquement sur localhost en mode développement. En production, configurez une origine HTTPS et le callback correspondant ; placez l'application derrière un proxy HTTPS de confiance.

## Démarrage local

Prérequis : Node.js 20.9 ou supérieur, npm et les dépendances du projet.

```sh
npm ci
npm run dev
```

Ouvrir [http://localhost:3000](http://localhost:3000). La configuration manquante ou invalide est signalée dans l'interface. Pour vérifier le projet :

```sh
npm run typecheck
npm run lint
npm run build
node --test tests/*.test.mjs
```

Les tests Node utilisent le support natif de TypeScript de Node 22.18 ou supérieur ; le reste de l'application conserve les prérequis Next.js ci-dessus.

Le lint Biome vérifie `app`, `lib` et `tests` sans reformater les fichiers. Les avertissements échouent également la vérification, exécutée automatiquement à l'ouverture, à la mise à jour et à la réouverture d'une pull request. Une nouvelle exécution annule la précédente si elle est encore en cours pour la même pull request. La règle CSS `noDescendingSpecificity` est désactivée uniquement pour `app/globals.css` afin de préserver la cascade existante.

## Sécurité et limites

L'autorisation utilise OAuth avec état aléatoire et PKCE. La tentative est conservée dans un cookie HttpOnly signé et limité à dix minutes, supprimé au retour OAuth ; GitHub garantit que le code d'autorisation ne peut être échangé qu'une fois. Le secret client et les jetons ne sont utilisés que côté serveur ; le navigateur reçoit un identifiant de session aléatoire dans un cookie HttpOnly, SameSite=Lax et Secure sur HTTPS. Les jetons et sessions sont conservés uniquement en mémoire, au maximum une heure ou jusqu'à l'expiration du jeton si elle survient avant. La déconnexion supprime la session locale, sans révoquer l'autorisation côté GitHub ; sa révocation se fait dans les paramètres GitHub.

Ce stockage est volontairement limité à **un seul processus serveur** : un redémarrage déconnecte les utilisateurs et invalide les tentatives OAuth, et plusieurs processus ou instances ne partagent pas les sessions ni la clé de signature des tentatives. Il ne convient pas à un déploiement distribué ou sans état ; un stockage de sessions partagé et sécurisé est nécessaire avant un tel déploiement. Aucun renouvellement de jeton n'est implémenté. Le stockage des tentatives ne peut plus être saturé par les requêtes de connexion, mais l'application n'impose pas de limite de débit par client ; en production, configurez un proxy de confiance limitant les requêtes de connexion et de callback par client, sans faire confiance à des en-têtes IP fournis par les clients.

Avant chaque lecture, le service reconsulte les installations et dépôts accessibles avec le jeton utilisateur ; GitHub applique aussi les permissions effectives à chaque requête. Pour lancer un workflow, l'installation doit avoir Actions en écriture et l'utilisateur les droits d'écriture sur le dépôt. Le serveur vérifie de nouveau ces droits, la branche, le workflow et ses paramètres ; les mutations exigent une session et une origine autorisée. Les listes sont paginées jusqu'à 100 pages ; au-delà, une erreur explicite est affichée au lieu d'une liste partielle.

## Utilisation et limites

L'interface est organisée en trois espaces dédiés :

- **Vue d'ensemble (`/`)** : sélection du dépôt GitHub, aperçu des workflows et des dernières exécutions.
- **Workflows (`/workflows`)** : liste des workflows du dépôt, analyse des conditions d'activation (`on:` : issue ouverte, PR ouverte, push, cron, déclenchement manuel…), visualisation interactive en graphique Mermaid (vue Jobs ou vue Étapes, horizontal ou vertical), détails des jobs et formulaire de déclenchement manuel (`workflow_dispatch`).
- **Exécutions (`/executions`)** : historique des exécutions passées filtrable par workflow et par statut, détail des jobs et étapes, et téléchargement direct des artefacts au format `.zip` (le serveur revérifie les permissions d'accès au dépôt avant de récupérer l'archive sans transmettre le jeton GitHub à l'hôte de stockage).

Pour le déclenchement manuel, le workflow doit déclarer `workflow_dispatch` sur la branche sélectionnée et sur la branche par défaut, comme l'exige GitHub. Les types de paramètres `string`, `choice`, `boolean`, `number` et `environment` sont pris en charge. La définition est relue au lancement ; une définition non prise en charge doit être lancée sur GitHub. Ne saisissez jamais de secrets dans les paramètres : utilisez les secrets GitHub du dépôt ou de l'environnement.

Une réponse positive confirme seulement que GitHub a accepté la demande : l'API ne garantit pas ici l'identifiant de l'exécution correspondante. Aucun rapprochement approximatif n'est effectué. En cas de réponse perdue ou d'erreur serveur GitHub, le résultat est également non confirmé ; consultez l'historique avant de réessayer pour éviter un doublon. L'actualisation est manuelle. Les journaux complets s'ouvrent sur GitHub. Les artefacts expirés ne sont plus téléchargeables. Annulation et relance restent accessibles sur GitHub et ne sont pas proposées dans l'application.

La connexion et les opérations réelles nécessitent une GitHub App configurée et une installation autorisée ; les tests automatisés utilisent des réponses GitHub simulées.
