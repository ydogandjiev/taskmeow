/* eslint-disable jest/expect-expect */
import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { Readable } from "node:stream";

for (const [name, manifest] of [
  ["root", "../package.json"],
  ["server", "./package.json"],
]) {
  const load = createRequire(new URL(manifest, import.meta.url));

  test(`${name} Request preserves multipart fields, quoted filenames and streamed files`, async (t) => {
    let received;
    const server = createServer(async (req, res) => {
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      received = {
        headers: req.headers,
        body: Buffer.concat(chunks),
      };
      res.setHeader("Content-Type", "application/json");
      res.end(JSON.stringify({ ok: true }));
    });
    t.after(
      () =>
        new Promise((resolve) => {
          server.close(resolve);
          server.closeAllConnections();
        })
    );
    await new Promise((resolve, reject) => {
      server.once("error", reject);
      server.listen(0, "127.0.0.1", resolve);
    });

    const binary = Buffer.from([0, 1, 127, 255]);
    const filename = 'task "notes".bin';
    const result = await load("request-promise").post({
      url: `http://127.0.0.1:${server.address().port}/upload`,
      proxy: false,
      timeout: 5000,
      json: true,
      formData: {
        title: "Test task",
        attachment: {
          value: binary,
          options: { filename, contentType: "application/octet-stream" },
        },
        notes: {
          value: Readable.from(["Streamed notes"]),
          options: {
            filename: "notes.txt",
            contentType: "text/plain",
            knownLength: Buffer.byteLength("Streamed notes"),
          },
        },
      },
    });
    assert.deepEqual(result, { ok: true });

    const form = await new Response(received.body, {
      headers: { "Content-Type": received.headers["content-type"] },
    }).formData();
    assert.equal(form.get("title"), "Test task");
    const attachment = form.get("attachment");
    assert.equal(decodeURIComponent(attachment.name), filename);
    assert.equal(attachment.type, "application/octet-stream");
    assert.deepEqual(Buffer.from(await attachment.arrayBuffer()), binary);
    assert.equal(await form.get("notes").text(), "Streamed notes");
  });

  test(`${name} proxy trust limits IPv4-mapped IPv6 subnets to their configured addresses`, () => {
    const trust = load("proxy-addr").compile("::ffff:192.0.2.0/120");
    assert.equal(trust("192.0.2.10"), true);
    assert.equal(trust("::ffff:192.0.2.10"), true);
    assert.equal(trust("198.51.100.10"), false);
    assert.equal(trust("::ffff:198.51.100.10"), false);
    assert.equal(trust("2001:db8::1"), false);
  });
}
