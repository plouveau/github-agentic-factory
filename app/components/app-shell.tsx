import Link from "next/link";
import { Suspense, type ReactNode } from "react";
import { Icon } from "./icons";
import { SidebarNav, SidebarNavFallback } from "./sidebar-nav";

export function AppShell({
  pageTitle,
  connected,
  userLogin,
  children,
}: {
  pageTitle: string;
  connected: boolean;
  userLogin?: string;
  children: ReactNode;
}) {
  return (
    <div className="app-shell">
      <a className="skip-link" href="#main">Aller au contenu</a>
      <aside className="sidebar" aria-label="Navigation principale">
        <Link className="brand" href="/" aria-label="Agentic Factory, accueil">
          <span className="brand-mark"><Icon name="spark" size={23} /></span>
          <span>
            agentic<span className="brand-light">factory</span>
            <small>WORKFLOW CONTROL</small>
          </span>
        </Link>
        <div className="sidebar-label">ESPACE DE TRAVAIL</div>
        <Suspense fallback={<SidebarNavFallback />}>
          <SidebarNav />
        </Suspense>
        <div className="sidebar-bottom">
          <div className="connection-card">
            <span className="connection-icon"><Icon name="github" size={20} /></span>
            <div>
              <strong>GitHub</strong>
              <span>{userLogin ? `@${userLogin}` : connected ? "Session locale" : "Non connecté"}</span>
            </div>
            <span className={`status-dot ${connected ? "online-dot" : "muted-dot"}`} aria-hidden="true" />
          </div>
          <p>Un espace pour vos idées.<br />Un flux pour les concrétiser.</p>
        </div>
      </aside>

      <div className="main-shell">
        <header className="topbar">
          <div className="breadcrumbs">
            <span>Espace de travail</span>
            <span className="slash">/</span>
            <strong>{pageTitle}</strong>
          </div>
          <div className="top-status">
            <span className={`status-dot ${connected ? "online-dot" : ""}`} />
            {userLogin ? `Connecté : ${userLogin}` : connected ? "Session locale GitHub" : "En attente de connexion"}
          </div>
        </header>

        <main id="main">{children}</main>

        <footer>
          <span>© Agentic Factory <span className="footer-divider">/</span> Un espace pour avancer.</span>
          <a href="https://github.com/plouveau/github-agentic-factory" target="_blank" rel="noreferrer">
            Voir le projet sur GitHub <Icon name="external" size={14} />
          </a>
        </footer>
      </div>
    </div>
  );
}
