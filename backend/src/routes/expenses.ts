import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma';

const router = Router();

const ExpenseCategoryEnum = z.enum([
  'SUPPLIES', 'INVENTORY', 'RENT', 'SALARY', 'UTILITIES',
  'EQUIPMENT', 'INSURANCE', 'MARKETING', 'TAX', 'OTHER',
]);

const CreateExpenseSchema = z.object({
  category:    ExpenseCategoryEnum,
  description: z.string().min(1).max(500),
  amount:      z.number().positive().multipleOf(0.01),
  date:        z.string().regex(/^\d{4}-\d{2}-\d{2}$/), // YYYY-MM-DD
  note:        z.string().max(1000).optional(),
});

// ── GET /api/expenses?from=YYYY-MM-DD&to=YYYY-MM-DD ───────────────────────────
router.get('/', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const from = req.query.from ? new Date(String(req.query.from)) : new Date(new Date().getFullYear(), 0, 1);
    const to   = req.query.to   ? new Date(String(req.query.to))   : new Date();
    to.setHours(23, 59, 59, 999);

    const expenses = await prisma.expense.findMany({
      where: { date: { gte: from, lte: to } },
      orderBy: { date: 'desc' },
    });
    res.json(expenses);
  } catch (err) { next(err); }
});

// ── POST /api/expenses ────────────────────────────────────────────────────────
router.post('/', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const body = CreateExpenseSchema.parse(req.body);
    const expense = await prisma.expense.create({
      data: {
        category:    body.category,
        description: body.description,
        amount:      body.amount,
        date:        new Date(body.date + 'T00:00:00'),
        note:        body.note,
      },
    });
    res.status(201).json(expense);
  } catch (err) { next(err); }
});

// ── DELETE /api/expenses/:id ──────────────────────────────────────────────────
router.delete('/:id', async (req: Request, res: Response, next: NextFunction) => {
  try {
    await prisma.expense.delete({ where: { id: req.params.id } });
    res.status(204).end();
  } catch (err) { next(err); }
});

// ── GET /api/expenses/summary?from=&to= ───────────────────────────────────────
// Returns P&L: income from paid orders + expenses breakdown → profit
router.get('/summary', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const from = req.query.from ? new Date(String(req.query.from)) : new Date(new Date().getFullYear(), 0, 1);
    const to   = req.query.to   ? new Date(String(req.query.to))   : new Date();
    to.setHours(23, 59, 59, 999);

    const [revenueAgg, expenseAgg, expensesByCategory, cogsItems] = await Promise.all([
      // Revenue from paid orders
      prisma.order.aggregate({
        where: { status: 'Paid', createdAt: { gte: from, lte: to } },
        _sum: { totalAmount: true },
        _count: true,
      }),
      // Total expenses
      prisma.expense.aggregate({
        where: { date: { gte: from, lte: to } },
        _sum: { amount: true },
      }),
      // Expenses by category
      prisma.expense.groupBy({
        by: ['category'],
        where: { date: { gte: from, lte: to } },
        _sum: { amount: true },
      }),
      // COGS: costPrice × quantity for paid orders
      prisma.orderItem.findMany({
        where: { order: { status: 'Paid', createdAt: { gte: from, lte: to } } },
        select: {
          quantity: true,
          product: { select: { costPrice: true } },
        },
      }),
    ]);

    const revenue       = Number(revenueAgg._sum.totalAmount ?? 0);
    const orderCount    = revenueAgg._count;
    const totalExpenses = Number(expenseAgg._sum.amount ?? 0);

    // COGS = sum(costPrice × qty) for items with a product linked
    const cogs = cogsItems.reduce((acc, item) => {
      if (!item.product) return acc;
      return acc + Number(item.product.costPrice) * Number(item.quantity);
    }, 0);

    const grossProfit = revenue - cogs;
    const netProfit   = grossProfit - totalExpenses;
    const grossMargin = revenue > 0 ? (grossProfit / revenue) * 100 : 0;
    const netMargin   = revenue > 0 ? (netProfit   / revenue) * 100 : 0;

    res.json({
      period: { from: from.toISOString(), to: to.toISOString() },
      revenue:      { amount: revenue, orders: orderCount },
      cogs:         { amount: Math.round(cogs * 100) / 100 },
      grossProfit:  { amount: Math.round(grossProfit * 100) / 100, margin: Math.round(grossMargin * 10) / 10 },
      expenses:     {
        total: Math.round(totalExpenses * 100) / 100,
        byCategory: expensesByCategory
          .map((e) => ({ category: e.category, amount: Number(e._sum.amount ?? 0) }))
          .sort((a, b) => b.amount - a.amount),
      },
      netProfit:    { amount: Math.round(netProfit * 100) / 100, margin: Math.round(netMargin * 10) / 10 },
    });
  } catch (err) { next(err); }
});

export default router;
