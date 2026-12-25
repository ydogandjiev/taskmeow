/* eslint-disable jest/expect-expect */
import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { MongoMemoryServer } from "mongodb-memory-server";
import mongoose from "mongoose";
import passport from "passport";
import User from "./user-model.js";
import Task from "./task-model.js";
import taskService from "./task-service.js";
import groupService from "./group-service.js";
import taskEvents from "./task-events.js";
import { createTaskToolResult } from "./task-widget.js";

const environmentKeys = [
  "SQLCONNSTR_DbUri",
  "SQLCONNSTR_DbUsername",
  "SQLCONNSTR_DbPassword",
  "APPSETTING_AAD_ApplicationId",
];
const originalEnvironment = Object.fromEntries(
  environmentKeys.map((key) => [key, process.env[key]])
);
let database;

before(async () => {
  const password = randomUUID();
  database = await MongoMemoryServer.create({
    instance: { ip: "127.0.0.1", dbName: "taskmeow-regression" },
    auth: {
      enable: true,
      customRootName: "taskmeow-test",
      customRootPwd: password,
    },
  });
  process.env.SQLCONNSTR_DbUri = `${database.getUri(
    "taskmeow-regression"
  )}?authSource=admin`;
  process.env.SQLCONNSTR_DbUsername = "taskmeow-test";
  process.env.SQLCONNSTR_DbPassword = password;
  process.env.APPSETTING_AAD_ApplicationId = randomUUID();

  const { default: mongo } = await import("./mongo.js");
  await mongo.connect();
  assert.equal(mongoose.connection.readyState, 1);
  assert.equal(mongoose.connection.config.autoIndex, false);
  await mongoose.connection.db.command({ ping: 1 });
  await import("./auth-service.js");
});

after(async () => {
  try {
    await mongoose.disconnect();
    await database?.stop();
  } finally {
    for (const key of environmentKeys) {
      if (originalEnvironment[key] === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = originalEnvironment[key];
      }
    }
  }
});

for (const scope of ["User", "Group"]) {
  test(`personal/shared task operations preserve ${scope} ownership and change events`, async () => {
    const owner = new mongoose.Types.ObjectId();
    const otherOwner = new mongoose.Types.ObjectId();
    const events = [];
    const unsubscribe = taskEvents[`subscribe${scope}`](owner, (event) =>
      events.push(event)
    );
    try {
      const created = await taskService[`createFor${scope}`](
        owner,
        "Database migration regression"
      );
      assert.equal(created.order, 0);
      assert.equal(created.starred, false);
      assert.equal((await taskService[`getFor${scope}`](owner)).length, 1);
      assert.equal((await taskService[`getFor${scope}`](otherOwner)).length, 0);

      const updated = await taskService[`updateFor${scope}`](
        owner,
        created.id,
        "Updated task",
        3,
        true,
        "conversation-id"
      );
      assert.equal(updated.title, "Updated task");
      assert.equal(updated.order, 3);
      assert.equal(updated.starred, true);
      assert.equal(updated.conversationId, "conversation-id");

      assert.equal(
        await taskService[`removeFor${scope}`](otherOwner, created.id),
        null
      );
      const otherScope = scope === "User" ? "Group" : "User";
      assert.equal(
        await taskService[`removeFor${otherScope}`](owner, created.id),
        null
      );
      assert.notEqual(await Task.findById(created.id), null);

      const deleted = await taskService[`removeFor${scope}`](owner, created.id);
      assert.equal(deleted.id, created.id);
      assert.equal(await Task.findById(created.id), null);
      assert.deepEqual(
        events.map(({ type }) => type),
        ["created", "updated", "deleted"]
      );
    } finally {
      unsubscribe();
    }
  });

  test(`personal/shared task creation preserves supplied ${scope} fields`, async () => {
    const owner = new mongoose.Types.ObjectId();
    const created = await taskService[`createFor${scope}`](
      owner,
      "Supplied task fields",
      0,
      false,
      "conversation-id"
    );

    assert.equal(created.order, 0);
    assert.equal(created.starred, false);
    assert.equal(created.conversationId, "conversation-id");
    const persisted = await Task.findById(created.id);
    assert.equal(persisted.order, 0);
    assert.equal(persisted.starred, false);
    assert.equal(persisted.conversationId, "conversation-id");

    await taskService[`removeFor${scope}`](owner, created.id);
  });
}

test("widget task creation uses the common personal task creation contract", async () => {
  const owner = new mongoose.Types.ObjectId();
  const events = [];
  const unsubscribe = taskEvents.subscribeUser(owner, (event) =>
    events.push(event)
  );
  try {
    const result = await createTaskToolResult(
      { user: { _id: owner } },
      { title: "Widget task", order: 200, starred: true }
    );
    const { task } = JSON.parse(result.content[0].text);

    assert.equal(task.title, "Widget task");
    assert.equal(task.order, 200);
    assert.equal(task.starred, true);
    assert.equal(events.length, 1);
    assert.equal(events[0].task.starred, true);
  } finally {
    unsubscribe();
  }
});

test("group upserts return the saved group and removal returns the deleted group", async () => {
  const group = await groupService.create("test-thread", "https://example.com");
  assert.equal(group.threadId, "test-thread");
  const updated = await groupService.create(
    "test-thread",
    "https://example.com/updated"
  );
  assert.equal(updated.id, group.id);
  assert.equal(updated.serviceUrl, "https://example.com/updated");
  assert.equal((await groupService.get("test-thread")).id, group.id);
  assert.equal((await groupService.remove("test-thread")).id, group.id);
  assert.equal(await groupService.get("test-thread"), null);
});

function verifyIdentity(token) {
  return new Promise((resolve, reject) => {
    passport._strategy("oauth-bearer")._verify(token, (error, user, info) => {
      if (error) reject(error);
      else resolve({ user, info });
    });
  });
}

function deserialize(id) {
  return new Promise((resolve, reject) => {
    passport.deserializeUser(id, {}, (error, user) => {
      if (error) reject(error);
      else resolve(user);
    });
  });
}

test("bearer identity provisions once and session deserialization loads the saved user", async () => {
  const token = {
    oid: randomUUID(),
    name: "Test User",
    given_name: "Test",
    family_name: "User",
    preferred_username: "database-test@example.com",
  };
  const created = await verifyIdentity(token);
  assert.equal(created.user.email, token.preferred_username);
  assert.equal(created.user.accounts[0].uid, token.oid);
  assert.equal(created.info, token);

  const existing = await verifyIdentity(token);
  assert.equal(existing.user.id, created.user.id);
  assert.equal(await User.countDocuments({ "accounts.uid": token.oid }), 1);
  assert.equal((await deserialize(created.user.id)).id, created.user.id);
  assert.equal(
    await deserialize(new mongoose.Types.ObjectId().toString()),
    false
  );
});

test("bearer identity propagates provisioning and lookup failures", async (t) => {
  await assert.rejects(verifyIdentity({ oid: randomUUID() }), {
    name: "ValidationError",
  });
  const error = new Error("Database unavailable");
  t.mock.method(User, "findOne", () => Promise.reject(error));
  await assert.rejects(
    verifyIdentity({ oid: randomUUID() }),
    (e) => e === error
  );
});

test("session deserialization propagates lookup failures", async (t) => {
  const error = new Error("Database unavailable");
  t.mock.method(User, "findById", () => Promise.reject(error));
  await assert.rejects(deserialize("test-id"), (e) => e === error);
});
