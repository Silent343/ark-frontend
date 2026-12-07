import assert from "node:assert/strict";
import { loadDomain } from "./lib/domain-loader.mjs";

const { filterPortfolio } = loadDomain("src/bounded-contexts/project-management/domain/portfolio-filter");
const entry = { name: "Torre Lima", location: "Miraflores", client_name: "", phase: "design", created_at: "2026-12-08T03:00:00Z" };
const projects = [
  { ...entry, role: "owner", favorite: false },
  { ...entry, name: "Espacio compartido", phase: "review", role: "architect", favorite: true },
  { ...entry, name: "El otro día", created_at: "2026-12-08T05:00:00Z", role: "client", favorite: true },
  { ...entry, name: "Sin fecha", created_at: "", role: "owner", favorite: true },
];
const get = (options) => filterPortfolio(projects, { query: "", phase: "", scope: "all", from: "", through: "", ...options }).map(({ name }) => name);
assert.deepEqual(get({ scope: "mine" }), ["Torre Lima", "Sin fecha"]);
assert.deepEqual(get({ scope: "shared" }), ["Espacio compartido", "El otro día"]);
assert.deepEqual(get({ scope: "favorites", from: "2026-12-07", through: "2026-12-07" }), ["Espacio compartido"]);
assert.deepEqual(get({ scope: "shared", phase: "design", query: "  MIRAFLORES ", from: "2026-12-08" }), ["El otro día"]);
assert.deepEqual(get({ from: "2026-12-08", through: "2026-12-07" }), []);
console.log("Portfolio filters: scope, favorites, phase, search and inclusive Lima dates verified.");
