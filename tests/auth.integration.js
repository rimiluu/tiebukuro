// ローカルDBに一時的なユーザーと投稿を作り、最後にテスト用データだけを片付ける。
const test = require("node:test");
const assert = require("node:assert/strict");
const { once } = require("node:events");
const prisma = require("../lib/prisma");
// Vercel用の入口も、同じExpressアプリとして動くことを確認する。
const app = require("../api/index");
const { pool, store } = require("../lib/session");

test("registration, sessions, CSRF and ownership work against PostgreSQL", async t => {
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  const base = `http://127.0.0.1:${server.address().port}`;
  const suffix = Date.now().toString(36);
  const names = [`test-a.b+${suffix}@example.com`, `test_b_${suffix}`];
  const questionIds = [];
  const sessionIds = new Set();
  const password = "test-password-12345";

  t.after(async () => {
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
    try {
      await prisma.question.deleteMany({ where: { id: { in: questionIds } } });
      await prisma.user.deleteMany({ where: { username: { in: names } } });
      await prisma.session.deleteMany({ where: { sid: { in: [...sessionIds] } } });
    } finally {
      store.close();
      await pool.end();
      await prisma.$disconnect();
    }
  });

  function client() {
    return {
      cookie: "", csrf: "",
      async request(path, body) {
        const headers = this.cookie ? { Cookie: this.cookie } : {};
        // 公開想定のテストでは、VercelのHTTPSプロキシ経由を再現する。
        if (process.env.NODE_ENV === "production") headers["X-Forwarded-Proto"] = "https";
        const response = await fetch(base + path, {
          method: body ? "POST" : "GET", headers, redirect: "manual",
          ...(body ? { body: new URLSearchParams({ _csrf: this.csrf, ...body }) } : {}),
        });
        const setCookie = response.headers.get("set-cookie");
        if (setCookie) {
          this.cookie = setCookie.split(";")[0];
          const raw = decodeURIComponent(this.cookie.split("=")[1]);
          if (raw.startsWith("s:")) sessionIds.add(raw.slice(2).split(".")[0]);
        }
        const html = await response.text();
        const match = html.match(/name="_csrf" value="([a-f0-9]+)"/);
        if (match) this.csrf = match[1];
        return { status: response.status, location: response.headers.get("location"), html, setCookie };
      },
    };
  }

  const guest = client(), alice = client(), bob = client();
  let response = await guest.request("/");
  assert.equal(response.status, 200);
  assert.ok(response.html.includes("質問を投稿するには"));
  response = await guest.request("/login");
  assert.equal(response.status, 200);
  assert.ok(response.html.includes("<h1>ログイン</h1>"));
  assert.ok(response.html.includes('action="/login" method="POST"'));
  assert.ok(response.html.includes('autocomplete="current-password"'));
  assert.ok(!response.html.includes('name="passwordConfirm"'));
  assert.ok(!response.html.includes('name="name"'));
  response = await guest.request("/", { title: "denied", Content: "x", category: "授業" });
  assert.equal(response.location, "/login");
  assert.equal((await guest.request("/register", { _csrf: "", username: names[0], name: "x", password })).status, 403);
  assert.equal((await guest.request("/register", { _csrf: "あ".repeat(64) })).status, 403);

  response = await alice.request("/register");
  assert.equal(response.status, 200);
  assert.ok(response.html.includes("<h1>ユーザー登録</h1>"));
  assert.ok(response.html.includes('action="/register" method="POST"'));
  assert.ok(response.html.includes('autocomplete="new-password"'));
  assert.ok(response.html.includes('name="passwordConfirm"'));
  assert.ok(response.html.includes('name="name"'));
  const anonymousCookie = alice.cookie;
  const registration = { username: names[0], name: "<Alice>", password, passwordConfirm: password };
  assert.equal((await alice.request("/register", { ...registration, passwordConfirm: "mismatch" })).status, 400);
  assert.equal((await alice.request("/register", { ...registration, password: "short", passwordConfirm: "short" })).status, 400);
  assert.equal((await alice.request("/register", { ...registration, password: "x".repeat(37), passwordConfirm: "x".repeat(37) })).status, 400);
  response = await alice.request("/register", registration);
  assert.equal(response.status, 303);
  assert.notEqual(alice.cookie, anonymousCookie);
  assert.match(response.setCookie, /HttpOnly/);
  assert.match(response.setCookie, /SameSite=Lax/);
  if (process.env.NODE_ENV === "production") assert.match(response.setCookie, /; Secure/);
  response = await alice.request("/");
  assert.ok(response.html.includes("ログイン中：&lt;Alice&gt;"));
  const user = await prisma.user.findUnique({ where: { username: names[0] } });
  assert.ok(user.passwordHash.startsWith("scrypt:"));
  assert.ok(!user.passwordHash.includes(password));
  assert.ok(await prisma.session.findFirst({ where: { sess: { path: ["userId"], equals: user.id } } }));

  await bob.request("/register");
  assert.equal((await bob.request("/register", registration)).status, 409);
  assert.equal((await bob.request("/register", { ...registration, username: names[1], name: "Bob" })).status, 303);
  await bob.request("/");

  assert.equal((await alice.request("/", { title: `auth_${suffix}`, Content: "original", category: "授業", author: "forged", userId: "0" })).status, 303);
  const question = await prisma.question.findFirst({ where: { userId: user.id } });
  questionIds.push(question.id);
  const url = `/questions/${question.id}`;
  assert.equal(question.author, "<Alice>");
  response = await alice.request(url);
  assert.ok(response.html.includes('id="edit-button"'));
  assert.equal(question.isResolved, false);
  assert.ok(response.html.includes("状態：未解決"));
  assert.ok(response.html.includes("解決済みにする"));
  assert.ok(!(await bob.request(url)).html.includes(`action="${url}/status"`));
  assert.ok(!(await guest.request(url)).html.includes(`action="${url}/status"`));
  assert.equal((await guest.request(url + "/status", { isResolved: "true" })).location, "/login");
  assert.equal((await bob.request(url + "/status", { isResolved: "true" })).status, 403);
  for (const value of ["", "yes", "1"]) {
    assert.equal((await alice.request(url + "/status", { isResolved: value })).status, 400);
  }
  assert.equal((await alice.request(url + "/status", { isResolved: "true", _csrf: "" })).status, 403);
  assert.equal((await prisma.question.findUnique({ where: { id: question.id } })).isResolved, false);
  response = await alice.request(url + "/status", { isResolved: "true" });
  assert.equal(response.status, 303);
  assert.equal(response.location, url);
  assert.equal((await prisma.question.findUnique({ where: { id: question.id } })).isResolved, true);
  assert.ok((await alice.request(url)).html.includes("未解決に戻す"));
  assert.ok((await guest.request(url)).html.includes("状態：解決済み"));
  response = await guest.request("/");
  const article = response.html.split("<article>").find(part => part.includes(`href="${url}"`));
  assert.ok(article.includes("状態：解決済み"));
  response = await guest.request(`/search?keyword=auth_${suffix}`);
  assert.ok(response.html.includes(`href="${url}"`));
  assert.ok(response.html.includes("状態：解決済み"));
  // 同じ送信を繰り返しても、状態が反転しないことを確認する。
  assert.equal((await alice.request(url + "/status", { isResolved: "true" })).status, 303);
  assert.equal((await prisma.question.findUnique({ where: { id: question.id } })).isResolved, true);
  assert.equal((await alice.request(url + "/status", { isResolved: "false" })).status, 303);
  assert.equal((await prisma.question.findUnique({ where: { id: question.id } })).isResolved, false);
  assert.ok((await guest.request(url)).html.includes("状態：未解決"));
  assert.equal((await alice.request(url + "/status", { isResolved: "true" })).status, 303);
  assert.ok(!(await bob.request(url)).html.includes('id="edit-button"'));
  assert.ok(!(await guest.request(url)).html.includes('id="edit-button"'));
  assert.equal((await bob.request(url + "/edit", { title: "bad", Content: "bad", category: "授業" })).status, 403);
  assert.equal((await bob.request(url + "/delete", {})).status, 403);
  assert.equal((await alice.request(url + "/edit", { title: "edited", Content: "edited", category: "その他" })).status, 303);
  assert.equal((await prisma.question.findUnique({ where: { id: question.id } })).title, "edited");
  assert.equal((await prisma.question.findUnique({ where: { id: question.id } })).isResolved, true);
  assert.equal((await bob.request(url + "/answers", { content: "answer", author: "forged" })).status, 303);
  const answer = await prisma.answer.findFirst({ where: { questionId: question.id } });
  assert.equal(answer.author, "Bob");

  // いいね：1人1回、他の人のいいねは取り消せず、件数は未ログインでも見える。
  const answerUrl = url + `/answers/${answer.id}`;
  response = await guest.request(url);
  assert.ok(response.html.includes("いいね：0件"));
  assert.ok(!response.html.includes(`action="${answerUrl}/like"`));
  assert.equal((await guest.request(answerUrl + "/like", {})).location, "/login");
  assert.equal((await alice.request(answerUrl + "/like", { _csrf: "" })).status, 403);
  const likes = await Promise.all([
    alice.request(answerUrl + "/like", { userId: answer.userId }),
    alice.request(answerUrl + "/like", {}),
  ]);
  assert.ok(likes.every(result => result.status === 303));
  assert.equal(await prisma.answerLike.count({ where: { answerId: answer.id } }), 1);
  assert.ok(await prisma.answerLike.findUnique({ where: { userId_answerId: { userId: user.id, answerId: answer.id } } }));
  response = await alice.request(url);
  assert.ok(response.html.includes(`action="${answerUrl}/unlike"`));
  assert.ok(response.html.includes("いいね：1件"));
  assert.equal((await bob.request(answerUrl + "/like", {})).status, 303);
  assert.ok((await guest.request(url)).html.includes("いいね：2件"));
  assert.equal((await alice.request(answerUrl + "/unlike", {})).status, 303);
  assert.equal((await alice.request(answerUrl + "/unlike", {})).status, 303);
  assert.equal(await prisma.answerLike.count({ where: { answerId: answer.id } }), 1);
  assert.ok(!(await alice.request(url)).html.includes(`action="${answerUrl}/unlike"`));
  assert.ok((await bob.request(url)).html.includes(`action="${answerUrl}/unlike"`));

  // 別の質問の回答をURLへ入れても、いいねや選択はできない。
  const otherQuestion = await prisma.question.create({ data: { title: "other", Content: "other", author: user.name, userId: user.id, category: "授業" } });
  questionIds.push(otherQuestion.id);
  const otherAnswer = await prisma.answer.create({ data: { content: "other answer", author: user.name, userId: user.id, questionId: otherQuestion.id } });
  for (const action of ["like", "unlike", "best-answer"]) {
    assert.equal((await alice.request(url + `/answers/${otherAnswer.id}/${action}`, {})).status, 404);
    assert.equal((await alice.request(url + `/answers/abc/${action}`, {})).status, 404);
    assert.equal((await alice.request(url + `/answers/2147483647/${action}`, {})).status, 404);
  }
  assert.equal(await prisma.answerLike.count({ where: { answerId: otherAnswer.id } }), 0);

  // ベストアンサー：質問者だけが1つ選べ、選択・解除と解決状態が連動する。
  assert.ok((await alice.request(url)).html.includes(`action="${answerUrl}/best-answer"`));
  assert.ok(!(await bob.request(url)).html.includes(`action="${answerUrl}/best-answer"`));
  assert.equal((await guest.request(answerUrl + "/best-answer", {})).location, "/login");
  assert.equal((await bob.request(answerUrl + "/best-answer", {})).status, 403);
  assert.equal((await alice.request(answerUrl + "/best-answer", { _csrf: "" })).status, 403);
  assert.equal((await alice.request(url + "/status", { isResolved: "false" })).status, 303);
  assert.equal((await alice.request(answerUrl + "/best-answer", {})).status, 303);
  let selected = await prisma.question.findUnique({ where: { id: question.id } });
  assert.equal(selected.bestAnswerId, answer.id);
  assert.equal(selected.isResolved, true);
  response = await guest.request(url);
  assert.equal((response.html.match(/<h3>ベストアンサー<\/h3>/g) || []).length, 1);
  assert.ok(response.html.includes("状態：解決済み"));
  assert.equal((await bob.request(url + "/best-answer/delete", {})).status, 403);
  assert.equal((await guest.request(url + "/best-answer/delete", {})).location, "/login");
  assert.equal((await alice.request(url + "/best-answer/delete", { _csrf: "" })).status, 403);
  assert.equal((await bob.request(url + "/answers", { content: "second answer" })).status, 303);
  const secondAnswer = await prisma.answer.findFirst({ where: { questionId: question.id, content: "second answer" } });
  assert.equal((await alice.request(url + `/answers/${secondAnswer.id}/best-answer`, {})).status, 303);
  assert.equal((await prisma.question.findUnique({ where: { id: question.id } })).bestAnswerId, secondAnswer.id);
  assert.equal(((await guest.request(url)).html.match(/<h3>ベストアンサー<\/h3>/g) || []).length, 1);
  assert.equal((await alice.request(url + "/status", { isResolved: "false" })).status, 303);
  assert.equal((await prisma.question.findUnique({ where: { id: question.id } })).bestAnswerId, null);
  assert.equal((await alice.request(answerUrl + "/best-answer", {})).status, 303);
  assert.equal((await alice.request(url + "/best-answer/delete", {})).status, 303);
  selected = await prisma.question.findUnique({ where: { id: question.id } });
  assert.equal(selected.bestAnswerId, null);
  assert.equal(selected.isResolved, false);
  assert.equal((await alice.request(answerUrl + "/best-answer", {})).status, 303);
  assert.equal((await alice.request(url + `/answers/${answer.id}/delete`, {})).status, 403);
  assert.equal((await bob.request(url + `/answers/${answer.id}/delete`, {})).status, 303);
  selected = await prisma.question.findUnique({ where: { id: question.id } });
  assert.equal(selected.bestAnswerId, null);
  assert.equal(selected.isResolved, false);
  assert.equal(await prisma.answerLike.count({ where: { answerId: answer.id } }), 0);
  assert.equal((await bob.request(url + "/answers", { content: "cascade test" })).status, 303);
  // ベストアンサーやいいねが残っていても、質問と一緒に安全に削除できる。
  assert.equal((await alice.request(url + `/answers/${secondAnswer.id}/best-answer`, {})).status, 303);
  assert.equal((await alice.request(url + `/answers/${secondAnswer.id}/like`, {})).status, 303);
  assert.equal((await alice.request(url + "/delete", {})).status, 303);
  assert.equal(await prisma.answer.count({ where: { questionId: question.id } }), 0);
  assert.equal(await prisma.answerLike.count({ where: { answerId: secondAnswer.id } }), 0);

  const legacy = await prisma.question.create({ data: { title: "legacy", Content: "old", author: "<Alice>", category: "授業" } });
  questionIds.push(legacy.id);
  assert.equal((await guest.request(`/questions/${legacy.id}`)).status, 200);
  assert.equal((await alice.request(`/questions/${legacy.id}/delete`, {})).status, 403);
  assert.equal((await alice.request(`/questions/${legacy.id}/status`, { isResolved: "true" })).status, 403);
  assert.equal((await alice.request("/search?keyword=legacy&category=授業")).status, 200);
  assert.equal((await alice.request("/questions/abc")).status, 404);
  assert.equal((await alice.request("/questions/abc/status", { isResolved: "true" })).status, 404);
  assert.equal((await alice.request("/questions/2147483647/status", { isResolved: "true" })).status, 404);
  assert.equal((await alice.request("/questions/2147483647/answers", { content: "missing" })).status, 404);

  // F：所有者のいない過去の質問には通知せず、回答だけを保存する。
  assert.equal((await bob.request(`/questions/${legacy.id}/answers`, { content: "legacy answer" })).status, 303);
  const legacyAnswer = await prisma.answer.findFirst({ where: { questionId: legacy.id } });
  assert.equal(await prisma.notification.count({ where: { answerId: legacyAnswer.id } }), 0);
  // E：回答数が同じなら新しい質問を先にする。
  const tied = await guest.request("/search?sort=answers&keyword=tie_" + suffix);
  assert.equal(tied.status, 200);
  const tieQuestions = [];
  for (const offset of [0, 1]) {
    const item = await prisma.question.create({ data: { title: "tie_" + suffix, Content: "tie", author: user.name, userId: user.id, category: "授業", createday: new Date(1700000000000 + offset * 1000) } });
    questionIds.push(item.id); tieQuestions.push(item.id);
  }
  const tieHtml = (await guest.request("/search?sort=answers&keyword=tie_" + suffix)).html;
  assert.ok(tieHtml.indexOf(`href="/questions/${tieQuestions[1]}"`) < tieHtml.indexOf(`href="/questions/${tieQuestions[0]}"`));

  const loggedInCookie = alice.cookie;
  assert.equal((await alice.request("/logout", {})).status, 303);
  const replay = client(); replay.cookie = loggedInCookie;
  assert.ok((await replay.request("/")).html.includes("質問を投稿するには"));
  await alice.request("/login");
  assert.equal((await alice.request("/login", { username: names[0], password: "incorrect" })).status, 401);
  assert.equal((await alice.request("/login", { username: names[0].toUpperCase(), password })).status, 303);
  assert.ok((await alice.request("/")).html.includes("ログイン中：&lt;Alice&gt;"));

  const sid = decodeURIComponent(alice.cookie.split("=")[1]).slice(2).split(".")[0];
  await prisma.session.update({ where: { sid }, data: { expire: new Date(Date.now() - 1000) } });
  assert.ok((await alice.request("/")).html.includes("質問を投稿するには"));
  let limited = false;
  for (let attempt = 0; attempt < 21; attempt++) {
    if ((await guest.request("/login", { username: "_", password })).status === 429) {
      limited = true;
      break;
    }
  }
  assert.ok(limited, "repeated authentication attempts must be rate limited");
  console.log("Verified: registration, login, sessions, CSRF, ownership, question status, likes, best answers, question isolation and cascade deletion.");
});
