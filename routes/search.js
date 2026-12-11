const express = require("express");
const router = express.Router();
const prisma = require("../lib/prisma");

// GET /search?keyword=数学&category=授業&status=unresolved&sort=answers
router.get("/", async (req, res, next) => {
  const keyword = req.query.keyword ?? "";
  const category = req.query.category ?? "";
  const status = req.query.status ?? "";
  const sort = req.query.sort ?? "newest";
  if ([keyword, category, status, sort].some(value => typeof value !== "string")) {
    return res.status(400).send("検索条件が正しくありません");
  }
  if (category && !["授業", "課外活動", "その他"].includes(category)) {
    return res.status(400).send("カテゴリを選択肢から選んでください");
  }
  if (!["", "unresolved", "resolved"].includes(status) || !["newest", "answers"].includes(sort)) {
    return res.status(400).send("解決状態・並べ替えを選択肢から選んでください");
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
  // 他の条件と同時に指定できる。空なら解決状態では絞り込まない。
  if (status === "resolved") where.isResolved = true;
  if (status === "unresolved") where.isResolved = false;

  const orderBy = [{ createday: "desc" }, { id: "desc" }];
  // 回答数が同じ場合は、新しい質問を先に表示する。
  if (sort === "answers") orderBy.unshift({ answers: { _count: "desc" } });

  try {
    const questions = await prisma.question.findMany({
      where,
      orderBy,
      include: { _count: { select: { answers: true } } },
    });
    res.render("search", { questions, keyword: keyword.trim(), category, status, sort });
  } catch (error) {
    next(error);
  }
});

module.exports = router;
