const express = require("express");
const router = express.Router();
const prisma = require("../lib/prisma");
const { requireLogin } = require("../lib/auth");


router.get("/", async (req, res, next) => {
  try {
    const questions = await prisma.question.findMany({
      orderBy: [{ createday: "desc" }, { id: "desc" }],
    });
    res.render("index", { questions });
  } catch (error) {
    next(error);
  }
});


router.post("/", requireLogin, async (req, res, next) => {
  const { title, Content, category } = req.body || {};
  const requiredFields = [title, Content, category];
  if (requiredFields.some(value => typeof value !== "string" || !value.trim())) {
    return res.status(400).send("タイトル・質問内容・カテゴリを入力してください");
  }
  if (!["授業", "課外活動", "その他"].includes(category)) {
    return res.status(400).send("カテゴリを選択肢から選んでください");
  }

  try {
    await prisma.question.create({
      data: {
        title: title.trim(),
        Content: Content.trim(),
        author: req.currentUser.name,
        userId: req.currentUser.id,
        category,
      },
    });
    res.redirect(303, "/");//もっかいGET
  } catch (error) {
    next(error);
  }
});

module.exports = router;
