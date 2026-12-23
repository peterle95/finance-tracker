import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, beforeEach, expect, test } from "vitest";

const source = readFileSync(resolve("../docs/prototypes/travel-mode.html"), "utf8");

beforeEach(() => {
  const parsed = new DOMParser().parseFromString(source, "text/html");
  document.body.replaceChildren(...parsed.querySelectorAll("main, template"));
  new Function(parsed.querySelector("script")!.textContent!)();
});

afterEach(() => {
  document.body.replaceChildren();
});

function find<T extends HTMLElement>(selector: string) {
  return document.querySelector<T>(selector)!;
}

function choose(selector: string, value: string) {
  const control = find<HTMLSelectElement>(selector);
  control.value = value;
  control.dispatchEvent(new Event("change", { bubbles: true }));
}

function addCategory(device: string, type: string, name: string) {
  const form = find<HTMLFormElement>(`.${device} [data-add-category="${type}"]`);
  const field = form.elements.namedItem("name") as HTMLInputElement;
  field.value = name;
  form.requestSubmit();
}

test("sync preserves a scoped phone draft and an offline save reaches desktop on the next sync", () => {
  const category = ".phone [data-entry] [name=category]";
  const form = find<HTMLFormElement>(".phone [data-entry]");
  find<HTMLInputElement>(".phone [name=amount]").value = "12.50";
  find<HTMLInputElement>(".phone [name=date]").value = "2026-12-24";
  find<HTMLInputElement>(".phone [name=description]").value = "Offline lunch";
  choose(category, "Dining");
  find<HTMLInputElement>(".desktop [name=mode][value=Travel]").click();
  expect(find(".phone [data-mode]").textContent).toContain("Home");
  find(".phone [data-sync]").click();
  expect(find(".phone [data-mode]").textContent).toContain("Travel");
  expect(find(".phone [data-entry-scope]").textContent).toContain("This draft stays in Home");
  expect(find<HTMLSelectElement>(category).value).toBe("Dining");
  expect(find<HTMLInputElement>(".phone [name=date]").value).toBe("2026-12-24");
  form.requestSubmit();
  expect(find<HTMLSelectElement>(category).value).toBe("");
  expect(find(".phone [data-entry-scope]").textContent).toContain("Recording in Travel");
  expect(find(".desktop [data-records]").textContent).not.toContain("Offline lunch");
  find(".phone [data-sync]").click();
  expect(find(".desktop [data-records]").firstElementChild?.textContent).toMatch(/Offline lunch.*Home · Dining/);
});

test("a removed category requires a replacement without clearing any other fields", () => {
  const category = ".phone [data-entry] [name=category]";
  const amount = find<HTMLInputElement>(".phone [name=amount]");
  const date = find<HTMLInputElement>(".phone [name=date]");
  const description = find<HTMLInputElement>(".phone [name=description]");
  amount.value = "2.50";
  date.value = "2026-12-24";
  description.value = "<img src=x>";
  choose(category, "Dining");
  find(".phone [data-remove]").click();
  expect(find(".phone [data-replacement]").textContent).toContain("Choose a replacement in Home");
  expect(find<HTMLSelectElement>(category).value).toBe("");
  expect([amount.value, date.value, description.value]).toEqual(["2.50", "2026-12-24", "<img src=x>"]);
  choose(category, "Transport");
  find<HTMLFormElement>(".phone [data-entry]").requestSubmit();
  expect(find(".phone [data-records]").firstElementChild?.textContent).toMatch(/<img src=x>.*Home · Transport/);
  expect(document.querySelector("img")).toBeNull();
});

test("sync coalesces case variants only in the same scope and type, keeping the desktop name", () => {
  const category = ".phone [data-entry] [name=category]";
  const form = find<HTMLFormElement>(".phone [data-entry]");
  const amount = find<HTMLInputElement>(".phone [name=amount]");
  const description = find<HTMLInputElement>(".phone [name=description]");
  addCategory("phone", "Expense", "Case Tip");
  addCategory("phone", "Income", "Case Tip");
  addCategory("desktop", "Expense", "Case Tip");
  addCategory("desktop", "Income", "case tip");
  choose(".desktop [data-catalog-scope]", "Travel");
  addCategory("desktop", "Income", "Case Tip");

  amount.value = "2.50";
  description.value = "Offline expense";
  choose(category, "Case Tip");
  form.requestSubmit();
  find(".phone [name=type][value=Income]").click();
  amount.value = "3.50";
  description.value = "Offline income";
  choose(category, "Case Tip");
  form.requestSubmit();
  find(".phone [name=type][value=Income]").click();
  choose(category, "Case Tip");
  amount.value = "4.50";
  description.value = "Unsaved income";

  find(".desktop [name=mode][value=Travel]").click();
  find(".phone [data-sync]").click();
  expect(find(".desktop [data-category-list=Income]").textContent).toContain("Case Tip");
  choose(".desktop [data-catalog-scope]", "Home");
  const homeIncome = [...find(".desktop [data-category-list=Income]").children].map(node => node.textContent);
  expect(homeIncome.filter(name => name?.toLowerCase() === "case tip")).toEqual(["case tip"]);
  expect(find(".desktop [data-category-list=Expense]").textContent).toContain("Case Tip");
  const preview = find(".desktop [data-export]").textContent;
  expect(preview).toContain("FT-107 | 2026-12-23 | Home · Case Tip | Expense | −€2.50 | Offline expense");
  expect(preview).toContain("FT-108 | 2026-12-23 | Home · case tip | Income | +€3.50 | Offline income");
  expect(find(".phone [data-entry-scope]").textContent).toContain("This draft stays in Home");
  expect(find<HTMLSelectElement>(category).value).toBe("case tip");
  expect([amount.value, description.value]).toEqual(["4.50", "Unsaved income"]);
  expect(find(".phone [data-replacement]").textContent).toBe("");
});

test.each(["sync", "remove"])("discard clears a pinned draft after %s and starts in the synced mode", action => {
  const category = find<HTMLSelectElement>(".phone [data-entry] [name=category]");
  const amount = find<HTMLInputElement>(".phone [name=amount]");
  const date = find<HTMLInputElement>(".phone [name=date]");
  const description = find<HTMLInputElement>(".phone [name=description]");
  amount.value = "5.50";
  date.value = "2026-12-24";
  description.value = "Discard this";
  find(".phone [name=type][value=Income]").click();
  choose(".phone [data-entry] [name=category]", "Salary");
  find(".desktop [name=mode][value=Travel]").click();
  find(`.phone [data-${action}]`).click();
  expect(find(".phone [data-entry-scope]").textContent).toContain("This draft stays in Home");
  expect(category.value).toBe(action === "remove" ? "" : "Salary");
  expect([amount.value, date.value, description.value]).toEqual(["5.50", "2026-12-24", "Discard this"]);

  find(".phone [data-discard]").click();
  expect(find(".phone [data-entry-scope]").textContent).toContain("Recording in Travel");
  expect(find(".phone [data-replacement]").textContent).toBe("");
  expect(category.value).toBe("");
  expect([...category.options].some(option => option.text === "Travel · Lodging")).toBe(true);
  expect([amount.value, date.value, description.value]).toEqual(["", date.defaultValue, ""]);
  expect(find(".phone [data-records]").textContent).not.toContain("Discard this");
});
