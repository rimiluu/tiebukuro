require("dotenv").config({ quiet: true });
const session = require("express-session");
const PgStore = require("connect-pg-simple")(session);
const { Pool } = require("pg");

if (!process.env.SESSION_SECRET || process.env.SESSION_SECRET.length < 32) {
  throw new Error(".env に32文字以上の SESSION_SECRET を設定してください");
}

// 質問・回答だけでなく、ログイン状態も同じDBへ保存する。
const pool = new Pool({ connectionString: process.env.POSTGRES_PRISMA_URL });
const store = new PgStore({ pool, tableName: "session" });
const cookieName = "tiebukuro.sid";
const cookieOptions = {
  httpOnly: true,
  sameSite: "lax",
  secure: process.env.NODE_ENV === "production",
  path: "/",
};
const sessionMiddleware = session({
  name: cookieName,
  store,
  secret: process.env.SESSION_SECRET,
  resave: false,
  saveUninitialized: false,
  cookie: { ...cookieOptions, maxAge: 24 * 60 * 60 * 1000 },
});

// 登録成功時とログイン成功時に共通して使う、ログイン状態を保存する処理。
function signIn(req, res, next, userId) {
  req.session.regenerate(error => {
    if (error) return next(error);
    req.session.userId = userId;
    req.session.save(error => {
      if (error) return next(error);
      res.redirect(303, "/");
    });
  });
}

module.exports = { sessionMiddleware, cookieName, cookieOptions, pool, store, signIn };
