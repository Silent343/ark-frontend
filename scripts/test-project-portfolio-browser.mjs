import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { chromium } from "playwright-core";

const base = process.env.ARK_TEST_URL ?? "http://localhost:3000";
const output = ".data/qa/portfolio-browser";
await mkdir(output, { recursive: true });
const browser = await chromium.launch({
  channel: "chrome", headless: true,
  args: ["--use-angle=swiftshader", "--enable-webgl", "--enable-unsafe-swiftshader"],
});
const context = await browser.newContext({ viewport: { width: 1440, height: 950 } });
const now = "2026-12-08T04:00:00.000Z";
const owner = { id: "qa", name: "QA Architect", email: "qa@example.test" };
const makeProject = (id, name, role, created_at = now) => ({
  id, name, role, created_at, updated_at: now, current_user_id: owner.id, favorite: false,
  location: "Lima", owner_name: role === "owner" ? "QA Architect" : "Estudio ajeno", client_name: "",
  phase: "design", currency: "PEN", target_date: "", floors: 1, floor_height: 2.8,
  structure_type: "Concrete", soil_type: "Dense sand", progress: 0, status: "Ready", thumbnail_variant: "blueprint",
});
let projects = [
  makeProject("mine", "Café del Mar", "owner"),
  makeProject("shared", "Estudio compartido", "architect", "2026-12-10T18:00:00.000Z"),
];
const geometry = {
  projectId: "shared", width: 600, height: 600, levels: [{ id: "ground", elevation: 0, name: "Piso 1" }],
  rooms: [], walls: [], doors: [], windows: [], columns: [], fixtures: [],
  sheets: [{
    id: "sheet", name: "Plano QA", sourceName: "Plano QA", levelId: "ground", page: 1,
    viewType: "plan", discipline: "architecture", x: 0, y: 0, width: 600, height: 600, metersPerUnit: 1,
    evidence: { method: "neural-image-v1", warnings: ["heights-assumed", "heights-assumed", "openings-require-review"], text: [] },
  }],
};
let deletionRequests = 0;
await context.route("**/api/v1/**", async (route) => {
  const request = route.request();
  const pathname = new URL(request.url()).pathname;
  let data = [];
  if (pathname.endsWith("/sessions")) data = { user: owner };
  else if (pathname.endsWith("/projects")) data = projects;
  else if (pathname.endsWith("/blueprints")) data = [{ id: "bp", updated_at: now, geometry }];
  else if (pathname.endsWith("/shared")) data = projects.find(({ id }) => id === "shared");
  else if (pathname.endsWith("/mine") && request.method() === "GET") {
    data = projects.find(({ id }) => id === "mine");
    if (!data) return route.fulfill({ status: 404, json: { error: { message: "Project not found." } } });
  } else if (pathname.endsWith("/unavailable")) {
    return route.fulfill({ status: 404, json: { error: { message: "Project not found." } } });
  }
  else if (pathname.endsWith("/favorite")) {
    assert.equal(request.method(), "PATCH");
    const id = pathname.split("/").at(-2);
    const { favorite } = request.postDataJSON();
    projects.find((project) => project.id === id).favorite = favorite;
    data = { favorite };
  } else if (pathname.endsWith("/mine") && request.method() === "DELETE") {
    deletionRequests++;
    assert.equal(request.headers()["if-match"], JSON.stringify(now));
    assert.deepEqual(request.postDataJSON(), { confirmation: "Café del Mar" });
    projects = projects.filter(({ id }) => id !== "mine");
    return route.fulfill({ status: 204 });
  } else if (request.method() !== "GET") {
    throw new Error("Unexpected mutation to " + pathname);
  }
  await route.fulfill({ status: 200, json: { data } });
});
const page = await context.newPage();
const errors = [];
page.on("pageerror", (error) => errors.push(error.message));
page.on("console", (message) => {
  if (message.type() === "error" && !message.text().includes("the server responded with a status of 404"))
    errors.push(message.text());
});
const button = (name) => page.getByRole("button", { name, exact: true });
const card = (name) => page.getByRole("heading", { name, exact: true });
const workspaceLink = page.getByRole("link", { name: "Espacio de trabajo", exact: true });
const workspaceItem = workspaceLink.or(page.getByRole("button", { name: /^Espacio de trabajo/ }));

try {
  await page.addInitScript(() => {
    if (!sessionStorage.getItem("qa.seeded")) {
      window.localStorage.setItem("ark.active-project", "unavailable");
      sessionStorage.setItem("qa.seeded", "1");
    }
  });
  await page.goto(base + "/projects");
  await card("Café del Mar").waitFor({ timeout: 60_000 });
  assert.equal(await workspaceItem.count(), 0, "no workspace item with a stale selection");
  assert.equal(await workspaceLink.count(), 0);
  await page.goto(base + "/projects/unavailable");
  await page.getByText("No se pudo abrir el proyecto", { exact: true }).waitFor();
  assert.equal(await workspaceItem.count(), 0, "no workspace item on an unavailable project");
  await page.getByRole("link", { name: "Volver a proyectos", exact: true }).click();
  await card("Café del Mar").waitFor();
  assert.equal(await workspaceItem.count(), 0, "no workspace item after leaving an unavailable project");
  await card("Café del Mar").click();
  await workspaceLink.waitFor();
  assert.equal(await workspaceLink.getAttribute("href"), "/projects/mine");
  await page.getByRole("link", { name: "Portafolio de proyectos", exact: true }).click();
  await card("Café del Mar").waitFor();
  await workspaceLink.waitFor();
  await page.setViewportSize({ width: 390, height: 844 });
  await button("Abrir navegación").click();
  assert.equal(await workspaceLink.getAttribute("href"), "/projects/mine");
  await button("Cerrar menú").click();
  await page.setViewportSize({ width: 1440, height: 950 });
  await page.screenshot({ path: output + "/portfolio-desktop.png" });
  await button("Mis proyectos").click();
  assert.equal(await card("Estudio compartido").count(), 0);
  await button("Compartidos conmigo").click();
  assert.equal(await card("Café del Mar").count(), 0);
  const sharedActions = button("Acciones del proyecto: Estudio compartido");
  await sharedActions.focus();
  await page.keyboard.press("Enter");
  assert.equal(await button("Eliminar proyecto").count(), 0);
  await button("Añadir a favoritos").click();
  await page.getByRole("status").getByText("Añadido a favoritos.").waitFor();
  await page.reload();
  await button("Favoritos").click();
  await card("Estudio compartido").waitFor();
  assert.equal(await card("Café del Mar").count(), 0);
  await button("Todos").click();
  await page.getByLabel("Desde", { exact: true }).fill("2026-12-07");
  await page.getByLabel("Hasta", { exact: true }).fill("2026-12-07");
  await card("Café del Mar").waitFor();
  assert.equal(await card("Estudio compartido").count(), 0);
  await page.getByLabel("Hasta", { exact: true }).fill("2026-12-06");
  await page.getByRole("alert").getByText(/fecha final/).waitFor();
  await button("Limpiar fechas").click();

  await page.setViewportSize({ width: 390, height: 844 });
  await button("Acciones del proyecto: Café del Mar").click();
  await button("Eliminar proyecto").click();
  const dialog = page.getByRole("dialog", { name: "Eliminar proyecto" });
  const confirm = dialog.getByRole("button", { name: "Eliminar proyecto", exact: true });
  const name = dialog.getByRole("textbox");
  await name.fill("Cafe del Mar");
  assert.equal(await confirm.isDisabled(), true);
  assert.equal(deletionRequests, 0);
  await page.screenshot({ path: output + "/confirm-mobile.png" });
  await page.keyboard.press("Escape");
  await dialog.waitFor({ state: "hidden" });
  assert.equal(deletionRequests, 0);
  await button("Acciones del proyecto: Café del Mar").click();
  await button("Eliminar proyecto").click();
  await name.fill("Café del Mar");
  await confirm.click();
  await dialog.waitFor({ state: "hidden" });
  await card("Café del Mar").waitFor({ state: "hidden" });
  assert.equal(deletionRequests, 1);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), true);
  await button("Abrir navegación").click();
  assert.equal(await workspaceItem.count(), 0, "no workspace item in the mobile menu after deletion");
  assert.equal(await workspaceLink.count(), 0);
  await button("Cerrar menú").click();

  await page.setViewportSize({ width: 1440, height: 950 });
  await page.goto(base + "/projects/shared/editor?mode=edit");
  const notices = page.getByText("Avisos de detección · 2", { exact: true });
  if (!(await notices.isVisible())) {
    await page.getByRole("button", { name: /Plano QA/ }).first().click({ timeout: 30000 }).catch(() => {});
  }
  await notices.click({ timeout: 15000 });
  assert.equal(await page.getByText("Las alturas son estimadas; confírmalas.", { exact: true }).count(), 1);
  assert.deepEqual(errors, []);
  console.log("Portfolio browser verified: keyboard menu, role filters, personal favorites, dates, typed confirmation and unique plan notices.");
} catch (error) {
  await page.screenshot({ path: output + "/failure.png" }).catch(() => {});
  console.error(JSON.stringify({ errors, observed: (await page.locator("body").innerText().catch(() => "")).slice(0, 2600) }));
  throw error;
} finally {
  await browser.close();
}
