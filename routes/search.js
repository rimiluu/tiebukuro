const express = require("express");
const router = express.Router();
const prisma = require("../lib/prisma");

// GET /search?keyword=数学&category=授業
router.get("/", async (req, res, next) => {
  const keyword = req.query.keyword ?? "";
  const category = req.query.category ?? "";
  if (typeof keyword !== "string" || typeof category !== "string") {
    return res.status(400).send("検索条件が正しくありません");
  }
  if (category && !["授業", "課外活動", "その他"].includes(category)) {
    return res.status(400).send("カテゴリを選択肢から選んでください");
  }

  // 条件が空なら全件。カテゴリとキーワードを指定すると両方に一致する質問を探す
  const where = {};
  if (keyword.trim()) {
    // C21と同じOR検索：タイトルか質問内容のどちらかに含まれていれば一致
    where.OR = [
      { title: { contains: keyword.trim(), mode: "insensitive" } },
      { Content: { contains: keyword.trim(), mode: "insensitive" } },
    ];
  }
  if (category) {
    where.category = category;
  }

  try {
    const questions = await prisma.question.findMany({
      where,
      orderBy: [{ createday: "desc" }, { id: "desc" }],
    });
    res.render("search", { questions, keyword: keyword.trim(), category });
  } catch (error) {
    next(error);
  }
});

module.exports = router;
