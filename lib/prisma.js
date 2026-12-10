require("dotenv").config({ quiet: true });
const { PrismaClient } = require("@prisma/client");

// 同じプロセスでPrismaClientを何度も作らないように共有する。
const prisma = global.prisma || new PrismaClient();
if (process.env.NODE_ENV !== "production") global.prisma = prisma;

module.exports = prisma;
