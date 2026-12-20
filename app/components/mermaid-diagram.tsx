"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Icon } from "./icons";

type MermaidDiagramProps = {
  jobsChart: string;
  detailedChart: string;
  defaultDetailed: boolean;
  hasSteps: boolean;
  workflowName: string;
};

let mermaidInitialized = false;

function withDirection(chart: string, direction: "LR" | "TD"): string {
  return chart.replace(/^flowchart (?:LR|TD)/, `flowchart ${direction}`);
}

export function MermaidDiagram({
  jobsChart,
  detailedChart,
  defaultDetailed,
  hasSteps,
  workflowName,
}: MermaidDiagramProps) {
  const [detailed, setDetailed] = useState(defaultDetailed);
  const [direction, setDirection] = useState<"LR" | "TD">("LR");
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [errorText, setErrorText] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const rawId = useId();

  const activeChart = withDirection(detailed && hasSteps ? detailedChart : jobsChart, direction);

  useEffect(() => {
    let cancelled = false;
    setStatus("loading");
    setErrorText(null);

    async function renderChart() {
      try {
        const { default: mermaid } = await import("mermaid");
        if (!mermaidInitialized) {
          mermaid.initialize({
            startOnLoad: false,
            securityLevel: "strict",
            theme: "base",
            flowchart: {
              useMaxWidth: true,
              curve: "basis",
              nodeSpacing: 36,
              rankSpacing: 52,
            },
            themeVariables: {
              background: "#0c1523",
              primaryColor: "#111b2b",
              primaryTextColor: "#f3f7fa",
              primaryBorderColor: "#4a637d",
              lineColor: "#5b7991",
              secondaryColor: "#14333d",
              tertiaryColor: "#0d1624",
              clusterBkg: "#0d1828",
              clusterBorder: "#2b3e56",
              edgeLabelBackground: "#101927",
              fontFamily: "Arial, Helvetica, sans-serif",
              fontSize: "13px",
            },
          });
          mermaidInitialized = true;
        }

        const safeId = `wf_${rawId.replace(/[^a-zA-Z0-9]/g, "")}_${Date.now()}`;
        const { svg } = await mermaid.render(safeId, activeChart);
        if (cancelled || !containerRef.current) return;

        const doc = new DOMParser().parseFromString(svg, "image/svg+xml");
        const svgEl = doc.documentElement;
        if (svgEl?.tagName.toLowerCase() !== "svg") {
          throw new Error("Rendu SVG Mermaid invalide.");
        }
        svgEl.setAttribute("role", "img");
        svgEl.setAttribute("aria-label", `Diagramme Mermaid du workflow ${workflowName}`);
        svgEl.style.maxWidth = "100%";
        svgEl.style.height = "auto";
        const imported = document.importNode(svgEl, true);
        containerRef.current.replaceChildren(imported);
        setStatus("ready");
      } catch (error) {
        if (cancelled) return;
        setStatus("error");
        setErrorText(error instanceof Error ? error.message : "Impossible de générer le graphique Mermaid.");
      }
    }

    renderChart();
    return () => {
      cancelled = true;
    };
  }, [activeChart, rawId, workflowName]);

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(activeChart);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }

  return (
    <div className="mermaid-card">
      <div className="mermaid-toolbar">
        <div className="mermaid-controls">
          {hasSteps && (
            <div className="segmented">
              <button
                type="button"
                className={!detailed ? "segmented-active" : ""}
                onClick={() => setDetailed(false)}
              >
                Vue Jobs
              </button>
              <button
                type="button"
                className={detailed ? "segmented-active" : ""}
                onClick={() => setDetailed(true)}
              >
                Vue Étapes
              </button>
            </div>
          )}
          <div className="segmented">
            <button
              type="button"
              className={direction === "LR" ? "segmented-active" : ""}
              onClick={() => setDirection("LR")}
            >
              Horizontal
            </button>
            <button
              type="button"
              className={direction === "TD" ? "segmented-active" : ""}
              onClick={() => setDirection("TD")}
            >
              Vertical
            </button>
          </div>
        </div>
        <button type="button" className="availability" onClick={handleCopy}>
          <Icon name={copied ? "check" : "copy"} size={14} />
          {copied ? "Code copié" : "Copier Mermaid"}
        </button>
      </div>

      <div className="mermaid-stage">
        {status === "loading" && (
          <p className="mermaid-status" role="status">
            Génération du graphique Mermaid…
          </p>
        )}
        {status === "error" && (
          <p className="mermaid-status mermaid-error" role="alert">
            {errorText ?? "Impossible d’afficher le graphique Mermaid."}
          </p>
        )}
        <div
          ref={containerRef}
          className={`mermaid-canvas ${status === "ready" ? "mermaid-visible" : "mermaid-hidden"}`}
        />
      </div>

      <div className="mermaid-legend">
        <span><i className="legend-swatch swatch-trigger" /> Condition d’activation</span>
        <span><i className="legend-swatch swatch-job" /> Job</span>
        <span><i className="legend-swatch swatch-conditional" /> Job conditionnel (if)</span>
        {detailed && hasSteps && <span><i className="legend-swatch swatch-step" /> Étape</span>}
      </div>

      <details className="mermaid-source">
        <summary>Voir la source Mermaid</summary>
        <pre><code>{activeChart}</code></pre>
      </details>
    </div>
  );
}
