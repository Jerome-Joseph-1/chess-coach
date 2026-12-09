import { expect, test, type Page } from '@playwright/test';
import { tapSquares } from './board';
import fixture from './decks.fixture.json' with { type: 'json' };

// Two cards of the Italian's move-4 deck, graded by pipeline/decks.py: after 3...Bc5 (4.c3 best) and after
// 3...Nd4, where 4.Nxe5 walks into ...Qg5 and 4.c3, right against 3...Bc5, is a mistake.
const FIXTURE = JSON.stringify(fixture);

test.use({ serviceWorkers: 'block' });

test.beforeEach(async ({ page }) => {
  await page.route('**/content/decks/italian.json', (route) => route.fulfill({ contentType: 'application/json', body: FIXTURE }));
  // Shuffles keep their order, so the cards come in the fixture's order.
  await page.addInitScript(() => {
    Math.random = () => 0.999999;
  });
});

const bubble = (page: Page) => page.locator('.coach-bubble').first();
const next = (page: Page) => page.getByRole('button', { name: 'Next', exact: true });

test('the Course tab lists the opening\'s variation decks', async ({ page }) => {
  await page.goto('./#/course');
  const section = page.getByRole('region', { name: 'Italian Game variation decks' });
  await expect(section).toBeVisible();
  const row = section.getByRole('link', { name: /Move 4/ });
  await expect(row).toContainText('2 replies, 2 different answers');
  await expect(row).toContainText('New');
  await row.click();
  await expect(page.getByRole('heading', { name: 'Italian Game: Move 4', level: 1 })).toBeVisible();
});

test('teaches each new reply, then asks them: right, wrong with why, and the miss again', async ({ page }) => {
  await page.goto('./#/deck/italian/move-4');

  // Taught: the best move with its arrow, why it is best, and the arrow's move is the only one taken.
  await expect(page.getByText('New variation').first()).toBeVisible();
  await expect(bubble(page)).toContainText('Against 3...Bc5: 4.c3');
  await expect(bubble(page)).toContainText('4.c3 prepares d4');
  await expect(page.locator('.cm-chessboard .arrow-best')).toHaveCount(1);
  await tapSquares(page, 'f3', 'g5');
  await expect(bubble(page)).toContainText('Not that one: play 4.c3');
  await tapSquares(page, 'c2', 'c3');
  await expect(bubble(page)).toContainText('Learned');

  // The second reply: what not to play, the move that belongs to 3...Bc5 first, then the trap.
  await expect(bubble(page)).toContainText('Against 3...Nd4: 4.Nxd4', { timeout: 10_000 });
  await expect(bubble(page)).toContainText('Not 4.c3. It is the move against 3...Bc5.');
  await expect(bubble(page)).toContainText('Not 4.Nxe5. 4.Nxe5 walks into the trap');
  await tapSquares(page, 'f3', 'd4');
  await expect(bubble(page)).toContainText('Learned');

  // Asked: right, then wrong. The board keeps its size from card to card, and no tick stays from the last answer.
  await expect(bubble(page)).toContainText('They played 3...Bc5', { timeout: 10_000 });
  await expect(page.getByText('1 of 2')).toBeVisible();
  await expect(page.locator('.board-overlay .overlay-badge')).toHaveCount(0);
  const boardWidth = () => page.locator('.board-host').evaluate((el) => el.getBoundingClientRect().width);
  const askWidth = await boardWidth();
  await tapSquares(page, 'c2', 'c3');
  await expect(bubble(page)).toContainText('Right');
  expect(await boardWidth()).toBe(askWidth);
  await expect(bubble(page)).toContainText('They played 3...Nd4', { timeout: 10_000 });
  await expect(page.locator('.board-overlay .overlay-badge')).toHaveCount(0);
  await tapSquares(page, 'f3', 'e5');
  await expect(bubble(page)).toContainText('Not this one');
  await expect(bubble(page)).toContainText('4.Nxe5?');
  await expect(bubble(page)).toContainText('walks into the trap');
  await expect(bubble(page)).toContainText('Play 4.Nxd4.');
  await next(page).click();

  // The miss comes back before the session ends.
  await expect(page.getByText('Once more')).toBeVisible();
  await tapSquares(page, 'f3', 'd4');
  await expect(bubble(page)).toContainText('Right');

  await expect(page.getByRole('heading', { name: '1 of 2' })).toBeVisible({ timeout: 10_000 });
  await expect(page.getByText('You learned 2 new ones')).toBeVisible();
  await expect(page.getByText('To review')).toBeVisible();
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('cc.progress.v1')!).decks['italian/move-4']);
  expect(Object.values(saved).map((c) => (c as { box: number }).box)).toEqual([0, 0]);
});

test('Show me gives the move away and puts the card back in the deck', async ({ page }) => {
  await page.goto('./#/deck/italian/move-4');
  await tapSquares(page, 'c2', 'c3');
  await tapSquares(page, 'f3', 'd4');
  await expect(bubble(page)).toContainText('They played 3...Bc5', { timeout: 10_000 });
  await page.getByRole('button', { name: 'Show me' }).click();
  await expect(bubble(page)).toContainText('Here it is');
  await expect(page.locator('.cm-chessboard .arrow-best')).toHaveCount(1);
  // A second tap meant for Next lands where "Show me" will be: it must not give the next card away.
  const spot = (await next(page).boundingBox())!;
  await page.mouse.click(spot.x + spot.width / 2, spot.y + spot.height / 2);
  await page.mouse.click(spot.x + spot.width / 2, spot.y + spot.height / 2);
  await expect(bubble(page)).toContainText('They played 3...Nd4');
  await expect(page.getByText('Here it is')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Show me' })).toBeVisible();
  await tapSquares(page, 'f3', 'd4');
  await expect(bubble(page)).toContainText('Right');
  await expect(page.getByText('Once more')).toBeVisible({ timeout: 10_000 });
  await expect(bubble(page)).toContainText('They played 3...Bc5');
});

test('the engine shows one line, as arrows, from the card\'s position, and hands the card back', async ({ page }) => {
  // The engine's first load and one search.
  test.setTimeout(90_000);
  await page.goto('./#/deck/italian/move-4');
  await expect(bubble(page)).toContainText('Against 3...Bc5: 4.c3');
  await page.getByRole('button', { name: 'Analyse' }).click();

  const analysis = page.getByRole('region', { name: 'Analysis' });
  await expect(analysis).toBeVisible();
  await expect(analysis.locator('.analysis-row')).toHaveCount(1, { timeout: 30_000 });
  const arrows = page.locator('.cm-chessboard .arrow-best, .cm-chessboard .arrow-threat');
  await expect.poll(() => arrows.count(), { timeout: 10_000 }).toBeGreaterThanOrEqual(2);
  expect(await arrows.count()).toBeLessThanOrEqual(3);

  await page.getByRole('button', { name: 'Back to the card' }).click();
  await expect(bubble(page)).toContainText('Against 3...Bc5: 4.c3');
  await tapSquares(page, 'c2', 'c3');
  await expect(bubble(page)).toContainText('Learned');
  // Answered: the engine is offered beside Next.
  await expect(page.getByRole('button', { name: 'Analyse' })).toBeVisible();
});

test('the openings learnt from decks alone have their own row on the Course tab', async ({ page }) => {
  await page.goto('./#/course');
  await page.getByRole('group', { name: 'More openings' }).getByRole('button', { name: /Najdorf/ }).click();
  await expect(page.getByRole('heading', { name: 'Sicilian Najdorf variation decks' })).toBeVisible();
  await expect(page.getByRole('heading', { name: /Italian Game lessons/i })).toHaveCount(0);
  await page.getByRole('group', { name: 'Opening' }).getByRole('button', { name: /Italian/ }).click();
  await expect(page.getByRole('heading', { name: 'Italian Game variation decks' })).toBeVisible();
});
