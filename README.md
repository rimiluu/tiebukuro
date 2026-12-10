Create（登録）
- 質問の登録処理が書かれているファイル・コードの場所
- フォームから送信されたデータの受け取り方
- データベースへの保存処理
Update（更新）
- 質問の更新処理が書かれているファイル・コードの場所
- 更新対象となる質問の特定方法
- データベースの更新処理
Delete（削除）
- 質問の削除処理が書かれているファイル・コードの場所
- 削除対象となる質問の特定方法
- データベースの削除処理
動画の条件
- 5分程度の画面録画とする。
- GitHub上のソースコードを実際に表示すること。
- 自分の声で処理の役割を説明すること。
- MP4形式など、通常のMAC環境で閲覧できる動画URLを提出すること。






# 神山の知恵袋

質問を投稿して、回答できるアプリです。C21の投稿アプリを土台に、質問と回答の関係、ログイン機能を追加しています。

この説明書は、次の順番で読めるようにしています。

| 読む順番 | ここで分かること |
| --- | --- |
| **第1部：全体の流れ** | 操作すると、どのファイルを通って何が起きる？ |
| **第2部：それぞれのコードの流れ** | 各ファイルの中で、何をどんな順番でしている？ |
| **第3部：条件式・記号を細かく読む** | `if`の条件や`?`、`||`などは、どう読めばよい？ |

**最初は第1部だけで大丈夫です。** 第2部では、実際のファイルを横に開いて読んでください。条件式で止まったら、第3部の対応する説明に進めます。起動コマンドは付録A、授業に沿ったVercel・Neonへの公開手順は付録Cにあります。

# 第1部：全体の流れ

ここでは、条件式の細かい書き方は扱いません。まず「何が起きるか」を追います。

## 1-1. アプリで何ができる？

```text
質問一覧を見る・検索する             ← ログインなしでもできる
    ↓ 質問を選ぶ
質問の内容と回答を見る               ← ログインなしでもできる

ユーザー登録する／ログインする
    ↓
質問・回答を投稿する
    ↓
自分の質問を編集・削除する／自分の回答を削除する
    ↓
自分の質問を「解決済み」にする／「未解決」に戻す

ログインした人：回答にいいねする／自分のいいねを取り消す
質問者本人：回答を1つベストアンサーに選ぶ → 質問が解決済みになる
```

閲覧・検索をログインなしで使えるようにしたのは、このアプリの設計判断です。課題にそう明記されていると確認したものではありません。

## 1-2. 操作がコードを通る道筋

画面を開くときも、ボタンからフォームを送るときも、基本はこの順番です。

```text
ブラウザで操作する
    ↓
app.js                   アクセスを受け取り、対応するルートへ渡す
    ↓
routesの中の.js          必要ならDBを調べる・保存する
    ↓
ブラウザに返事をする     画面のHTML(ejs)を返すか、別のURLへ移動させる
```

「ルート」は、**どのURLへの、どの種類のアクセスを、どの処理で受け取るか**の決まりです。

| アクセスの種類 | このアプリでの使い道 |
| --- | --- |
| GET | 画面を開く、検索結果を取得する |
| POST | フォームの内容を送る、保存・変更・削除を頼む |

## 1-3. 例：ログイン画面を開く

```text
ブラウザで /login を開く
    ↓ 「GET /login」が届く
app.js
    ↓
routes/login.js          ログイン画面を表示する処理を実行
    ↓ res.render("login", ...)
views/login.ejs          HTMLのひな形に必要な値を入れる
    ↓
ブラウザにログイン画面が表示される
```

`res.render`は「EJSからHTMLを作って返す」という処理です。EJSは、HTMLにJavaScriptの値を埋め込める画面のひな形です。

## 1-4. 例：ユーザー登録ボタンを押す

```text
views/register.ejsから作られた登録画面で入力する
    ↓ 登録ボタンを押す
ブラウザが「POST /register」と入力内容を送る
    ↓
app.js
    ↓
routes/register.js      入力チェック → ユーザーをDBに保存
    ↓
lib/session.js          登録したユーザーのログイン状態を保存
    ↓ 質問一覧へ移動するようブラウザに伝える
ブラウザが改めて「GET /」で一覧を開く
```

登録後は、そのままログインします。

## 1-5. DBを使う部分はどうつながる？

```text
routesの中の.js
    ↓ lib/prisma.jsで用意したprismaを使う
PrismaClient            JavaScriptからDBを操作する
    ↓
PostgreSQL              実際のデータを保存する
```

`prisma/schema.prisma`には、保存する項目とデータ同士の関係を書きます。ユーザー登録のたびに、このファイルを書き換えるわけではありません。

## 1-6. どの操作を、どのファイルで読む？

| 操作 | 処理を書くファイル | 画面のファイル |
| --- | --- | --- |
| ログイン・ログアウト | `routes/login.js` | `views/login.ejs` |
| 新規登録 | `routes/register.js` | `views/register.ejs` |
| 質問一覧・質問投稿 | `routes/index.js` | `views/index.ejs` |
| 質問検索 | `routes/search.js` | `views/search.ejs` |
| 質問詳細・編集・削除・回答 | `routes/show.js` | `views/show.ejs` |

**ここまでで「操作 → app.js → routesの処理 → ブラウザへの返事」が追えたら、第2部へ進みます。**

# 第2部：それぞれのコードの流れ

各項目は「目的 → 実行する順番 → コードの要点」で説明します。掲載コードは要点の抜粋で、そのままファイル全体を置き換えるためのコードではありません。

## 2-1. app.js：アプリの入口を用意する

開くファイル：[app.js](app.js)

**目的：起動時に必要な設定を登録し、アクセスが来たら対応する処理へ渡す。**

起動時には、おおむね次の順番で準備します。

```text
使うファイルを読み込む
    ↓
Expressのアプリを作る
    ↓
EJS・フォーム入力・セッションなどの設定をする
    ↓
どのルーターへアクセスを渡すか登録する
    ↓
見つからないURLやエラーへの対応を登録する
    ↓
app.listenでアクセスを待つ
```

最初の読み込みがこれです。

```js
const loginRouter = require("./routes/login");
const registerRouter = require("./routes/register");
```

`require`は別のファイルを読み込むためのものです。読み込んだルーターを次の行でアプリに接続します。

```js
app.use("/", loginRouter);
app.use("/", registerRouter);
app.use("/", indexRouter);
app.use("/search", searchRouter);
app.use("/questions", showRouter);
```

例えば「GET /login」が来たら、`loginRouter`の中の`router.get("/login", ...)`が対応します。同じ`"/"`を使う理由を詳しく知りたい場合は、**3-1**へ進んでください。

アクセスが来るたびに、ルートへ渡す前に次の処理も通ります。

| 処理 | 用意するもの・確認するもの |
| --- | --- |
| `express.urlencoded(...)` | フォーム入力を`req.body`で使えるようにする |
| `sessionMiddleware` | 保存済みセッションを`req.session`で使えるようにする |
| `loadUser` | 今ログインしている人を調べる |
| `checkCsrf` | フォーム送信の確認用トークンを照合する。GETでは照合せず次へ進む |

この途中に挟む共通処理を「ミドルウェア」と呼びます。どの処理も目的があって入れています。Expressを動かすだけで、これらすべてが必須という意味ではありません。

なお、起動時に`router.get`などで登録する関数の中身は、そのアクセスが来たときに動きます。起動しただけで全ユーザーの登録処理などが実行されるわけではありません。

## 2-2. Prisma：保存先の形を決め、DBを操作する

開くファイル：[schema.prisma](prisma/schema.prisma) → [lib/prisma.js](lib/prisma.js)

**目的：質問・回答・ユーザーなどをDBへ保存し、取り出せるようにする。**

DBの構造を準備する順番は、次のとおりです。

```text
schema.prismaに保存項目を書く
    ↓ マイグレーション
DBにテーブルや列を作る
    ↓ PrismaClientを生成
JavaScriptからその構造を操作できるようになる
```

今のモデル（保存するデータの種類）は次の5つです。

| モデル | 主に保存する内容 |
| --- | --- |
| `Question` | 質問のタイトル・本文・投稿者名・カテゴリ・解決状態・投稿者のユーザー番号 |
| `Answer` | 回答の本文・回答者名・回答先の質問番号・回答者のユーザー番号 |
| `User` | ログインID・表示名・パスワードのハッシュ |
| `Session` | ログイン状態などと有効期限。DB上のテーブル名は`session` |
| `AnswerLike` | 誰が、どの回答にいいねしたか |

`lib/prisma.js`では、DB操作に使うものを用意して外へ渡します。

```js
const { PrismaClient } = require("@prisma/client");
const prisma = new PrismaClient();
module.exports = prisma;
```

各ルートは、この`prisma`を読み込んで使います。

```js
const prisma = require("../lib/prisma");
```

| コード | DBに頼むこと |
| --- | --- |
| `prisma.user.create(...)` | ユーザーを保存する |
| `prisma.user.findUnique(...)` | ログインIDなどでユーザーを1人探す |
| `prisma.question.findMany(...)` | 条件に合う質問を複数取得する |
| `prisma.question.update(...)` | 指定した質問を更新する |

モデルの`@unique`や`Int?`などの記号は**3-7**で説明します。

## 2-3. ログイン画面・登録画面：入力と送信先を用意する

開くファイル：[views/login.ejs](views/login.ejs)・[views/register.ejs](views/register.ejs)

**目的：入力欄を表示し、ボタンを押したら決められたURLへ送る。**

```text
ルートからres.renderでEJSを指定する
    ↓
errorやvaluesなどの値を入れてHTMLを作る
    ↓
ブラウザが画面を表示する
    ↓ フォームを送信する
actionに書いたURLへ、methodに書いた種類で送る
```

ログイン画面には、ログイン用の送信先を直接書いています。

```html
<form action="/login" method="POST">
```

登録画面には、登録用の送信先を直接書いています。

```html
<form action="/register" method="POST">
```

入力欄の`name`が、サーバーで受け取る項目名になります。

```html
<input name="username">
```

この欄の入力は、サーバー側で`req.body.username`として受け取れます。

| 画面へ渡す値 | 用途 |
| --- | --- |
| `error` | 入力内容に問題があったときの説明文。最初は空文字 |
| `values` | エラー時に前のログインIDなどを再表示する。パスワードは含めない |
| `currentUser` | ログイン中の人。共通処理の`loadUser`から渡す |
| `csrfToken` | フォーム送信を確認するための値。`loadUser`で用意する |

`<%= ... %>`や`include`、入力欄の長い設定は**3-5**へ進んでください。

## 2-4. routes/register.js：新規ユーザーを登録する

開くファイル：[routes/register.js](routes/register.js)

**目的：登録画面を出し、送られた内容を確認してユーザーを保存する。**

画面を開く処理はこれです。

```js
router.get("/register", (req, res) => {
  if (req.currentUser) return res.redirect("/");
  res.render("register", { error: "", values: {} });
});
```

「GET /register」が来たら、ログイン済みの人は一覧へ戻し、それ以外の人には`views/register.ejs`を使って画面を返します。

登録ボタンを押した後は、同じファイルの別の処理が受け取ります。

```js
router.post("/register", loginLimit, async (req, res, next) => {
  // 入力チェック・ユーザー保存・ログイン
});
```

中を読む順番は、次のとおりです。

```text
loginLimitで試行回数を確認
    ↓
req.bodyからID・表示名・パスワード・確認用パスワードを受け取る
    ↓
IDと表示名を整え、valuesに入れる
    ↓
文字数・使える文字・確認用パスワードとの一致をチェック
    ↓ 問題なければ
hashPasswordでパスワードをハッシュ化
    ↓
prisma.user.createでUserに保存
    ↓
signInでログイン状態を保存し、一覧へ移動
```

保存の中心はこの行です。

```js
const user = await prisma.user.create({
  data: { ...values, passwordHash: await hashPassword(password) }
});
```

保存に成功すると、作成したユーザーが`user`に入ります。その`user.id`を次の処理へ渡します。

```js
signIn(req, res, next, user.id);
```

入力に問題がある場合は、エラー文と入力済みのID・表示名を渡して登録画面を表示し直します。IDの重複はDBのエラーを受け取って案内します。条件式の詳しい読み方は**3-3・3-4**へ進んでください。

## 2-5. routes/login.js：本人か確認してログインする

開くファイル：[routes/login.js](routes/login.js)

**目的：既存のユーザーを探し、パスワードが合っているか確認する。**

```text
GET /login
    → res.render("login", ...)でログイン画面を返す

POST /login
    ↓
試行回数を確認し、入力されたIDとパスワードを受け取る
    ↓
IDを整えて、入力の形式を確認
    ↓
prisma.user.findUniqueで、そのIDのUserを探す
    ↓
verifyPasswordでパスワードを照合
    ↓ 合っていれば
signInでログイン状態を保存し、一覧へ移動
```

ユーザーを探す中心のコードはこれです。

```js
const user = await prisma.user.findUnique({
  where: { username: values.username }
});
```

`where`は「この条件に合うデータ」という指定です。この場合は、入力されたログインIDと同じ`username`を持つユーザーを探します。

見つからない、またはパスワードが違う場合は、`invalid()`という関数でエラー文を出します。`invalid`は、このファイル内で自分たちが定義した名前です。

`dummyHash`は、未登録のIDでもパスワードの計算を行うための仮の値です。応答の速さからIDの登録状況を推測されにくくします。これで仮のユーザーを登録することはありません。

同じファイルの`POST /logout`では、セッションを削除し、Cookieを消して一覧へ戻します。

## 2-6. lib/session.js：ログイン状態を保存する

開くファイル：[lib/session.js](lib/session.js)

**目的：画面を移動しても、誰がログインしたか分かるようにする。**

このファイルには、保存方法の設定と、成功時に使う`signIn`関数があります。

```text
signInにユーザー番号を渡す
    ↓
セッションIDを作り直す
    ↓
req.session.userIdにユーザー番号を入れる
    ↓
セッションをDBへ保存
    ↓
ブラウザに一覧への移動を指示する
```

コードの中心はこの2つです。

```js
req.session.userId = userId;
req.session.save(...);
```

| 保存先 | 入っているもの |
| --- | --- |
| ブラウザのCookie | セッションを識別する値 |
| DBの`session`テーブル | ユーザー番号などのセッションの中身と有効期限 |

DBへの保存・取得は、ここで設定した`connect-pg-simple`というライブラリが担当します。通常の処理では`prisma.session.create`を直接呼んでいません。

次のアクセスでブラウザがCookieを送ると、`sessionMiddleware`が対応するセッションを取り出します。

## 2-7. lib/auth.js：ログイン中の人と、操作できるかを確認する

開くファイル：[lib/auth.js](lib/auth.js)

**目的：ログインや権限の確認を、各ルートから使えるようにする。**

| 名前 | 中で行うこと |
| --- | --- |
| `loadUser` | セッションのユーザー番号 → Userを取得 → `req.currentUser`とEJS側の`currentUser`へ渡す |
| `requireLogin` | 未ログインならログイン画面へ移動。ログイン済みなら次へ進む |
| `requireQuestionOwner` | URLの質問を取得 → 質問の`userId`とログイン中の人の`id`を比較 → 同じなら次へ進む |
| `checkCsrf` | 送信された`_csrf`と、セッション側の確認用トークンを照合する |
| `loginLimit` | ログインと登録の試行回数を、同じIPから合わせて15分間に20回までに制限する |

自分の投稿か調べる中心は、**ユーザー番号の比較**です。

```js
question.userId !== req.currentUser.id
```

違えば操作を断り、同じなら次へ進みます。同じ表示名の人でも、ユーザー番号が違えば別人です。

`loadUser`はフォームの確認用トークンも用意します。そのため、ログイン前でもセッションは作られます。**セッションがあるだけでログイン済みにはなりません。**

## 2-8. lib/password.js：パスワードを保存用の値に変換し、照合する

開くファイル：[lib/password.js](lib/password.js)

**目的：パスワードそのものをDBへ保存せず、入力が合っているか確かめる。**

```text
登録時：入力パスワード → hashPassword → ハッシュをDBに保存

ログイン時：入力パスワード ＋ 保存済みハッシュ → verifyPassword → 合っているか返す
```

ハッシュは、照合用に計算した値です。元のパスワードへ戻すための暗号化ではありません。ランダムな`salt`という値を加えて計算するので、同じパスワードでも保存するハッシュは毎回違います。

このファイルにある`128`は、ハッシュの形式を調べるための長さです。パスワードの上限36文字とは別です。

## 2-9. 質問一覧・投稿・検索のコード

開くファイル：[routes/index.js](routes/index.js)・[routes/search.js](routes/search.js)

| 操作 | 処理の順番 |
| --- | --- |
| `GET /` | 質問を新しい順で取得 → `res.render("index", { questions })`で一覧を返す |
| `POST /` | ログインを確認 → 入力チェック → 質問を保存 → 一覧へ移動 |
| `GET /search` | `req.query`から検索条件を取得 → DBの検索条件を作る → 質問を取得 → 検索結果を返す |

投稿ではフォームから送られた名前を使わず、ログイン中のユーザー情報を保存します。

```js
author: req.currentUser.name,
userId: req.currentUser.id,
```

検索では、タイトルか質問本文にキーワードが含まれる質問を探します。カテゴリも指定した場合は、そのカテゴリにも一致する質問を探します。

## 2-10. 質問詳細・編集・削除・回答のコード

開くファイル：[routes/show.js](routes/show.js)

最初に`router.param("id", ...)`でURLの質問IDを確認し、数値として`req.questionId`へ入れます。その後、操作に対応する処理へ進みます。

| 操作 | 処理の順番 |
| --- | --- |
| 詳細表示 | IDで質問を1件取得 → その質問の回答も取得 → `show.ejs`へ渡す |
| 質問編集 | ログイン確認 → 質問の持ち主を確認 → 入力チェック → `update`で変更 → 詳細へ戻る |
| 質問削除 | ログイン確認 → 質問の持ち主を確認 → `delete`で削除 → 一覧へ戻る |
| 回答投稿 | ログイン確認 → 入力チェック → 質問とユーザーを関連付けて回答を保存 → 詳細へ戻る |
| 回答削除 | ログイン確認 → その質問に属する回答か確認 → 回答の持ち主を確認 → 削除 → 詳細へ戻る |

詳細の取得では、次の指定で質問に付いた回答も取り出します。

```js
include: {
  answers: { orderBy: [{ createday: "asc" }, { id: "asc" }] }
}
```

`include`は「関連するデータも含める」という指定です。回答は古い順、同じ日時ならIDの小さい順です。

質問を消すと回答も消えるのは、Prismaモデルの関係に`onDelete: Cascade`と指定しているためです。

`show.ejs`では自分の投稿にだけ操作ボタンを表示します。サーバー側でも持ち主を確認するので、画面のボタンを隠すだけに頼ってはいません。

## 2-11. 質問を「解決済み」にするコード

開くファイル：[schema.prisma](prisma/schema.prisma) → [views/show.ejs](views/show.ejs) → [routes/show.js](routes/show.js)

**目的：質問者本人が、質問の未解決／解決済みを変更できるようにする。**

全体の流れは次のとおりです。

```text
質問を投稿する → 最初は「未解決」
    ↓
質問者本人が詳細画面の「解決済みにする」を押す
    ↓ POST /questions/質問番号/status
ログイン確認 → 質問者本人か確認 → 送信された値を確認
    ↓
DBのisResolvedをtrueに更新する
    ↓
詳細画面へ戻り「解決済み」と表示する
```

PrismaのQuestionに、次の項目を追加しています。

```prisma
isResolved Boolean @default(false)
```

`Boolean`は`true`か`false`を保存する型です。`false`が未解決、`true`が解決済みです。最初は`false`になり、既存の質問にも未解決を設定しています。

詳細画面のフォームは、次の値を送ります。

```html
<input type="hidden" name="isResolved" value="true">
```

フォームから届く値は文字列なので、ルート側で文字列の`"true"`か`"false"`かを確認します。それ以外は登録せず、エラーを返します。

```js
const data = { isResolved: isResolved === "true" };
if (!data.isResolved) data.bestAnswerId = null;
```

`isResolved === "true"`の比較結果はBooleanになります。文字列が`"true"`なら`true`、`"false"`なら`false`をDBへ保存します。`Boolean("false")`と書くと空でない文字列なので`true`になってしまうため、ここでは比較で変換しています。

状態変更の処理は、編集と同じ権限確認を使います。

```js
router.post("/:id/status", requireLogin, requireQuestionOwner, async (req, res, next) => {
  // 入力チェック → 状態を更新 → 詳細へ戻る
});
```

解決済みの質問には、本人だけに「未解決に戻す」を表示します。未解決へ戻すと、ベストアンサーの選択も解除します。ボタンは変更後の状態を明示して送るので、同じ送信を繰り返しても勝手に状態が反転しません。

一覧・検索結果・詳細では全員が状態を見られます。解決済みでも質問を一覧から消したり、回答を禁止したりはしません。持ち主が不明の過去の質問は、状態変更の対象外です。

## 2-12. 回答の「いいね」のコード

開くファイル：[schema.prisma](prisma/schema.prisma) → [views/show.ejs](views/show.ejs) → [routes/show.js](routes/show.js)

**目的：ログインした人が回答に1回いいねでき、自分のいいねを取り消せるようにする。**

```text
回答の「いいねする」を押す
    ↓ POST /questions/質問番号/answers/回答番号/like
ログイン確認 → この質問に属する回答か確認
    ↓
AnswerLikeに「ログイン中のユーザー番号・回答番号」を1件保存
    ↓
詳細画面へ戻り、いいね件数と「いいねを取り消す」を表示
```

DBに保存するのは、単なる件数ではなく次の組み合わせです。

| userId（誰が） | answerId（どの回答に） |
| --- | --- |
| 5 | 10 |
| 8 | 10 |

この例では回答10に2人がいいねしています。Prismaの`@@id([userId, answerId])`で同じ組み合わせを重複禁止にし、保存時の`skipDuplicates: true`で二重送信を受けても増やさないようにしています。

表示時は`_count`で回答ごとの全いいね数を数え、それとは別にログイン中の人のいいねがあるか調べます。EJSでは`answer._count.likes`が件数、`answer.likes.length > 0`が「自分はいいね済みか」の確認です。

取り消し先は`POST /questions/質問番号/answers/回答番号/unlike`です。削除条件にログイン中の`userId`を入れるので、他人のいいねは消せません。フォームで別のユーザー番号を送っても、その番号は使いません。

未ログインの人も件数は見られます。自分の回答へのいいねもできます。回答やユーザーを削除すると、それに紐づくいいねもDBの`onDelete: Cascade`で削除されます。

## 2-13. ベストアンサーのコード

開くファイル：[schema.prisma](prisma/schema.prisma) → [views/show.ejs](views/show.ejs) → [routes/show.js](routes/show.js)

**目的：質問者本人が、その質問の回答を1つ選べるようにする。**

```text
質問者本人が「ベストアンサーに選ぶ」を押す
    ↓ POST /questions/質問番号/answers/回答番号/best-answer
ログイン確認 → 質問者本人か確認 → この質問の回答か確認
    ↓
QuestionのbestAnswerIdに、選んだ回答番号を保存
QuestionのisResolvedをtrueにする
    ↓
詳細画面へ戻り、選んだ回答に「ベストアンサー」と表示
```

保存する部分の要点は次のとおりです。

```js
data: { bestAnswerId: req.answerId, isResolved: true }
```

質問側に「選んだ回答の番号」を1つだけ保存します。別の回答を選ぶと、この番号が置き換わるので、同時に複数の回答をベストアンサーにしません。

| 操作 | 結果 |
| --- | --- |
| ベストアンサーを選ぶ・選び直す | 選んだ回答番号を保存し、解決済みにする |
| 「ベストアンサーを解除して未解決に戻す」を押す | 回答番号を空にして、未解決にする |
| 質問を「未解決に戻す」 | ベストアンサーも解除する |
| 選ばれた回答を回答者本人が削除する | ベストアンサーを解除し、未解決に戻す |
| 質問を質問者本人が削除する | 質問と回答、回答のいいねも削除する |

回答削除では、状態変更と回答削除を`prisma.$transaction([...])`でまとめています。これは「途中で失敗したら、まとめた変更全体を取り消す」ための処理です。

ベストアンサーを選ばずに、手動で解決済みにすることもできます。未ログインの人や他のユーザーも選ばれた回答は見られますが、選択・解除はできません。質問者本人の回答も選択対象です。

### 追加したURLの一覧

すべてPOSTで受け取ります。処理は`routes/show.js`、フォームは`views/show.ejs`にあります。

| パス | 操作 | 操作できる人 |
| --- | --- | --- |
| `/questions/:id/answers/:answerId/like` | いいねする | ログイン中の人 |
| `/questions/:id/answers/:answerId/unlike` | 自分のいいねを取り消す | ログイン中の人 |
| `/questions/:id/answers/:answerId/best-answer` | ベストアンサーを選ぶ | 質問者本人 |
| `/questions/:id/best-answer/delete` | ベストアンサーを解除する | 質問者本人 |

# 第3部：条件式・記号を細かく読む

ここは、第2部で分からなかったところを探して読むための部分です。

| 止まったところ | 読む場所 |
| --- | --- |
| 同じ`app.use("/", ...)`が並ぶ理由 | 3-1 |
| `req`・`res`・`next`、値をどこから受け取るか | 3-2 |
| `?`・`||`・`!`・`...values`などの記号 | 3-3 |
| 登録の長い入力チェック | 3-4 |
| EJSの記号・include・入力欄の設定 | 3-5 |
| async・await・try・catch、エラーの番号 | 3-6 |
| Prismaのモデルの記号 | 3-7 |

## 3-1. app.useの`"/"`と、ルーター内のパス

`app.use`側のパスは、ルーター内のパスの前に付く部分です。

| app.js側 | ルーター内 | 実際にアクセスするパス |
| --- | --- | --- |
| `app.use("/", loginRouter)` | `router.get("/login", ...)` | `/login` |
| `app.use("/", registerRouter)` | `router.get("/register", ...)` | `/register` |
| `app.use("/", indexRouter)` | `router.get("/", ...)` | `/` |
| `app.use("/questions", showRouter)` | `router.get("/:id", ...)` | `/questions/1`など |

同じ`"/"`でも、中で対応するURLが違うので、違う処理になります。

```text
「GET /」が届く
    ↓
loginRouter：GET / の処理はない → 次へ
    ↓
registerRouter：GET / の処理はない → 次へ
    ↓
indexRouter：GET / の処理がある → 一覧を返す
```

仮に`app.use("/account", loginRouter)`にすると、ログイン画面のURLは`/account/login`になります。今は`/login`で開きたいので`"/"`です。`"/"`という置き場に移動して画面を探す、という意味ではありません。

URLだけでなく、GETかPOSTかも照合します。`GET /login`は画面表示、`POST /login`は入力を受け取ってログインする処理です。

## 3-2. req・res・nextと、受け取る値

```js
router.get("/login", (req, res) => {
  res.render("login", { error: "", values: {} });
});
```

この`(req, res) => { ... }`は、アクセスが届いたときに実行する関数です。`req`と`res`は、Expressが関数へ渡します。

| 書き方 | 意味・例 |
| --- | --- |
| `req` | 届いたアクセスの情報を扱う |
| `req.body.username` | POSTフォームの`name="username"`の入力値 |
| `req.query.keyword` | `/search?keyword=数学`の`数学` |
| `req.params.id` | `/questions/:id`に`/questions/10`で来た場合の文字列`"10"` |
| `res` | ブラウザへ返事をするためのもの |
| `res.render("login", ...)` | `views/login.ejs`からHTMLを作って返す |
| `res.redirect(303, "/")` | ブラウザにGETで一覧を開くよう伝える |
| `next()` | 次の処理へ進む |
| `next(error)` | エラー処理へ渡す |

`requireLogin`のような処理は、問題なければ`next()`で次へ進め、問題があれば画面移動やエラーの返事をします。

## 3-3. 記号を日本語へ置き換える

### ifとreturn

```js
if (req.currentUser) return res.redirect("/");
```

「ログイン中の人の情報があれば、一覧へ移動するよう返事をして、この関数を終える」です。`return`したら、その関数の下の行へは進みません。

### `!`・`===`・`!==`・`||`・`&&`

| 記号 | 読み方 |
| --- | --- |
| `!user` | userがない、などの否定 |
| `a === b` | aとbが同じか。型も含めて比較する |
| `a !== b` | aとbが違うか |
| `A || B` | 条件式なら「AまたはB」 |
| `A && B` | 条件式なら「AかつB」 |

`||`を値の選択に使うこともあります。

```js
values.username || ''
```

ここでは「入力済みIDがあればその値、空などなら空文字」です。JavaScriptでは空文字・`null`・`undefined`・`0`などを条件で偽として扱います。

### `{ username, password }`と`...values`

```js
const { username, password } = req.body || {};
```

`req.body`から`username`と`password`という項目を取り出す書き方です。`req.body`がなければ、代わりに空のオブジェクト`{}`から取り出します。

```js
data: { ...values, passwordHash: ハッシュの値 }
```

`...values`は、`values`に入っている`username`や`name`をここに広げて入れる、という意味です。

### `typeof`・`trim()`・`toLowerCase()`

```js
typeof username === "string" ? username.trim().toLowerCase() : ""
```

これは「usernameが文字列なら、前後の空白を取り、大文字を小文字にする。文字列でなければ空文字にする」です。

```text
入力「  Kamiyama_User01  」
    ↓ trim()
「Kamiyama_User01」
    ↓ toLowerCase()
「kamiyama_user01」
```

`条件 ? A : B`は、条件に合えばA、合わなければBという意味です。現在は画面の切り替えには使っていませんが、入力値を整える処理などに残っています。

### `?.`と`||=`

```js
user?.passwordHash || dummyHash
```

`user`が見つかったらその`passwordHash`を使い、見つからなければ`dummyHash`を使います。`?.`は、途中の値が`null`などでもエラーにならずに取り出せる書き方です。

```js
req.session.csrfToken ||= randomBytes(32).toString("hex");
```

ここでは「まだ確認用トークンがなければ、新しく作って入れる」です。

## 3-4. 登録時の長い条件式を分解する

`routes/register.js`では、次の**どれか1つでも問題があれば**登録を止めます。

| コードの部分 | どんな問題を見つける？ |
| --- | --- |
| `!/^[a-z0-9_.@+\-]{12,36}$/.test(values.username)` | ログインIDが許可された形式ではない |
| `!values.name` | 表示名が空 |
| `values.name.length > 50` | 表示名が50文字を超える |
| `typeof password !== "string"` | パスワードが文字列ではない |
| `password.length < 12` | パスワードが12文字未満 |
| `password.length > 36` | パスワードが36文字を超える |

これらを`||`（または）でつないでいます。`||`は左から確認し、問題ありと決まった時点で残りの条件の評価を省くので、文字列でないパスワードの`.length`を読むことも避けられます。

正規表現の中身は次の意味です。

```js
/^[a-z0-9_.@+\-]{12,36}$/
```

| 部分 | 意味 |
| --- | --- |
| `^`と`$` | 入力の最初から最後までが条件に合うかを見る |
| `[a-z0-9_.@+\-]` | 小文字の英字・数字と、_・.・@・+・-を許可する（ハイフンは\-と書く） |
| `{12,36}` | 12〜36文字 |
| `.test(値)` | 値がこの形式に合うかを調べる |

IDは事前に小文字へ揃えています。だから大文字で入力しても使えます。

さらに、その下で確認用パスワードとの一致を別にチェックします。

```js
if (password !== passwordConfirm) {
  // 登録画面を、エラー文付きで返す
}
```

画面のHTMLにも入力制限がありますが、サーバー側でもチェックします。画面の入力制限を通らず、直接送信される可能性があるためです。

**現在のコードの区別：** 登録時のパスワードは12〜36文字を確認します。ログイン時は必須入力と最大36文字などを確認し、最後に保存済みハッシュと照合します。ログイン画面にはパスワードの`minlength`は付けていません。ログインIDは、登録・ログインの両方で12〜36文字を確認します。

## 3-5. EJSと入力欄の長い設定

### EJSの記号

| 書き方 | 意味 |
| --- | --- |
| `<%= 値 %>` | 値を文字として表示する。HTMLとして解釈される記号は変換する |
| `<% 処理 %>` | ifや繰り返しなどを実行する |
| `<%- include("partials/account") %>` | 別ファイルのHTMLを、この場所にそのまま差し込む |

`include`の読み込み先は`views/partials/account.ejs`です。共通のログイン・登録リンクや、ログイン中の名前・ログアウトボタンが入っています。

```ejs
<% if (error) { %>
  <p role="alert"><%= error %></p>
<% } %>
```

これは「errorに説明文があるときだけ、その文を表示する」です。最初は`error: ""`なので表示しません。

### ログインIDの入力欄

中心になる部分はこれです。

```html
<input name="username" required>
```

「usernameという名前で入力値を送り、入力を必須にする」という意味です。追加の設定を、1つずつ読むと次のとおりです。

| 設定 | 役割 |
| --- | --- |
| `value="<%= values.username || '' %>"` | 入力エラーで画面を戻したとき、前のIDを入れておく |
| `minlength="12" maxlength="36"` | 入力を12〜36文字に制限する |
| `pattern="[A-Za-z0-9_.@+\-]{12,36}"` | 半角英数字と`_`・`.`・`@`・`+`・`-`を許可する。メールアドレスもIDとして使える |
| `autocomplete="username"` | ブラウザにログインID欄だと伝える |
| `aria-describedby="username-help"` | この欄の説明文が`id="username-help"`の要素にあると伝える |

パスワード欄の`autocomplete="new-password"`は新しく設定するパスワード、`current-password`は登録済みのパスワードだとブラウザに伝えます。

### 表示しない_csrfの入力欄

```ejs
<input type="hidden" name="_csrf" value="<%= csrfToken %>">
```

入力欄を画面に見せず、確認用トークンをフォームと一緒に送ります。`checkCsrf`がセッション側の値と照合します。ユーザーが覚えるパスワードとは別のものです。

## 3-6. 処理を待つ書き方と、エラーへの対応

```js
try {
  const user = await prisma.user.create(...);
  signIn(req, res, next, user.id);
} catch (error) {
  next(error);
}
```

`async`と`await`を使い、ユーザーの保存が終わってからその`id`を使っています。保存に失敗した場合などは`catch`側へ進みます。

| 番号 | このアプリでの例 |
| --- | --- |
| Prismaの`P2002` | 他の人がすでに使っているログインIDを登録しようとした |
| Prismaの`P2025`・`P2003` | 削除済みなど、存在しない質問を操作・参照しようとした |
| HTTPの`400` | 入力が不適切 |
| HTTPの`401` | ログインIDかパスワードが違う |
| HTTPの`403` | 操作する権限がない、またはフォームの確認に失敗した |
| HTTPの`404` | ページや質問などが見つからない |
| HTTPの`409` | ログインIDが重複している |
| HTTPの`429` | 試行回数が多すぎる |

Prismaの番号はDB操作で起きた原因、HTTPの番号はブラウザへ伝える結果です。

## 3-7. Prismaモデルの記号と、データの関係

```prisma
id Int @id @default(autoincrement())
username String @unique
```

`Int`は整数、`String`は文字列です。`@id`はデータを識別する項目、`autoincrement()`は番号を自動で付ける指定、`@unique`は重複禁止です。ログインIDの12〜36文字制限は、スキーマではなく画面とルート側に書いています。

質問と投稿者をつなぐ部分は、こうなっています。

```prisma
userId Int?
user User? @relation(fields: [userId], references: [id], onDelete: SetNull)
```

例えばUserの`id`が5なら、その人の質問の`userId`にも5を保存します。

| 指定 | 意味 |
| --- | --- |
| `Int?` | 整数だが、空でもよい。ログイン機能追加前の投稿を残すため |
| `fields: [userId]` | このモデルのuserIdを使ってつなぐ |
| `references: [id]` | 相手のUserのidを参照する |
| `onDelete: SetNull` | Userを削除した場合、投稿は残してuserIdを空にする |
| `questions Question[]` | そのユーザーに関連する質問をPrismaで扱うための指定 |
| `@@index([userId])` | userIdで探すための索引を作る |

持ち主が空の過去の投稿は閲覧できますが、編集・削除はできません。同じ名前で登録しても持ち主にはなりません。

回答と質問の関係には`onDelete: Cascade`があり、質問を削除すると関連する回答も削除します。

なお、質問本文の項目名は現在`Content`、回答本文は`content`です。大文字・小文字も合わせて扱います。

---

ここから下は、実行コマンドや作業状態を確認するための付録です。

## 付録A：アプリの起動方法

Node.js・npm・PostgreSQLを使います。これまでのテストはNode.js 24.21.0で実行しています。

### すでにこのパソコンで準備済みの場合

PostgreSQLを起動し、`tiebukuro`フォルダで次を実行します。

```bash
npm start
```

ブラウザで <http://localhost:3000> を開きます。停止するときは、起動したターミナルで`Ctrl+C`を押します。

コードを変更した場合は、一度停止してから起動し直します。`node app.js`でも起動できます。

### 別のパソコンなどで初めて準備する場合

**1. ライブラリをインストールする**

```bash
npm ci
```

**2. PostgreSQLを起動し、空のDB `tiebukurodb` を作る**

pgAdminなどで作成できます。pgAdminはDBを操作するためのアプリで、データを保存しているPostgreSQL本体とは別です。

**3. `.env`を用意する（まだない場合だけ）**

```bash
cp .env.example .env
```

`.env`を開いて、接続先を自分の環境に合わせます。ローカルでは次の2つの接続先を同じ値にできます。公開用のNeonでは、実行用とDB構築用の接続先を使い分けます。

```dotenv
POSTGRES_PRISMA_URL="postgresql://DBユーザー名:DBパスワード@localhost:5432/tiebukurodb?schema=public"
POSTGRES_URL_NON_POOLING="postgresql://DBユーザー名:DBパスワード@localhost:5432/tiebukurodb?schema=public"
SESSION_SECRET="ここを実際に生成したランダムな値に置き換える"
```

`SESSION_SECRET`は、セッションCookieの署名に使う秘密の値です。ユーザーのログインパスワードとは別です。次のコマンドで生成した値を設定してください。

```bash
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

`.env`や実際の秘密の値はGitHubへ載せません。既存の`.env`を例の値で上書きしないでください。

**4. DBにテーブルを作り、PrismaClientを生成する**

```bash
npx prisma migrate deploy
npx prisma generate
```

`migrate deploy`は、`prisma/migrations`に保存済みの変更をDBへ反映します。`generate`は、今のスキーマに対応するPrismaClientを生成します。

**5. 起動する**

```bash
npm start
```

DBの項目を今後追加する場合は、`schema.prisma`を編集した後、開発環境で`npx prisma migrate dev --name 変更内容の名前`を実行して、新しいマイグレーションを作ります。

公開先ではHTTPSで動かし、`NODE_ENV=production`を設定します。信頼できるプロキシが1段ある構成の場合に限り、`TRUST_PROXY=1`を設定します。

## 付録B：動作確認と、まだ残っていること

### テストの実行

```bash
npm test
```

パスワードのハッシュ化と照合を確認します。DB接続は不要です。

```bash
npm run test:integration
```

ローカルDBでユーザー登録・ログイン・ログアウト・セッションの期限切れ・投稿者の確認・フォームの保護・質問の解決状態の変更・いいね・ベストアンサー・削除時の連動などを確認します。PostgreSQLとマイグレーション済みのDBが必要です。

後者は確認用のユーザー・質問・回答を一時作成し、終了時にそのテスト用データを削除します。開発用DBに対して実行してください。

### 作業の現在地

- 基本の質問・回答機能に、ログイン・投稿者ごとの操作権限・未解決／解決済み・いいね・ベストアンサーを追加済み。
- 登録・ログイン・権限・いいねの二重送信・ベストアンサーの選択と解除・削除時の連動のテストは成功済み。
- ブラウザ接続機能が使えず、直近の画面の見た目は未確認。HTMLの生成とフォーム送信はテストで確認済み。
- これまで会話で挙げた発展機能は実装済み。課題要件をすべて満たしたかは、提出前に課題資料の原文で照合する。
- GitHubの保存先：[rimiluu/tiebukuro](https://github.com/rimiluu/tiebukuro)（非公開）。オンライン公開、公開先での動作確認、提出用動画は未完了。提出前に課題資料の原文と照合する。
- 直近の`npm audit`で既存Prisma関連にhighの警告が4件あり、未対応。更新時はDB設定やマイグレーションの互換性も確認する。


## 付録C：授業の手順に沿ってVercel・Neonへ公開する

### C-1. 全体の流れ

```text
自分のPCでコードを書く
    ↓ git push
GitHubにコードを保存する
    ↓ Vercelでリポジトリを取り込む
Vercelでアプリを実行する
    ↓
NeonのDBへ、質問・回答・ユーザー・ログイン状態などを保存する
```

GitHubはコードの置き場、Vercelはアプリを動かす場所、Neonは公開用DBです。GitHubに上げただけでは、アプリの公開は完了しません。

### C-2. 手順①：コード側で用意したもの

```text
tiebukuro/
├ api/index.js          Vercelが呼ぶ入口
├ app.js                Expressアプリの本体
├ vercel.json           すべてのアクセスをapi/index.jsへ渡す
├ lib/prisma.js         PrismaClientを共有する
├ lib/session.js        ログイン状態も公開用DBへ保存する
├ prisma/schema.prisma  公開用DBの設定。既存モデルはそのまま
├ prisma.config.js      Prismaコマンドでも同じ接続先を使う
└ package.json          postinstallでPrismaClientを生成する
```

公開後にアクセスが届く順番は、次のとおりです。

```text
公開URLの /login を開く
    ↓ vercel.jsonのrewrites
api/index.js
    ↓ require("../app")
app.js
    ↓
routes/login.js → views/login.ejs → ブラウザに画面を返す
```

`api/index.js`は授業どおり、既存のアプリを読み込んで渡します。

```js
const app = require("../app");
module.exports = app;
```

`app.js`はすでに`module.exports = app`があり、直接実行したときだけ`app.listen`する形なので、そのまま使えます。このプロジェクトには`bin/www`はありません。

`vercel.json`には、授業のrewritesに加え、次の設定を入れています。

| 設定 | 目的 |
| --- | --- |
| `framework: null` | Otherとして、授業のapi/index.js方式で実行する |
| `includeFiles: "views/**"` | 公開先にもEJSの画面ファイルを含める |

[設定の公式説明：Vercelのvercel.json](https://vercel.com/docs/project-configuration/vercel-json)

`lib/prisma.js`は、授業と同じく開発時に`global.prisma`を使ってPrismaClientを共有します。

```js
const prisma = global.prisma || new PrismaClient();
if (process.env.NODE_ENV !== "production") global.prisma = prisma;
```

### C-3. 手順②：まずVercelにログインして、Neonを作る

1. [Vercel](https://vercel.com/)へGitHubアカウントでログインする。
2. 資料のStorageから、Neonのデータベース作成へ進む。
3. DB名は、例えば`tiebukuro`にする。リージョンは資料に合わせて日本に近い場所を選ぶ。
4. 作成したDBの接続設定を開く。

画面の表示名が資料と違う場合も、「NeonのDBを作成して接続情報を取得する」という目的は同じです。必要ならその時点の画面を確認しながら進めます。

### C-4. PCの.envに、Neonの接続先を設定する

このコードが使う設定名は、次のとおりです。

| 設定名 | 入れる値・用途 |
| --- | --- |
| `POSTGRES_PRISMA_URL` | Neonの接続プール付きURL。アプリ実行中のDB操作に使う |
| `POSTGRES_URL_NON_POOLING` | 同じNeon DBの直接接続URL。DBのテーブルを作るコマンドに使う |
| `SESSION_SECRET` | すでに設定したログイン用の秘密の値。そのまま残す |

Neonが表示する変数名が違う場合は、接続プール付きの接続文字列を`POSTGRES_PRISMA_URL`に、接続プールなしの接続文字列を`POSTGRES_URL_NON_POOLING`に設定します。どちらも同じDBを指すものを使います。

**このアプリでは、.env全体を消して貼り替えるのではなく、DBの2項目を更新してSESSION_SECRETを残してください。** 資料のアプリと違い、ログイン用の設定が追加されているためです。実際の接続先や秘密の値はチャットやGitHubへ載せません。

Neonへ切り替える前は、新しい2つの設定名で元のローカルDBを使えるようにしてあります。Neonの実際の接続情報を入れるまでは、公開用DBにはつながりません。

Prismaの設定は資料と同じです。

```prisma
datasource db {
  provider  = "postgresql"
  url       = env("POSTGRES_PRISMA_URL")
  directUrl = env("POSTGRES_URL_NON_POOLING")
}
```

さらに`prisma.config.js`にも同じ2つの設定を書いています。既存の設定ファイルがスキーマの接続先を上書きするため、両方を揃えています。[Prisma 6の設定ファイルの公式説明](https://www.prisma.io/docs/orm/v6/reference/prisma-config-reference)

### C-5. Neonにテーブルを作る

Neonの接続先を.envに設定してから、プロジェクトのフォルダで実行します。

```bash
npm run db:deploy
```

これは`prisma migrate deploy`を実行し、保存済みのマイグレーションを新しいDBに順番に適用します。

**このプロジェクトでは、資料の`prisma migrate dev --name init`で初期マイグレーションを作り直す必要はありません。** 質問・回答・ユーザー・解決状態・いいねなどの変更履歴がすでにあるため、それを適用します。モデルは変更していません。

テーブルを作ることと、ローカルの登録データをコピーすることは別です。このコマンドだけでは、ローカルのユーザーや質問はNeonへ移りません。空のNeonなら、公開後に改めてユーザー登録・質問投稿できます。

`package.json`には、資料にある次の設定も追加しています。既存のstartやtestは残しています。

```json
"postinstall": "prisma generate"
```

依存ライブラリのインストール後に、自動でPrismaClientを生成します。Neonの接続先を切り替えた後に手動で再生成したい場合も、`npm run postinstall`で実行できます。

### C-6. 手順③：GitHubのリポジトリをVercelへ取り込む

1. コードの変更がGitHubの`main`に反映されていることを確認する。
2. VercelでAdd New → Projectから、`rimiluu/tiebukuro`をインポートする。
3. 非公開リポジトリが出ない場合は、VercelのGitHub連携でこのリポジトリへのアクセスを許可する。
4. Framework PresetはOther。この選択は`vercel.json`にも設定済み。
5. プロジェクトにNeonをConnectする。
6. プロジェクトの環境変数を、次の表に合わせて確認する。

| Vercelの環境変数 | 値 |
| --- | --- |
| `POSTGRES_PRISMA_URL` | Neonの接続プール付きURL |
| `POSTGRES_URL_NON_POOLING` | Neonの直接接続URL |
| `SESSION_SECRET` | 32文字以上のランダムな秘密の値 |
| `NODE_ENV` | `production` |
| `TRUST_PROXY` | `1` |

PCの.envはGitHubへ送っていないため、**Vercel側にも設定が必要**です。Neon連携でDBの変数が入っても、SESSION_SECRETとTRUST_PROXYは別に確認します。TRUST_PROXYは、VercelのHTTPS経由でログインCookieを発行するために使います。

資料のように初回デプロイが設定不足で失敗しても、DB接続と環境変数を整えてからRedeployでやり直せます。postinstallでもPrismaの設定を読み込むので、DBの2つの変数はインストール時にも必要です。

### C-7. 公開URLで確認する

環境変数の追加・変更後にRedeployして、公開URLで次を確認します。

- 質問一覧・詳細・検索を開ける。
- ユーザー登録・ログイン・ログアウトができる。
- 質問・回答の投稿と、自分の投稿の編集・削除ができる。
- 他人の質問は編集・削除できない。
- 未解決／解決済み、いいね、ベストアンサーが使える。

ローカルのテストはローカルDBで実行してください。`npm run test:integration`は確認用レコードを作成・削除するため、公開用Neonへ切り替えた状態では実行しません。

Vercelでは複数の実行環境に分かれるため、現在のメモリ上のログイン試行回数制限は、各実行インスタンス単位になります。セッション自体はDBに保存します。

### 現在地

コード側の準備は実装済み。Vercel・Neonのアカウント設定、公開DBへの反映、実際のデプロイと公開URLでの動作確認は、まだ行っていません。
