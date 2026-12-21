import fs from "fs";
import path from "path";
import { setImmediate } from "timers";
import { App } from "@modelcontextprotocol/ext-apps";

jest.mock("@modelcontextprotocol/ext-apps", () => ({
  App: jest.fn(),
  PostMessageTransport: jest.fn(),
  applyDocumentTheme: jest.fn(),
  applyHostStyleVariables: jest.fn(),
  applyHostFonts: jest.fn(),
}));

const html = fs.readFileSync(
  path.join(process.cwd(), "mcp-widget/embed.html"),
  "utf8"
);

describe("MCP widget full screen button", () => {
  let app;
  let button;
  let initialize;

  beforeEach(() => {
    jest.useFakeTimers();
    document.body.innerHTML = html.match(/<body>([\s\S]*)<\/body>/)[1];
    document.body.className = "";
    button = document.getElementById("maximize-btn");
    jest.spyOn(window, "parent", "get").mockReturnValue({});
    jest.spyOn(console, "info").mockImplementation(() => {});
    jest.spyOn(console, "warn").mockImplementation(() => {});
    jest.spyOn(document, "addEventListener").mockImplementation((event, fn) => {
      if (event === "DOMContentLoaded") initialize = fn;
    });
    app = {
      connect: jest.fn(async () => {
        app.ontoolresult({ structuredContent: { tasks: [] } });
      }),
      getHostContext: jest.fn(() => ({
        displayMode: "inline",
        availableDisplayModes: ["inline", "fullscreen"],
      })),
      getHostCapabilities: jest.fn(),
      requestDisplayMode: jest.fn(async ({ mode }) => ({ mode })),
    };
    App.mockImplementation(() => app);
    jest.isolateModules(() => {
      require("../mcp-widget/src/main");
    });
  });

  afterEach(() => {
    jest.clearAllTimers();
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  async function click() {
    button.click();
    await new Promise(setImmediate);
  }

  it("enters and exits full screen using the host API", async () => {
    expect(button).not.toBeVisible();
    await initialize();
    expect(button).toBeVisible();

    await click();
    expect(app.requestDisplayMode).toHaveBeenLastCalledWith({
      mode: "fullscreen",
    });
    expect(button).toHaveAttribute("aria-label", "Exit full screen");
    expect(document.body).toHaveClass("fullscreen");

    await click();
    expect(app.requestDisplayMode).toHaveBeenLastCalledWith({ mode: "inline" });
    expect(button).toHaveAttribute("aria-label", "Full screen");
    expect(document.body).not.toHaveClass("fullscreen");
  });

  it("initializes from full screen and follows host changes", async () => {
    app.getHostContext.mockReturnValue({
      displayMode: "fullscreen",
      availableDisplayModes: ["inline", "fullscreen"],
    });
    await initialize();
    expect(button).toHaveAttribute("aria-label", "Exit full screen");

    app.onhostcontextchanged({ displayMode: "inline" });
    expect(button).toHaveAttribute("aria-label", "Full screen");
    expect(button).toBeVisible();
    expect(document.body).not.toHaveClass("fullscreen");

    app.onhostcontextchanged({ availableDisplayModes: ["inline"] });
    expect(button).not.toBeVisible();
  });

  it("hides the control when the host does not support full screen", async () => {
    app.getHostContext.mockReturnValue({
      displayMode: "inline",
      availableDisplayModes: ["inline"],
    });
    await initialize();
    expect(button).not.toBeVisible();
    await click();
    expect(app.requestDisplayMode).not.toHaveBeenCalled();
  });

  it("does not show a nonfunctional button in standalone demo mode", async () => {
    jest.spyOn(window, "parent", "get").mockReturnValue(window);
    jest.isolateModules(() => {
      require("../mcp-widget/src/main");
    });
    await initialize();
    expect(button).not.toBeVisible();
    expect(app.connect).not.toHaveBeenCalled();
  });

  it("prevents duplicate requests while a display change is pending", async () => {
    let resolve;
    app.requestDisplayMode.mockReturnValue(
      new Promise((done) => {
        resolve = done;
      })
    );
    await initialize();
    button.click();
    expect(button).toBeDisabled();
    button.click();
    expect(app.requestDisplayMode).toHaveBeenCalledTimes(1);

    resolve({ mode: "fullscreen" });
    await new Promise(setImmediate);
    expect(button).toBeEnabled();
    expect(button).toHaveAttribute("aria-label", "Exit full screen");
  });

  it("shows request failures without changing the display state", async () => {
    app.requestDisplayMode.mockRejectedValue(new Error("Host error"));
    await initialize();
    await click();
    expect(app.requestDisplayMode).toHaveBeenCalledWith({ mode: "fullscreen" });
    expect(document.getElementById("error-msg")).toHaveTextContent(
      "Could not change the full screen mode."
    );
    expect(button).toHaveAttribute("aria-label", "Full screen");
    expect(button).toBeEnabled();
  });

  it("uses the actual mode and reports when the host declines full screen", async () => {
    app.requestDisplayMode.mockResolvedValue({ mode: "inline" });
    await initialize();
    await click();
    expect(app.requestDisplayMode).toHaveBeenCalledWith({ mode: "fullscreen" });
    expect(document.getElementById("error-msg")).toHaveTextContent(
      "The host could not change the full screen mode."
    );
    expect(button).toHaveAttribute("aria-label", "Full screen");
    expect(document.body).not.toHaveClass("fullscreen");
  });
});
