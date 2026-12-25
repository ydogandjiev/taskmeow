import authService from "./auth.service";
jest.mock("./auth.service");

import RestTasksService from "./rest.tasks.service";

afterEach(() => {
  jest.resetAllMocks();
});

it("can get tasks", (done) => {
  const mockResponse = new Response(
    JSON.stringify([
      { _id: "fakeId", title: "fakeTitle", order: 100, starred: true },
    ])
  );
  authService.fetch.mockResolvedValue(mockResponse);

  const tasksService = new RestTasksService();
  tasksService.get().then((tasks) => {
    expect(authService.fetch).toHaveBeenCalledTimes(1);
    expect(authService.fetch).toHaveBeenCalledWith("/api/tasks", {
      method: "GET",
    });
    expect(tasks.length).toEqual(1);
    expect(tasks[0]._id).toEqual("fakeId");
    expect(tasks[0].title).toEqual("fakeTitle");
    expect(tasks[0].order).toEqual(100);
    expect(tasks[0].starred).toEqual(true);
    done();
  });
});

it("can create task", (done) => {
  const mockTask = {
    title: "fakeTitle",
    order: 0,
    starred: false,
    conversationId: "conversation-id",
  };

  const mockResponse = new Response(
    JSON.stringify({
      _id: "fakeId",
      ...mockTask,
    })
  );
  authService.fetch.mockResolvedValue(mockResponse);

  const tasksService = new RestTasksService();
  tasksService.create(mockTask).then((task) => {
    expect(authService.fetch).toHaveBeenCalledTimes(1);
    expect(authService.fetch).toHaveBeenCalledWith("/api/tasks", {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
      },
      body: JSON.stringify(mockTask),
    });
    expect(task._id).toEqual("fakeId");
    expect(task.title).toEqual("fakeTitle");
    expect(task.order).toEqual(0);
    expect(task.starred).toEqual(false);
    expect(task.conversationId).toEqual("conversation-id");
    done();
  });
});

it("can create a shared task with supplied fields", async () => {
  const mockTask = {
    title: "fakeTitle",
    order: 0,
    starred: false,
    conversationId: "conversation-id",
  };
  authService.fetch.mockResolvedValue(
    new Response(JSON.stringify({ _id: "fakeId", ...mockTask }))
  );

  const tasksService = new RestTasksService();
  const task = await tasksService.create(mockTask, "team-id");

  expect(authService.fetch).toHaveBeenCalledWith(
    "/api/groups/team-id/tasks",
    expect.objectContaining({
      method: "POST",
      body: JSON.stringify(mockTask),
    })
  );
  expect(task).toEqual({ _id: "fakeId", ...mockTask });
});

it("can update task", (done) => {
  const mockTask = {
    _id: "fakeId",
    title: "fakeTitle",
    order: 100,
    starred: false,
  };

  const mockResponse = new Response(JSON.stringify(mockTask));
  authService.fetch.mockResolvedValue(mockResponse);

  const tasksService = new RestTasksService();
  tasksService.update(mockTask).then((task) => {
    expect(authService.fetch).toHaveBeenCalledTimes(1);
    expect(authService.fetch).toHaveBeenCalledWith("/api/tasks/fakeId", {
      method: "PUT",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
      },
      body: JSON.stringify(mockTask),
    });
    expect(task._id).toEqual("fakeId");
    expect(task.title).toEqual("fakeTitle");
    expect(task.order).toEqual(100);
    expect(task.starred).toEqual(false);
    done();
  });
});

it.each([401, 403, 500])(
  "rejects a failed update with HTTP %s instead of returning an error object",
  async (status) => {
    authService.fetch.mockResolvedValue(
      new Response(JSON.stringify({ error: "Update failed" }), { status })
    );
    const tasksService = new RestTasksService();

    await expect(
      tasksService.update({ _id: "task-id" }, "team-id")
    ).rejects.toThrow("Failed to update task.");
  }
);

it("can destroy task", async () => {
  const mockResponse = new Response(
    JSON.stringify({
      _id: "fakeId",
      title: "fakeTitle",
      order: 100,
      starred: true,
    })
  );
  authService.fetch.mockResolvedValue(mockResponse);

  const tasksService = new RestTasksService();
  const task = await tasksService.destroy("fakeId");
  expect(authService.fetch).toHaveBeenCalledTimes(1);
  expect(authService.fetch).toHaveBeenCalledWith("/api/tasks/fakeId", {
    method: "DELETE",
  });
  expect(task._id).toEqual("fakeId");
  expect(task.title).toEqual("fakeTitle");
  expect(task.order).toEqual(100);
  expect(task.starred).toEqual(true);
});

it("deletes a shared task through its group route", async () => {
  const task = { _id: "task-id", title: "Shared task" };
  authService.fetch.mockResolvedValue(new Response(JSON.stringify(task)));
  const tasksService = new RestTasksService();

  await expect(tasksService.destroy(task._id, "team-id")).resolves.toEqual(
    task
  );
  expect(authService.fetch).toHaveBeenCalledWith(
    "/api/groups/team-id/tasks/task-id",
    { method: "DELETE" }
  );
});

it.each([401, 403, 500])(
  "rejects a failed deletion with HTTP %s instead of reporting success",
  async (status) => {
    authService.fetch.mockResolvedValue(
      new Response(JSON.stringify({ error: "Permission denied" }), { status })
    );
    const tasksService = new RestTasksService();

    await expect(tasksService.destroy("task-id", "team-id")).rejects.toThrow(
      "Failed to delete task."
    );
  }
);
