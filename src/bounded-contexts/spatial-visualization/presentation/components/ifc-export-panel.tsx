"use client";

import { useState } from "react";
import type { CanonicalFloorPlanGraph } from "@/bounded-contexts/plan-digitization/domain/canonical/types";
import type { IfcExport } from "@/bounded-contexts/plan-digitization/infrastructure/export-ifc";

export function IfcExportPanel({
  graph,
  project,
}: {
  graph: CanonicalFloorPlanGraph;
  project: { id: string; name: string };
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<(Omit<IfcExport, "content"> & { graph: CanonicalFloorPlanGraph }) | null>(null);
  const current = result?.graph === graph ? result : null;
  const issues = graph.issues.filter((issue) => issue.severity === "warning");

  async function download() {
    setBusy(true);
    setError("");
    setResult(null);
    try {
      const { exportIfc } = await import("@/bounded-contexts/plan-digitization/infrastructure/export-ifc");
      const { content, ...summary } = await exportIfc(graph, project);
      const url = URL.createObjectURL(new Blob([content], { type: "application/x-step" }));
      const link = document.createElement("a");
      link.href = url;
      link.download = `ark-modelo-${project.id}.ifc`;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      setResult({ ...summary, graph });
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "No se pudo generar el archivo IFC.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <button type="button" className="pm-button pm-primary" disabled={busy} onClick={() => void download()}>
        {busy ? "Preparando IFC…" : "Descargar IFC4"}
      </button>
      <small>Modelo para coordinación. Las medidas estimadas se identifican en las propiedades del archivo.</small>
      {!!issues.length && (
        <details className="ifc-export-details">
          <summary>Avisos del modelo ({issues.length})</summary>
          <ul>{issues.map((issue, index) => <li key={index}>{issue.message}</li>)}</ul>
        </details>
      )}
      {error && <p role="alert" className="pm-alert pm-danger">{error}</p>}
      {current && (
        <>
          <p role="status">
            {current.exportedCount} elementos exportados. {current.simplifiedCount} con representación simplificada.
          </p>
          {!!current.omissions.length && (
            <details className="ifc-export-details" open>
              <summary>Elementos sin exportar ({current.omissions.length})</summary>
              <ul>
                {current.omissions.map(({ id, reason }) => <li key={id}><strong>{id}</strong> · {reason}</li>)}
              </ul>
            </details>
          )}
        </>
      )}
    </>
  );
}
