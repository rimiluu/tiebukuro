const { randomBytes, timingSafeEqual } = require("node:crypto");
const prisma = require("./prisma");
const { rateLimit } = require("express-rate-limit");

// ログイン・登録の両方で、同じ試行回数の制限を使う。
const loginLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: "試行回数が多いため、15分ほど待ってからもう一度お試しください。",
});

async function loadUser(req, res, next) {
  try {
    req.currentUser = req.session.userId
      ? await prisma.user.findUnique({ where: { id: req.session.userId }, select: { id: true, username: true, name: true } })
      : null;
    if (!req.currentUser) delete req.session.userId;
    res.locals.currentUser = req.currentUser;
    res.locals.unreadNotificationCount = 0;
    if (req.currentUser) {
      res.locals.unreadNotificationCount = await prisma.notification.count({
        where: { userId: req.currentUser.id, isRead: false },
      });
    }
    // 各フォームに埋め込み、第三者のサイトからの勝手な送信を防ぐ。
    req.session.csrfToken ||= randomBytes(32).toString("hex");
    res.locals.csrfToken = req.session.csrfToken;
    res.set("Cache-Control", "no-store");
    next();
  } catch (error) {
    next(error);
  }
}

function checkCsrf(req, res, next) {
  if (["GET", "HEAD", "OPTIONS"].includes(req.method)) return next();
  const token = req.body?._csrf;
  if (typeof token !== "string" || !/^[a-f0-9]{64}$/.test(token) ||
      !timingSafeEqual(Buffer.from(token), Buffer.from(req.session.csrfToken))) {
    return res.status(403).send("フォームの有効期限が切れました。ページを再読み込みして、もう一度操作してください。");
  }
  next();
}

function requireLogin(req, res, next) {
  if (!req.currentUser) return res.redirect(303, "/login");
  next();
}

// ボタンの表示だけでなく、サーバー側でも質問の持ち主を確認する。
async function requireQuestionOwner(req, res, next) {
  try {
    const question = await prisma.question.findUnique({ where: { id: req.questionId }, select: { userId: true } });
    if (!question) return res.status(404).send("質問が見つかりません");
    if (question.userId !== req.currentUser.id) return res.status(403).send("自分の質問だけ操作できます");
    next();
  } catch (error) {
    next(error);
  }
}

module.exports = { loadUser, checkCsrf, requireLogin, requireQuestionOwner, loginLimit };
