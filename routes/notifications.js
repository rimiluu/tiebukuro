const express = require("express");
const prisma = require("../lib/prisma");
const { requireLogin } = require("../lib/auth");
const router = express.Router();

// 通知は、ログイン中の本人だけが確認・変更できる。
router.use(requireLogin);

router.param("id", (req, res, next, value) => {
  const id = Number(value);
  if (!/^\d+$/.test(value) || !Number.isInteger(id) || id < 1 || id > 2147483647) {
    return res.status(404).send("通知が見つかりません");
  }
  req.notificationId = id;
  next();
});

// GET /notifications：自分宛ての通知だけを新しい順で表示する。
router.get("/", async (req, res, next) => {
  try {
    const notifications = await prisma.notification.findMany({
      where: { userId: req.currentUser.id },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      include: {
        answer: {
          select: { author: true, content: true, question: { select: { id: true, title: true } } },
        },
      },
    });
    res.render("notifications", { notifications });
  } catch (error) {
    next(error);
  }
});

// POST /notifications/1/read：自分の通知を既読にする。
router.post("/:id/read", async (req, res, next) => {
  try {
    const result = await prisma.notification.updateMany({
      where: { id: req.notificationId, userId: req.currentUser.id },
      data: { isRead: true },
    });
    if (result.count === 0) return res.status(404).send("通知が見つかりません");
    res.redirect(303, "/notifications");
  } catch (error) {
    next(error);
  }
});

// POST /notifications/1/unread：自分の通知を未読に戻す。
router.post("/:id/unread", async (req, res, next) => {
  try {
    const result = await prisma.notification.updateMany({
      where: { id: req.notificationId, userId: req.currentUser.id },
      data: { isRead: false },
    });
    if (result.count === 0) return res.status(404).send("通知が見つかりません");
    res.redirect(303, "/notifications");
  } catch (error) {
    next(error);
  }
});

module.exports = router;
