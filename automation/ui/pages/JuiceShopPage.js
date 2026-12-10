/**
 * Reusable Page Object Model for OWASP Juice Shop v19.x
 */
export class JuiceShopPage {
  /**
   * @param {import('@playwright/test').Page} page
   */
  constructor(page) {
    this.page = page;
  }

  async gotoHome() {
    await this.page.goto('/#/');
    await this.dismissBanners();
  }

  async dismissBanners() {
    const dismissWelcome = this.page.getByRole('button', { name: 'Close Welcome Banner' });
    if (await dismissWelcome.isVisible({ timeout: 2500 }).catch(() => false)) {
      await dismissWelcome.click();
    }
    const dismissCookie = this.page.getByRole('button', { name: 'dismiss cookie message' });
    if (await dismissCookie.isVisible({ timeout: 1500 }).catch(() => false)) {
      await dismissCookie.click();
    }
  }

  async openLogin() {
    await this.page.locator('#navbarAccount').click();
    await this.page.locator('#navbarLoginButton').click();
  }

  async login(email, password) {
    await this.page.goto('/#/login');
    await this.dismissBanners();
    await this.page.locator('#email').fill(email);
    await this.page.locator('#password').fill(password);
    await this.page.locator('#loginButton').click();
  }

  async register({ email, password, securityAnswer = 'QA' }) {
    await this.page.goto('/#/register', { waitUntil: 'domcontentloaded' });
    await this.dismissBanners();
    await this.page.locator('#emailControl').waitFor({ state: 'visible', timeout: 15000 });
    await this.page.locator('#emailControl').fill(email);
    await this.page.locator('#passwordControl').fill(password);
    await this.page.locator('#repeatPasswordControl').fill(password);
    const secSelect = this.page.locator('mat-select[name="securityQuestion"], mat-select').first();
    await secSelect.waitFor({ state: 'visible', timeout: 15000 });
    await secSelect.click();
    await this.page.locator('mat-option').first().waitFor({ state: 'visible', timeout: 10000 });
    await this.page.locator('mat-option').first().click();
    await this.page.locator('#securityAnswerControl').fill(securityAnswer);
    await this.page.locator('#registerButton').click();
  }

  async searchProduct(query) {
    const searchIcon = this.page.locator('#searchQuery');
    await searchIcon.click();
    const input = this.page.locator('#mat-input-1, #searchQuery input');
    await input.first().fill(query);
    await input.first().press('Enter');
  }
}
