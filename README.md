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
npm run build
npm run lint
node --test tests/*.test.mjs
```

Les tests Node utilisent le support natif de TypeScript de Node 22.18 ou supérieur ; le reste de l'application conserve les prérequis Next.js ci-dessus.

## Automatisation des issues avec GitHub Agentic Workflows

Les workflows `.github/workflows/issue-to-pr.md` et `ci-fixer.md` utilisent le format Markdown natif de GitHub Agentic Workflows. Ils doivent être compilés avec `gh aw compile` et leur fichier `.lock.yml` compilé doit être versionné avec chaque source. Le workflow d'issue ne traite qu'une issue ouverte portant le label `bug` et dont le statut natif GitHub est exactement `Todo`. Il vérifie de nouveau l'état courant avant de modifier le dépôt; la prise en charge de `status_changed` dépend de la disponibilité de l'aperçu des statuts d'issues GitHub.

Le lint repose sur Biome (`npm run lint`). Avant de publier, l'agent est invité à corriger lint, vérification TypeScript et tests avec au plus deux cycles de correction; des étapes post-exécution relancent ces trois contrôles de façon déterministe et empêchent la publication en cas d'échec. Les workflows installent les dépendances verrouillées sans exécuter leurs scripts de cycle de vie. Les commandes gh-aw utilisent le support expérimental AWF des étapes sandboxées : l'installation n'accède qu'au réseau Node et les contrôles n'ont aucun accès réseau. La sortie `create-pull-request` crée la branche et la PR brouillon ensemble; elle ne peut pas publier la branche séparément. La PR n'est jamais fusionnée automatiquement.

La CI native exécute lint, vérification TypeScript et tests sur les PR vers `main`. Elle exige un Node.js déjà présent sur le runner en version 22.18 ou supérieure et échoue explicitement si cette condition n'est pas remplie; elle n'installe pas Node.js.

GitHub ne déclenche pas les workflows CI à partir d'une PR créée ou mise à jour par le `GITHUB_TOKEN` par défaut. Pour activer les contrôles CI et les réparations ultérieures, configurez le secret Actions `GH_AW_CI_TRIGGER_TOKEN` avec un jeton finement limité ou un jeton d'application autorisé à écrire le contenu du dépôt concerné. gh-aw utilise ce jeton uniquement pour pousser un commit vide qui déclenche les événements habituels; il n'est pas transmis à l'agent. Sans ce secret, la branche et la PR peuvent être publiées, mais le CI et le workflow de correction ne seront pas déclenchés automatiquement.

Le correcteur n'agit que sur les échecs du workflow `CI` pour les branches `agentic/issue-*`, avec une PR ouverte non modifiée depuis l'exécution CI en échec. Le contrôle pré-agent compte les échecs depuis la dernière réussite et s'arrête à trois (au plus deux tentatives automatiques de correction). La révision de la PR est récupérée dans un checkout séparé déclaré `data-only`; cette déclaration ne force pas l'isolation. Aucun script, hook, configuration ou code de cette révision ne doit être exécuté par les étapes hôte. `gh aw compile` signale encore deux avertissements `privileged-checkout`, pour le checkout agent de cette révision et le checkout généré pour la sortie sécurisée; ils doivent être réévalués avant le déploiement, et ne sont pas supprimés par `data-only`. L'agent inspecte et corrige la révision dans son environnement, puis le CI suivant reste la vérification faisant autorité. La limite de boucles de correction à l'intérieur d'une exécution reste une consigne à l'agent. Le workflow `workflow_run` doit déjà être présent sur la branche par défaut pour recevoir les événements. L'exécution réelle dépend aussi de la disponibilité du moteur d'inférence configuré pour gh-aw, des permissions des sorties sécurisées et du secret CI ci-dessus; la compilation seule ne les valide pas.

## Sécurité et limites

L'autorisation utilise OAuth avec état aléatoire et PKCE. La tentative est conservée dans un cookie HttpOnly signé et limité à dix minutes, supprimé au retour OAuth ; GitHub garantit que le code d'autorisation ne peut être échangé qu'une fois. Le secret client et les jetons ne sont utilisés que côté serveur ; le navigateur reçoit un identifiant de session aléatoire dans un cookie HttpOnly, SameSite=Lax et Secure sur HTTPS. Les jetons et sessions sont conservés uniquement en mémoire, au maximum une heure ou jusqu'à l'expiration du jeton si elle survient avant. La déconnexion supprime la session locale, sans révoquer l'autorisation côté GitHub ; sa révocation se fait dans les paramètres GitHub.

Ce stockage est volontairement limité à **un seul processus serveur** : un redémarrage déconnecte les utilisateurs et invalide les tentatives OAuth, et plusieurs processus ou instances ne partagent pas les sessions ni la clé de signature des tentatives. Il ne convient pas à un déploiement distribué ou sans état ; un stockage de sessions partagé et sécurisé est nécessaire avant un tel déploiement. Aucun renouvellement de jeton n'est implémenté. Le stockage des tentatives ne peut plus être saturé par les requêtes de connexion, mais l'application n'impose pas de limite de débit par client ; en production, configurez un proxy de confiance limitant les requêtes de connexion et de callback par client, sans faire confiance à des en-têtes IP fournis par les clients.

Avant chaque lecture, le service reconsulte les installations et dépôts accessibles avec le jeton utilisateur ; GitHub applique aussi les permissions effectives à chaque requête. Pour lancer un workflow, l'installation doit avoir Actions en écriture et l'utilisateur les droits d'écriture sur le dépôt. Le serveur vérifie de nouveau ces droits, la branche, le workflow et ses paramètres ; les mutations exigent une session et une origine autorisée. Les listes sont paginées jusqu'à 100 pages ; au-delà, une erreur explicite est affichée au lieu d'une liste partielle.

## Utilisation et limites

Sélectionnez un dépôt, puis un workflow actif et une branche ; vérifiez les paramètres et lancez-le. Le workflow doit déclarer `workflow_dispatch` sur la branche sélectionnée et sur la branche par défaut, comme l'exige GitHub. Les types de paramètres `string`, `choice`, `boolean`, `number` et `environment` sont pris en charge. La définition est relue au lancement ; une définition non prise en charge doit être lancée sur GitHub. Ne saisissez jamais de secrets dans les paramètres : utilisez les secrets GitHub du dépôt ou de l'environnement.

Une réponse positive confirme seulement que GitHub a accepté la demande : l'API ne garantit pas ici l'identifiant de l'exécution correspondante. Aucun rapprochement approximatif n'est effectué. En cas de réponse perdue ou d'erreur serveur GitHub, le résultat est également non confirmé ; consultez l'historique avant de réessayer pour éviter un doublon. L'actualisation est manuelle. Sélectionnez une exécution pour voir son statut, les jobs, étapes et métadonnées des artefacts ; les journaux et téléchargements sont ouverts sur GitHub, qui vérifie leurs permissions. Les artefacts expirés ne sont plus téléchargeables. Annulation et relance restent accessibles sur GitHub et ne sont pas proposées dans l'application.

La connexion et les opérations réelles nécessitent une GitHub App configurée et une installation autorisée ; les tests automatisés utilisent des réponses GitHub simulées.
