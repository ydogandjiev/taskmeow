import { getBaseUrl } from "./utils";

afterEach(() => {
  jsdom.reconfigure({ url: "http://localhost/" });
});

it.each([
  ["https://dev.taskmeow.com/", "https://dev.taskmeow.com"],
  ["http://localhost:3000/", "https://dev.taskmeow.com"],
  ["https://taskmeow.com/", "https://taskmeow.com"],
])("generates public links for %s", (url, expected) => {
  jsdom.reconfigure({ url });
  expect(getBaseUrl()).toBe(expected);
});
