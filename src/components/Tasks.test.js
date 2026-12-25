import React from "react";
import Tasks from "./Tasks";
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { wrapWithBackend } from "react-dnd-test-utils";

// Initialize Office Fabric icons for use throughout app
import { initializeIcons } from "office-ui-fabric-react";
initializeIcons(
  "https://res.cdn.office.net/files/fabric-cdn-prod_20240129.001/assets/icons/"
);

import authService from "../services/auth.service";
jest.mock("../services/auth.service");

import tasksService from "../services/tasks.service";
jest.mock("../services/tasks.service");

import * as microsoftTeams from "@microsoft/teams-js";
jest.mock("@microsoft/teams-js", () => ({
  app: { getContext: jest.fn() },
  conversations: { openConversation: jest.fn(), closeConversation: jest.fn() },
  pages: { backStack: { registerBackButtonHandler: jest.fn() } },
}));

import userService from "../services/user.service";
jest.mock("../services/user.service");
jest.mock("./UserTile", () => () => null);

it("renders tasks", async () => {
  jsdom.reconfigure({ url: "https://taskmeow.com?useTest=true" });

  const user = {
    name: "mockName",
  };
  authService.getUser.mockResolvedValue(user);

  userService.getImage.mockResolvedValue("mockImage");

  const tasks = [];
  tasksService.get.mockResolvedValue(tasks);

  render(<Tasks />);
  expect(await screen.findByText("My Tasks")).toBeInTheDocument();
  await waitFor(() => {
    expect(screen.queryByText("Loading tasks...")).not.toBeInTheDocument();
  });
});

it("opens the group list from a copied link outside Teams", async () => {
  authService.getUser.mockResolvedValue({ name: "mockName" });
  userService.getImage.mockResolvedValue("mockImage");
  tasksService.get.mockClear();
  tasksService.get.mockResolvedValue([]);
  const { unmount } = render(<Tasks isGroup={true} threadId="team-id" />);
  await waitFor(() => {
    expect(tasksService.get).toHaveBeenCalledWith("team-id");
  });
  unmount();
});

describe("Teams conversation association", () => {
  const task = { _id: "task-id", title: "Plan the release", order: 0 };
  const TestTasks = wrapWithBackend(Tasks);

  beforeEach(() => {
    jest.clearAllMocks();
    tasksService.supportsConversation = true;
    tasksService.get.mockResolvedValue([task]);
    tasksService.update.mockImplementation((updatedTask) =>
      Promise.resolve(updatedTask)
    );
    tasksService.subscribe.mockReturnValue(jest.fn());
    microsoftTeams.app.getContext.mockResolvedValue({
      team: { internalId: "team-id" },
    });
  });

  it.each([false, true])(
    "hides unsupported chat actions for group=%s",
    async (isGroup) => {
      tasksService.supportsConversation = false;
      const { container } = render(
        <TestTasks inTeams={true} isGroup={isGroup} />
      );
      fireEvent.click(await screen.findByText(task.title));
      await screen.findByRole("textbox");
      expect(container.querySelector(".Task-conversation-link")).toBeNull();

      fireEvent.click(screen.getByRole("button", { name: "Back to list" }));
      await screen.findByText(task.title);
      expect(
        screen.queryByRole("button", { name: "Open conversation" })
      ).not.toBeInTheDocument();
      expect(
        microsoftTeams.conversations.openConversation
      ).not.toHaveBeenCalled();
    }
  );

  it.each([
    ["personal", {}, undefined],
    ["shared", { isGroup: true }, "team-id"],
  ])(
    "saves a %s task conversation in its own context",
    async (_, props, threadId) => {
      const { container } = render(<TestTasks {...props} inTeams={true} />);
      await screen.findByText(task.title);
      fireEvent.click(
        container.querySelector(".Task-conversation-closed-icon")
      );

      const options =
        microsoftTeams.conversations.openConversation.mock.calls[0][0];
      await act(async () => {
        await options.onStartConversation({
          conversationId: "conversation-id",
          subEntityId: task._id,
        });
      });

      expect(tasksService.update).toHaveBeenCalledWith(
        expect.objectContaining({ ...task, conversationId: "conversation-id" }),
        threadId
      );
    }
  );

  it("syncs conversation metadata without saving or discarding detail edits", async () => {
    const { container } = render(
      <TestTasks isGroup={true} inTeams={true} threadId="team-id" />
    );
    fireEvent.click(await screen.findByText(task.title));
    fireEvent.change(await screen.findByRole("textbox"), {
      target: { value: "Unsaved title" },
    });
    fireEvent.click(container.querySelector(".Task-conversation-closed-icon"));
    expect(
      container.querySelector(".Task-conversation-open-icon")
    ).toBeTruthy();

    const firstOptions =
      microsoftTeams.conversations.openConversation.mock.calls[0][0];
    await act(async () => {
      await firstOptions.onStartConversation({
        conversationId: "conversation-id",
        subEntityId: task._id,
      });
    });
    expect(screen.getByRole("textbox")).toHaveValue("Unsaved title");
    expect(tasksService.update).toHaveBeenCalledWith(
      expect.objectContaining({ title: task.title }),
      "team-id"
    );

    act(() => firstOptions.onCloseConversation());
    expect(
      container.querySelector(".Task-conversation-closed-icon")
    ).toBeTruthy();
    fireEvent.click(container.querySelector(".Task-conversation-closed-icon"));

    expect(microsoftTeams.conversations.openConversation).toHaveBeenCalledTimes(
      2
    );
    expect(
      microsoftTeams.conversations.openConversation.mock.calls[1][0]
        .conversationId
    ).toBe("conversation-id");
    expect(screen.getByRole("textbox")).toHaveValue("Unsaved title");
  });

  it("keeps task details open and reopens the saved conversation", async () => {
    const { container } = render(
      <TestTasks isGroup={true} inTeams={true} threadId="team-id" />
    );
    fireEvent.click(await screen.findByText(task.title));
    await screen.findByRole("textbox");
    fireEvent.click(container.querySelector(".Task-conversation-closed-icon"));

    const firstOptions =
      microsoftTeams.conversations.openConversation.mock.calls[0][0];
    await act(async () => {
      await firstOptions.onStartConversation({
        conversationId: "conversation-id",
        subEntityId: task._id,
      });
    });
    expect(screen.getByRole("textbox")).toHaveValue(task.title);

    act(() => firstOptions.onCloseConversation());
    fireEvent.click(screen.getByRole("button", { name: "Back to list" }));
    await screen.findByText("Our Tasks");
    fireEvent.click(container.querySelector(".Task-conversation-closed-icon"));

    expect(microsoftTeams.conversations.openConversation).toHaveBeenCalledTimes(
      2
    );
    expect(
      microsoftTeams.conversations.openConversation.mock.calls[1][0]
        .conversationId
    ).toBe("conversation-id");
  });

  it("preserves the open conversation when favoriting with a server response", async () => {
    tasksService.update.mockImplementation((updatedTask) => {
      const savedTask = { ...updatedTask };
      delete savedTask.conversationOpen;
      return Promise.resolve(savedTask);
    });
    const { container } = render(<TestTasks inTeams={true} />);
    await screen.findByText(task.title);
    fireEvent.click(container.querySelector(".Task-conversation-closed-icon"));
    fireEvent.click(container.querySelector(".Task-unstarred-icon"));
    await waitFor(() => {
      expect(container.querySelector(".Task-starred-icon")).toBeTruthy();
    });
    expect(
      container.querySelector(".Task-conversation-open-icon")
    ).toBeTruthy();
    fireEvent.click(container.querySelector(".Task-conversation-open-icon"));
    expect(microsoftTeams.conversations.closeConversation).toHaveBeenCalled();
  });

  it("keeps edits open and shows an error when saving fails", async () => {
    tasksService.update.mockRejectedValueOnce(new Error("Failed to update"));
    render(<TestTasks isGroup={true} inTeams={true} />);
    fireEvent.click(await screen.findByText(task.title));
    fireEvent.change(await screen.findByRole("textbox"), {
      target: { value: "Edited title" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Could not save the task"
    );
    expect(screen.getByRole("textbox")).toHaveValue("Edited title");
  });

  it("keeps task details open when saving a new conversation fails", async () => {
    jest.spyOn(console, "error").mockImplementation(() => {});
    tasksService.update.mockRejectedValueOnce(new Error("Network error"));
    const { container } = render(
      <TestTasks isGroup={true} inTeams={true} threadId="team-id" />
    );
    fireEvent.click(await screen.findByText(task.title));
    await screen.findByRole("textbox");
    fireEvent.click(container.querySelector(".Task-conversation-closed-icon"));

    const options =
      microsoftTeams.conversations.openConversation.mock.calls[0][0];
    await act(async () => {
      await options.onStartConversation({
        conversationId: "conversation-id",
        subEntityId: task._id,
      });
    });

    expect(screen.getByRole("textbox")).toHaveValue(task.title);
    expect(tasksService.update).toHaveBeenCalledWith(
      expect.objectContaining({ ...task, conversationId: "conversation-id" }),
      "team-id"
    );
  });
});

describe("task completion", () => {
  const task = { _id: "task-id", title: "Plan the release", order: 0 };
  const TestTasks = wrapWithBackend(Tasks);

  beforeEach(() => {
    jest.clearAllMocks();
    tasksService.get.mockResolvedValue([task]);
    tasksService.destroy.mockResolvedValue(task);
    tasksService.subscribe.mockReturnValue(jest.fn());
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it.each([
    ["personal", { threadId: "unused-team" }, undefined],
    ["shared", { isGroup: true, threadId: "team-id" }, "team-id"],
  ])("completes a %s task in the correct scope", async (_, props, threadId) => {
    render(<TestTasks {...props} />);
    fireEvent.click(
      await screen.findByRole("checkbox", { name: "Complete Plan the release" })
    );
    await waitFor(() => {
      expect(screen.queryByText(task.title)).not.toBeInTheDocument();
    });
    expect(tasksService.destroy).toHaveBeenCalledWith(task._id, threadId);
  });

  it("waits for confirmation and prevents duplicate completion", async () => {
    let finish;
    tasksService.destroy.mockReturnValue(
      new Promise((resolve) => {
        finish = resolve;
      })
    );
    render(<TestTasks isGroup={true} threadId="team-id" />);
    const checkbox = await screen.findByRole("checkbox", {
      name: "Complete Plan the release",
    });
    fireEvent.click(checkbox);
    expect(checkbox).toBeDisabled();
    expect(checkbox).not.toBeChecked();
    expect(screen.getByText(task.title)).toBeInTheDocument();
    fireEvent.click(checkbox);
    expect(tasksService.destroy).toHaveBeenCalledTimes(1);

    await act(async () => finish(task));
    expect(screen.queryByText(task.title)).not.toBeInTheDocument();
  });

  it.each([
    ["personal", {}],
    ["shared", { isGroup: true, threadId: "team-id" }],
  ])("keeps a failed %s task available for retry", async (_, props) => {
    jest.spyOn(console, "error").mockImplementation(() => {});
    tasksService.destroy.mockRejectedValueOnce(new Error("Network error"));
    render(<TestTasks {...props} />);
    const checkbox = await screen.findByRole("checkbox", {
      name: "Complete Plan the release",
    });
    fireEvent.click(checkbox);
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Could not complete the task. Please try again."
    );
    expect(screen.getByText(task.title)).toBeInTheDocument();
    expect(checkbox).not.toBeChecked();
    expect(checkbox).toBeEnabled();

    fireEvent.click(checkbox);
    await waitFor(() => {
      expect(screen.queryByText(task.title)).not.toBeInTheDocument();
    });
    expect(tasksService.destroy).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("does not fall back to personal deletion without a shared thread", async () => {
    render(<TestTasks isGroup={true} />);
    fireEvent.click(
      await screen.findByRole("checkbox", { name: "Complete Plan the release" })
    );
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "The channel or chat for this task is unavailable."
    );
    expect(tasksService.destroy).not.toHaveBeenCalled();
    expect(screen.getByText(task.title)).toBeInTheDocument();
  });

  it.each([
    ["personal", { threadId: "unused-team" }, undefined, "My Tasks"],
    ["shared", { isGroup: true, threadId: "team-id" }, "team-id", "Our Tasks"],
  ])(
    "returns from %s task details to the updated list",
    async (_, props, threadId, title) => {
      render(<TestTasks {...props} />);
      fireEvent.click(await screen.findByText(task.title));
      fireEvent.click(
        await screen.findByRole("checkbox", { name: "Completed" })
      );
      fireEvent.click(screen.getByRole("button", { name: "Save" }));

      expect(await screen.findByText(title)).toBeInTheDocument();
      expect(screen.queryByText(task.title)).not.toBeInTheDocument();
      expect(tasksService.destroy).toHaveBeenCalledWith(task._id, threadId);
    }
  );

  it.each(["list", "details"])(
    "preserves a pending %s completion across view changes and pane remounts",
    async (source) => {
      let finish;
      tasksService.destroy.mockReturnValue(
        new Promise((resolve) => {
          finish = resolve;
        })
      );
      render(<TestTasks isGroup={true} threadId="team-id" />);
      await screen.findByText(task.title);
      if (source === "list") {
        fireEvent.click(
          screen.getByRole("checkbox", {
            name: "Complete Plan the release",
          })
        );
        fireEvent.click(screen.getByText(task.title));
      } else {
        fireEvent.click(screen.getByText(task.title));
        fireEvent.click(screen.getByRole("checkbox", { name: "Completed" }));
        fireEvent.click(screen.getByRole("button", { name: "Save" }));
      }

      expect(
        screen.getByRole("checkbox", { name: "Completed" })
      ).toBeDisabled();
      fireEvent.click(screen.getByRole("button", { name: "Back to list" }));
      const listCheckbox = screen.getByRole("checkbox", {
        name: "Complete Plan the release",
      });
      expect(listCheckbox).toBeDisabled();
      fireEvent.click(listCheckbox);
      fireEvent.click(screen.getByText(task.title));
      expect(
        screen.getByRole("checkbox", { name: "Completed" })
      ).toBeDisabled();
      const save = screen.getByRole("button", { name: "Save" });
      expect(save).toBeDisabled();
      fireEvent.click(save);
      expect(tasksService.destroy).toHaveBeenCalledTimes(1);

      await act(async () => finish(task));
      expect(screen.getByText("Our Tasks")).toBeInTheDocument();
      expect(screen.queryByText(task.title)).not.toBeInTheDocument();
    }
  );

  it("shows a failed completion in reopened details and releases the guard for retry", async () => {
    jest.spyOn(console, "error").mockImplementation(() => {});
    let fail;
    tasksService.destroy
      .mockReturnValueOnce(
        new Promise((_, reject) => {
          fail = reject;
        })
      )
      .mockResolvedValueOnce(task);
    render(<TestTasks isGroup={true} threadId="team-id" />);
    fireEvent.click(await screen.findByText(task.title));
    fireEvent.click(screen.getByRole("checkbox", { name: "Completed" }));
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    fireEvent.click(screen.getByRole("button", { name: "Back to list" }));
    fireEvent.click(screen.getByText(task.title));

    await act(async () => fail(new Error("Network error")));
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Could not complete the task. Please try again."
    );
    const checkbox = screen.getByRole("checkbox", { name: "Completed" });
    expect(checkbox).toBeEnabled();
    fireEvent.click(checkbox);
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText("Our Tasks")).toBeInTheDocument();
    expect(screen.queryByText(task.title)).not.toBeInTheDocument();
    expect(tasksService.destroy).toHaveBeenCalledTimes(2);
  });

  it("keeps a different task's details open when a pending completion succeeds", async () => {
    const otherTask = { _id: "other-id", title: "Write notes", order: 1 };
    tasksService.get.mockResolvedValue([task, otherTask]);
    let finish;
    tasksService.destroy.mockReturnValue(
      new Promise((resolve) => {
        finish = resolve;
      })
    );
    render(<TestTasks isGroup={true} threadId="team-id" />);
    fireEvent.click(
      await screen.findByRole("checkbox", { name: "Complete Plan the release" })
    );
    fireEvent.click(screen.getByText(otherTask.title));

    await act(async () => finish(task));
    expect(screen.getByRole("textbox")).toHaveValue(otherTask.title);
    fireEvent.click(screen.getByRole("button", { name: "Back to list" }));
    expect(screen.queryByText(task.title)).not.toBeInTheDocument();
    expect(screen.getByText(otherTask.title)).toBeInTheDocument();
  });

  it("does not complete from shared details without a thread", async () => {
    render(<TestTasks isGroup={true} />);
    fireEvent.click(await screen.findByText(task.title));
    fireEvent.click(screen.getByRole("checkbox", { name: "Completed" }));
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "The channel or chat for this task is unavailable."
    );
    expect(tasksService.destroy).not.toHaveBeenCalled();
    expect(screen.getByRole("textbox")).toHaveValue(task.title);
  });
});

describe("task ordering persistence", () => {
  const task = (id, order) => ({ _id: id, title: id, order });

  beforeEach(() => {
    jest.clearAllMocks();
    tasksService.update.mockImplementation((updatedTask) =>
      Promise.resolve(updatedTask)
    );
  });

  it.each([
    ["first", [task("last", 200), task("first", 0), task("middle", 100)]],
    ["middle", [task("first", 0), task("last", 200), task("middle", 100)]],
    ["last", [task("middle", 100), task("first", 0), task("last", 200)]],
  ])("persists stable ranks when a task moves to the %s", async (_, tasks) => {
    const component = new Tasks({ isGroup: true, threadId: "team-id" });
    component.state = { ...component.state, tasks };
    component.setState = jest.fn();

    await component.handleDropTask(tasks[0]._id);

    const expectedUpdates = tasks
      .map((item, index) => ({ ...item, order: index * 100 }))
      .filter((item, index) => item.order !== tasks[index].order)
      .map((item) => [item, "team-id"]);
    expect(tasksService.update.mock.calls).toEqual(expectedUpdates);
  });

  it("keeps repeated moves on stable integer ranks", async () => {
    const component = new Tasks({});
    component.state = {
      ...component.state,
      tasks: [task("three", 200), task("one", 0), task("two", 100)],
    };
    component.setState = jest.fn();

    await component.handleDropTask("three");
    component.state.tasks = [
      task("three", 0),
      task("two", 200),
      task("one", 100),
    ];
    await component.handleDropTask("two");

    expect(tasksService.update).toHaveBeenCalledTimes(5);
    expect(tasksService.update.mock.calls.slice(-2)).toEqual([
      [task("two", 100), undefined],
      [task("one", 200), undefined],
    ]);
  });

  it("renders the saved order again after reloading the task list", async () => {
    const TestTasks = wrapWithBackend(Tasks);
    tasksService.get.mockResolvedValue([
      task("last", 200),
      task("first", 0),
      task("middle", 100),
    ]);
    tasksService.subscribe.mockReturnValue(jest.fn());
    const { container, unmount } = render(<TestTasks />);

    await screen.findByText("My Tasks");
    expect(
      Array.from(
        container.querySelectorAll(".Task-title div"),
        (element) => element.textContent
      )
    ).toEqual(["first", "middle", "last"]);
    unmount();
  });

  it("refreshes the list after a failed order save", async () => {
    jest.spyOn(console, "error").mockImplementation(() => {});
    tasksService.update
      .mockRejectedValueOnce(new Error("Network error"))
      .mockResolvedValue(task("one", 100))
      .mockResolvedValue(task("two", 200));
    const component = new Tasks({});
    component.state = {
      ...component.state,
      tasks: [task("three", 200), task("one", 0), task("two", 100)],
    };
    component.setState = jest.fn();
    component.refreshTasks = jest.fn().mockResolvedValue(false);

    await component.handleDropTask("three");

    expect(component.refreshTasks).toHaveBeenCalledTimes(1);
    expect(component.setState).toHaveBeenCalledWith({
      orderError: "Could not save task order. Please try again.",
    });
    expect(component.setState).toHaveBeenCalledWith({
      tasks: [task("one", 0), task("two", 100), task("three", 200)],
    });
  });

  it("does not use the personal scope when a shared list has no thread ID", async () => {
    const component = new Tasks({ isGroup: true });
    component.state = {
      ...component.state,
      tasks: [task("one", 200), task("two", 0)],
    };
    component.setState = jest.fn();

    await component.handleDropTask("one");

    expect(tasksService.update).not.toHaveBeenCalled();
    expect(component.setState).toHaveBeenCalledWith({
      orderError: "The channel or chat for this task is unavailable.",
    });
  });
});
