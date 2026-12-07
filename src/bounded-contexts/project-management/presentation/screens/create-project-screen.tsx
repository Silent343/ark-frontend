"use client";

import { useState, type FormEvent, type DragEvent } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  ArrowLeft,
  ArrowRight,
  FileText,
  LoaderCircle,
  UploadCloud,
  X,
} from "lucide-react";
import type { CreateProjectInput } from "../../domain/entities/project";
import { documents } from "@/bounded-contexts/document-management/public";
import { createProjectWorkspace } from "@/composition/application/create-project-workspace";
import { Field } from "@/composition/presentation/workspace-ui";
import { ProjectCoverField } from "../components/project-cover-field";
import { planDigitization } from "@/bounded-contexts/plan-digitization/public";
import { loadCadPlanSource } from "@/bounded-contexts/plan-digitization/infrastructure/browser-cad-source";
import { createCadPlan } from "@/bounded-contexts/plan-digitization/domain/cad-operations";
import { stageCadBlueprint } from "@/bounded-contexts/plan-digitization/domain/cad-reconstruction";

type IntakeFile = { file: File; discipline: string; view: string };
const fileKey = (file: File) =>
  `${file.name}:${file.size}:${file.lastModified}`;
const isCad = (file: File) => /\.(dwg|dxf)$/i.test(file.name);
const viewLabels: Record<string, string> = {
  plan: "Planta",
  section: "Corte",
  elevation: "Elevación",
  schedule: "Cuadro / detalle",
  other: "Referencia",
};
const initialForm: CreateProjectInput = {
  name: "",
  location: "",
  floors: 1,
  basements: 0,
  floorHeight: 2.8,
  structureType: "Por definir",
  soilType: "Por definir",
  coverImage: "",
};
function readSource(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error("No se pudo leer el archivo."));
    reader.readAsDataURL(file);
  });
}

/** Project details are progressive; dimensional evidence belongs to each imported view. */
export function CreateProjectScreen() {
  const router = useRouter();
  const [form, setForm] = useState(initialForm);
  const [files, setFiles] = useState<IntakeFile[]>([]);
  const [principalCad, setPrincipalCad] = useState("");
  const [uploadedKeys, setUploadedKeys] = useState<string[]>([]);
  const [uploadedDocuments, setUploadedDocuments] = useState<Record<string, string>>({});
  const [createdProjectId, setCreatedProjectId] = useState<string | null>(null);
  const [workspaceReady, setWorkspaceReady] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [nameTouched, setNameTouched] = useState(false);
  const missingName = !createdProjectId && !form.name.trim();
  const nameError = nameTouched && missingName;
  const update = (field: keyof CreateProjectInput, value: string) =>
    setForm((p) => ({ ...p, [field]: value }));
  const selectFiles = (selected: FileList | File[]) => {
    if (busy) return;
    const known = new Set(files.map((f) => fileKey(f.file)));
    const incoming = Array.from(selected).filter((f) => {
      const key = fileKey(f);
      if (known.has(key)) return false;
      known.add(key);
      return true;
    });
    if (
      files.length + incoming.length > 32 ||
      [...files.map((f) => f.file), ...incoming].reduce(
        (n, f) => n + f.size,
        0,
      ) >
        128 * 1024 * 1024
    ) {
      setError(
        "Puedes agregar hasta 32 archivos relacionados, con un total máximo de 128 MB.",
      );
      return;
    }
    const invalid = incoming.find(
      (f) =>
        !f.size ||
        (isCad(f)
          ? f.size > 32 * 1024 * 1024
          : ![
              "image/png",
              "image/jpeg",
              "image/webp",
              "application/pdf",
            ].includes(f.type) || f.size > 3 * 1024 * 1024),
    );
    if (invalid) {
      setError(
        `${invalid.name}: usa un DWG/DXF de hasta 32 MB o un PDF, PNG, JPG o WebP de hasta 3 MB.`,
      );
      return;
    }
    setError("");
    setFiles((p) => [
      ...p,
      ...incoming.map((file) => ({
        file,
        discipline: "architecture",
        view: "plan",
      })),
    ]);
  };
  const drop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDragging(false);
    selectFiles(event.dataTransfer.files);
  };
  const create = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    if (missingName) {
      setNameTouched(true);
      document.getElementById("project-intake-name")?.focus();
      return;
    }
    setBusy(true);
    setError("");
    let source: Awaited<ReturnType<typeof loadCadPlanSource>> | undefined;
    try {
      const principal =
        files.find((f) => isCad(f.file) && fileKey(f.file) === principalCad) ??
        files.find((f) => isCad(f.file));
      const cadFile =
        principal && !uploadedKeys.includes(fileKey(principal.file))
          ? principal
          : undefined;
      if (cadFile) {
        setStatus("Comprobando el archivo CAD…");
        source = await loadCadPlanSource(
          cadFile.file,
          undefined,
          files
            .filter((f) => isCad(f.file) && f !== cadFile)
            .map((f) => f.file),
        );
        if (!source.cad)
          throw new Error(
            "No se pudo interpretar el CAD. Revisa el formato del archivo.",
          );
      }
      setStatus("Creando el espacio de trabajo…");
      const project = createdProjectId
        ? { id: createdProjectId }
        : await createProjectWorkspace.execute(
            {
              ...form,
              name: form.name.trim(),
              location: form.location.trim() || "Por definir",
            },
            setCreatedProjectId,
          );
      setCreatedProjectId(project.id);
      if (createdProjectId && !workspaceReady) {
        await createProjectWorkspace.initialize(project.id, form);
      }
      setWorkspaceReady(true);
      const uploaded = new Set(uploadedKeys);
      const documentIds = { ...uploadedDocuments };
      for (const item of files) {
        const { file } = item,
          key = fileKey(file);
        if (uploaded.has(key)) continue;
        setStatus(`Preparando ${file.name}…`);
        if (isCad(file)) {
          if (item !== cadFile) continue;
          const base = await planDigitization.getBlueprint.execute(project.id);
          const cad = createCadPlan(
            file.name,
            source!.cad!.entities,
            source!.cad!.layers,
            source!.cad!.skipped,
          );
          cad.regions = cad.regions.map((r) => ({ ...r, enabled: false }));
          await planDigitization.saveBlueprint.execute(
            stageCadBlueprint(base, cad, 2.8),
          );
        } else {
          const document = await documents.create(project.id, {
            title: file.name,
            discipline: item.discipline,
            version: 1,
            status: "draft",
            file_name: file.name,
            file_data: await readSource(file),
            mime_type: file.type,
            notes: `Vista: ${viewLabels[item.view] ?? item.view}. Fuente del proyecto; pendiente de revisión.`,
            previous_version_id: "",
          });
          documentIds[key] = document.id;
          setUploadedDocuments({ ...documentIds });
        }
        uploaded.add(key);
        setUploadedKeys([...uploaded]);
      }
      const selected = files.find((item) => !isCad(item.file) && item.view === "plan")
        ?? files.find((item) => !isCad(item.file));
      const documentId = selected && documentIds[fileKey(selected.file)];
      const projectPath = `/projects/${project.id}`;
      if (principal) router.push(`${projectPath}/editor?mode=edit&panel=levels`);
      else if (documentId) router.push(`${projectPath}/editor?mode=edit&import=1&document=${encodeURIComponent(documentId)}`);
      else router.push(projectPath);
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "No se pudo crear el proyecto.",
      );
      setBusy(false);
      setStatus("");
    } finally {
      source?.cad?.dispose();
    }
  };
  return (
    <div className="pm-workspace project-intake">
      <Link className="pm-back-link" href="/projects">
        <ArrowLeft size={15} />
        Proyectos
      </Link>
      <header className="pm-page-heading">
        <div>
          <h1>Nuevo proyecto</h1>
          <p>
            Ponle un nombre a tu proyecto. Si ya tienes un plano, adjúntalo para abrirlo en el editor.
          </p>
        </div>
      </header>
      <form onSubmit={create} noValidate>
        {error && (
          <p className="pm-alert pm-danger" role="alert">
            {error}
            {createdProjectId &&
              " Tu espacio ya está creado; reintenta para continuar con los archivos pendientes."}
          </p>
        )}
        <fieldset disabled={busy} className="pm-create-layout">
          <section className="pm-card pm-create-card intake-project-card">
            <h2>Tu proyecto</h2>
            <div className="pm-form-grid">
              <Field label="Nombre del proyecto · obligatorio">
                <input
                  id="project-intake-name"
                  autoComplete="off"
                  required
                  aria-invalid={nameError || undefined}
                  aria-describedby={nameError ? "project-intake-name-error" : undefined}
                  onBlur={() => setNameTouched(true)}
                  maxLength={200}
                  disabled={!!createdProjectId}
                  value={form.name}
                  placeholder="Ej. Edificio Las Acacias"
                  onChange={(e) => update("name", e.target.value)}
                />
                {nameError && <small id="project-intake-name-error" className="intake-field-error">Escribe el nombre del proyecto.</small>}
              </Field>
              <Field label="Ubicación · opcional">
                <input
                  maxLength={200}
                  disabled={!!createdProjectId}
                  value={form.location}
                  placeholder="Ej. Miraflores, Lima"
                  onChange={(e) => update("location", e.target.value)}
                />
              </Field>
            </div>
            <details className="pm-intake-advanced">
              <summary>Personalizar la portada</summary>
              <ProjectCoverField
                value={form.coverImage ?? ""}
                disabled={busy || !!createdProjectId}
                onChange={(v) => update("coverImage", v)}
              />
            </details>
          </section>
          <section className="pm-card pm-create-card intake-documents-card">
            <div className="pm-row">
              <h2>Planos del proyecto</h2>
              <span className="intake-optional">Opcional</span>
            </div>
            <p className="pm-footnote">
              Adjunta una planta vista desde arriba. Puedes agregar cortes y fachadas como referencia.
            </p>
            <div
              className={
                "pm-upload-zone intake-upload" +
                (dragging ? " pm-upload-active" : "")
              }
              onDragOver={(e) => {
                e.preventDefault();
                if (!busy) setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={drop}
            >
              <UploadCloud size={30} />
              <strong>Arrastra tus planos aquí</strong>
              <small>DWG o DXF hasta 32 MB · PDF o imagen (PNG, JPG, WebP) hasta 3 MB</small>
              <label className="pm-button">
                <input
                  type="file"
                  className="sr-only"
                  multiple
                  accept=".dwg,.dxf,.pdf,.png,.jpg,.jpeg,.webp"
                  onChange={(e) => {
                    if (e.target.files) selectFiles(e.target.files);
                    e.target.value = "";
                  }}
                />
                Elegir archivos
              </label>
            </div>
            {files.filter((f) => isCad(f.file)).length > 1 && (
              <Field label="CAD principal del proyecto">
                <select
                  value={
                    files.some(
                      (f) => isCad(f.file) && fileKey(f.file) === principalCad,
                    )
                      ? principalCad
                      : fileKey(files.find((f) => isCad(f.file))!.file)
                  }
                  onChange={(e) => setPrincipalCad(e.target.value)}
                >
                  {files
                    .filter((f) => isCad(f.file))
                    .map((f) => (
                      <option key={fileKey(f.file)} value={fileKey(f.file)}>
                        {f.file.name}
                      </option>
                    ))}
                </select>
                <small>
                  Los otros CAD se usan para resolver referencias externas del
                  principal. Para añadir cortes independientes como documentos,
                  adjúntalos en PDF o imagen.
                </small>
              </Field>
            )}
            {!!files.length && (
              <div className="intake-files">
                {files.map((item, index) => (
                  <div className="intake-file" key={fileKey(item.file)}>
                    <div className="intake-file-title">
                      <FileText size={18} />
                      <span>
                        <strong>{item.file.name}</strong>
                        <small>
                          {(item.file.size / 1024 / 1024).toFixed(1)} MB ·{" "}
                          {isCad(item.file)
                            ? "CAD"
                            : viewLabels[item.view]}
                        </small>
                      </span>
                      <button
                        type="button"
                        aria-label={`Quitar ${item.file.name}`}
                        disabled={uploadedKeys.includes(fileKey(item.file))}
                        onClick={() =>
                          setFiles((p) => p.filter((_, i) => i !== index))
                        }
                      >
                        <X size={16} />
                      </button>
                    </div>
                    {!isCad(item.file) && (
                      <div className="intake-file-options">
                        <label>
                          Disciplina
                          <select
                            value={item.discipline}
                            disabled={uploadedKeys.includes(fileKey(item.file))}
                            onChange={(e) =>
                              setFiles((p) =>
                                p.map((f, i) =>
                                  i === index
                                    ? { ...f, discipline: e.target.value }
                                    : f,
                                ),
                              )
                            }
                          >
                            <option value="architecture">Arquitectura</option>
                            <option value="structure">Estructura</option>
                            <option value="electrical">Electricidad</option>
                            <option value="plumbing">Agua y desagüe</option>
                          </select>
                        </label>
                        <label>
                          Contenido
                          <select
                            value={item.view}
                            disabled={uploadedKeys.includes(fileKey(item.file))}
                            onChange={(e) =>
                              setFiles((p) =>
                                p.map((f, i) =>
                                  i === index
                                    ? { ...f, view: e.target.value }
                                    : f,
                                ),
                              )
                            }
                          >
                            <option value="plan">Planta</option>
                            <option value="section">Corte</option>
                            <option value="elevation">Elevación</option>
                            <option value="schedule">Cuadro / detalle</option>
                            <option value="other">Referencia</option>
                          </select>
                        </label>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
            <details className="intake-format-help">
              <summary>Cómo preparar los archivos</summary>
              <p>
                Un CAD principal de hasta 32 MB, con sus archivos base si usa
                referencias externas. Hasta 32 archivos en total; PDF e imágenes
                de hasta 3 MB cada uno.
              </p>
              <p>
                Para analizar una imagen, usa una planta legible vista desde
                arriba y una medida real conocida. Los cortes, elevaciones y
                cuadros se guardan como referencias; su contenido se revisa
                antes de incorporarlo al modelo.
              </p>
            </details>
            <button
              className="pm-button pm-primary pm-create-submit"
              type="submit"
              disabled={busy}
            >
              {busy ? (
                <LoaderCircle className="animate-spin" size={17} />
              ) : (
                <ArrowRight size={17} />
              )}{" "}
              {busy
                ? "Preparando proyecto…"
                : files.length
                  ? "Crear proyecto y abrir editor"
                  : "Crear proyecto"}
            </button>
            <p className="intake-submit-note" role="status" aria-live="polite">
              {busy
                ? status
                : missingName
                  ? "Falta el nombre del proyecto."
                  : files.length
                    ? "En el editor podrás abrir el plano y definir su escala."
                    : "Puedes añadir planos después."}
            </p>
          </section>
        </fieldset>
      </form>
    </div>
  );
}
