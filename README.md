# Agentic Factory

Tableau de bord de consultation des workflows GitHub Actions et Agentic Workflows et de leurs exécutions. GitHub est la source de vérité. Le lancement, les artefacts et le suivi approfondi ne sont pas encore disponibles.

## Configuration GitHub App

1. Créez une [GitHub App](https://github.com/settings/apps/new). Indiquez comme **Callback URL** `http://localhost:3000/api/auth/callback` pour le développement local, ou l'URL HTTPS publique correspondante en production. Désactivez les webhooks si vous n'en avez pas besoin.
2. Dans **Repository permissions**, accordez **Actions: Read-only** (Metadata est accordé automatiquement). Aucune permission d'écriture n'est nécessaire pour cette couche.
3. Installez l'application sur les comptes et dépôts concernés, puis autorisez-la avec le compte utilisateur. Les dépôts visibles sont l'intersection des droits de l'utilisateur et des dépôts de l'installation. Une organisation peut nécessiter l'approbation de l'application ou une session SAML SSO active.
4. Copiez le **Client ID** et générez un **Client secret** depuis les paramètres de l'application. Ne les commitez pas. Une clé privée GitHub App n'est pas nécessaire pour cette authentification utilisateur.
5. Créez `.env.local` :

```dotenv
APP_URL=http://localhost:3000
GITHUB_CLIENT_ID=à-renseigner
GITHUB_CLIENT_SECRET=à-renseigner
```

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
npm run build
node --test tests/*.test.mjs
```

Les tests Node utilisent le support natif de TypeScript de Node 22.18 ou supérieur ; le reste de l'application conserve les prérequis Next.js ci-dessus.

## Sécurité et limites

L'autorisation utilise OAuth avec état aléatoire et PKCE. La tentative est conservée dans un cookie HttpOnly signé et limité à dix minutes, supprimé au retour OAuth ; GitHub garantit que le code d'autorisation ne peut être échangé qu'une fois. Le secret client et les jetons ne sont utilisés que côté serveur ; le navigateur reçoit un identifiant de session aléatoire dans un cookie HttpOnly, SameSite=Lax et Secure sur HTTPS. Les jetons et sessions sont conservés uniquement en mémoire, au maximum une heure ou jusqu'à l'expiration du jeton si elle survient avant. La déconnexion supprime la session locale, sans révoquer l'autorisation côté GitHub ; sa révocation se fait dans les paramètres GitHub.

Ce stockage est volontairement limité à **un seul processus serveur** : un redémarrage déconnecte les utilisateurs et invalide les tentatives OAuth, et plusieurs processus ou instances ne partagent pas les sessions ni la clé de signature des tentatives. Il ne convient pas à un déploiement distribué ou sans état ; un stockage de sessions partagé et sécurisé est nécessaire avant un tel déploiement. Aucun renouvellement de jeton n'est implémenté. Le stockage des tentatives ne peut plus être saturé par les requêtes de connexion, mais l'application n'impose pas de limite de débit par client ; en production, configurez un proxy de confiance limitant les requêtes de connexion et de callback par client, sans faire confiance à des en-têtes IP fournis par les clients.

Avant chaque lecture de workflows ou d'exécution, le service reconsulte les installations et dépôts accessibles avec le jeton utilisateur ; GitHub applique aussi les permissions effectives à chaque requête. Les listes sont paginées jusqu'à 100 pages ; au-delà, une erreur explicite est affichée au lieu d'une liste partielle. L'interface serveur `GitHubService` fournit les listes et `getRun` pour la couche suivante ; toute opération de lancement future devra vérifier séparément ses droits d'écriture et ne doit pas réutiliser les autorisations de lecture comme preuve de droit au lancement.
