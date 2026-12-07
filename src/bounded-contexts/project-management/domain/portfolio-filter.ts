export type PortfolioScope = "all" | "mine" | "shared" | "favorites";

export interface PortfolioFilters {
  query: string;
  phase: string;
  scope: PortfolioScope;
  from: string;
  through: string;
}

interface PortfolioEntry {
  name: string;
  location: string;
  client_name: string;
  phase: string;
  role: string;
  favorite?: boolean;
  created_at: string;
}

const limaDate = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "America/Lima", year: "numeric", month: "2-digit", day: "2-digit",
});

export function filterPortfolio<T extends PortfolioEntry>(projects: T[], filters: PortfolioFilters): T[] {
  const { query, phase, scope, from, through } = filters;
  const term = query.trim().toLowerCase();
  return projects.filter((project) => {
    if (phase && project.phase !== phase) return false;
    if (scope === "mine" && project.role !== "owner") return false;
    if (scope === "shared" && project.role === "owner") return false;
    if (scope === "favorites" && !project.favorite) return false;
    if (term && ![project.name, project.location, project.client_name].join(" ").toLowerCase().includes(term))
      return false;
    if (!from && !through) return true;
    const timestamp = Date.parse(project.created_at);
    if (!Number.isFinite(timestamp)) return false;
    const day = limaDate.format(timestamp);
    return (!from || day >= from) && (!through || day <= through);
  });
}
