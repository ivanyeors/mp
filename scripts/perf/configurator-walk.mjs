/** Answers a configurator the way a guest would, one step at a time. */
export const stepOf = (page) => page.locator("[data-step]").first().getAttribute("data-step");

export async function dismissNotice(page) {
  await page.locator("[data-visit-notice]").getByRole("button", { name: "Got it" }).click({ timeout: 5000 }).catch(() => {});
}

function answersFor(page, given) {
  const question = (heading) => page.locator("div.space-y-2").filter({ has: page.getByText(heading, { exact: true }) }).last();
  const pressTab = (heading, name) => question(heading).getByRole("tab", { name, exact: true }).click();
  const pressIn = (heading, index = 0) => question(heading).locator("button").nth(index).click();
  const measure = (value) => page.locator('input[inputmode="decimal"]').first().fill(value);
  return {
    name: async () => {
      await page.locator("#mp-name").fill("Lab Visitor");
      const email = page.locator("#mp-email");
      if (await email.count()) await email.fill("lab-visitor@example.com");
    },
    age: async () => {
      await pressIn("Age group", 1);
      await pressIn("Gender", 1);
    },
    health: async () => {
      await pressIn("Blood Pressure levels");
      await pressTab("Ear discomfort during side sleep?", "No");
      await pressIn("Bed firmness");
      await pressTab("Acid Reflux?", "No");
      await pressIn("I experience one of the following during/after sleep");
      await pressIn("I'm a");
      await pressTab("Do you use bolsters to sleep?", given.usesBolster ? "Yes" : "No");
    },
    "shoulder-length": () => measure("17"),
    "neck-to-back": () => measure("3"),
    "head-to-back": () => measure("2"),
    "neck-length": () => measure("4"),
    height: () => page.locator('input[placeholder^="e.g."]').first().fill("67"),
    "sleep-position": () => page.getByRole("button", { name: /Side sleeper/ }).click(),
  };
}

// The dock's own "Customise" can still be fading out on any other step.
const forwardFrom = (step) =>
  step === "welcome" ? /^(Get Started|Customise)$/ : step === "photos" ? /^(Continue|Customise)$/ : /^(Continue|Get Recommendation)$/;

/** Walks on from the step on screen until `until`, and gives the steps seen. */
export async function walk(page, { until = "preview", pause = 700, onStep, ...given } = {}) {
  const answers = answersFor(page, given);
  const seen = [];
  for (;;) {
    const at = await stepOf(page);
    seen.push(at);
    if (at === until) return seen;
    await answers[at]?.();
    await onStep?.(at);
    const forward = page.getByRole("button", { name: forwardFrom(at) }).filter({ visible: true });
    const next = at === "welcome" ? forward.first() : forward.last();
    await next.click({ timeout: 20000 }).catch(async () => {
      const names = await page.getByRole("button").filter({ visible: true }).allInnerTexts();
      throw new Error(`stuck on ${at}; buttons: ${JSON.stringify(names)}`);
    });
    await page.waitForFunction((was) => document.querySelector("[data-step]")?.getAttribute("data-step") !== was, at, { timeout: 60000 });
    await page.waitForTimeout(pause);
  }
}
