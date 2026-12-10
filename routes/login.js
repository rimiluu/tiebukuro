const express = require("express");
const prisma = require("../lib/prisma");
const { verifyPassword } = require("../lib/password");
const { requireLogin, loginLimit } = require("../lib/auth");
const { cookieName, cookieOptions, signIn } = require("../lib/session");
const router = express.Router();

// GET /login：ログイン画面を表示する。
router.get("/login", (req, res) => {
  if (req.currentUser) return res.redirect("/");
  res.render("login", { error: "", values: {} });
});

// POST /login：入力されたIDとパスワードを確認してログインする。
router.post("/login", loginLimit, async (req, res, next) => {
  if (req.currentUser) return res.redirect(303, "/");
  const { username, password } = req.body || {};
  const values = { username: typeof username === "string" ? username.trim().toLowerCase() : "" };
  const invalid = () => res.status(401).render("login", { error: "ログインIDまたはパスワードが違います。", values });
  if (!/^[a-z0-9_.@+\-]{12,36}$/.test(values.username) || typeof password !== "string" || password.length > 36) return invalid();
  try {
    const user = await prisma.user.findUnique({ where: { username: values.username } });
    // 未登録IDでも同じハッシュ処理を行い、応答時間によるIDの推測を抑える。
    const dummyHash = `scrypt:${"0".repeat(32)}:${"0".repeat(128)}`;
    const valid = await verifyPassword(password, user?.passwordHash || dummyHash);
    if (!user || !valid) return invalid();
    signIn(req, res, next, user.id);
  } catch (error) {
    next(error);
  }
});

router.post("/logout", requireLogin, (req, res, next) => {
  req.session.destroy(error => {
    if (error) return next(error);
    res.clearCookie(cookieName, cookieOptions);
    res.redirect(303, "/");
  });
});

module.exports = router;
