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
  film_title: "Harbor Line",
  film_year: 2024,
  budget_tier: "low",
  credits: [
    {
      name: "Mara Chen",
      role: "director",
      job_title: "Director",
    },
    {
      name: "Devon Reyes",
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
    route.fulfill({ json: MOCK_NOTE_DETAIL });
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
}

test("Browse page renders featured lead, switches views & theme, and shows honest empty search state", async ({
  page,
}) => {
  await setupApiMocks(page);
  await page.goto("/");

  await expect(page.getByRole("heading", { name: "How real crews solved the scene." })).toBeVisible();
  await expect(page.getByText("Fixing Booming Corridor Echo Without ADR")).toBeVisible();

  // Verify the featured lead renders a real loaded cover image (not an empty box).
  const coverImg = page.locator("article img").first();
  await expect(coverImg).toBeVisible();
  const loadedWidth = await coverImg.evaluate((el: HTMLImageElement) => el.naturalWidth);
  expect(loadedWidth).toBeGreaterThan(0);

  // Switch List and Contact Sheet views
  await page.getByRole("button", { name: "List", exact: true }).click();
  await expect(page.getByRole("button", { name: "List", exact: true })).toHaveAttribute(
    "aria-pressed",
    "true"
  );
  await page.getByRole("button", { name: "Contact Sheet", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Contact Sheet", exact: true })
  ).toHaveAttribute("aria-pressed", "true");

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

test("Submit shows auth gate when signed out, and full call sheet when signed in", async ({
  page,
}) => {
  test.setTimeout(60_000);
  await setupApiMocks(page);
  await page.goto("/submit");

  // Signed-out visitors see the Stitch auth gate with direct /login links.
  await expect(page.getByRole("heading", { name: "Sign in to submit a Scene Note" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Sign in", exact: true }).first()).toHaveAttribute(
    "href",
    /\/login/
  );

  // Seed a mock session in sessionStorage to exercise the signed-in call-sheet studio.
  await page.route("**/api/me", (route) =>
    route.fulfill({
      json: {
        user_id: "user-1",
        email: "devon@example.org",
        role: "curator",
        verified_person_id: null,
      },
    })
  );
  await page.addInitScript(() => {
    window.sessionStorage.setItem(
      "cinerata.auth.session",
      JSON.stringify({
        email: "devon@example.org",
        displayName: "Devon Reyes",
        role: "curator",
        accessToken: "mock-token",
        refreshToken: null,
        expiresAt: Date.now() + 3600_000,
      })
    );
  });
  await page.reload();

  await page.getByRole("combobox", { name: "Search or add film" }).click();
  const searchBox = page.getByPlaceholder("Type a film title...");
  await searchBox.fill("Harbor");
  await expect(page.getByText("Harbor Line")).toBeVisible();
  await expect(page.getByText(/Add unlisted film/i)).toBeVisible();
  await page.keyboard.press("Escape");

  // Upload oversized image (> 15 MB) and verify plain-English error before presign
  const oversized = {
    name: "huge_still.png",
    mimeType: "image/png",
    buffer: Buffer.alloc(16 * 1024 * 1024, 1),
  };
  await page
    .locator('input[type="file"][aria-label="Upload photos, frames, or short clips"]')
    .setInputFiles(oversized);
  await expect(
    page.getByRole("alert").filter({ hasText: "Images up to 15 MB; clips and voice notes up to 50 MB." })
  ).toBeVisible();
});

test("Login page renders Sign In and Create Account tabs and validates empty submit", async ({
  page,
}) => {
  await setupApiMocks(page);
  await page.goto("/login");

  await expect(
    page.getByRole("heading", { name: "Sign in to contribute to Cinerata." })
  ).toBeVisible();
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(
    page.getByRole("alert").filter({ hasText: "Enter both your email address and password" })
  ).toBeVisible();

  await page.getByRole("tab", { name: "Create Account" }).click();
  await expect(page.getByLabel(/Display Name/i)).toBeVisible();
});

test("Note breakdown renders 4 sections and Before/After slider responds to ArrowRight", async ({
  page,
}) => {
  await setupApiMocks(page);
  await page.goto("/notes/fixing-corridor-echo");

  await expect(page.getByRole("heading", { name: /01 \/ Problem/i })).toBeVisible();
  await expect(page.getByRole("heading", { name: /02 \/ What Failed/i })).toBeVisible();
  await expect(page.getByRole("heading", { name: /03 \/ How We Fixed It/i })).toBeVisible();
  await expect(page.getByRole("heading", { name: /04 \/ Lesson/i })).toBeVisible();

  const slider = page.getByRole("slider", { name: /Compare before and after frames/i });
  await expect(slider).toHaveAttribute("aria-valuenow", "50");
  await slider.focus();
  await page.keyboard.press("ArrowRight");
  await expect(slider).toHaveAttribute("aria-valuenow", "55");
});

test("Mobile 375px viewport has zero horizontal overflow across core routes", async ({
  page,
}) => {
  await setupApiMocks(page);
  await page.setViewportSize({ width: 375, height: 812 });

  for (const route of ["/", "/notes/fixing-corridor-echo", "/submit", "/login", "/guide", "/guide/lighting"]) {
    await page.goto(route);
    await page.waitForLoadState("networkidle");
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth
    );
    expect(overflow, `Horizontal overflow on ${route}`).toBeLessThanOrEqual(0);
  }
});
