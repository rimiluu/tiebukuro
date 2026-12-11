const express = require("express");
const path = require("path");

// URLごとの処理を読み込む
const indexRouter = require("./routes/index");
const searchRouter = require("./routes/search");
const showRouter = require("./routes/show");
const loginRouter = require("./routes/login");
const registerRouter = require("./routes/register");
const notificationsRouter = require("./routes/notifications");
const { sessionMiddleware } = require("./lib/session");
const { loadUser, checkCsrf } = require("./lib/auth");

const app = express();
if (process.env.TRUST_PROXY === "1") app.set("trust proxy", 1);


app.set("views", path.join(__dirname, "views"));
app.set("view engine", "ejs");

app.use(express.urlencoded({ extended: true, limit: "32kb" }));
app.use(express.static(path.join(__dirname, "public")));
app.use(sessionMiddleware);
app.use(loadUser);
app.use(checkCsrf);

app.use("/", loginRouter);
app.use("/", registerRouter);
app.use("/", indexRouter);
app.use("/search", searchRouter);
app.use("/questions", showRouter);
app.use("/notifications", notificationsRouter);

// どのルートにも当てはまらないURL
app.use((req, res) => {
  res.status(404).send("ページが見つかりません");
});

// 処理中にエラーが起きた場合（4つの引数が必要）
app.use((err, req, res, next) => {
  console.error(err);
  res.status(500).send("処理中にエラーが発生しました");
});

// node app.js で実行したときにサーバーを起動する
if (require.main === module) {
  const port = process.env.PORT || 3000;
  app.listen(port, () => {
    console.log(`http://localhost:${port} で起動しました`);
  });
}

module.exports = app;
