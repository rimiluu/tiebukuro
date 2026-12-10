require("dotenv").config({ quiet: true });
const { PrismaClient } = require("@prisma/client");

// C21と同じく、DB操作に使うPrismaClientを共有する
const prisma = new PrismaClient();

module.exports = prisma;
