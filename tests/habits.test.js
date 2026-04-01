const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");
const { JSDOM } = require("jsdom");

const INDEX_PATH = path.join(__dirname, "..", "index.html");

function readIndexHtml() {
  return fs.readFileSync(INDEX_PATH, "utf8");
}

function createDom({ seedLocalStorage } = {}) {
  const html = readIndexHtml();

  const dom = new JSDOM(html, {
    url: "http://localhost/",
    runScripts: "dangerously",
    resources: "usable",
    pretendToBeVisual: true,
    beforeParse(window) {
      // Ensure localStorage exists and can be seeded before inline scripts run.
      if (seedLocalStorage) {
        for (const [k, v] of Object.entries(seedLocalStorage)) {
          window.localStorage.setItem(k, v);
        }
      }
    },
  });

  return dom;
}

async function waitFor(conditionFn, { timeoutMs = 2000, stepMs = 10 } = {}) {
  const started = Date.now();
  // eslint-disable-next-line no-constant-condition
  while (true) {
    if (conditionFn()) return;
    if (Date.now() - started > timeoutMs) {
      throw new Error("Timed out waiting for condition");
    }
    await new Promise((r) => setTimeout(r, stepMs));
  }
}

function click(window, el) {
  el.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
}

function submitForm(window, formEl) {
  formEl.dispatchEvent(new window.Event("submit", { bubbles: true, cancelable: true }));
}

async function run() {
  // Smoke: app elements exist
  {
    const dom = createDom();
    const { document } = dom.window;

    await waitFor(() => document.getElementById("habitList") && document.getElementById("habitInput"));

    assert.ok(document.querySelector("h1")?.textContent?.includes("Мои привычки"));
    assert.ok(document.getElementById("addHabitForm"));
    assert.ok(document.getElementById("habitList"));
    dom.window.close();
  }

  // Add habit -> card appears
  {
    const dom = createDom({ seedLocalStorage: { "habits.v1": "[]" } });
    const { window } = dom;
    const { document } = window;

    await waitFor(() => document.querySelector("#habitList"));

    const list = document.getElementById("habitList");
    const form = document.getElementById("addHabitForm");
    const input = document.getElementById("habitInput");

    assert.equal(list.querySelectorAll(".habit-card").length, 0);

    input.value = "Сделать зарядку";
    submitForm(window, form);

    await waitFor(() => list.querySelectorAll(".habit-card").length === 1);
    assert.ok(list.textContent.includes("Сделать зарядку"));
    dom.window.close();
  }

  // Toggle done -> class changes
  {
    const dom = createDom({ seedLocalStorage: { "habits.v1": "[]" } });
    const { window } = dom;
    const { document } = window;

    await waitFor(() => document.querySelector("#habitList"));

    const list = document.getElementById("habitList");
    const form = document.getElementById("addHabitForm");
    const input = document.getElementById("habitInput");

    input.value = "Прочитать 5 страниц";
    submitForm(window, form);

    await waitFor(() => list.querySelectorAll(".habit-card").length === 1);
    const card = list.querySelector(".habit-card");
    assert.ok(card);
    assert.equal(card.classList.contains("is-done"), false);

    const toggleBtn = card.querySelector('button[data-action="toggle"]');
    assert.ok(toggleBtn);
    click(window, toggleBtn);

    await waitFor(() => list.querySelector(".habit-card")?.classList.contains("is-done") === true);
    dom.window.close();
  }

  // Delete -> card removed
  {
    const dom = createDom({ seedLocalStorage: { "habits.v1": "[]" } });
    const { window } = dom;
    const { document } = window;

    await waitFor(() => document.querySelector("#habitList"));

    const list = document.getElementById("habitList");
    const form = document.getElementById("addHabitForm");
    const input = document.getElementById("habitInput");

    input.value = "Медитация 5 минут";
    submitForm(window, form);
    await waitFor(() => list.querySelectorAll(".habit-card").length === 1);

    const card = list.querySelector(".habit-card");
    const delBtn = card.querySelector('button[data-action="delete"]');
    click(window, delBtn);

    await waitFor(() => list.querySelectorAll(".habit-card").length === 0);
    dom.window.close();
  }

  // Persistence: saved JSON restores on next load
  {
    const dom1 = createDom({ seedLocalStorage: { "habits.v1": "[]" } });
    const { window: w1 } = dom1;
    const d1 = w1.document;

    await waitFor(() => d1.querySelector("#habitList"));

    d1.getElementById("habitInput").value = "Пить воду";
    submitForm(w1, d1.getElementById("addHabitForm"));
    await waitFor(() => d1.querySelectorAll(".habit-card").length === 1);

    // Capture what app stored
    const saved = w1.localStorage.getItem("habits.v1");
    assert.ok(saved && saved.includes("Пить воду"));
    dom1.window.close();

    // New load should render from saved storage
    const dom2 = createDom({ seedLocalStorage: { "habits.v1": saved } });
    const { document: d2 } = dom2.window;
    await waitFor(() => d2.querySelector("#habitList"));
    await waitFor(() => d2.querySelectorAll(".habit-card").length >= 1);
    assert.ok(d2.body.textContent.includes("Пить воду"));
    dom2.window.close();
  }

  console.log("All tests passed.");
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});

