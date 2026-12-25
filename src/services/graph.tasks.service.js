import authService from "./auth.service";

class GraphTasksService {
  get() {
    return authService
      .fetch("/graphql", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          query: "query { tasks { _id title starred order conversationId } }",
        }),
      })
      .then((result) => result.json())
      .then((result) => {
        return result.errors
          ? Promise.reject(result.errors[0].message)
          : result.data.tasks;
      })
      .catch((error) => {
        console.error(error);
      });
  }

  getShareUrl = () => {
    return Promise.reject("Not implemented");
  };

  create(task) {
    return authService
      .fetch("/graphql", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          query:
            "mutation CreateTask($title: String!, $order: Float, $starred: Boolean, $conversationId: String) { createTask(title: $title, order: $order, starred: $starred, conversationId: $conversationId) { _id title starred order conversationId } }",
          variables: {
            title: task.title,
            order: task.order,
            starred: task.starred,
            conversationId: task.conversationId,
          },
        }),
      })
      .then((result) => result.json())
      .then((result) => {
        return result.errors
          ? Promise.reject(result.errors[0].message)
          : result.data.createTask;
      })
      .catch((error) => {
        console.error(error);
      });
  }

  update(task) {
    return authService
      .fetch("/graphql", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          query:
            "mutation UpdateTask($id: ID!, $title: String, $order: Float, $starred: Boolean) { updateTask(id: $id, title: $title, order: $order, starred: $starred) { _id title starred order conversationId } }",
          variables: {
            id: task._id,
            title: task.title,
            order: task.order,
            starred: task.starred,
          },
        }),
      })
      .then((result) => result.json())
      .then((result) => {
        return result.errors
          ? Promise.reject(result.errors[0].message)
          : result.data.updateTask;
      });
  }

  destroy(id) {
    return authService
      .fetch("/graphql", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          query: `mutation { deleteTask(id: "${id}") { _id title starred order conversationId } }`,
        }),
      })
      .then((result) => result.json())
      .then((result) => {
        return result.errors
          ? Promise.reject(result.errors[0].message)
          : result.data.deleteTask;
      })
      .catch((error) => {
        console.error(error);
      });
  }
}

export default GraphTasksService;
