import React from "react";
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import TaskPane from "./TaskPane";
import tasksService from "../services/tasks.service";
import * as microsoftTeams from "@microsoft/teams-js";
import { initializeIcons } from "office-ui-fabric-react";

initializeIcons();

jest.mock("../services/tasks.service");
jest.mock("@microsoft/teams-js", () => ({
  sharing: { shareWebContent: jest.fn() },
  pages: { backStack: { registerBackButtonHandler: jest.fn() } },
}));
jest.mock("./UserTile", () => () => null);

const task = { _id: "task-id", title: "Plan the release", user: "owner-id" };
const shareUrl = "https://taskmeow.com/?task=task-id&shareTag=share-token";

beforeEach(() => {
  jsdom.reconfigure({ url: "https://taskmeow.com/" });
  jest.clearAllMocks();
  Object.defineProperty(navigator, "clipboard", {
    configurable: true,
    value: { writeText: jest.fn().mockResolvedValue(undefined) },
  });
  tasksService.getShareUrl.mockResolvedValue(shareUrl);
});

afterEach(() => {
  jest.restoreAllMocks();
  jsdom.reconfigure({ url: "https://taskmeow.com/" });
});

describe("task completion", () => {
  it.each([
    ["personal", { threadId: "unused-team" }, undefined],
    ["shared", { isGroupRoute: true, threadId: "team-id" }, "team-id"],
  ])("completes a %s task in the correct scope", async (_, props, threadId) => {
    const onCloseTask = jest.fn();
    tasksService.destroy.mockResolvedValue(task);
    renderPane({ ...props, onCloseTask });
    fireEvent.click(await screen.findByRole("checkbox", { name: "Completed" }));
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => {
      expect(onCloseTask).toHaveBeenCalledWith(true);
    });
    expect(tasksService.destroy).toHaveBeenCalledWith(task._id, threadId);
  });

  it("keeps details open until completion succeeds and prevents duplicate saves", async () => {
    let finish;
    tasksService.destroy.mockReturnValue(
      new Promise((resolve) => {
        finish = resolve;
      })
    );
    const onCloseTask = jest.fn();
    renderPane({ isGroupRoute: true, threadId: "team-id", onCloseTask });
    fireEvent.click(await screen.findByRole("checkbox", { name: "Completed" }));
    const save = screen.getByRole("button", { name: "Save" });
    fireEvent.click(save);
    expect(save).toBeDisabled();
    expect(onCloseTask).not.toHaveBeenCalled();
    fireEvent.click(save);
    expect(tasksService.destroy).toHaveBeenCalledTimes(1);

    await act(async () => finish(task));
    expect(onCloseTask).toHaveBeenCalledWith(true);
  });

  it("keeps failed completion open and allows retry", async () => {
    jest.spyOn(console, "error").mockImplementation(() => {});
    tasksService.destroy
      .mockRejectedValueOnce(new Error("Permission denied"))
      .mockResolvedValueOnce(task);
    const onCloseTask = jest.fn();
    renderPane({ isGroupRoute: true, threadId: "team-id", onCloseTask });
    fireEvent.click(await screen.findByRole("checkbox", { name: "Completed" }));
    const save = screen.getByRole("button", { name: "Save" });
    fireEvent.click(save);
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Could not complete the task. Please try again."
    );
    expect(onCloseTask).not.toHaveBeenCalled();
    expect(screen.getByRole("textbox")).toHaveValue(task.title);
    expect(save).toBeEnabled();

    fireEvent.click(save);
    await waitFor(() => {
      expect(onCloseTask).toHaveBeenCalledWith(true);
    });
    expect(tasksService.destroy).toHaveBeenCalledTimes(2);
  });

  it("does not fall back to personal deletion without a shared thread", async () => {
    const onCloseTask = jest.fn();
    renderPane({ isGroupRoute: true, onCloseTask });
    fireEvent.click(await screen.findByRole("checkbox", { name: "Completed" }));
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "The channel or chat for this task is unavailable."
    );
    expect(tasksService.destroy).not.toHaveBeenCalled();
    expect(onCloseTask).not.toHaveBeenCalled();
  });
});

function renderPane(props = {}) {
  return render(<TaskPane taskId={task._id} taskList={[task]} {...props} />);
}

it("copies a personal share link and confirms success", async () => {
  renderPane();
  fireEvent.click(await screen.findByRole("button", { name: "Copy link" }));
  await waitFor(() => {
    expect(navigator.clipboard.writeText).toHaveBeenCalledWith(shareUrl);
  });
  expect(tasksService.getShareUrl).toHaveBeenCalledWith(task._id);
  expect(await screen.findByRole("status")).toHaveTextContent("Link copied.");
});

it.each(["taskmeow.ngrok.io", "taskmeow.com"])(
  "copies a group link with its channel context on %s",
  async (hostname) => {
    jsdom.reconfigure({ url: `https://${hostname}/` });
    renderPane({ isGroupRoute: true, threadId: "19:team@thread" });
    fireEvent.click(await screen.findByRole("button", { name: "Copy link" }));
    await waitFor(() => {
      expect(navigator.clipboard.writeText).toHaveBeenCalledWith(
        `https://${hostname}/group?task=task-id&threadId=19%3Ateam%40thread`
      );
    });
    expect(tasksService.getShareUrl).not.toHaveBeenCalled();
  }
);

it.each(["taskmeow.ngrok.io", "taskmeow.com"])(
  "reuses the share tag when copying an existing shared task on %s",
  async (hostname) => {
    jsdom.reconfigure({ url: `https://${hostname}/` });
    tasksService.get.mockResolvedValue(task);
    renderPane({ taskList: [], shareTag: "share-token" });
    fireEvent.click(await screen.findByRole("button", { name: "Copy link" }));
    await waitFor(() => {
      expect(navigator.clipboard.writeText).toHaveBeenCalledWith(
        `https://${hostname}/?task=task-id&shareTag=share-token`
      );
    });
    expect(tasksService.getShareUrl).not.toHaveBeenCalled();
  }
);

it("reports clipboard failures instead of claiming success", async () => {
  navigator.clipboard.writeText.mockRejectedValue(new Error("Copy denied"));
  renderPane();
  fireEvent.click(await screen.findByRole("button", { name: "Copy link" }));
  expect(await screen.findByText("Copy denied")).toBeInTheDocument();
  expect(screen.queryByText("Link copied.")).not.toBeInTheDocument();
});

it("reports share-link failures without writing to the clipboard", async () => {
  tasksService.getShareUrl.mockRejectedValue(new Error("Permission denied"));
  renderPane();
  fireEvent.click(await screen.findByRole("button", { name: "Copy link" }));
  expect(await screen.findByText("Permission denied")).toBeInTheDocument();
  expect(navigator.clipboard.writeText).not.toHaveBeenCalled();
});

it("reports unsupported clipboard access without creating a share token", async () => {
  Object.defineProperty(navigator, "clipboard", { value: undefined });
  renderPane();
  fireEvent.click(await screen.findByRole("button", { name: "Copy link" }));
  expect(
    await screen.findByText("Copying links is not supported in this browser.")
  ).toBeInTheDocument();
  expect(tasksService.getShareUrl).not.toHaveBeenCalled();
});

it("uses the same group link for Share in Teams", async () => {
  microsoftTeams.sharing.shareWebContent.mockResolvedValue(undefined);
  renderPane({ isGroupRoute: true, threadId: "team-id", inTeams: true });
  fireEvent.click(
    await screen.findByRole("button", { name: "Share in Teams" })
  );
  await waitFor(() => {
    expect(microsoftTeams.sharing.shareWebContent).toHaveBeenCalledWith({
      content: [
        {
          type: "URL",
          url: "https://taskmeow.com/group?task=task-id&threadId=team-id",
          preview: true,
        },
      ],
    });
  });
});

it.each(["taskmeow.ngrok.io", "taskmeow.com"])(
  "copies links using the running app's domain on %s",
  async (hostname) => {
    jsdom.reconfigure({ url: `https://${hostname}/` });
    const otherHostname =
      hostname === "taskmeow.com" ? "taskmeow.ngrok.io" : "taskmeow.com";
    tasksService.getShareUrl.mockResolvedValue(
      `https://${otherHostname}/?task=task-id&shareTag=share-token`
    );
    renderPane();
    fireEvent.click(await screen.findByRole("button", { name: "Copy link" }));
    await waitFor(() => {
      expect(navigator.clipboard.writeText).toHaveBeenCalledWith(
        `https://${hostname}/?task=task-id&shareTag=share-token`
      );
    });
  }
);
