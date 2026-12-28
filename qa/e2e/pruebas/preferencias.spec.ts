import { expect, test, type Page } from "@playwright/test";
import { SESION, aliasUnico, iniciarSesionApi, iniciarSesionUi } from "../soporte";

const PASSWORD_TEMPORAL = "qa-preferencias-temporal-2026";
const PASSWORD = "qa-preferencias-definitiva-2026";

/** Elige una opción en Mi cuenta y espera a que quede guardada en el backend. */
async function elegir(page: Page, grupo: string, opcion: string): Promise<void> {
  const boton = page
    .getByRole("group", { name: grupo })
    .getByRole("button", { name: opcion, exact: true });
  const guardado = page.waitForResponse(
    (r) => r.url().endsWith("/api/auth/preferencias") && r.request().method() === "PATCH",
  );
  await boton.click();
  expect((await guardado).ok()).toBeTruthy();
  await expect(boton).toHaveAttribute("aria-pressed", "true");
}

/**
 * Cierra la sesión y vuelve a entrar sin la copia local de las preferencias,
 * como en otro equipo: lo que se vea después viene de la cuenta.
 */
async function volverAEntrar(page: Page, alias: string): Promise<void> {
  await page.getByTestId("cerrar-sesion").click();
  await expect(page).toHaveURL(/\/login/);
  await page.evaluate(() => localStorage.clear());
  await page.goto("/login");
  await iniciarSesionUi(page, alias, PASSWORD);
  await expect(page.getByTestId("usuario-nombre")).toBeVisible();
}

/**
 * Preferencias de interfaz de la cuenta. Cada prueba usa una cuenta propia,
 * para no cambiarle la apariencia a las cuentas que comparten las demás.
 */
test.describe("Preferencias de interfaz (HDU-17, HDU-18, HDU-19)", () => {
  let alias: string;

  test.beforeEach(async ({ page, browser }) => {
    alias = aliasUnico("qa-pref");
    const admin = await browser.newContext({ storageState: SESION.admin });
    const creacion = await admin.request.post("/api/usuarios", {
      data: {
        alias,
        nombre: "Médica Preferencias",
        correo: `${alias}@priorizai.test`,
        rol: "medico",
        especialidad: "Cardiología",
        password: PASSWORD_TEMPORAL,
      },
    });
    expect(creacion.status(), await creacion.text()).toBe(201);
    await admin.close();
    await iniciarSesionApi(page.request, alias, PASSWORD_TEMPORAL, PASSWORD);
  });

  test("el modo legacy conserva los filtros y se mantiene al volver a entrar", async ({
    page,
  }) => {
    const html = page.locator("html");
    await page.goto("/interconsultas");
    await page.locator("#filtro-busqueda").fill("cardio");
    await page.locator("#filtro-prioridad").selectOption("alta");
    await page.locator("#filtro-estado").selectOption("pendiente");

    await page.goto("/cuenta");
    await expect(html).toHaveAttribute("data-modo", "estandar");
    await elegir(page, "Interfaz", "Legacy");
    await expect(html).toHaveAttribute("data-modo", "legacy");

    await page.goto("/interconsultas");
    await expect(html).toHaveAttribute("data-modo", "legacy");
    await expect(page.locator("#filtro-busqueda")).toHaveValue("cardio");
    await expect(page.locator("#filtro-prioridad")).toHaveValue("alta");
    await expect(page.locator("#filtro-estado")).toHaveValue("pendiente");

    await volverAEntrar(page, alias);
    await expect(html).toHaveAttribute("data-modo", "legacy");
  });

  test("el modo oscuro se mantiene al recargar", async ({ page }) => {
    const html = page.locator("html");
    await page.goto("/cuenta");
    await expect(html).toHaveAttribute("data-tema", "claro");

    await elegir(page, "Tema", "Oscuro");
    await expect(html).toHaveAttribute("data-tema", "oscuro");

    await page.reload();
    await expect(page.getByRole("button", { name: "Oscuro", exact: true })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await expect(html).toHaveAttribute("data-tema", "oscuro");
  });

  test("el tamaño de letra se mantiene al volver a entrar", async ({ page }) => {
    const html = page.locator("html");
    await page.goto("/cuenta");
    await expect(html).toHaveCSS("font-size", "16px");

    await elegir(page, "Tamaño de letra", "Grande (125 %)");
    await expect(html).toHaveCSS("font-size", "20px");

    await volverAEntrar(page, alias);
    await expect(html).toHaveAttribute("data-letra", "grande");
    await expect(html).toHaveCSS("font-size", "20px");
  });
});
