import anyTest, { TestFn } from "ava"

const test = anyTest as TestFn<{ port: number }>

import { Straightforward, middleware } from "../src"
import got from "got-cjs"

import { makeProxyAgents, timeout } from "./utils"

let basePort = 10400
test.beforeEach((t) => {
  t.context.port = basePort += 1
})

test("will require auth", async (t) => {
  const port = t.context.port
  const sf = new Straightforward()
  sf.onRequest.use(middleware.auth({ dynamic: true }), middleware.echo)
  await sf.listen(port)

  const user = "foo"
  const pass = "bar"

  const authHeader = `Basic ${Buffer.from(`${user}:${pass}`).toString(
    "base64"
  )}`

  const data = (await got("http://example.com", {
    agent: makeProxyAgents(port),
    headers: { "proxy-authorization": authHeader },
  }).json()) as any
  t.deepEqual(data, {
    url: "http://example.com/",
    locals: {
      isConnect: false,
      proxyPass: "bar",
      proxyUser: "foo",
      urlParts: {
        host: "example.com",
        port: 80,
        path: "/",
      },
    },
  })
  t.is(sf.stats.onRequest, 1)

  sf.close()
  t.pass()
})

const basicAuth = (user: string, pass: string) =>
  `Basic ${Buffer.from(`${user}:${pass}`).toString("base64")}`

test("static auth rejects wrong credentials", async (t) => {
  const port = t.context.port
  const sf = new Straightforward()
  sf.onRequest.use(
    middleware.auth({ user: "alice", pass: "s3cret" }),
    middleware.echo
  )
  await sf.listen(port)

  const res = await got("http://example.com", {
    agent: makeProxyAgents(port),
    headers: { "proxy-authorization": basicAuth("mallory", "x") },
    throwHttpErrors: false,
  })
  t.is(res.statusCode, 407)

  sf.close()
})

test("static auth requires both user and pass", (t) => {
  t.throws(() => middleware.auth({ user: "alice" }))
  t.throws(() => middleware.auth({ user: "alice", pass: "" }))
  t.throws(() => middleware.auth({ pass: "s3cret" }))
  t.notThrows(() => middleware.auth({ dynamic: true }))
})

test("static auth supports a password containing a colon", async (t) => {
  const port = t.context.port
  const sf = new Straightforward()
  sf.onRequest.use(
    middleware.auth({ user: "alice", pass: "pa:ss" }),
    middleware.echo
  )
  await sf.listen(port)

  const ok = await got("http://example.com", {
    agent: makeProxyAgents(port),
    headers: { "proxy-authorization": basicAuth("alice", "pa:ss") },
    throwHttpErrors: false,
  })
  t.is(ok.statusCode, 200)

  const wrong = await got("http://example.com", {
    agent: makeProxyAgents(port),
    headers: { "proxy-authorization": basicAuth("alice", "pa:WRONG") },
    throwHttpErrors: false,
  })
  t.is(wrong.statusCode, 407)

  sf.close()
})
