export function getBaseUrl() {
  return window.location.hostname === "taskmeow.com"
    ? "https://taskmeow.com"
    : "https://dev.taskmeow.com";
}

const baseUrl = getBaseUrl();
if (baseUrl === "https://dev.taskmeow.com") {
  console.warn("***Int Mode is for local development only!!!***");
  console.warn(
    `Base URL is set to ${baseUrl}. Messages and adaptive cards sent with this URL will not work in production.`
  );
}
