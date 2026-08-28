import { Router } from 'express';
import customersRouter from './customers';
import vehiclesRouter from './vehicles';
import productsRouter from './products';
import ordersRouter from './orders';
import hardwareRouter from './hardware';
import reportsRouter from './reports';
import dashboardRouter from './dashboard';
import expensesRouter from './expenses';
import authRouter from './auth';

export const router = Router();

router.use('/auth',      authRouter);
router.use('/customers', customersRouter);
router.use('/vehicles', vehiclesRouter);
router.use('/products', productsRouter);
router.use('/orders', ordersRouter);
router.use('/hardware', hardwareRouter);
router.use('/reports', reportsRouter);
router.use('/dashboard', dashboardRouter);
router.use('/expenses', expensesRouter);
