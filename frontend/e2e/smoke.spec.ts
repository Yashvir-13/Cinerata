import { expect, test, type Page } from "@playwright/test";

// Minimal 1x1 PNG data URI for mocking stills and Before/After frames cleanly offline.
const MOCK_PNG_DATA =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+X2mQAAAAASUVORK5CYII=";

const MOCK_NOTES = [
  {
    id: "note-1",
    slug: "fixing-corridor-echo",
    title: "Fixing Booming Corridor Echo Without ADR",
    department: "sound",
    problem:
      "Moving blankets clamped just outside frame killed most of the concrete terminal echo before the boom mic heard it.",
    tags: ["echo", "boom", "low-budget"],
    film_title: "Harbor Line",
    film_year: 2024,
    budget_tier: "low",
    cover_url: MOCK_PNG_DATA,
    cover_is_poster: false,
    quote_count: 4,
    media_count: 3,
    submitted_by_kind: "filmmaker",
    contributor_verified: true,
    published_at: "2026-12-10T10:00:00Z",
  },
  {
    id: "note-2",
    slug: "one-clamp-lamp-kitchen",
    title: "Lighting a Night Kitchen With One Clamp Lamp",
    department: "lighting",
    problem:
      "Bounced a warm LED bulb off unbleached muslin above the table so both faces stayed soft.",
    tags: ["one-lamp", "night"],
    film_title: "Two Chairs",
    film_year: 2025,
    budget_tier: "no_budget",
    cover_url: MOCK_PNG_DATA,
    cover_is_poster: false,
    quote_count: 2,
    media_count: 2,
    submitted_by_kind: "community",
    contributor_verified: false,
    published_at: "2026-12-08T10:00:00Z",
  },
];

const MOCK_NOTE_DETAIL = {
  id: "note-1",
  slug: "fixing-corridor-echo",
  title: "Fixing Booming Corridor Echo Without ADR",
  department: "sound",
  problem: "Every line bounced off the poured-concrete corridor walls.",
  failed_attempt: "Hidden lavaliers under wool coats caused heavy cloth rustle.",
  fix: "Tightened to a 40mm lens and placed four moving blankets on C-stands outside frame.",
  lesson: "Treat hard locations on set before trying to rescue dialogue in post.",
  tags: ["echo", "boom"],
  quotes: [
    {
      quote: "It sounded like two people arguing inside an empty swimming pool.",
      start_ms: 134_000,
      verified: true,
    },
  ],
  media: [
    {
      storage_key: MOCK_PNG_DATA,
      kind: "before",
      caption: "28mm wide raw test",
      start_ms: 134_000,
    },
    {
      storage_key: MOCK_PNG_DATA,
      kind: "after",
      caption: "40mm with blanket baffles",
      start_ms: 350_000,
    },
  ],
  source_type: "url",
  source_url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
  status: "published",
  submitted_by_kind: "filmmaker",
  submitted_by_name: "Devon Reyes",
  contributor_verified: true,
  film_id: "film-1",
  film_title: "Harbor Line",
  film_year: 2024,
  budget_tier: "low",
  credits: [
    {
      name: "Mara Chen",
      person_id: "person-1",
      role: "director",
      job_title: "Director",
    },
    {
      name: "Devon Reyes",
      person_id: "person-2",
      role: "sound",
      job_title: "Production Sound Mixer",
    },
  ],
  published_at: "2026-12-10T10:00:00Z",
  created_at: "2026-12-09T10:00:00Z",
};

async function setupApiMocks(page: Page) {
  await page.route("**/api/departments", (route) =>
    route.fulfill({ json: { sound: 1, lighting: 1 } })
  );

  await page.route("**/api/notes?**", (route) => {
    route.fulfill({ json: MOCK_NOTES });
  });

  await page.route("**/api/notes", (route) => {
    route.fulfill({ json: MOCK_NOTES });
  });

  await page.route("**/api/notes/fixing-corridor-echo", (route) => {
    route.fulfill({
      json: {
        ...MOCK_NOTE_DETAIL,
        next_note: {
          slug: "one-clamp-lamp-kitchen",
          title: "Lighting a Night Kitchen With One Clamp Lamp",
          film_title: "Two Chairs",
        },
      },
    });
  });

  await page.route("**/api/films", (route) => {
    route.fulfill({
      json: [
        {
          id: "film-1",
          tmdb_id: 101,
          title: "Harbor Line",
          year: 2024,
          poster_url: MOCK_PNG_DATA,
          backdrop_url: MOCK_PNG_DATA,
          budget_tier: "low",
          note_count: 1,
        },
      ],
    });
  });

  await page.route("**/api/people", (route) => {
    route.fulfill({
      json: [
        {
          id: "person-1",
          tmdb_person_id: 55,
          name: "Mara Chen",
          profile_url: null,
          primary_role: "director",
          film_count: 1,
          note_count: 1,
        },
      ],
    });
  });

  await page.route("**/api/search?**", (route) => {
    const url = new URL(route.request().url());
    const q = (url.searchParams.get("q") || "").toLowerCase();
    if (q.includes("unmatched") || q.includes("zzzz")) {
      return route.fulfill({
        json: {
          query: url.searchParams.get("q") || "",
          results: [],
          message: "No matching scene notes yet.",
        },
      });
    }
    return route.fulfill({
      json: {
        query: url.searchParams.get("q") || "",
        results: [
          {
            scene_note_id: "note-1",
            slug: "fixing-corridor-echo",
            title: "Fixing Booming Corridor Echo Without ADR",
            department: "sound",
            film_title: "Harbor Line",
            budget_tier: "low",
            snippet: "Moving blankets killed most of the concrete echo.",
            quote: "It sounded like two people arguing inside an empty swimming pool.",
            start_ms: 134_000,
            score: 0.92,
          },
        ],
        message: null,
      },
    });
  });

  await page.route("**/api/lookup/films?**", (route) => {
    route.fulfill({
      json: {
        items: [
          {
            tmdb_id: 101,
            title: "Harbor Line",
            year: 2024,
            poster_url: null,
            source: "tmdb",
          },
        ],
        source_warning: null,
      },
    });
  });

  await page.route("**/api/lookup/films/101/credits", (route) => {
    route.fulfill({
      json: {
        items: [
          {
            tmdb_person_id: 55,
            name: "Mara Chen",
            role: "director",
            job_title: "Director",
          },
        ],
        source_warning: null,
      },
    });
  });

  await page.route("**/api/films/film-1", (route) => {
    route.fulfill({
      json: {
        id: "film-1",
        tmdb_id: 101,
        title: "Harbor Line",
        year: 2024,
        poster_url: null,
        budget_tier: "low",
        credits: [
          {
            person_id: "person-1",
            name: "Mara Chen",
            role: "director",
            job_title: "Director",
            character_name: null,
          },
        ],
        notes: [
          {
            id: "note-1",
            slug: "fixing-corridor-echo",
            title: "Fixing Booming Corridor Echo Without ADR",
            department: "sound",
          },
        ],
      },
    });
  });

  await page.route("**/api/people/person-1", (route) => {
    route.fulfill({
      json: {
        id: "person-1",
        tmdb_person_id: 55,
        name: "Mara Chen",
        profile_url: null,
        credits: [
          {
            film_id: "film-1",
            film_title: "Harbor Line",
            film_year: 2024,
            role: "director",
            job_title: "Director",
          },
        ],
        notes: [
          {
            id: "note-1",
            slug: "fixing-corridor-echo",
            title: "Fixing Booming Corridor Echo Without ADR",
            department: "sound",
          },
        ],
      },
    });
  });
}

test("Browse page renders featured lead, switches views & theme, caches Back navigation, and shows honest empty search state", async ({
  page,
}) => {
  let browseNotesRequests = 0;
  await setupApiMocks(page);
  await page.route("**/api/notes?**", (route) => {
    const url = new URL(route.request().url());
    if (url.searchParams.get("limit") === "12") {
      browseNotesRequests += 1;
    }
    route.fulfill({ json: MOCK_NOTES });
  });

  await page.goto("/");

  // Spotlight carousel renders first with manual Prev/Next controls and magazine shelves.
  await expect(page.getByRole("region", { name: "Featured scene notes" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Latest Notes" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Explore by Craft" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Archive" })).toBeVisible();

  const firstArticle = page.locator("article").first();
  await expect(firstArticle).toBeVisible();
  const firstNoteHeading = firstArticle.locator("h1, h2, h3").first();
  const firstTitle = (await firstNoteHeading.textContent())?.trim() ?? "";
  expect(firstTitle.length).toBeGreaterThan(0);

  // Verify the featured lead renders a real loaded cover image (not an empty box).
  const coverImg = firstArticle.locator("img").first();
  await expect(coverImg).toBeVisible();
  const loadedWidth = await coverImg.evaluate((el: HTMLImageElement) => el.naturalWidth);
  expect(loadedWidth).toBeGreaterThan(0);

  // Switch List and Contact Sheet views inside Archive (Contact Sheet shows note title)
  await page.getByRole("button", { name: "List", exact: true }).click();
  await expect(page.getByRole("button", { name: "List", exact: true })).toHaveAttribute(
    "aria-pressed",
    "true"
  );
  await page.getByRole("button", { name: "Contact Sheet", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Contact Sheet", exact: true })
  ).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByText(firstTitle).first()).toBeVisible();

  // Navigate to a note and back — TanStack Query cache should prevent redundant Browse /api/notes GET
  const requestsBeforeNav = browseNotesRequests;
  const firstHref = await page.locator("article a").first().getAttribute("href");
  await page.locator("article a").first().click();
  await expect(page).toHaveURL(new RegExp(`${firstHref}$`));
  await expect(page.getByRole("heading", { name: "Problem", exact: true })).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(/\/(\?.*)?$/);
  await expect(page.getByText(firstTitle).first()).toBeVisible();
  expect(browseNotesRequests).toBe(requestsBeforeNav);

  // Toggle theme cleanly (View Transition commits asynchronously)
  const themeBtn = page.getByRole("button", { name: /Switch to (dark|light) mode/i });
  const initialLabel = await themeBtn.getAttribute("aria-label");
  await themeBtn.click();
  await expect(themeBtn).not.toHaveAttribute("aria-label", initialLabel ?? "");
  await expect(page.locator("html")).toHaveClass(/dark|light/);

  // Honest empty search state
  const searchInput = page.getByRole("searchbox");
  await searchInput.fill("zzzz-unmatched-problem");
  await searchInput.press("Enter");
  await expect(page.getByText("No matching scene notes yet.")).toBeVisible();
  await expect(page.getByRole("link", { name: "Submit a Scene Note" })).toHaveAttribute(
    "href",
    "/submit"
  );
});

test("Guide hub links to dedicated topic routes with interactive diagrams", async ({
  page,
}) => {
  await setupApiMocks(page);
  await page.goto("/guide");

  const lightingLink = page.locator('a[href="/guide/lighting"]');
  await expect(lightingLink).toBeVisible();
  await lightingLink.click();

  await expect(page).toHaveURL(/\/guide\/lighting$/);
  await expect(page.getByRole("heading", { name: "Shaping Light & Contrast" })).toBeVisible();

  // Toggle Key lamp off and back on
  const keyBtn = page.getByRole("button", { name: "key", exact: true });
  await expect(keyBtn).toHaveAttribute("aria-pressed", "true");
  await keyBtn.click();
  await expect(keyBtn).toHaveAttribute("aria-pressed", "false");
});

test("Submit shows clean auth gate when signed out", async ({ page }) => {
  await setupApiMocks(page);
  await page.goto("/submit");

  // Signed-out visitors see a clean single card with direct /login links.
  await expect(page.getByRole("heading", { name: "Sign in to submit a Scene Note" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Sign in", exact: true }).first()).toHaveAttribute(
    "href",
    /\/login/
  );
  await expect(page.getByText("PRODUCTION CALL SHEET")).toHaveCount(0);
});

test("Login page renders clean centered card without role explainer and supports forgot password", async ({
  page,
}) => {
  await setupApiMocks(page);
  await page.goto("/login");

  await expect(page.getByRole("heading", { name: "Sign in", exact: true })).toBeVisible();
  await expect(page.getByText("Account Roles")).toHaveCount(0);
  await expect(page.getByText("01 / Reader")).toHaveCount(0);

  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(
    page.getByRole("alert").filter({ hasText: "Enter your email address" })
  ).toBeVisible();

  await page.getByRole("tab", { name: "Create account" }).click();
  await expect(page.getByLabel(/Confirm password/i)).toBeVisible();

  await page.getByRole("tab", { name: "Sign in" }).click();
  await page.getByRole("button", { name: "Forgot password?" }).click();
  await expect(
    page.getByRole("heading", { name: "Reset your password" })
  ).toBeVisible();
});

test("Note breakdown renders 4 plain sections, Copy link, dynamic title, and Before/After slider", async ({
  page,
}) => {
  await setupApiMocks(page);
  await page.goto("/notes/fixing-corridor-echo");

  await expect(page.getByRole("heading", { name: "Problem", exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "What Failed", exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "How We Fixed It", exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Lesson", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Copy link" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Copy quote with attribution" })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Adjacent scene notes" })).toBeVisible();

  const slider = page.getByRole("slider", { name: /Compare before and after frames/i });
  await expect(slider).toHaveAttribute("aria-valuenow", "50");
  await slider.focus();
  await page.keyboard.press("ArrowRight");
  await expect(slider).toHaveAttribute("aria-valuenow", "55");
});

test("Film and People pages link cleanly from Note breakdown and show credits", async ({
  page,
}) => {
  await setupApiMocks(page);
  await page.goto("/notes/fixing-corridor-echo");

  await page.locator('a[href="/films/film-1"]').first().click();
  await expect(page).toHaveURL(/\/films\/film-1$/);
  await expect(page.getByRole("heading", { name: /Harbor Line/i })).toBeVisible();

  await page.locator('a[href="/people/person-1"]').first().click();
  await expect(page).toHaveURL(/\/people\/person-1$/);
  await expect(page.getByRole("heading", { name: "Mara Chen" })).toBeVisible();
});

test("Signed-out gates render cleanly on /drafts, /review, and /account", async ({
  page,
}) => {
  await setupApiMocks(page);
  await page.goto("/drafts");
  await expect(page.getByRole("heading", { name: "Sign in to view your drafts" })).toBeVisible();

  await page.goto("/review");
  await expect(page.getByRole("heading", { name: "Curator access required" })).toBeVisible();

  await page.goto("/account");
  await expect(page.getByRole("heading", { name: "Sign in to manage your account" })).toBeVisible();
});

test("Mobile 390px viewport has no header clipping or horizontal overflow across core routes", async ({
  page,
}) => {
  await setupApiMocks(page);
  await page.setViewportSize({ width: 390, height: 844 });

  for (const route of [
    "/",
    "/films",
    "/people",
    "/notes/fixing-corridor-echo",
    "/films/film-1",
    "/people/person-1",
    "/submit",
    "/drafts",
    "/review",
    "/account",
    "/login",
    "/guide",
    "/guide/lighting",
  ]) {
    await page.goto(route);
    await page.waitForLoadState("networkidle");
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth
    );
    expect(overflow, `Horizontal overflow on ${route}`).toBeLessThanOrEqual(0);

    const menuBox = await page.getByRole("button", { name: "Open navigation menu" }).boundingBox();
    expect(menuBox, `Menu button visible on ${route}`).not.toBeNull();
    expect((menuBox?.x ?? 0) + (menuBox?.width ?? 0)).toBeLessThanOrEqual(390);
  }
});

test("Global Search dialog (⌘K), /films, and /people directories work cleanly", async ({
  page,
}) => {
  await setupApiMocks(page);
  await page.goto("/films");
  await expect(page.getByRole("heading", { name: "Films" })).toBeVisible();
  // Works whether films came from ISR server prefetch (real DB) or client API mocks.
  await expect(page.locator("article").first()).toBeVisible();

  await page.goto("/people");
  await expect(page.getByRole("heading", { name: "Crew" })).toBeVisible();
  await expect(page.locator('main a[href^="/people/"]').first()).toBeVisible();

  // Open global search dialog from header
  await page.getByRole("button", { name: /Open search/i }).click();
  const dialogInput = page.getByPlaceholder("Search notes, films, or crew...");
  await expect(dialogInput).toBeVisible();
  await dialogInput.fill("zzzz-no-such-term");
  await expect(page.getByText("No matching scene notes yet.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Submit this question" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialogInput).not.toBeVisible();
});
