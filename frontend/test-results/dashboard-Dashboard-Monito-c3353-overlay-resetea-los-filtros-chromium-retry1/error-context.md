# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: dashboard.spec.ts >> Dashboard Monitor >> cerrar modal haciendo click en el overlay resetea los filtros
- Location: tests\e2e\dashboard.spec.ts:68:3

# Error details

```
Test timeout of 30000ms exceeded.
```

```
Error: locator.click: Test timeout of 30000ms exceeded.
Call log:
  - waiting for getByRole('button', { name: /View All/i })

```

# Page snapshot

```yaml
- generic [ref=e1]:
  - generic:
    - img:
      - generic: nexteer
      - generic: AUTOMOTIVE
  - button "Switch to Dark Mode" [ref=e2] [cursor=pointer]
  - generic [ref=e5]:
    - generic [ref=e6]: Manufacturing Platform · v2.0
    - heading "NexTrace" [level=1] [ref=e7]
    - paragraph [ref=e8]: Hierarchy Configurator
  - generic [ref=e9]:
    - paragraph [ref=e10]: This app helps you to configure a new machine
    - button "Get started" [ref=e11] [cursor=pointer]
```

# Test source

```ts
  1  | import { test, expect } from '@playwright/test';
  2  | 
  3  | test.describe('Dashboard Monitor', () => {
  4  | 
  5  |   test('carga el dashboard y muestra el título Monitor', async ({ page }) => {
  6  |     await page.goto('/');
  7  |     await expect(page.getByRole('heading', { name: 'Monitor' })).toBeVisible();
  8  |   });
  9  | 
  10 |   test('muestra los KPI cards con valores numéricos', async ({ page }) => {
  11 |     await page.goto('/');
  12 |     await expect(page.getByText('Total Cells')).toBeVisible();
  13 |     await expect(page.getByText('Op Groups')).toBeVisible();
  14 |     await expect(page.getByText('Active St.')).toBeVisible();
  15 |   });
  16 | 
  17 |   test('muestra el widget Total de Máquinas con la gráfica', async ({ page }) => {
  18 |     await page.goto('/');
  19 |     await expect(page.getByText('Total de Máquinas')).toBeVisible();
  20 |     await expect(page.getByText('7D')).toBeVisible();
  21 |     await expect(page.getByText('15D')).toBeVisible();
  22 |     await expect(page.getByText('30D')).toBeVisible();
  23 |   });
  24 | 
  25 |   test('muestra el panel Top Problemas', async ({ page }) => {
  26 |     await page.goto('/');
  27 |     await expect(page.getByText('Top Problemas')).toBeVisible();
  28 |     await expect(page.getByText('Do Not Move')).toBeVisible();
  29 |     await expect(page.getByText('FTQ sin config')).toBeVisible();
  30 |   });
  31 | 
  32 |   test('search input filtra estaciones', async ({ page }) => {
  33 |     await page.goto('/');
  34 |     const search = page.getByPlaceholder(/Search station/i);
  35 |     await search.fill('SD80');
  36 |     await expect(page.getByText(/stations/i)).toBeVisible();
  37 |   });
  38 | 
  39 |   test('selector de celda filtra la tabla', async ({ page }) => {
  40 |     await page.goto('/');
  41 |     const allCellsBtn = page.getByRole('button', { name: 'All Cells' });
  42 |     await expect(allCellsBtn).toBeVisible();
  43 |     await allCellsBtn.click();
  44 |   });
  45 | 
  46 |   test('abre el modal al hacer click en View All', async ({ page }) => {
  47 |     await page.goto('/');
  48 |     await page.getByRole('button', { name: /View All/i }).click();
  49 |     await expect(page.getByRole('heading', { name: 'Structure Nodes' })).toBeVisible();
  50 |   });
  51 | 
  52 |   test('el modal muestra el dropdown de celdas', async ({ page }) => {
  53 |     await page.goto('/');
  54 |     await page.getByRole('button', { name: /View All/i }).click();
  55 |     await expect(page.locator('select')).toBeVisible();
  56 |     await expect(page.locator('select option[value="All"]')).toBeAttached();
  57 |   });
  58 | 
  59 |   test('cerrar modal con botón X resetea los filtros', async ({ page }) => {
  60 |     await page.goto('/');
  61 |     await page.getByRole('button', { name: /View All/i }).click();
  62 |     await page.getByPlaceholder(/Search station, ID or OP/i).fill('SD802');
  63 |     await page.locator('button[aria-label="close"], button:has(svg)').last().click();
  64 |     await expect(page.getByRole('heading', { name: 'Structure Nodes' })).not.toBeVisible();
  65 |     await expect(page.getByPlaceholder(/Search station by ID/i)).toHaveValue('');
  66 |   });
  67 | 
  68 |   test('cerrar modal haciendo click en el overlay resetea los filtros', async ({ page }) => {
  69 |     await page.goto('/');
> 70 |     await page.getByRole('button', { name: /View All/i }).click();
     |                                                           ^ Error: locator.click: Test timeout of 30000ms exceeded.
  71 |     await expect(page.getByRole('heading', { name: 'Structure Nodes' })).toBeVisible();
  72 |     await page.mouse.click(10, 10);
  73 |     await expect(page.getByRole('heading', { name: 'Structure Nodes' })).not.toBeVisible();
  74 |   });
  75 | 
  76 | });
  77 | 
```