// 公開先の要件監査。明示的に --run-production を付けたときだけ実行する。
// テスト専用データをHTTP経由で作り、最後にそのデータだけを片付ける。
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { randomBytes } = require("node:crypto");
const prisma = require("../lib/prisma");
const { verifyPassword } = require("../lib/password");

const local = process.argv.includes("--run-local");
if (!local && !process.argv.includes("--run-production")) {
  console.error("公開先でテスト用レコードを作成します。実行する場合は --run-production を付けてください。");
  process.exit(1);
}

let base = "https://tiebukuro.vercel.app";
let localServer;
const runId = `audit_${Date.now().toString(36)}_${randomBytes(3).toString("hex")}`;
const usernames = [`${runId}_a`, `${runId}_b`];
const password = randomBytes(16).toString("hex");
const sessionIds = new Set();
const questionIds = [];
const report = {
  requestedDate: "2026-12-11",
  executedAt: new Date().toISOString(),
  target: base,
  runId,
  method: "公開先へのHTTPフォーム送信・HTML確認・接続先DBの読み取り照合。ブラウザ操作は未確認。",
  cases: [],
  cleanup: {},
};

const rubric = {
  basic1: "基本① 質問の投稿",
  basic2: "基本② 新しい順の一覧・詳細表示",
  basic3: "基本③ 質問の編集・削除と回答の連動削除",
  basic4: "基本④ 複数回答・質問ごとの表示・回答削除",
  basic5: "基本⑤ タイトル／本文検索・カテゴリ絞り込み",
  basic6: "基本⑥ 公開先で登録・取得・更新・削除",
  extraA: "発展A ログイン・ユーザー管理・ハッシュ",
  extraB: "発展B 投稿者ごとの操作権限",
  extraC: "発展C ベストアンサー",
  extraD: "発展D いいね・取り消し・重複防止",
  extraE: "発展E 解決状態の絞り込み・回答数順",
  extraF: "発展F 回答通知・既読／未読管理",
  extraG: "発展G 未解決／解決済みの双方向変更・表示",
};

function safeMessage(error) {
  let message = String(error.message || error);
  const env = require("dotenv").parse(fs.readFileSync(path.join(__dirname, "../.env")));
  for (const value of [...Object.values(env), password]) {
    if (value && value.length >= 8) message = message.split(value).join("[hidden]");
  }
  return message.slice(0, 700);
}

async function check(requirements, name, task) {
  const item = { requirements: [].concat(requirements), name };
  try {
    item.evidence = await task();
    item.status = "PASS";
  } catch (error) {
    item.status = "FAIL";
    item.evidence = safeMessage(error);
  }
  report.cases.push(item);
  console.log(`${item.status}: ${name}`);
}

function ids(html) {
  return [...new Set([...html.matchAll(/href="\/questions\/(\d+)"/g)].map(match => Number(match[1])))];
}

function article(html, marker) {
  return html.split("<article>").find(part => part.includes(marker)) || "";
}

function client() {
  const cookies = new Map();
  return {
    csrf: "",
    sid: "",
    get cookieHeader() { return [...cookies].map(([key, value]) => `${key}=${value}`).join("; "); },
    setCookieHeader(value) {
      cookies.clear();
      for (const pair of value.split("; ")) {
        const index = pair.indexOf("=");
        if (index > 0) cookies.set(pair.slice(0, index), pair.slice(index + 1));
      }
    },
    async request(route, data) {
      const headers = {};
      if (cookies.size) headers.Cookie = this.cookieHeader;
      const response = await fetch(base + route, {
        method: data === undefined ? "GET" : "POST",
        headers,
        redirect: "manual",
        signal: AbortSignal.timeout(40000),
        ...(data === undefined ? {} : { body: new URLSearchParams({ _csrf: this.csrf, ...data }) }),
      });
      const setCookies = response.headers.getSetCookie();
      for (const value of setCookies) {
        const pair = value.split(";")[0];
        const index = pair.indexOf("=");
        const key = pair.slice(0, index);
        const rawValue = pair.slice(index + 1);
        if (!rawValue) cookies.delete(key);
        else cookies.set(key, rawValue);
        if (key === "tiebukuro.sid" && rawValue) {
          const decoded = decodeURIComponent(rawValue);
          if (decoded.startsWith("s:")) {
            this.sid = decoded.slice(2).split(".")[0];
            sessionIds.add(this.sid);
          }
        }
      }
      const html = await response.text();
      const csrf = html.match(/name="_csrf" value="([a-f0-9]+)"/);
      if (csrf) this.csrf = csrf[1];
      return { status: response.status, html, location: response.headers.get("location"), setCookies };
    },
  };
}

async function main() {
  if (local) {
    localServer = require("../api/index").listen(0, "127.0.0.1");
    await require("node:events").once(localServer, "listening");
    base = `http://127.0.0.1:${localServer.address().port}`;
    report.target = base;
    report.method = "隔離したテストDBとExpressへのHTTPフォーム送信・HTML・DB照合";
  }
  const guest = client(), alice = client(), bob = client();
  let originals = [];
  try {
    const home = await guest.request("/");
    assert.equal(home.status, 200, "公開サイトのトップページが200を返すこと");
    originals = await prisma.question.findMany({ orderBy: { id: "asc" } });
    assert.deepEqual(ids(home.html).sort((a, b) => a - b), originals.map(item => item.id), "公開サイトと照合用DBの質問IDが一致すること");
    await check("basic6", "公開URL・DB接続先の照合", async () => ({ http: 200, originalQuestionCount: originals.length }));

    const registrationCookies = [];
    for (const [index, user] of [alice, bob].entries()) {
      const form = await user.request("/register");
      assert.equal(form.status, 200);
      const previousSid = user.sid;
      const registered = await user.request("/register", {
        username: usernames[index], name: `要件確認${index + 1}_${runId}`, password, passwordConfirm: password,
      });
      assert.equal(registered.status, 303, `テストユーザー${index + 1}を登録できること`);
      assert(user.sid !== previousSid, "登録時にセッションIDが更新されること");
      registrationCookies.push(registered.setCookies.join("; "));
      assert.equal((await user.request("/")).status, 200);
    }
    const users = await prisma.user.findMany({ where: { username: { in: usernames } }, orderBy: { username: "asc" } });
    assert.equal(users.length, 2, "公開サイトで登録した2人が照合用DBへ保存されること");
    const userA = users.find(item => item.username === usernames[0]);
    const userB = users.find(item => item.username === usernames[1]);

    await check("extraA", "ユーザーDB保存・ハッシュ・salt・セッション・Cookie", async () => {
      assert(!userA.passwordHash.includes(password), "パスワードを平文保存しないこと");
      assert(userA.passwordHash !== userB.passwordHash, "同じパスワードでもsaltにより保存値が違うこと");
      assert(await verifyPassword(password, userA.passwordHash), "保存したハッシュで本人照合できること");
      assert(!(await verifyPassword("incorrect-password", userA.passwordHash)), "違うパスワードを拒否すること");
      assert(await prisma.session.findUnique({ where: { sid: alice.sid } }), "セッションがDBへ保存されること");
      for (const header of registrationCookies) {
        assert(/HttpOnly/i.test(header)); if (!local) assert(/; Secure/i.test(header)); assert(/SameSite=Lax/i.test(header));
      }
      return { usersSaved: 2, hashed: true, uniqueSalts: true, sessionSaved: true, secureCookie: true };
    });

    await guest.request("/login");
    await check("extraB", "未ログインでの投稿拒否", async () => {
      const response = await guest.request("/", { title: "拒否される投稿", Content: "test", category: "授業" });
      assert.equal(response.status, 303); assert.equal(response.location, "/login");
      return { http: response.status, redirect: response.location };
    });

    const categories = ["授業", "課外活動", "その他"];
    for (let index = 0; index < categories.length; index++) {
      const title = `${runId}_title${index}`;
      const response = await alice.request("/", {
        title, Content: `${runId}_body${index}`, category: categories[index], author: "別人に偽装", isResolved: "true",
      });
      assert.equal(response.status, 303, "質問を投稿できること");
      const question = await prisma.question.findFirst({ where: { title, userId: userA.id } });
      assert(question, "投稿した質問がDBにあること");
      questionIds.push(question.id);
      assert.equal(question.author, userA.name);
      assert.equal(question.category, categories[index]);
      assert.equal(question.Content, `${runId}_body${index}`);
      assert.equal(question.isResolved, false);
    }
    const [q1, q2, q3] = questionIds;
    const url = `/questions/${q1}`;
    await check(["basic1", "basic6"], "3カテゴリの質問投稿とDB保存・投稿者名の自動設定", async () => ({ postedQuestions: 3, categories }));
    await check(["basic2", "extraG"], "新しい順の一覧・詳細・初期状態は未解決", async () => {
      const list = await guest.request("/");
      assert.deepEqual(ids(list.html).filter(id => questionIds.includes(id)), [q3, q2, q1]);
      for (const id of questionIds) {
        const response = await guest.request(`/questions/${id}`);
        assert.equal(response.status, 200); assert(response.html.includes("状態：未解決"));
      }
      return { newestFirst: true, detailHttp: 200, initiallyUnresolved: true };
    });
    await check("basic1", "必須入力・不正カテゴリをサーバーで拒否", async () => {
      assert.equal((await alice.request("/", { title: " ", Content: "test", category: "授業" })).status, 400);
      assert.equal((await alice.request("/", { title: "test", Content: "test", category: "不正" })).status, 400);
      return { rejectedWith: 400 };
    });

    await check("basic5", "タイトル検索・本文検索・カテゴリ・組み合わせ・0件", async () => {
      const search = async params => {
        const response = await guest.request("/search?" + new URLSearchParams(params));
        assert.equal(response.status, 200); return ids(response.html);
      };
      assert.deepEqual(await search({ keyword: `${runId}_title0` }), [q1]);
      assert.deepEqual(await search({ keyword: `${runId}_body1` }), [q2]);
      for (let index = 0; index < categories.length; index++) {
        assert.deepEqual(await search({ keyword: runId, category: categories[index] }), [questionIds[index]]);
      }
      assert.deepEqual(await search({ keyword: `${runId}_title0`, category: "課外活動" }), []);
      const empty = await guest.request("/search?keyword=" + runId + "_does_not_exist");
      assert(empty.html.includes("条件に一致する質問がありません"));
      return { title: true, content: true, allCategories: true, combined: true, zeroResults: true };
    });

    await check("extraB", "他人の質問への直接編集・削除・状態変更を拒否", async () => {
      assert.equal((await bob.request(url + "/edit", { title: "改ざん", Content: "改ざん", category: "授業" })).status, 403);
      assert.equal((await bob.request(url + "/delete", {})).status, 403);
      assert.equal((await bob.request(url + "/status", { isResolved: "true" })).status, 403);
      const question = await prisma.question.findUnique({ where: { id: q1 } });
      assert.equal(question.title, `${runId}_title0`); assert.equal(question.isResolved, false);
      assert(!(await bob.request(url)).html.includes('id="edit-button"'));
      return { rejectedWith: 403, dataUnchanged: true, buttonsHidden: true };
    });

    const answerMarker = `${runId}_answer`;
    assert.equal((await bob.request(url + "/answers", { content: answerMarker + "1", author: "偽装" })).status, 303);
    assert.equal((await bob.request(url + "/answers", { content: answerMarker + "2" })).status, 303);
    assert.equal((await alice.request(`/questions/${q2}/answers`, { content: answerMarker + "Other" })).status, 303);
    const answers = await prisma.answer.findMany({ where: { questionId: q1 }, orderBy: { id: "asc" } });
    assert.equal(answers.length, 2);
    const [a1, a2] = answers;
    const otherAnswer = await prisma.answer.findFirst({ where: { questionId: q2 } });
    await check(["basic4", "basic6"], "複数回答・回答者名・投稿順・質問間の表示分離", async () => {
      assert.equal(a1.author, userB.name);
      const response = await guest.request(url);
      assert(response.html.includes("回答（2件）"));
      assert(response.html.includes(answerMarker + "1")); assert(response.html.includes(answerMarker + "2"));
      assert(!response.html.includes(answerMarker + "Other"));
      assert(response.html.indexOf(answerMarker + "1") < response.html.indexOf(answerMarker + "2"));
      return { answerCount: 2, authorSaved: true, isolatedByQuestion: true };
    });

    await check("extraD", "いいね・二重送信・他人のいいねを取り消せない・件数DB保存", async () => {
      const route = url + `/answers/${a1.id}`;
      assert.equal((await guest.request(route + "/like", {})).location, "/login");
      assert.equal((await alice.request(route + "/like", { userId: userB.id })).status, 303);
      assert.equal((await alice.request(route + "/like", {})).status, 303);
      assert.equal(await prisma.answerLike.count({ where: { answerId: a1.id } }), 1);
      assert(await prisma.answerLike.findUnique({ where: { userId_answerId: { userId: userA.id, answerId: a1.id } } }));
      assert.equal((await bob.request(route + "/like", {})).status, 303);
      assert(article((await guest.request(url)).html, answerMarker + "1").includes("いいね：2件"));
      assert.equal((await alice.request(route + "/unlike", {})).status, 303);
      assert.equal((await alice.request(route + "/unlike", {})).status, 303);
      assert.equal(await prisma.answerLike.count({ where: { answerId: a1.id } }), 1);
      assert(await prisma.answerLike.findUnique({ where: { userId_answerId: { userId: userB.id, answerId: a1.id } } }));
      assert(article((await guest.request(url)).html, answerMarker + "1").includes("いいね：1件"));
      assert.equal((await alice.request(url + `/answers/${otherAnswer.id}/like`, {})).status, 404);
      return { duplicateBlocked: true, cancelOwnOnly: true, dbCountAfterCancel: 1, visibleToGuest: true };
    });

    await check("extraC", "質問者だけがベストアンサーを1つ選択・選び直し・DB保存・表示", async () => {
      assert.equal((await bob.request(url + `/answers/${a1.id}/best-answer`, {})).status, 403);
      assert.equal((await guest.request(url + `/answers/${a1.id}/best-answer`, {})).location, "/login");
      assert.equal((await alice.request(url + `/answers/${otherAnswer.id}/best-answer`, {})).status, 404);
      for (const answer of [a1, a2, a1]) {
        assert.equal((await alice.request(url + `/answers/${answer.id}/best-answer`, {})).status, 303);
        const question = await prisma.question.findUnique({ where: { id: q1 } });
        assert.equal(question.bestAnswerId, answer.id); assert.equal(question.isResolved, true);
        const html = (await guest.request(url)).html;
        assert.equal((html.match(/<h3>ベストアンサー<\/h3>/g) || []).length, 1);
        assert(article(html, answer.content).includes("<h3>ベストアンサー</h3>"));
      }
      return { ownerOnly: true, selectedExactlyOne: true, persisted: true, displayed: true };
    });

    await check("extraE", "解決状態で絞り込む操作があり、解決済みだけ取得できる", async () => {
      const response = await guest.request("/search?" + new URLSearchParams({ keyword: runId, status: "resolved" }));
      const fields = [...response.html.matchAll(/<(?:input|select)[^>]*\bname="([^"]+)"/g)].map(match => match[1]);
      assert(fields.some(name => /status|resolved/i.test(name)), "検索フォームに解決状態の選択欄がない。公開版の項目は " + fields.filter(name => name !== "_csrf").join(", "));
      assert.deepEqual(ids(response.html), [q1]);
      return { resolvedOnly: true };
    });
    await check("extraE", "回答件数の多い順へ並べ替えられる", async () => {
      const response = await guest.request("/search?" + new URLSearchParams({ keyword: runId, sort: "answers" }));
      const fields = [...response.html.matchAll(/<(?:input|select)[^>]*\bname="([^"]+)"/g)].map(match => match[1]);
      assert(fields.some(name => /sort|order/i.test(name)), "検索フォームに並べ替えの選択欄がない。回答2件・1件・0件の質問を作成して確認した。");
      assert.deepEqual(ids(response.html), [q1, q2, q3]);
      return { byAnswerCount: true };
    });
    await check("extraE", "未解決・複合条件・回答数順の同時指定・不正条件の拒否", async () => {
      const search = async params => {
        const response = await guest.request("/search?" + new URLSearchParams(params));
        assert.equal(response.status, 200); return response.html;
      };
      assert.deepEqual(ids(await search({ keyword: runId, status: "unresolved", sort: "answers" })), [q2, q3]);
      const combined = await search({ keyword: runId, category: "授業", status: "resolved", sort: "answers" });
      assert.deepEqual(ids(combined), [q1]);
      assert.match(combined, /value="resolved"\s+selected/);
      assert.match(combined, /value="answers"\s+selected/);
      assert.deepEqual(ids(await search({ keyword: runId, category: "授業", status: "unresolved", sort: "answers" })), []);
      for (const query of ["status=invalid", "sort=invalid", "status=resolved&status=unresolved", "sort=answers&sort=newest"]) {
        assert.equal((await guest.request("/search?" + query)).status, 400);
      }
      return { unresolved: true, combined: true, selectionRetained: true, invalidRejected: true };
    });
    await check("extraF", "新回答の通知先・未読件数・既読と未読のDB保存・本人限定", async () => {
      const notifications = await prisma.notification.findMany({ where: { userId: userA.id } });
      assert.equal(notifications.length, 3);
      assert.deepEqual(notifications.map(n => n.answerId).sort((a,b) => a-b), [a1.id, a2.id, otherAnswer.id].sort((a,b) => a-b));
      assert(notifications.every(n => n.isRead === false));
      assert.equal(await prisma.notification.count({ where: { userId: userB.id } }), 0);
      const notice = notifications.find(n => n.answerId === otherAnswer.id);
      const route = `/notifications/${notice.id}`;
      assert((await alice.request("/")).html.includes("通知（未読3件）"));
      assert.equal((await guest.request("/notifications")).location, "/login");
      const list = await alice.request("/notifications");
      assert.equal(list.status, 200);
      assert(list.html.includes(answerMarker + "Other"));
      assert(list.html.includes(`href="/questions/${q2}"`));
      assert.equal((await prisma.notification.findUnique({ where: { id: notice.id } })).isRead, false, "画面を開くだけでは既読にしない");
      assert(!(await bob.request("/notifications")).html.includes(answerMarker));
      for (const action of ["read", "unread"]) {
        assert.equal((await guest.request(route + "/" + action, {})).location, "/login");
        assert.equal((await bob.request(route + "/" + action, {})).status, 404);
        assert.equal((await alice.request(route + "/" + action, { _csrf: "" })).status, 403);
        assert.equal((await alice.request("/notifications/abc/" + action, {})).status, 404);
        assert.equal((await alice.request("/notifications/2147483647/" + action, {})).status, 404);
      }
      for (const [action, isRead, count] of [["read", true, 2], ["read", true, 2], ["unread", false, 3], ["read", true, 2]]) {
        assert.equal((await alice.request(route + "/" + action, {})).status, 303);
        assert.equal((await prisma.notification.findUnique({ where: { id: notice.id } })).isRead, isRead);
        const html = (await alice.request("/notifications")).html;
        assert(html.includes(`通知（未読${count}件）`));
        assert(article(html, answerMarker + "Other").includes("状態：" + (isRead ? "既読" : "未読")));
      }
      assert.equal((await alice.request("/logout", {})).status, 303);
      await alice.request("/login");
      assert.equal((await alice.request("/login", { username: usernames[0], password })).status, 303);
      assert(article((await alice.request("/notifications")).html, answerMarker + "Other").includes("状態：既読"));
      return { recipientsCorrect: true, unreadCount: true, readUnreadPersisted: true, survivesLogin: true, ownerOnly: true, csrf: true };
    });

    await check("extraG", "解決状態を双方向で変更し、DB・一覧・詳細に反映", async () => {
      for (const resolved of [false, true, false]) {
        assert.equal((await alice.request(url + "/status", { isResolved: String(resolved) })).status, 303);
        const question = await prisma.question.findUnique({ where: { id: q1 } });
        assert.equal(question.isResolved, resolved);
        if (!resolved) assert.equal(question.bestAnswerId, null);
        const text = "状態：" + (resolved ? "解決済み" : "未解決");
        assert((await guest.request(url)).html.includes(text));
        assert(article((await guest.request("/")).html, `href="${url}"`).includes(text));
      }
      return { persisted: true, bothDirections: true, list: true, detail: true };
    });

    await check(["basic3", "basic6"], "自分の質問のタイトル・本文・カテゴリを変更して保存", async () => {
      const title = `${runId}_edited`;
      const content = `${runId}_editedBody`;
      assert.equal((await alice.request(url + "/edit", { title, Content: content, category: "その他" })).status, 303);
      const question = await prisma.question.findUnique({ where: { id: q1 } });
      assert.equal(question.title, title); assert.equal(question.Content, content); assert.equal(question.category, "その他");
      const response = await guest.request(url);
      assert(response.html.includes(title)); assert(response.html.includes(content));
      assert(response.html.includes("カテゴリ：その他"));
      return { title: true, content: true, category: true, persisted: true };
    });

    await check(["basic4", "extraB"], "回答者本人だけが回答を削除できる", async () => {
      assert.equal((await alice.request(url + `/answers/${a1.id}/delete`, {})).status, 403);
      assert.equal((await bob.request(url + `/answers/${otherAnswer.id}/delete`, {})).status, 404);
      assert.equal((await bob.request(url + `/answers/${a1.id}/delete`, {})).status, 303);
      assert.equal(await prisma.answer.findUnique({ where: { id: a1.id } }), null);
      assert(await prisma.answer.findUnique({ where: { id: a2.id } }));
      assert.equal(await prisma.answerLike.count({ where: { answerId: a1.id } }), 0);
      assert.equal(await prisma.notification.count({ where: { answerId: a1.id } }), 0);
      return { otherUserDenied: 403, ownerDeleted: true, otherAnswersPreserved: true };
    });
    await check(["basic3", "basic6"], "質問削除で回答・いいねも削除し、公開先から消える", async () => {
      assert.equal((await alice.request(url + `/answers/${a2.id}/like`, {})).status, 303);
      assert.equal((await alice.request(url + `/answers/${a2.id}/best-answer`, {})).status, 303);
      assert.equal((await alice.request(url + "/delete", {})).status, 303);
      assert.equal((await guest.request(url)).status, 404);
      assert.equal(await prisma.question.findUnique({ where: { id: q1 } }), null);
      assert.equal(await prisma.answer.count({ where: { questionId: q1 } }), 0);
      assert.equal(await prisma.answerLike.count({ where: { answerId: a2.id } }), 0);
      assert.equal(await prisma.notification.count({ where: { answerId: a2.id } }), 0);
      assert(!ids((await guest.request("/")).html).includes(q1));
      return { questionDeleted: true, answersDeleted: true, likesDeleted: true, detailHttp: 404 };
    });

    await check("extraA", "ログアウト・古いCookie無効化・再ログイン", async () => {
      const previousCookie = alice.cookieHeader;
      const previousSid = alice.sid;
      assert.equal((await alice.request("/logout", {})).status, 303);
      assert.equal(await prisma.session.findUnique({ where: { sid: previousSid } }), null);
      const replay = client(); replay.setCookieHeader(previousCookie);
      assert((await replay.request("/")).html.includes("質問を投稿するには"));
      await alice.request("/login");
      assert.equal((await alice.request("/login", { username: usernames[0], password: "wrong-password" })).status, 401);
      assert.equal((await alice.request("/login", { username: usernames[0].toUpperCase(), password })).status, 303);
      assert((await alice.request("/")).html.includes(userA.name));
      return { logout: true, previousSessionDeleted: true, wrongPasswordDenied: 401, loginAgain: true };
    });
  } catch (error) {
    report.setupOrExecutionError = safeMessage(error);
    console.log("ERROR: " + report.setupOrExecutionError);
  } finally {
    try {
      const users = await prisma.user.findMany({ where: { username: { in: usernames } }, select: { id: true } });
      const userIds = users.map(item => item.id);
      const ours = await prisma.question.findMany({
        where: { userId: { in: userIds }, title: { startsWith: runId } }, select: { id: true },
      });
      // HTTPで残ったテスト質問だけを削除し、失敗時も同じID・所有者条件で片付ける。
      for (const item of ours) {
        try { await alice.request(`/questions/${item.id}/delete`, {}); } catch {}
      }
      const fallback = await prisma.question.deleteMany({ where: { id: { in: ours.map(item => item.id) }, userId: { in: userIds }, title: { startsWith: runId } } });
      const deletedUsers = await prisma.user.deleteMany({ where: { id: { in: userIds }, username: { in: usernames } } });
      await prisma.session.deleteMany({ where: { OR: [
        { sid: { in: [...sessionIds] } },
        ...userIds.map(id => ({ sess: { path: ["userId"], equals: id } })),
      ] } });
      const originalAfter = await prisma.question.findMany({ where: { id: { in: originals.map(item => item.id) } }, orderBy: { id: "asc" } });
      const originalsUnchanged = JSON.stringify(originalAfter) === JSON.stringify(originals);
      report.cleanup = {
        completed: true, deletedTestUsers: deletedUsers.count, fallbackDeletedQuestions: fallback.count,
        remainingTestQuestions: await prisma.question.count({ where: { title: { startsWith: runId } } }),
        remainingTestUsers: await prisma.user.count({ where: { username: { in: usernames } } }),
        originalQuestionsUnchanged: originalsUnchanged,
      };
      console.log("CLEANUP: " + JSON.stringify(report.cleanup));
    } catch (error) {
      report.cleanup = { completed: false, error: safeMessage(error) };
      console.log("CLEANUP ERROR: " + report.cleanup.error);
    }
    if (localServer) {
      localServer.closeAllConnections();
      await new Promise(resolve => localServer.close(resolve));
      const { pool, store } = require("../lib/session");
      store.close();
      await pool.end();
    }
    await prisma.$disconnect();
    report.requirements = Object.entries(rubric).map(([id, name]) => {
      const cases = report.cases.filter(item => item.requirements.includes(id));
      return { id, name, status: cases.some(item => item.status === "FAIL") ? "FAIL" : cases.length ? "PASS" : "UNVERIFIED", caseCount: cases.length };
    });
    const directory = path.join(__dirname, "../test-results");
    fs.mkdirSync(directory, { recursive: true });
    fs.writeFileSync(path.join(directory, local ? "requirements-local.json" : "requirements-production.json"), JSON.stringify(report, null, 2) + "\n");
    console.log("SUMMARY: " + JSON.stringify(report.requirements));
    if (report.setupOrExecutionError || report.requirements.some(item => item.status !== "PASS") || !report.cleanup.completed) process.exitCode = 1;
  }
}

main();
