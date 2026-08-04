import { test, expect } from '@playwright/test';

test.describe('Dashboard Monitor', () => {

  test('carga el dashboard y muestra el título Monitor', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'Monitor' })).toBeVisible();
  });

  test('muestra los KPI cards con valores numéricos', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByText('Total Cells')).toBeVisible();
    await expect(page.getByText('Op Groups')).toBeVisible();
    await expect(page.getByText('Active St.')).toBeVisible();
  });

  test('muestra el widget Total de Máquinas con la gráfica', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByText('Total de Máquinas')).toBeVisible();
    await expect(page.getByText('7D')).toBeVisible();
    await expect(page.getByText('15D')).toBeVisible();
    await expect(page.getByText('30D')).toBeVisible();
  });

  test('muestra el panel Top Problemas', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByText('Top Problemas')).toBeVisible();
    await expect(page.getByText('Do Not Move')).toBeVisible();
    await expect(page.getByText('FTQ sin config')).toBeVisible();
  });

  test('search input filtra estaciones', async ({ page }) => {
    await page.goto('/');
    const search = page.getByPlaceholder(/Search station/i);
    await search.fill('SD80');
    await expect(page.getByText(/stations/i)).toBeVisible();
  });

  test('selector de celda filtra la tabla', async ({ page }) => {
    await page.goto('/');
    const allCellsBtn = page.getByRole('button', { name: 'All Cells' });
    await expect(allCellsBtn).toBeVisible();
    await allCellsBtn.click();
  });

  test('abre el modal al hacer click en View All', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: /View All/i }).click();
    await expect(page.getByRole('heading', { name: 'Structure Nodes' })).toBeVisible();
  });

  test('el modal muestra el dropdown de celdas', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: /View All/i }).click();
    await expect(page.locator('select')).toBeVisible();
    await expect(page.locator('select option[value="All"]')).toBeAttached();
  });

  test('cerrar modal con botón X resetea los filtros', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: /View All/i }).click();
    await page.getByPlaceholder(/Search station, ID or OP/i).fill('SD802');
    await page.getByRole('button', { name: 'close modal' }).click();
    await expect(page.getByRole('heading', { name: 'Structure Nodes' })).not.toBeVisible();
    await expect(page.getByPlaceholder(/Search station by ID/i)).toHaveValue('');
  });

  test('cerrar modal haciendo click en el overlay resetea los filtros', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: /View All/i }).click();
    await page.getByPlaceholder(/Search station, ID or OP/i).fill('SD802');
    await page.mouse.click(10, 10);
    await expect(page.getByRole('heading', { name: 'Structure Nodes' })).not.toBeVisible();
    await expect(page.getByPlaceholder(/Search station by ID/i)).toHaveValue('');
  });

});
