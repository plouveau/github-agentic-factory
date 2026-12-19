# Agentic Factory

Interface de supervision pour GitHub Actions et GitHub Agentic Workflows.
Cette première couche fournit le tableau de bord et ses états déconnectés :
elle ne se connecte pas encore à GitHub, ne lit aucune donnée et ne lance
aucun workflow. L'authentification GitHub App et les fonctionnalités de
lecture et de lancement sont prévues dans les couches suivantes.

## Démarrage local

Prérequis : Node.js 20.9 ou supérieur et npm.

```sh
npm ci
npm run dev
```

Ouvrir [http://localhost:3000](http://localhost:3000).
Pour vérifier les types et produire une version de production :

```sh
npm run typecheck
npm run build
npm start
```

L'interface est construite avec Next.js, React et TypeScript. Les pages et
styles se trouvent dans `app/`. Aucun secret ni paramètre GitHub n'est requis
pour ce socle.
