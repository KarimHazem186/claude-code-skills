import express from 'express';
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();
const app = express();
app.use(express.json({ limit: '1mb' }));

app.get('/orders', async (_req, res) => {
  res.json(await prisma.order.findMany({ take: 50, orderBy: { createdAt: 'desc' } }));
});

const port = Number(process.env.PORT ?? 4000);
app.listen(port, () => console.log(`api listening on ${port}`));
