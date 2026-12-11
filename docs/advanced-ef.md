# 発展E・Fのコードの流れ

全体の流れ → 各ファイルの役割 → コードの条件、の順で説明します。

## 発展E：検索条件と並べ替えを増やす

検索はすでにあるので、**新しいルーターは作らず、`routes/search.js`へ追加**しています。

操作から表示までは、次の順番です。

```text
views/index.ejs または views/search.ejs
  「解決状態」「並べ替え」を選んで検索ボタンを押す
    ↓ GET /search?status=unresolved&sort=answers
app.js が /search を routes/search.js に渡す
    ↓
req.query から選んだ値を取り出す
    ↓
Prismaで条件に合う質問を、指定した順に取得する
    ↓
views/search.ejs に質問と選択中の条件を渡して表示する
```

`routes/search.js`で読む要点は次の3つです。

```js
if (status === "resolved") where.isResolved = true;
if (status === "unresolved") where.isResolved = false;
```

`where`は「どの質問を取り出すか」です。解決済みを選ぶと`true`の質問、未解決を選ぶと`false`の質問だけにします。「すべて」では、この条件を付けません。キーワード・カテゴリの条件とも同時に使えます。

```js
const orderBy = [{ createday: "desc" }, { id: "desc" }];
if (sort === "answers") orderBy.unshift({ answers: { _count: "desc" } });
```

`orderBy`は「どの順で並べるか」です。通常は新しい順。回答数順を選ぶと、先頭に「回答数が多い順」という条件を追加します。`_count`は件数、`desc`は多いものが先という指定です。同じ回答数なら新しい質問が先になります。

```js
include: { _count: { select: { answers: true } } }
```

これは各質問の回答数も取得する指定です。画面では`questions[i]._count.answers`で「回答数：2件」のように表示します。検索後も`status`と`sort`を画面へ渡すので、選んだ条件が選択欄に残ります。

## 発展F：回答が届いたことを通知する

通知は質問とは別の画面なので、**一覧・既読変更は`routes/notifications.js`と`views/notifications.ejs`を新しく作りました。回答の保存処理は、今までどおり`routes/show.js`にあります。**

まず全体の流れです。

```text
誰かが回答フォームを送る
    ↓
routes/show.js が回答を保存する
    ↓
その質問の持ち主を調べ、同じDBに通知を保存する
    ↓
質問者がログインする
    ↓
画面上の「通知（未読○件）」から /notifications を開く
    ↓
routes/notifications.js が本人宛ての通知だけ取得する
    ↓
views/notifications.ejs で質問・回答内容・既読／未読を表示する
```

### DBには何を保存する？

`prisma/schema.prisma`の`Notification`が通知の保存先です。

| 項目 | 保存するもの |
| --- | --- |
| `id` | 通知自身の番号 |
| `userId` | 通知を受け取る質問者の番号 |
| `answerId` | 届いた回答の番号。1つの回答につき通知は1件 |
| `isRead` | `false`なら未読、`true`なら既読。最初は`false` |
| `createdAt` | 通知を作った日時 |

通知先は、フォームに書かれた番号ではなく、**DBに保存されている質問の`userId`**で決めます。回答を書いた人への通知ではありません。自分の質問に自分で回答した場合も通知します。持ち主の番号がない過去の質問には通知を作りません。追加前の回答についても、さかのぼって通知を作りません。

### 回答と通知はどこで作る？

`routes/show.js`の`POST /:id/answers`にあります。

```js
const answer = await tx.answer.create({ data: { /* 回答の内容 */ } });
if (question.userId !== null) {
  await tx.notification.create({
    data: { userId: question.userId, answerId: answer.id },
  });
}
```

この2つは`prisma.$transaction(...)`の中で実行します。「回答は保存できたが、必要な通知の保存は失敗した」という途中の状態を残さないためです。片方が失敗したら、その組の保存を取り消します。

### 誰の通知を表示・変更する？

`routes/notifications.js`の`GET /`では、次の条件で通知を取り出します。

```js
where: { userId: req.currentUser.id }
```

「ログイン中の人が受取人の通知だけ」という意味です。`app.js`で`/notifications`に接続するので、この`GET /`の実際のURLは`GET /notifications`です。

既読・未読を変えるURLは次の2つです。

| 送る先 | 処理 |
| --- | --- |
| `POST /notifications/:id/read` | `isRead`を`true`にする |
| `POST /notifications/:id/unread` | `isRead`を`false`に戻す |

どちらも`where: { id: req.notificationId, userId: req.currentUser.id }`で更新します。通知番号と受取人の両方が一致するときだけ変わるので、他人の番号を直接送っても変更できません。フォームには既存のCSRF保護も使います。

`lib/auth.js`はログイン中の人の未読通知を数え、`views/partials/account.ejs`が共通のリンクに件数を表示します。画面を開くだけでは既読になりません。「既読にする」を押したときにDBを更新するので、ログアウトしても状態が残ります。回答を削除すると、その回答の通知も`onDelete: Cascade`で削除されます。質問を削除した場合も、回答と通知が連動して削除されます。

## DBへの反映とテスト

新しい通知テーブルは`prisma/migrations/20261211140000_add_notifications/migration.sql`で追加します。既存のデータは消しません。新コードの公開前に、接続先を確認して`npx prisma migrate deploy`を実行します。

`tests/auth.integration.js`は既存機能と境界条件、`tests/production-requirements.cjs`は課題要件全体をHTTP・HTML・DBで確認します。後者は`--run-production`を付けたときだけ公開先でテスト用データを作成し、最後にそのデータを削除します。公開先と同じDBへの接続設定が必要です。`--run-local`なら手元のExpressで検証します。

結果は`test-results/requirements-production.json`または`requirements-local.json`に保存します。実行日時・対象・各項目のPASS/FAIL・後片付けの結果が記録されます。ブラウザの見た目やクリック操作は、このテストの対象に含みません。
