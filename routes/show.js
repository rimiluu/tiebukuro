const express = require("express");
const router = express.Router();
const prisma = require("../lib/prisma");
const { requireLogin, requireQuestionOwner } = require("../lib/auth");

// 詳細表示・編集・削除・状態変更で共通して、URLの質問IDを確認する
router.param("id", (req, res, next, value) => {
  const id = Number(value);
  if (!/^\d+$/.test(value) || !Number.isInteger(id) || id < 1 || id > 2147483647) {
    return res.status(404).send("質問が見つかりません");
  }
  req.questionId = id;
  next();
});

// 回答を操作するURLでは、回答IDも確認する。
router.param("answerId", (req, res, next, value) => {
  const answerId = Number(value);
  if (!/^\d+$/.test(value) || !Number.isInteger(answerId) || answerId < 1 || answerId > 2147483647) {
    return res.status(404).send("回答が見つかりません");
  }
  req.answerId = answerId;
  next();
});

// GET /questions/1 など：質問詳細画面を表示する
router.get("/:id", async (req, res, next) => {
  try {
    // 全員に表示する「いいねの件数」を取得する。
    const answerDetails = {
      _count: { select: { likes: true } },
    };
    // ログイン中の場合だけ、「自分がいいね済みか」も調べる。
    if (req.currentUser) {
      answerDetails.likes = {
        where: { userId: req.currentUser.id },
        select: { userId: true },
      };
    }
    // idが一致する質問を1件取得する
    const question = await prisma.question.findUnique({
      where: { id: req.questionId },
      // この質問に紐づく回答も取得する。回答は投稿順に並べる
      include: {
        answers: {
          orderBy: [{ createday: "asc" }, { id: "asc" }],
          include: answerDetails,
        },
      },
    });

    if (!question) {
      return res.status(404).send("質問が見つかりません");
    }

    res.render("show", { question });
  } catch (error) {
    next(error);
  }
});

// POST /questions/1/answers：この質問への回答を保存する
router.post("/:id/answers", requireLogin, async (req, res, next) => {
  const { content } = req.body || {};
  if (typeof content !== "string" || !content.trim()) {
    return res.status(400).send("回答内容を入力してください");
  }

  try {
    // 回答と通知をまとめて保存する
    const answer = await prisma.$transaction(async tx => {
      const question = await tx.question.findUnique({
        where: { id: req.questionId },
        select: { userId: true },
      });
      if (!question) return null;

      const answer = await tx.answer.create({
        data: {
          author: req.currentUser.name,
          userId: req.currentUser.id,
          content: content.trim(),
          questionId: req.questionId,
        },
      });
      // 持ち主が分かる質問だけその質問者宛てに通知を作る
      if (question.userId !== null) {
        await tx.notification.create({
          data: { userId: question.userId, answerId: answer.id },
        });
      }
      return answer;
    });
    if (!answer) return res.status(404).send("質問が見つかりません");
    res.redirect(303, `/questions/${req.questionId}`);
  } catch (error) {
    if (error.code === "P2025" || error.code === "P2003") {
      return res.status(404).send("質問が見つかりません");
    }
    next(error);
  }
});

// POST /questions/1/answers/2/delete：この質問に属する回答を削除する
router.post("/:id/answers/:answerId/delete", requireLogin, async (req, res, next) => {
  const answerId = req.answerId;

  try {
    const answer = await prisma.answer.findFirst({ where: { id: answerId, questionId: req.questionId } });
    if (!answer) return res.status(404).send("回答が見つかりません");
    if (answer.userId !== req.currentUser.id) return res.status(403).send("自分の回答だけ削除できます");
    // 選ばれている回答を削除するときは、未解決に戻す処理もまとめて実行する。
    const deletedAnswers = await prisma.$transaction(async tx => {
      await tx.question.updateMany({
        where: { id: req.questionId, bestAnswerId: answerId },
        data: { bestAnswerId: null, isResolved: false },
      });
      // 削除できた件数を、この処理の結果として返す。
      return tx.answer.deleteMany({
        where: { id: answerId, questionId: req.questionId, userId: req.currentUser.id },
      });
    });
    if (deletedAnswers.count === 0) {
      return res.status(404).send("回答が見つかりません");
    }
    res.redirect(303, `/questions/${req.questionId}`);
  } catch (error) {
    next(error);
  }
});

// POST /questions/1/answers/2/like：ログイン中の人のいいねを1件保存する
router.post("/:id/answers/:answerId/like", requireLogin, async (req, res, next) => {
  try {
    const answer = await prisma.answer.findFirst({ where: { id: req.answerId, questionId: req.questionId } });
    if (!answer) return res.status(404).send("回答が見つかりません");
    await prisma.answerLike.createMany({
      data: [{ userId: req.currentUser.id, answerId: req.answerId }],
      // 二重送信でも、同じ人のいいねを増やさない。
      skipDuplicates: true,
    });
    res.redirect(303, `/questions/${req.questionId}`);
  } catch (error) {
    if (error.code === "P2003") return res.status(404).send("回答が見つかりません");
    next(error);
  }
});

// POST /questions/1/answers/2/unlike：自分のいいねだけを取り消す
router.post("/:id/answers/:answerId/unlike", requireLogin, async (req, res, next) => {
  try {
    const answer = await prisma.answer.findFirst({ where: { id: req.answerId, questionId: req.questionId } });
    if (!answer) return res.status(404).send("回答が見つかりません");
    await prisma.answerLike.deleteMany({
      where: { userId: req.currentUser.id, answerId: req.answerId },
    });
    res.redirect(303, `/questions/${req.questionId}`);
  } catch (error) {
    next(error);
  }
});

// POST /questions/1/answers/2/best-answer：質問者がこの質問の回答を1つ選ぶ
router.post("/:id/answers/:answerId/best-answer", requireLogin, requireQuestionOwner, async (req, res, next) => {
  try {
    const answer = await prisma.answer.findFirst({ where: { id: req.answerId, questionId: req.questionId } });
    if (!answer) return res.status(404).send("回答が見つかりません");
    await prisma.question.update({
      where: { id: req.questionId, userId: req.currentUser.id },
      data: { bestAnswerId: req.answerId, isResolved: true },
    });
    res.redirect(303, `/questions/${req.questionId}`);
  } catch (error) {
    if (error.code === "P2025" || error.code === "P2003") return res.status(404).send("質問または回答が見つかりません");
    next(error);
  }
});

// POST /questions/1/best-answer/delete：質問者が選択を解除して未解決に戻す
router.post("/:id/best-answer/delete", requireLogin, requireQuestionOwner, async (req, res, next) => {
  try {
    await prisma.question.update({
      where: { id: req.questionId, userId: req.currentUser.id },
      data: { bestAnswerId: null, isResolved: false },
    });
    res.redirect(303, `/questions/${req.questionId}`);
  } catch (error) {
    if (error.code === "P2025") return res.status(404).send("質問が見つかりません");
    next(error);
  }
});

// POST /questions/1/edit：タイトル・内容・カテゴリを更新する
router.post("/:id/edit", requireLogin, requireQuestionOwner, async (req, res, next) => {
  const { title, Content, category } = req.body || {};
  if ([title, Content, category].some(value => typeof value !== "string" || !value.trim())) {
    return res.status(400).send("タイトル・質問内容・カテゴリを入力してください");
  }
  if (!["授業", "課外活動", "その他"].includes(category)) {
    return res.status(400).send("カテゴリを選択肢から選んでください");
  }

  try {
    await prisma.question.update({
      where: { id: req.questionId, userId: req.currentUser.id },
      data: { title: title.trim(), Content: Content.trim(), category },
    });
    res.redirect(303, `/questions/${req.questionId}`);
  } catch (error) {
    if (error.code === "P2025") {
      return res.status(404).send("質問が見つかりません");
    }
    next(error);
  }
});

// POST /questions/1/status：質問者本人が未解決・解決済みを変更する
router.post("/:id/status", requireLogin, requireQuestionOwner, async (req, res, next) => {
  const { isResolved } = req.body || {};
  if (isResolved !== "true" && isResolved !== "false") {
    return res.status(400).send("質問の状態が正しくありません");
  }

  try {
    const data = { isResolved: isResolved === "true" };
    // 未解決へ戻すときは、ベストアンサーの選択も解除する。
    if (!data.isResolved) data.bestAnswerId = null;
    await prisma.question.update({
      where: { id: req.questionId, userId: req.currentUser.id },
      // フォームの文字列を、DBへ保存するBooleanに変換する
      data,
    });
    res.redirect(303, `/questions/${req.questionId}`);
  } catch (error) {
    if (error.code === "P2025") {
      return res.status(404).send("質問が見つかりません");
    }
    next(error);
  }
});

// POST /questions/1/delete：質問を削除し、一覧へ戻る（回答はDBのCascade設定で削除）
router.post("/:id/delete", requireLogin, requireQuestionOwner, async (req, res, next) => {
  try {
    await prisma.question.delete({
      where: { id: req.questionId, userId: req.currentUser.id },
    });
    res.redirect(303, "/");
  } catch (error) {
    if (error.code === "P2025") {
      return res.status(404).send("質問が見つかりません");
    }
    next(error);
  }
});

module.exports = router;
