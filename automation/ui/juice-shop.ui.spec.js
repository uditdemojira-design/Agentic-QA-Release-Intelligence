import { test, expect } from '@playwright/test';
import fs from 'fs';
import path from 'path';
import { JuiceShopPage } from './pages/JuiceShopPage.js';

test.describe('OWASP Juice Shop E2E Customer Workflows', () => {
  const uniqueEmail = `qa_ui_${Date.now()}@juice-test.local`;
  const regEmail = `qa_ui_reg_${Date.now()}@juice-test.local`;
  const password = 'QaUiPassword123!';

  test.afterEach(async ({ page }) => {
    const liveFile = process.env.QA_UI_LIVE_FILE;
    if (liveFile) {
      const dir = path.dirname(liveFile);
      const tmpPng = path.join(dir, 'live-latest.tmp.png');
      const livePng = path.join(dir, 'live-latest.png');
      await page.screenshot({ path: tmpPng }).then(() => {
        fs.renameSync(tmpPng, livePng);
      }).catch(() => {});
    }
  });

  test.beforeAll(async ({ request }) => {
    const baseUrl = (process.env.TARGET_APP_URL || 'http://localhost:3000').replace(/\/$/, '');
    await request.post(`${baseUrl}/api/Users`, {
      data: {
        email: uniqueEmail,
        password,
        passwordRepeat: password,
        securityQuestion: { id: 1, question: 'Your eldest siblings middle name?' },
        securityAnswer: 'QA',
      },
    }).catch(() => {});
  });

  test('01. Catalog home page loads and welcome banner dismisses', async ({ page }) => {
    const js = new JuiceShopPage(page);
    await js.gotoHome();
    await expect(page.locator('mat-card').first()).toBeVisible();
  });

  test('02. Customer registration with valid details', async ({ page }) => {
    const js = new JuiceShopPage(page);
    await js.register({ email: regEmail, password });
    await expect(page).toHaveURL(/#\/login/);
  });

  test('03. Invalid login displays authentication error', async ({ page }) => {
    const js = new JuiceShopPage(page);
    await js.login(uniqueEmail, 'WrongPassword999!');
    await expect(page.locator('.error')).toContainText(/Invalid email or password/i);
  });

  test('04. Valid customer login succeeds and shows basket', async ({ page }) => {
    const js = new JuiceShopPage(page);
    await js.login(uniqueEmail, password);
    await expect(page).toHaveURL(/#\/search/);
    await expect(page.getByRole('button', { name: /Show the shopping cart/i })).toBeVisible();
  });

  test('05. Product search filters catalog items', async ({ page }) => {
    const js = new JuiceShopPage(page);
    await js.login(uniqueEmail, password);
    await js.searchProduct('Apple Juice');
    await expect(page.locator('mat-card').first()).toContainText(/Apple Juice/i);
  });

  test('06. Product details modal displays description and price', async ({ page }) => {
    const js = new JuiceShopPage(page);
    await js.login(uniqueEmail, password);
    await page.locator('mat-card').filter({ hasText: 'Apple Juice' }).first().click();
    await expect(page.locator('mat-dialog-container')).toBeVisible();
    await expect(page.locator('mat-dialog-container')).toContainText(/Apple Juice/i);
    await page.getByRole('button', { name: /Close/i }).click();
  });

  test('07. Add product to shopping basket', async ({ page }) => {
    const js = new JuiceShopPage(page);
    await js.login(uniqueEmail, password);
    const card = page.locator('mat-card').filter({ hasText: 'Apple Juice' }).first();
    await card.getByRole('button', { name: /Add to Basket/i }).click();
    await expect(page.locator('.fa-layers-counter')).toContainText('1');
  });

  test('08. Update product quantity inside shopping basket', async ({ page }) => {
    const js = new JuiceShopPage(page);
    await js.login(uniqueEmail, password);
    await page.getByRole('button', { name: /Show the shopping cart/i }).click();
    await expect(page).toHaveURL(/#\/basket/);
    await page.locator('mat-row button').nth(1).click();
    await expect(page.locator('.fa-layers-counter')).toContainText('2');
  });

  test('09. Checkout address creation and delivery selection', async ({ page }) => {
    const js = new JuiceShopPage(page);
    await js.login(uniqueEmail, password);
    await page.getByRole('button', { name: /Show the shopping cart/i }).click();
    await page.locator('#checkoutButton').click();
    await expect(page).toHaveURL(/#\/address\/select/);

    await page.getByRole('button', { name: /Add a new address/i }).click();
    await page.getByPlaceholder('Please provide a country.').fill('USA');
    await page.getByPlaceholder('Please provide a name.').fill('QA Lead');
    await page.getByPlaceholder('Please provide a mobile number.').fill('5551234567');
    await page.getByPlaceholder('Please provide a ZIP code.').fill('94105');
    await page.getByPlaceholder('Please provide an address.').fill('100 Market St');
    await page.getByPlaceholder('Please provide a city.').fill('San Francisco');
    await page.locator('#submitButton').click();

    await page.locator('mat-radio-button').first().click();
    await page.locator('button:has-text("Continue")').click();
    await expect(page).toHaveURL(/#\/delivery-method/);

    await page.locator('mat-radio-button').first().click();
    await page.locator('button:has-text("Continue")').click();
    await expect(page).toHaveURL(/#\/payment\/shop/);
  });

  test('10. Complete payment with card and confirm order', async ({ page }) => {
    const js = new JuiceShopPage(page);
    await js.login(uniqueEmail, password);
    await page.getByRole('button', { name: /Show the shopping cart/i }).click();
    await page.locator('#checkoutButton').click();
    await page.locator('mat-radio-button').first().click();
    await page.locator('button:has-text("Continue")').click();
    await page.locator('mat-radio-button').first().click();
    await page.locator('button:has-text("Continue")').click();

    // Add a payment card
    await page.getByText('Add new card').click();
    await page.locator('mat-expansion-panel input').nth(0).fill('QA Lead');
    await page.locator('mat-expansion-panel input').nth(1).fill('4111111111111111');
    await page.locator('mat-expansion-panel select').nth(0).selectOption('12');
    await page.locator('mat-expansion-panel select').nth(1).selectOption('2090');
    await page.locator('#submitButton').click();

    await page.locator('mat-radio-button').first().click();
    await page.locator('button:has-text("Continue")').click();
    await expect(page).toHaveURL(/#\/order-summary/);

    await page.locator('#checkoutButton').click();
    await expect(page).toHaveURL(/#\/order-completion/);
    await expect(page.locator('h1')).toContainText(/Thank you for your purchase/i);
  });
});
