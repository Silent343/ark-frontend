"use client";
import Link from "next/link";
import Image from "next/image";
import { useState } from "react";
import {
  Plus,
  Search,
  Grid2X2,
  List,
  ArrowUpRight,
  MapPin,
  Star,
} from "lucide-react";
import { useProjects } from "../hooks/use-projects";
import type { ManagedProject } from "@/composition/presentation/workspace-context";
import {
  Status,
  Empty,
  WorkspaceSkeleton,
  money,
  dateLabel,
} from "@/composition/presentation/workspace-ui";
import { clearActiveProject, selectActiveProject } from "@/shared/presentation/hooks/use-active-project";
import { useI18n } from "@/shared/i18n/presentation/i18n-provider";
import { filterPortfolio, type PortfolioScope } from "../../domain/portfolio-filter";
import { PortfolioProjectActions } from "../components/portfolio-project-actions";
import { DeleteProjectDialog } from "../components/delete-project-dialog";
interface PortfolioProject extends ManagedProject {
  created_at: string;
  management: {
    progress: number;
    open_issues: number;
    pending_approvals: number;
    budget_actual: number;
    task_count: number;
    next_milestone: string;
  };
}
/** Portfolio shows management progress, independently from blueprint analysis progress. */
export function DashboardScreen() {
  const { data, loading, error, reload, setFavorite, deleteProject } = useProjects();
  const { t, locale } = useI18n();
  const [query, setQuery] = useState("");
  const [phase, setPhase] = useState("");
  const [scope, setScope] = useState<PortfolioScope>("all");
  const [from, setFrom] = useState("");
  const [through, setThrough] = useState("");
  const [view, setView] = useState("grid");
  const [deleteTarget, setDeleteTarget] = useState<PortfolioProject | null>(null);
  const [favoritesPending, setFavoritesPending] = useState<string[]>([]);
  const [actionError, setActionError] = useState("");
  const [notice, setNotice] = useState("");
  if (loading) return <WorkspaceSkeleton />;
  const projects = (data ?? []) as PortfolioProject[];
  const invalidRange = !!from && !!through && from > through;
  const filtered = filterPortfolio(projects, { query, phase, scope, from, through });
  const toggleFavorite = async (project: PortfolioProject) => {
    setFavoritesPending((ids) => [...ids, project.id]);
    setActionError("");
    setNotice("");
    try {
      await setFavorite(project.id, !project.favorite);
      setNotice(t(project.favorite ? "pm.favoriteRemoved" : "pm.favoriteAdded"));
    } catch {
      setActionError(t("pm.favoriteFailed"));
    } finally {
      setFavoritesPending((ids) => ids.filter((id) => id !== project.id));
    }
  };
  const actions = (project: PortfolioProject) => (
    <PortfolioProjectActions name={project.name} favorite={!!project.favorite}
      canDelete={project.role === "owner"} busy={favoritesPending.includes(project.id)}
      onFavorite={() => void toggleFavorite(project)} onDelete={() => setDeleteTarget(project)} />
  );
  return (
    <div className="pm-workspace">
      <header className="pm-page-heading">
        <div>
          <p className="pm-eyebrow">{t("pm.studioManagement")}</p>
          <h1>{t("pm.portfolio")}</h1>
          <p>{t("pm.portfolioHelp")}</p>
        </div>
        <div className="pm-actions">
          <Link className="pm-button pm-primary" href="/projects/new">
            <Plus size={17} />
            {t("pm.newProject")}
          </Link>
        </div>
      </header>
      <div className="pm-portfolio-main">
        <div className="pm-portfolio-scopes" role="group" aria-label={t("pm.projectScope")}>
          {(["all", "mine", "shared", "favorites"] as const).map((filter) => (
            <button key={filter} type="button" aria-pressed={scope === filter} onClick={() => setScope(filter)}>
              {filter === "favorites" && <Star size={14} aria-hidden="true" />}
              {t("pm.scope." + filter)}
            </button>
          ))}
        </div>
        <div className="pm-toolbar">
          <label className="pm-search">
            <Search size={16} />
            <input
              aria-label={t("pm.search")}
              placeholder={t("pm.searchProjects")}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </label>
          <select
            aria-label={t("pm.field.phase")}
            value={phase}
            onChange={(e) => setPhase(e.target.value)}
          >
            <option value="">{t("pm.allPhases")}</option>
            {["proposal", "design", "review", "construction", "delivered"].map(
              (p) => (
                <option key={p} value={p}>
                  {t("pm.status." + p)}
                </option>
              ),
            )}
          </select>
          <div className="pm-segment">
            <button
              aria-label={t("pm.gridView")}
              aria-pressed={view === "grid"}
              onClick={() => setView("grid")}
            >
              <Grid2X2 size={17} />
            </button>
            <button
              aria-label={t("pm.listView")}
              aria-pressed={view === "list"}
              onClick={() => setView("list")}
            >
              <List size={17} />
            </button>
          </div>
        </div>
        <fieldset className="pm-portfolio-dates">
          <legend>{t("pm.projectCreatedDate")}</legend>
          <label><span>{t("pm.dateFrom")}</span><input type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></label>
          <label><span>{t("pm.dateThrough")}</span><input type="date" value={through} onChange={(e) => setThrough(e.target.value)} /></label>
          {(from || through) && (
            <button className="pm-text-button" type="button" onClick={() => { setFrom(""); setThrough(""); }}>
              {t("pm.clearDateRange")}
            </button>
          )}
        </fieldset>
        {notice && <div className="pm-alert" role="status">{notice}</div>}
        {actionError && <div className="pm-alert pm-danger" role="alert">{actionError}</div>}
        {error ? (
          <div className="pm-alert pm-danger" role="alert">
            {error}
            <button onClick={reload}>{t("pm.retry")}</button>
          </div>
        ) : invalidRange ? (
          <p className="pm-alert pm-danger" role="alert">{t("pm.invalidDateRange")}</p>
        ) : !filtered.length ? (
          <Empty
            title={t("pm.noProjects")}
            description={t(scope === "favorites" && !projects.some((p) => p.favorite) ? "pm.emptyFavorites" : "pm.emptyProjectsHelp")}
          />
        ) : view === "grid" ? (
          <div className="pm-project-grid">
            {filtered.map((project) => (
              <article key={project.id} className="pm-card pm-project-card pm-project-card-shell">
                <div className="pm-project-card-actions">{actions(project)}</div>
                <Link
                href={"/projects/" + project.id}
                onClick={() => selectActiveProject(project.id)}
                className="pm-project-card-link"
              >
                <div className="pm-project-art">
                  {project.coverImage ? (
                    // Project covers are validated image data URLs returned by the local REST API.
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      className="pm-project-cover"
                      src={project.coverImage}
                      alt={t("pm.projectCoverAlt") + " " + project.name}
                    />
                  ) : (
                    <Image src="/ark-project-cover.png" alt="" fill unoptimized className="pm-project-default-cover" />
                  )}
                </div>
                <div className="pm-project-body">
                  <div className="pm-row">
                    <Status value={project.phase} />
                    <span className="pm-project-card-icons">
                      {project.favorite && <Star className="pm-project-star" size={15} fill="currentColor" aria-label={t("pm.scope.favorites")} />}
                      <ArrowUpRight size={18} aria-hidden="true" />
                    </span>
                  </div>
                  <h2>{project.name}</h2>
                  <p className="pm-location">
                    <MapPin size={13} />
                    {project.location}
                  </p>
                  <div className="pm-project-progress">
                    <span>{t("pm.progress")}</span>
                    <strong>{project.management?.progress ?? 0}%</strong>
                  </div>
                  <div className="pm-progress-track">
                    <span
                      style={{
                        width: (project.management?.progress ?? 0) + "%",
                      }}
                    />
                  </div>
                  <div className="pm-card-footer">
                    <span>{project.owner_name}</span>
                    <span>{dateLabel(project.target_date, locale)}</span>
                  </div>
                </div>
              </Link>
              </article>
            ))}
          </div>
        ) : (
          <div className="pm-card pm-table-wrap">
            <table className="pm-table">
              <thead>
                <tr>
                  <th>{t("pm.project")}</th>
                  <th>{t("pm.field.phase")}</th>
                  <th>{t("pm.progress")}</th>
                  <th>{t("pm.actualCost")}</th>
                  <th>{t("pm.targetDelivery")}</th>
                  <th>{t("pm.projectActions")}</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((p) => (
                  <tr key={p.id}>
                    <td>
                      <Link
                        className="pm-text-button"
                        href={"/projects/" + p.id}
                        onClick={() => selectActiveProject(p.id)}
                      >
                        {p.name}
                      </Link>
                      {p.favorite && <Star className="pm-project-star pm-project-table-star" size={14} fill="currentColor" aria-label={t("pm.scope.favorites")} />}
                      <small>{p.client_name}</small>
                    </td>
                    <td>
                      <Status value={p.phase} />
                    </td>
                    <td>{p.management?.progress ?? 0}%</td>
                    <td>
                      {money(
                        p.management?.budget_actual ?? 0,
                        p.currency,
                        locale,
                      )}
                    </td>
                    <td>{dateLabel(p.target_date, locale)}</td>
                    <td>{actions(p)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
      {deleteTarget && <DeleteProjectDialog
        key={deleteTarget.id}
        name={deleteTarget.name}
        close={() => setDeleteTarget(null)}
        reload={() => { setDeleteTarget(null); void reload(); }}
        confirm={async (confirmation) => {
          await deleteProject(deleteTarget, confirmation);
          clearActiveProject(deleteTarget.id);
          setDeleteTarget(null);
          setNotice(t("pm.projectDeleted"));
        }}
      />}
    </div>
  );
}
