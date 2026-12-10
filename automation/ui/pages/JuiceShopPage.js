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
    await this.suppressBanners();
    await this.page.goto('/#/');
    await this.dismissBanners();
  }

  async suppressBanners() {
    const url = this.page.url();
    const base = url && url.startsWith('http') ? new URL(url).origin : (process.env.TARGET_APP_URL || 'http://localhost:3000');
    await this.page.context().addCookies([
      { name: 'welcomebanner_status', value: 'dismiss', url: base },
      { name: 'cookieconsent_status', value: 'dismiss', url: base },
    ]).catch(() => {});
  }

  async dismissBanners() {
    const dismissWelcome = this.page.getByRole('button', { name: 'Close Welcome Banner' });
    await dismissWelcome
      .waitFor({ state: 'visible', timeout: 2000 })
      .then(() => dismissWelcome.click())
      .catch(() => {});

    const dismissCookie = this.page.getByRole('button', { name: 'dismiss cookie message' });
    await dismissCookie
      .waitFor({ state: 'visible', timeout: 1000 })
      .then(() => dismissCookie.click())
      .catch(() => {});
  }

  async openLogin() {
    await this.page.locator('#navbarAccount').click();
    await this.page.locator('#navbarLoginButton').click();
  }

  async login(email, password) {
    await this.suppressBanners();
    await this.page.goto('/#/login', { waitUntil: 'domcontentloaded' });
    await this.dismissBanners();
    await this.page.locator('#email').waitFor({ state: 'visible', timeout: 15000 });
    await this.page.locator('#email').fill(email);
    await this.page.locator('#password').fill(password);
    await this.page.locator('#loginButton').click();
  }

  async register({ email, password, securityAnswer = 'QA' }) {
    await this.suppressBanners();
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
