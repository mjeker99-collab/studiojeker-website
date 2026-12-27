import type { Page } from "@playwright/test";
import { workspaceGroup, workspaceLabel } from "../../lib/workspace-navigation";

/** Up to iPad portrait the main navigation sits behind the menu button. */
export async function openMenu(page: Page) {
  await page.locator(".sidebar").waitFor();
  const menu = page.getByRole("button", { name: "Menü", exact: true });
  if (await menu.isVisible()) await menu.click();
}
export async function openWorkspace(page: Page, section: string) {
  await openMenu(page);
  if (section === "Einstellungen") {
    await page.getByRole("button", { name: section, exact: true }).click();
    return;
  }
  const group = workspaceGroup(section);
  if (!group) throw new Error(`Unbekannter Arbeitsbereich: ${section}`);
  const main = page.getByRole("navigation", { name: "Hauptnavigation", exact: true });
  await main.getByRole("button", { name: group.label, exact: true }).click();
  if (group.sections.length > 1) {
    // From an open newsletter the same click first saves and returns to the list.
    await page.locator(".newsletter-editor").waitFor({ state: "hidden" });
    const nav = page.getByRole("navigation", { name: `${group.label}-Navigation`, exact: true });
    await nav.getByRole("button", { name: workspaceLabel(section), exact: true }).click();
  }
}
/** Projects and campaigns sit behind one summary at the end of the order. */
export async function openProjects(page: Page) {
  const order = page.getByRole("button", { name: "Auftrag", exact: true });
  if (await order.isVisible()) await order.click();
  if (!(await page.getByLabel("Gespräch / Content-Serie").isVisible()))
    await page.locator(".studio-more > summary").click();
}
