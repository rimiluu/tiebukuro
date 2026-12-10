const express = require("express");
const prisma = require("../lib/prisma");
const { hashPassword } = require("../lib/password");
const { loginLimit } = require("../lib/auth");
const { signIn } = require("../lib/session");
const router = express.Router();

// GET /register：新規登録画面を表示する。
router.get("/register", (req, res) => {
  if (req.currentUser) return res.redirect("/");
  res.render("register", { error: "", values: {} });
});

// POST /register：入力内容を確認してユーザーを保存する。
router.post("/register", loginLimit, async (req, res, next) => {
  if (req.currentUser) return res.redirect(303, "/");
  const { username, name, password, passwordConfirm } = req.body || {};
  const values = {
    username: typeof username === "string" ? username.trim().toLowerCase() : "",
    name: typeof name === "string" ? name.trim() : "",
  };
  if (!/^[a-z0-9_.@+\-]{12,36}$/.test(values.username) || !values.name || values.name.length > 50 ||
      typeof password !== "string" || password.length < 12 || password.length > 36) {
    return res.status(400).render("register", {
      error: "ログインIDに使える文字は半角英数字・_・@・.・+・-で、12〜36文字、表示名は1〜50文字、パスワードは12〜36文字で入力してください。",
      values,
    });
  }
  if (password !== passwordConfirm) {
    return res.status(400).render("register", { error: "確認用パスワードが一致しません。", values });
  }
  try {
    const user = await prisma.user.create({ data: { ...values, passwordHash: await hashPassword(password) } });
    // 登録後は、そのユーザーとしてログインする。
    signIn(req, res, next, user.id);
  } catch (error) {
    if (error.code === "P2002") {
      return res.status(409).render("register", { error: "このログインIDは使われています。別のIDを入力してください。", values });
    }
    next(error);
  }
});

module.exports = router;
