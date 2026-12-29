import {test, expect } from '@playwright/test';

test.use({ baseURL: 'https://www.cellorepertoire.com' })

    test('should display the home page', async ({ page }) => {
        await page.goto('/');
        await expect(page).toHaveURL('https://www.cellorepertoire.com/');
    })

    test('should display the about page', async ({ page }) => {
        await page.goto('/about-us');
        await expect(page.locator('main')).toBeVisible();
        await expect(page).toHaveURL('https://www.cellorepertoire.com/about-us');
        //It should not be a 404 page
        await expect(page.locator('main')).toBeVisible();
    })

    test('should perform a search', async ({ page }) => {
        await page.goto('/search?q=Adam');
        await expect(page).toHaveURL('https://www.cellorepertoire.com/search?q=Adam');
        // Verify that the search results are displayed
        await expect(page.locator('main')).toBeVisible();
        // Verify that the search results contain the expected content
        await expect(page.locator('main')).toContainText('Adam');
    })

    test('a level in the URL checks the matching filter', async ({ page }) => {
    await page.goto('/cello-music?level=Professional');

    await expect(
      page.getByRole('checkbox', { name: 'Professional', exact: true })
    ).toBeChecked();
  });

    // Sends one real question, so each run costs a little on the Anthropic API. It runs in Chrome only.
    test('AI Agent is live and responsive', async ({ page, browserName }) => {
        test.skip(browserName !== 'chromium', 'One real question per run is enough');
        test.setTimeout(90_000);

        await page.goto('/');

        // Open the chat from the round button in the corner.
        await page.getByRole('button', { name: 'Ask the repertoire assistant' }).click();
        const chat = page.getByRole('dialog', { name: 'Repertoire assistant' });
        await expect(chat).toBeVisible();

        // Ask a question and wait for the site's assistant API to finish answering.
        await chat.getByLabel('Your message').fill('Suggest one beginner cello piece.');
        const replyPromise = page.waitForResponse((r) => r.url().includes('/api/assistant'));
        await chat.getByRole('button', { name: 'Send' }).click();
        const reply = await replyPromise;
        expect(reply.status()).toBe(200);
        await reply.finished();

        // The "Thinking…" dots go away, no error shows, and a reply appears after the question.
        const log = chat.locator('[aria-live="polite"]');
        await expect(log.locator('.animate-bounce')).toHaveCount(0, { timeout: 60_000 });
        await expect(chat.getByRole('alert')).toHaveCount(0);
        const bubbles = log.locator(':scope > div');
        await expect(bubbles).toHaveCount(3); // greeting, question, reply
        await expect(bubbles.last()).not.toBeEmpty();
    });
