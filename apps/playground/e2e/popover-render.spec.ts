import { expect, test } from "@playwright/test";
import { box, description, openFixture, popover, settle } from "./harness";

test.beforeEach(async ({ page }) => {
  await openFixture(page);
});

test.describe("popover render", () => {
  test("repositions when mounted content grows after the popover is placed", async ({ page }) => {
    await page.evaluate(() => {
      window.tour = window.driverjs.driver({
        animate: false,
        steps: [
          {
            element: "#field",
            popover: {
              title: "Later",
              side: "top",
              // like a framework that renders on its own schedule
              render: container => {
                container.textContent = "Loading…";
                const timer = setTimeout(() => {
                  container.innerHTML = `<div id="late" style="height: 160px">Loaded</div>`;
                }, 100);

                return () => clearTimeout(timer);
              },
            },
          },
        ],
      });
      window.tour.drive();
    });
    await expect(description(page)).toHaveText("Loading…");

    await expect(page.locator("#late")).toBeVisible();
    await settle(page);

    const field = await box(page.locator("#field"));
    const placed = await box(popover(page));
    // grown in place it would cover the field; placed again it sits clear of it on some side
    const isClear =
      placed.y + placed.height <= field.y ||
      placed.y >= field.y + field.height ||
      placed.x + placed.width <= field.x ||
      placed.x >= field.x + field.width;
    expect(isClear).toBe(true);
  });
});
