import GraphTasksService from "./graph.tasks.service";
import authService from "./auth.service";
jest.mock("./auth.service");

afterEach(() => {
  jest.resetAllMocks();
});

it("can get tasks", (done) => {
  const mockResponse = new Response(
    JSON.stringify({
      data: {
        tasks: [
          { _id: "fakeId", title: "fakeTitle", order: 100, starred: true },
        ],
      },
    })
  );
  authService.fetch.mockResolvedValue(mockResponse);

  const tasksService = new GraphTasksService();
  tasksService.get().then((tasks) => {
    expect(authService.fetch).toHaveBeenCalledTimes(1);
    expect(authService.fetch).toHaveBeenCalledWith("/graphql", {
      method: "POST",
      body: '{"query":"query { tasks { _id title starred order conversationId } }"}',
      headers: { "Content-Type": "application/json" },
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
      data: {
        createTask: {
          _id: "fakeId",
          ...mockTask,
        },
      },
    })
  );
  authService.fetch.mockResolvedValue(mockResponse);

  const tasksService = new GraphTasksService();
  tasksService.create(mockTask).then((task) => {
    expect(authService.fetch).toHaveBeenCalledTimes(1);
    expect(authService.fetch).toHaveBeenCalledWith("/graphql", {
      method: "POST",
      body: '{"query":"mutation CreateTask($title: String!, $order: Float, $starred: Boolean, $conversationId: String) { createTask(title: $title, order: $order, starred: $starred, conversationId: $conversationId) { _id title starred order conversationId } }","variables":{"title":"fakeTitle","order":0,"starred":false,"conversationId":"conversation-id"}}',
      headers: { "Content-Type": "application/json" },
    });

    expect(task._id).toEqual("fakeId");
    expect(task.title).toEqual("fakeTitle");
    expect(task.order).toEqual(0);
    expect(task.starred).toEqual(false);
    expect(task.conversationId).toEqual("conversation-id");
    done();
  });
});

it("omits unspecified GraphQL creation fields", async () => {
  authService.fetch.mockResolvedValue(
    new Response(
      JSON.stringify({
        data: { createTask: { _id: "fakeId", title: "fakeTitle" } },
      })
    )
  );
  const tasksService = new GraphTasksService();

  await tasksService.create({ title: "fakeTitle" });

  expect(authService.fetch).toHaveBeenCalledWith("/graphql", {
    method: "POST",
    body: '{"query":"mutation CreateTask($title: String!, $order: Float, $starred: Boolean, $conversationId: String) { createTask(title: $title, order: $order, starred: $starred, conversationId: $conversationId) { _id title starred order conversationId } }","variables":{"title":"fakeTitle"}}',
    headers: { "Content-Type": "application/json" },
  });
});

it("can update task", (done) => {
  const mockTask = {
    _id: "fakeId",
    title: "fakeTitle",
    order: 100,
    starred: false,
  };

  const mockResponse = new Response(
    JSON.stringify({ data: { updateTask: mockTask } })
  );
  authService.fetch.mockResolvedValue(mockResponse);

  const tasksService = new GraphTasksService();
  tasksService.update(mockTask).then((task) => {
    expect(authService.fetch).toHaveBeenCalledTimes(1);
    expect(authService.fetch).toHaveBeenCalledWith("/graphql", {
      method: "POST",
      body: '{"query":"mutation UpdateTask($id: ID!, $title: String, $order: Float, $starred: Boolean) { updateTask(id: $id, title: $title, order: $order, starred: $starred) { _id title starred order conversationId } }","variables":{"id":"fakeId","title":"fakeTitle","order":100,"starred":false}}',
      headers: { "Content-Type": "application/json" },
    });

    expect(task._id).toEqual("fakeId");
    expect(task.title).toEqual("fakeTitle");
    expect(task.order).toEqual(100);
    expect(task.starred).toEqual(false);
    done();
  });
});

it("rejects failed task updates", async () => {
  authService.fetch.mockResolvedValue(
    new Response(JSON.stringify({ errors: [{ message: "Update failed" }] }))
  );
  const tasksService = new GraphTasksService();

  await expect(
    tasksService.update({ _id: "fakeId", order: 0 })
  ).rejects.toEqual("Update failed");
});

it("can destroy task", (done) => {
  const mockResponse = new Response(
    JSON.stringify({
      data: {
        deleteTask: {
          _id: "fakeId",
          title: "fakeTitle",
          order: 100,
          starred: true,
        },
      },
    })
  );
  authService.fetch.mockResolvedValue(mockResponse);

  const tasksService = new GraphTasksService();
  tasksService.destroy("fakeId").then((task) => {
    expect(authService.fetch).toHaveBeenCalledTimes(1);
    expect(authService.fetch).toHaveBeenCalledWith("/graphql", {
      method: "POST",
      body: '{"query":"mutation { deleteTask(id: \\"fakeId\\") { _id title starred order conversationId } }"}',
      headers: { "Content-Type": "application/json" },
    });

    expect(task._id).toEqual("fakeId");
    expect(task.title).toEqual("fakeTitle");
    expect(task.order).toEqual(100);
    expect(task.starred).toEqual(true);
    done();
  });
});
