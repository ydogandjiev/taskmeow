import React, { Component } from "react";
import {
  Icon,
  MessageBar,
  MessageBarType,
  Spinner,
  TextField,
} from "office-ui-fabric-react";
import Task from "./Task";
import TaskPane from "./TaskPane";
import UserTile from "./UserTile";
import tasksService from "../services/tasks.service";
import * as microsoftTeams from "@microsoft/teams-js";
import { ConsentConsumer } from "./ConsentContext";

// A little function to help us with reordering the result
const reorder = (list, dragIndex, hoverIndex) => {
  const result = Array.from(list);
  const [removed] = result.splice(dragIndex, 1);
  result.splice(hoverIndex, 0, removed);
  return result;
};

// How often to poll for changes as a fallback safety net. Only used when
// live push updates aren't supported by the active tasks service strategy
// (e.g. the mock/local-storage or Microsoft Graph strategies); the default
// REST strategy gets pushed updates instead and doesn't need this.
const FALLBACK_POLL_INTERVAL_MS = 60000;

class Tasks extends Component {
  constructor(props) {
    super(props);
    this.state = {
      conversationOpen: false,
      newTask: { title: "" },
      tasks: [],
      taskId: props.taskId,
      shareTag: props.shareTag,
      threadId: props.threadId,
      loading: true,
      completingTaskIds: [],
      completionError: "",
      completionErrorTaskId: undefined,
      orderError: "",
    };
    // Guard synchronously, even before React commits the pending UI state.
    this.completingTasks = new Set();
    // Tracks in-flight local mutations so a background refresh can't
    // clobber an optimistic update that hasn't been confirmed yet.
    this.pendingMutations = 0;
    this.unsubscribe = null;
    // Tracks whether a drag-and-drop reorder is in progress so remote
    // updates don't yank the list out from under the user's cursor.
    this.isDragging = false;
  }

  componentDidMount() {
    this.setState({ loading: true });

    if (this.props.inTeams) {
      microsoftTeams.app.getContext().then((context) => {
        const threadId =
          this.props.threadId || context.team?.internalId || context.chat?.id;
        const fetchTaskPromise = this.props.isGroup
          ? tasksService.get(threadId)
          : tasksService.get();
        fetchTaskPromise
          .then((tasks) => {
            this.setState({
              threadId,
              tasks: tasks.sort((a, b) => a.order - b.order),
              loading: false,
            });
            this.startLiveUpdates(this.props.isGroup ? threadId : undefined);
          })
          .catch(() => {
            this.setState({
              threadId,
              loading: false,
              tasks: [],
            });
            this.startLiveUpdates(this.props.isGroup ? threadId : undefined);
          });
      });
    } else {
      const threadId = this.props.isGroup ? this.props.threadId : undefined;
      tasksService.get(threadId).then((tasks) => {
        this.setState({
          tasks: tasks.sort((a, b) => a.order - b.order),
          loading: false,
          taskId: this.state.taskId,
        });
        this.startLiveUpdates(threadId);
      });
    }
  }

  componentWillUnmount() {
    this.stopLiveUpdates();
  }

  // Starts receiving task changes made by other clients: a push-based
  // subscription where the active strategy supports it, otherwise falls
  // back to periodic polling.
  startLiveUpdates = (threadId) => {
    this.stopLiveUpdates();

    const unsubscribe = tasksService.subscribe(
      threadId,
      this.handleRemoteTaskEvent,
      this.refreshTasks
    );

    if (typeof unsubscribe === "function") {
      this.unsubscribe = unsubscribe;
    } else {
      // The active strategy doesn't support push updates (e.g. mock or
      // Graph); fall back to periodic polling so other clients' changes
      // still show up eventually.
      this.pollTimer = setInterval(
        this.refreshTasks,
        FALLBACK_POLL_INTERVAL_MS
      );
    }
  };

  stopLiveUpdates = () => {
    if (typeof this.unsubscribe === "function") {
      this.unsubscribe();
      this.unsubscribe = null;
    }
    if (this.pollTimer) {
      clearInterval(this.pollTimer);
      this.pollTimer = undefined;
    }
  };

  // Applies a single task change pushed from the server (created by any
  // client, including this one) without needing to refetch the whole list.
  handleRemoteTaskEvent = ({ type, task } = {}) => {
    if (
      this.pendingMutations > 0 ||
      this.isDragging ||
      this.state.loading ||
      !task
    ) {
      return;
    }

    this.setState((prevState) => {
      const withoutTask = prevState.tasks.filter(
        (item) => item._id !== task._id
      );

      if (type === "deleted") {
        return { tasks: withoutTask };
      }

      const existing = prevState.tasks.find((item) => item._id === task._id);
      const nextTask = existing
        ? { ...task, conversationOpen: existing.conversationOpen }
        : task;

      return {
        tasks: [...withoutTask, nextTask].sort((a, b) => a.order - b.order),
      };
    });
  };

  // Refetches the full task list and merges it in, preserving local-only
  // state (like an open Teams conversation indicator) and skipping if a
  // mutation is still in flight. Used to resync after the push subscription
  // (re)connects, and as the fallback poll for strategies without push
  // support.
  refreshTasks = () => {
    if (this.pendingMutations > 0 || this.isDragging || this.state.loading) {
      return Promise.resolve(false);
    }

    const threadId = this.props.isGroup ? this.state.threadId : undefined;
    const fetchTaskPromise = threadId
      ? tasksService.get(threadId)
      : tasksService.get();

    return fetchTaskPromise
      .then((tasks) => {
        if (this.pendingMutations > 0 || this.isDragging) {
          return false;
        }

        this.setState((prevState) => {
          const localById = new Map(
            prevState.tasks.map((task) => [task._id, task])
          );
          const merged = tasks
            .map((task) => {
              const local = localById.get(task._id);
              return local
                ? { ...task, conversationOpen: local.conversationOpen }
                : task;
            })
            .sort((a, b) => a.order - b.order);

          return { tasks: merged };
        });
        return true;
      })
      .catch(() => {
        // Ignore transient failures; the next resync/poll will retry.
        return false;
      });
  };

  // Wraps a mutation promise so background refreshes can't clobber it.
  withMutationGuard(promise) {
    this.pendingMutations += 1;
    return promise.finally(() => {
      this.pendingMutations -= 1;
    });
  }

  selectTask = (task) => {
    this.setState({
      taskId: task._id,
    });
  };

  onCloseTask = (taskComplete) => {
    if (taskComplete) {
      this.setState({
        tasks: this.state.tasks.filter(
          (item) => item._id !== this.state.taskId
        ),
        taskId: undefined,
        shareTag: undefined,
      });
    } else {
      this.setState({
        taskId: undefined,
        shareTag: undefined,
      });
    }
  };

  handleTextChanged = (event, value) => {
    this.setState({ newTask: { title: value } });
  };

  handleKeyDown = (event) => {
    if (event.key === "Enter") {
      const tasks = this.state.tasks;
      const threadId = this.props.isGroup ? this.state.threadId : undefined;
      this.withMutationGuard(
        tasksService.create(
          {
            ...this.state.newTask,
            order: tasks.length > 0 ? tasks[0].order - 100 : 0,
          },
          threadId
        )
      ).then((task) => {
        this.setState((prevState) => {
          return {
            newTask: { title: "" },
            tasks: [task, ...prevState.tasks],
          };
        });
      });
    }
  };

  // Reorders the list locally while the user is dragging, purely as a
  // visual preview. The new order isn't persisted (and other clients don't
  // hear about it) until the drag ends, in handleDropTask.
  handleMoveTask = (dragIndex, hoverIndex) => {
    this.setState((prevState) => ({
      tasks: reorder(prevState.tasks, dragIndex, hoverIndex),
    }));
  };

  // Called once, when a drag-and-drop reorder is dropped at a new position.
  // Reassigns stable ranks once after the drag ends instead of persisting
  // intermediate hover positions.
  handleDropTask = (taskId) => {
    const tasks = this.state.tasks;
    if (!tasks.some((item) => item._id === taskId) || tasks.length <= 1) {
      return;
    }

    const threadId = this.props.isGroup ? this.state.threadId : undefined;
    if (this.props.isGroup && !threadId) {
      this.setState({
        orderError: "The channel or chat for this task is unavailable.",
      });
      return;
    }

    const orderedTasks = tasks.map((task, index) => ({
      ...task,
      order: index * 100,
    }));
    const changedTasks = orderedTasks.filter(
      (task, index) => task.order !== tasks[index].order
    );
    if (changedTasks.length === 0) {
      return;
    }

    this.setState({ orderError: "" });
    return this.withMutationGuard(
      Promise.allSettled(
        changedTasks.map((task) => tasksService.update(task, threadId))
      ).then((results) => {
        const failedSave = results.find(
          (result) => result.status === "rejected"
        );
        if (failedSave) {
          throw failedSave.reason;
        }
      })
    )
      .then(() => {
        this.setState({ tasks: orderedTasks });
      })
      .catch((error) => {
        console.error("Could not save task order:", error);
        this.setState({
          orderError: "Could not save task order. Please try again.",
        });
        return this.refreshTasks().then((refreshed) => {
          if (!refreshed) {
            this.setState({
              tasks: tasks.slice().sort((a, b) => a.order - b.order),
            });
          }
        });
      });
  };

  // Tracks whether a drag-and-drop reorder is currently in progress, so
  // remote updates can be held off until it's done.
  handleDragStateChange = (isDragging) => {
    this.isDragging = isDragging;
  };

  handleOpenConversation = (task) => {
    if (this.props.inTeams) {
      microsoftTeams.conversations.openConversation({
        conversationId: task.conversationId,
        subEntityId: task._id,
        title: task.title,
        onStartConversation: (conversation) => {
          if (task._id === conversation.subEntityId) {
            const listTask = this.state.tasks.find((t) => t._id === task._id);
            if (!listTask) return;
            return this.saveUpdate(
              {
                ...listTask,
                conversationId: conversation.conversationId,
              },
              true
            )
              .then((updatedTask) => {
                this.setState((prevState) => {
                  return {
                    tasks: prevState.tasks
                      .map((t) =>
                        t._id === updatedTask._id
                          ? {
                              ...updatedTask,
                              conversationOpen: t.conversationOpen,
                            }
                          : t
                      )
                      .sort((a, b) => a.order - b.order),
                  };
                });
              })
              .catch((error) => {
                console.error("Could not save conversation:", error);
              });
          }
        },
        onCloseConversation: () => {
          this.setState({
            tasks: this.state.tasks.map((t) => ({
              ...t,
              conversationOpen: false,
            })),
          });
        },
      });

      this.setState({
        tasks: this.state.tasks.map((t) => ({
          ...t,
          conversationOpen: t._id === task._id,
        })),
      });
    }
  };

  handleCloseConversation = () => {
    if (this.props.inTeams) {
      microsoftTeams.conversations.closeConversation();

      this.setState({
        tasks: this.state.tasks.map((t) => ({ ...t, conversationOpen: false })),
      });
    }
  };

  async onTaskComplete(task) {
    if (this.completingTasks.has(task._id)) return;
    const threadId = this.props.isGroup ? this.state.threadId : undefined;
    if (this.props.isGroup && !threadId) {
      this.setState({
        completionError: "The channel or chat for this task is unavailable.",
        completionErrorTaskId: task._id,
      });
      return;
    }

    this.completingTasks.add(task._id);
    this.setState((prevState) => ({
      completingTaskIds: [...prevState.completingTaskIds, task._id],
      completionError: "",
      completionErrorTaskId: undefined,
    }));
    try {
      await this.withMutationGuard(tasksService.destroy(task._id, threadId));
      this.setState((prevState) => ({
        tasks: prevState.tasks.filter((item) => item._id !== task._id),
        ...(prevState.taskId === task._id && {
          taskId: undefined,
          shareTag: undefined,
        }),
      }));
    } catch (error) {
      console.error("Could not complete task:", error);
      this.setState({
        completionError: "Could not complete the task. Please try again.",
        completionErrorTaskId: task._id,
      });
    } finally {
      this.completingTasks.delete(task._id);
      this.setState((prevState) => ({
        completingTaskIds: prevState.completingTaskIds.filter(
          (id) => id !== task._id
        ),
      }));
    }
  }

  onStarredChange(task, isStarred) {
    return this.saveUpdate({ ...task, starred: isStarred }).catch((error) => {
      console.error("Could not save task:", error);
    });
  }

  saveUpdate(task, skipStateUpdate) {
    const threadId = this.props.isGroup ? this.state.threadId : undefined;
    return this.withMutationGuard(tasksService.update(task, threadId)).then(
      (updatedTask) => {
        const savedTask = updatedTask || task;
        if (!skipStateUpdate) {
          this.setState((prevState) => ({
            taskId: undefined,
            shareTag: undefined,
            tasks: prevState.tasks.map((item) =>
              item._id === task._id
                ? { ...savedTask, conversationOpen: item.conversationOpen }
                : item
            ),
          }));
        }
        return savedTask;
      }
    );
  }

  renderTaskList = () => {
    return (
      <div>
        <div className="App-header">
          <h1 className="App-header-title">
            {this.props.isGroup ? "Our Tasks" : "My Tasks"}
          </h1>
          <ConsentConsumer>
            {({ setConsentRequired }) => (
              <UserTile
                history={this.props.history}
                setConsentRequired={setConsentRequired}
              />
            )}
          </ConsentConsumer>
        </div>
        <div className="Tasks">
          {this.state.orderError && (
            <MessageBar messageBarType={MessageBarType.error} role="alert">
              {this.state.orderError}
            </MessageBar>
          )}
          {this.state.completionError && (
            <MessageBar messageBarType={MessageBarType.error} role="alert">
              {this.state.completionError}
            </MessageBar>
          )}
          <div className="Tasks-add">
            <div>
              <Icon className="Tasks-add-icon" iconName="Add" />
            </div>
            <TextField
              className="Tasks-add-textfield"
              placeholder="New Task"
              value={this.state.newTask.title}
              onChange={this.handleTextChanged}
              onKeyDown={this.handleKeyDown}
            />
          </div>
          {this.state.loading ? (
            <Spinner label="Loading tasks..." />
          ) : (
            <ul className="Tasks-list">
              {this.state.tasks.map((task, index) => (
                <Task
                  key={task._id}
                  index={index}
                  task={task}
                  completing={this.state.completingTaskIds.includes(task._id)}
                  inTeams={this.props.inTeams}
                  supportsConversation={tasksService.supportsConversation}
                  conversationOpen={this.state.conversationOpen}
                  onMoveTask={(dragIndex, hoverIndex) =>
                    this.handleMoveTask(dragIndex, hoverIndex)
                  }
                  onDropTask={(taskId) => this.handleDropTask(taskId)}
                  onDragStateChange={(isDragging) =>
                    this.handleDragStateChange(isDragging)
                  }
                  selectTask={(task) => this.selectTask(task)}
                  onStarredChange={(task, isStarred) =>
                    this.onStarredChange(task, isStarred)
                  }
                  onCheckedChange={(task) => this.onTaskComplete(task)}
                  openConversation={(task) => this.handleOpenConversation(task)}
                  closeConversation={() => this.handleCloseConversation()}
                />
              ))}
            </ul>
          )}
        </div>
      </div>
    );
  };

  render() {
    const { taskId, shareTag } = this.state;

    return (
      <div className="App-content">
        {taskId ? (
          <TaskPane
            history={this.props.history}
            isGroupRoute={this.props.isGroup}
            key={taskId}
            taskId={taskId}
            threadId={this.state.threadId}
            shareTag={shareTag}
            taskList={this.state.tasks}
            isListLoading={this.state.loading}
            inTeams={this.props.inTeams}
            supportsConversation={tasksService.supportsConversation}
            conversationOpen={this.state.conversationOpen}
            completing={this.state.completingTaskIds.includes(taskId)}
            completionError={
              this.state.completionErrorTaskId === taskId
                ? this.state.completionError
                : ""
            }
            onCompleteTask={(task) => this.onTaskComplete(task)}
            openConversation={(task) => this.handleOpenConversation(task)}
            closeConversation={() => this.handleCloseConversation()}
            onCloseTask={(complete) => this.onCloseTask(complete)}
            saveEditToListItem={(task) => this.saveUpdate(task)}
          />
        ) : (
          this.renderTaskList()
        )}
      </div>
    );
  }
}

export default Tasks;
