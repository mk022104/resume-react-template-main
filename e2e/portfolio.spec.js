const { test, expect } = require('@playwright/test');

async function openPortfolio(page, path = '/') {
  await page.goto(path);

  const declineButton = page.getByRole('button', { name: 'Decline' });
  if (await declineButton.isVisible()) {
    await declineButton.click();
  }
}

test.describe('Portfolio application', () => {
  test('loads profile content and sidebar interactions', async ({ page }) => {
    await openPortfolio(page);

    await expect(page.getByRole('heading', { name: 'Who am I?' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Madhukar Ganga' })).toBeVisible();
    await expect(page.getByRole('img', { name: 'cover' })).toBeVisible();

    await page.getByText('About Me', { exact: true }).click();
    await expect(page.getByText(/I specialize in React and modern frontend architecture/)).toBeVisible();

    await expect(page.getByRole('link', { name: 'Download resume as DOCX' })).toBeVisible();
  });

  test('navigates all primary routes', async ({ page }) => {
    await openPortfolio(page);

    await page.getByRole('link', { name: 'Services', exact: true }).click();
    await expect(page).toHaveURL(/\/services$/);
    await expect(page.getByRole('heading', { name: 'Services' })).toBeVisible();

    await page.getByRole('link', { name: 'Portfolio', exact: true }).click();
    await expect(page).toHaveURL(/\/portfolio$/);
    await expect(page.getByRole('heading', { name: 'Featured work' })).toBeVisible();

    await page.getByRole('link', { name: 'Education', exact: true }).click();
    await expect(page).toHaveURL(/\/qualification$/);
    await expect(page.getByRole('img', { name: 'Bachelors. institution' })).toBeVisible();
    await expect(page.getByRole('img', { name: 'Masters. institution' })).toBeVisible();

    await page.getByRole('link', { name: 'Contact', exact: true }).click();
    await expect(page).toHaveURL(/\/contact$/);
    await expect(page.getByRole('heading', { name: 'Get in Touch' })).toBeVisible();

    await page.getByRole('link', { name: 'Info', exact: true }).click();
    await expect(page).toHaveURL(/\/group$/);
    await expect(page.getByText('984-377-1236', { exact: true }).first()).toBeVisible();
  });

  test('keeps nearby-place controls within narrow mobile layouts', async ({
    page,
  }) => {
    const nearbyPlaces = [
      {
        xid: 'mobile-museum',
        name: 'Local History Museum',
        rate: '3',
        kinds: 'interesting_places,museums',
        dist: 850,
        point: { lon: -78.8, lat: 35.7 },
      },
      {
        xid: 'mobile-park',
        name: 'Riverside Park',
        rate: '2',
        kinds: 'interesting_places,parks,natural',
        dist: 1200,
        point: { lon: -78.81, lat: 35.71 },
      },
    ];
    await page.addInitScript(() => {
      localStorage.setItem(
        'portfolio_theme_location',
        JSON.stringify({ latitude: 35.7, longitude: -78.8 })
      );
    });
    await page.route('**/api/places', async (route) => {
      const request = route.request().postDataJSON();
      let responseBody;
      if (request.action === 'nearby') {
        responseBody = nearbyPlaces;
      } else if (request.action === 'details') {
        responseBody = {
          xid: request.xid,
          name: 'Local place',
          wikipedia: 'https://en.wikipedia.org/wiki/Local_place',
          otm: 'https://opentripmap.com/en/card/mobile-place',
          wikipedia_extracts: { text: 'A nearby place.' },
        };
      } else {
        responseBody = {
          place: {
            type: 'way',
            id: 123,
            name: 'Local place',
            openingHours: 'Mo-Su 09:00-17:00',
            image: 'https://images.example.com/local-place.jpg',
          },
        };
      }

      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(responseBody),
      });
    });
    await openPortfolio(page, '/places');

    const refreshButton = page.getByRole('button', { name: 'Refresh places' });
    await expect(refreshButton).toBeVisible();
    await expect(
      page.getByRole('heading', { name: 'Popular places near you' })
    ).toBeVisible();
    await page
      .getByRole('button', { name: 'Details & description' })
      .first()
      .click();
    await expect(
      page.getByRole('link', { name: /Read on Wikipedia/ })
    ).toBeVisible();
    await expect(page.getByText('Mo-Su 09:00-17:00')).toBeVisible();
    const results = page.locator('.places-results');
    const actionControls = page.locator(
      '.places-category, .place-map-link, .place-details-toggle, .place-detail-links a, .place-opening-hours a, .place-photo-credit a'
    );

    for (const width of [280, 300, 320, 360, 375, 390, 430, 640, 700, 767]) {
      await page.setViewportSize({ width, height: 780 });
      const resultsBounds = await results.boundingBox();
      expect(resultsBounds).not.toBeNull();

      for (let index = 0; index < (await actionControls.count()); index += 1) {
        const bounds = await actionControls.nth(index).boundingBox();
        expect(bounds).not.toBeNull();
        expect(bounds.x).toBeGreaterThanOrEqual(resultsBounds.x);
        expect(bounds.x + bounds.width).toBeLessThanOrEqual(
          resultsBounds.x + resultsBounds.width
        );
      }

      const buttonBounds = await refreshButton.boundingBox();
      const pageBounds = await page.locator('.places-page').boundingBox();
      expect(buttonBounds).not.toBeNull();
      expect(pageBounds).not.toBeNull();
      expect(buttonBounds.x).toBeGreaterThanOrEqual(pageBounds.x);
      expect(buttonBounds.x + buttonBounds.width).toBeLessThanOrEqual(
        pageBounds.x + pageBounds.width
      );
    }
  });

  test('filters services and opens portfolio experience details', async ({ page }) => {
    await openPortfolio(page, '/services');

    await page.getByRole('button', { name: 'React', exact: true }).click();
    await expect(page.getByText('Showing 2 services')).toBeAttached();
    await expect(page.getByRole('heading', { name: 'React Template' })).toBeVisible();

    await openPortfolio(page, '/portfolio');
    await page.getByText('Senior UI Developer, Pearson, Hybrid, Durham, NC (Oct 2024 – Present)').click();
    await expect(page.getByText(/Built secure auth flows with React\.js and TypeScript/)).toBeVisible();

    await page.getByRole('button', { name: 'Authentication', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Enterprise Authentication Platform' })).toBeVisible();
  });

  test('validates contact form fields without submitting to EmailJS', async ({ page }) => {
    await openPortfolio(page, '/contact');

    await page.getByLabel('Name').fill('Playwright Visitor');
    await page.getByLabel('Email').fill('visitor@example.com');
    await page.getByLabel('Subject').fill('E2E test');
    await page.getByLabel('Message').fill('Testing the contact form.');

    await page.getByRole('button', { name: /Send message/ }).click();

    await expect(page.getByText(/Please enter a phone number with a valid length/)).toBeVisible();
  });

  test('switches between light and dark themes and persists the choice', async ({
    page,
  }) => {
    await openPortfolio(page);

    await page.evaluate(() => {
      localStorage.setItem('portfolio_theme', 'dark');
      localStorage.setItem('portfolio_theme_override_at', String(Date.now()));
    });
    await page.reload();
    await openPortfolio(page);
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await expect
      .poll(() => page.evaluate(() => localStorage.getItem('portfolio_theme')))
      .toBe('dark');

    await page.getByRole('button', { name: 'Switch to light theme' }).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
    await expect
      .poll(() => page.evaluate(() => localStorage.getItem('portfolio_theme')))
      .toBe('light');

    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  });

  test('opens and uses the portfolio chatbot', async ({ page }) => {
    await openPortfolio(page);

    await page.getByRole('button', { name: 'Open chat' }).click();
    await expect(page.getByRole('dialog', { name: 'Portfolio chatbot' })).toBeVisible();

    await page.getByPlaceholder('Ask anything like ChatGPT…').fill('hello');
    await page.getByRole('button', { name: 'Send' }).click();

    await expect(page.getByText(/Hi! I'm Madhukar's assistant/)).toBeVisible();
  });

  test('shows a not-found page for unknown routes', async ({ page }) => {
    await openPortfolio(page, '/unknown-e2e-route');

    await expect(page).toHaveTitle('Page not found | Madhukar Ganga');
    await expect(page.getByRole('heading', { name: 'Page not found' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Return to About' })).toBeVisible();
  });
});
