import type { ReactNode } from "react";

type IconName = "grid" | "workflow" | "activity" | "box" | "arrow" | "github" | "spark" | "lock" | "clock" | "external";

function Icon({ name, size = 20 }: { name: IconName; size?: number }) {
  const paths: Record<IconName, ReactNode> = {
    grid: <><rect x="3" y="3" width="7" height="7" rx="1" /><rect x="14" y="3" width="7" height="7" rx="1" /><rect x="3" y="14" width="7" height="7" rx="1" /><rect x="14" y="14" width="7" height="7" rx="1" /></>,
    workflow: <><rect x="3" y="3" width="6" height="6" rx="1" /><rect x="15" y="3" width="6" height="6" rx="1" /><rect x="9" y="15" width="6" height="6" rx="1" /><path d="M6 9v3h12V9M12 12v3" /></>,
    activity: <path d="M3 12h4l3-7 4 14 3-7h4" />,
    box: <><path d="m3 7 9-4 9 4v10l-9 4-9-4V7Z" /><path d="m3 7 9 4 9-4M12 11v10" /></>,
    arrow: <><path d="M4 12h15M14 7l5 5-5 5" /></>,
    github: <path d="M12 2a10 10 0 0 0-3.16 19.49c.5.09.68-.22.68-.48v-1.7c-2.78.6-3.37-1.18-3.37-1.18-.46-1.16-1.11-1.47-1.11-1.47-.91-.62.07-.61.07-.61 1 .07 1.53 1.03 1.53 1.03.89 1.52 2.34 1.08 2.91.82.09-.64.35-1.08.63-1.33-2.22-.25-4.56-1.11-4.56-4.95 0-1.09.39-1.99 1.03-2.69-.1-.25-.45-1.27.1-2.65 0 0 .84-.27 2.75 1.03A9.6 9.6 0 0 1 12 6.97a9.6 9.6 0 0 1 2.5.34c1.9-1.3 2.74-1.03 2.74-1.03.55 1.38.2 2.4.1 2.65.64.7 1.03 1.6 1.03 2.69 0 3.85-2.34 4.7-4.57 4.95.36.31.68.92.68 1.85v2.59c0 .27.18.58.69.48A10 10 0 0 0 12 2Z" />,
    spark: <><path d="m12 3 1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8L12 3ZM19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8L19 15Z" /></>,
    lock: <><rect x="5" y="10" width="14" height="11" rx="2" /><path d="M8 10V7a4 4 0 0 1 8 0v3M12 14v3" /></>,
    clock: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>,
    external: <><path d="M13 5h6v6M19 5l-8 8" /><path d="M19 14v5H5V5h5" /></>,
  };
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[name]}</svg>;
}

const navigation: { href: string; label: string; icon: IconName }[] = [
  { href: "#overview", label: "Vue d’ensemble", icon: "grid" },
  { href: "#workflows", label: "Workflows", icon: "workflow" },
  { href: "#activity", label: "Exécutions", icon: "activity" },
  { href: "#artifacts", label: "Artefacts", icon: "box" },
];

export default function Home() {
  return (
    <div className="app-shell">
      <a className="skip-link" href="#main">Aller au contenu</a>
      <aside className="sidebar" aria-label="Navigation principale">
        <a className="brand" href="#overview" aria-label="Agentic Factory, accueil">
          <span className="brand-mark"><Icon name="spark" size={23} /></span>
          <span>agentic<span className="brand-light">factory</span><small>WORKFLOW CONTROL</small></span>
        </a>
        <div className="sidebar-label">ESPACE DE TRAVAIL</div>
        <nav aria-label="Sections du tableau de bord">
          {navigation.map((item, index) => (
            <a key={item.href} className={`nav-link ${index === 0 ? "nav-link-current" : ""}`} href={item.href}>
              <Icon name={item.icon} size={19} /><span>{item.label}</span>
            </a>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <div className="connection-card">
            <span className="connection-icon"><Icon name="github" size={20} /></span>
            <div><strong>GitHub</strong><span>Non connecté</span></div>
            <span className="status-dot muted-dot" aria-hidden="true" />
          </div>
          <p>Un espace pour vos idées.<br />Un flux pour les concrétiser.</p>
        </div>
      </aside>

      <div className="main-shell">
        <header className="topbar">
          <div className="breadcrumbs"><span>Espace de travail</span><span className="slash">/</span><strong>Vue d’ensemble</strong></div>
          <div className="top-status"><span className="status-dot" /> En attente de connexion</div>
        </header>

        <main id="main">
          <section id="overview" className="hero">
            <div className="hero-copy">
              <div className="eyebrow"><span className="eyebrow-line" /> VOTRE CENTRE DE CONTRÔLE</div>
              <h1>De l’idée à l’action,<br /><span>en toute clarté.</span></h1>
              <p>Pilotez vos workflows GitHub et agentiques depuis un seul endroit. Gardez une longueur d’avance sur ce qui compte.</p>
              <div className="hero-actions">
                <a className="button button-primary" href="#workflows">Explorer les workflows <Icon name="arrow" size={18} /></a>
                <a className="text-link" href="#connection">Comment démarrer <Icon name="arrow" size={16} /></a>
              </div>
            </div>
            <div className="hero-graphic" aria-hidden="true">
              <div className="orbit orbit-one" /><div className="orbit orbit-two" /><div className="orbit orbit-three" />
              <div className="orbit-node node-one" /><div className="orbit-node node-two" /><div className="orbit-node node-three" />
              <div className="graphic-core"><Icon name="spark" size={39} /></div>
              <span className="graphic-label label-one">WORKFLOWS</span><span className="graphic-label label-two">AGENTS</span><span className="graphic-label label-three">GITHUB</span>
            </div>
            <span className="hero-index" aria-hidden="true">01 / CONTROL CENTER</span>
          </section>

          <div className="content">
            <section id="connection" className="connection-banner" aria-labelledby="connection-title">
              <div className="banner-icon"><Icon name="github" size={23} /></div>
              <div className="banner-copy"><span className="section-kicker">POUR COMMENCER</span><h2 id="connection-title">Connectez votre environnement GitHub</h2><p>La connexion GitHub sera disponible dans une prochaine étape. Vos workflows et leurs exécutions apparaîtront ici une fois connectés.</p></div>
              <span className="availability"><Icon name="lock" size={15} /> Bientôt disponible</span>
            </section>

            <div className="section-heading" id="workflows">
              <div><span className="section-kicker">VOTRE ESPACE DE TRAVAIL</span><h2>Tout commence ici<span className="accent">.</span></h2></div>
              <p>Une vue d’ensemble pour avancer sereinement.</p>
            </div>

            <div className="feature-grid">
              <article className="feature-card">
                <div className="card-top"><span className="feature-icon"><Icon name="workflow" /></span><span className="card-index">01</span></div>
                <h3>Workflows</h3><p>Retrouvez et lancez vos workflows GitHub Actions et agentiques depuis un catalogue unique.</p>
                <div className="card-footer"><span>Catalogue non disponible</span><Icon name="arrow" size={17} /></div>
              </article>
              <article className="feature-card" id="activity">
                <div className="card-top"><span className="feature-icon"><Icon name="activity" /></span><span className="card-index">02</span></div>
                <h3>Exécutions</h3><p>Suivez la progression de vos exécutions et identifiez rapidement les points d’attention.</p>
                <div className="card-footer"><span>Historique non disponible</span><Icon name="arrow" size={17} /></div>
              </article>
              <article className="feature-card" id="artifacts">
                <div className="card-top"><span className="feature-icon"><Icon name="box" /></span><span className="card-index">03</span></div>
                <h3>Artefacts</h3><p>Accédez aux résultats produits par vos workflows pour les retrouver en un clin d’œil.</p>
                <div className="card-footer"><span>Artefacts non disponibles</span><Icon name="arrow" size={17} /></div>
              </article>
            </div>

            <section className="activity-section" aria-labelledby="activity-title">
              <div className="activity-heading"><div><span className="section-kicker">EN UN COUP D’ŒIL</span><h2 id="activity-title">Activité récente<span className="accent">.</span></h2></div><span className="activity-subtitle"><Icon name="clock" size={16} /> Exécutions</span></div>
              <div className="empty-state"><span className="empty-icon"><Icon name="activity" size={24} /></span><div><h3>Votre activité apparaîtra ici</h3><p>Connectez GitHub lorsqu’il sera disponible pour suivre vos dernières exécutions.</p></div></div>
            </section>
          </div>
        </main>
        <footer><span>© Agentic Factory <span className="footer-divider">/</span> Un espace pour avancer.</span><a href="https://github.com/plouveau/github-agentic-factory" target="_blank" rel="noreferrer">Voir le projet sur GitHub <Icon name="external" size={14} /></a></footer>
      </div>
    </div>
  );
}
