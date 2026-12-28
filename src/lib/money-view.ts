import type { Account, Transaction } from '@/shared';
import {
  Banknote, BookOpen, Briefcase, Bus, CircleEllipsis, Clapperboard, Gift, HeartPulse, House, Landmark, Receipt, Repeat, ShoppingBag,
  Smartphone, UserRound, Utensils, Wallet, type LucideIcon,
} from 'lucide-react';

interface Category {
  name: string;
  icon: LucideIcon;
  /** Fixed per category, so a color always means the same thing. */
  color: string;
}

const grey = 'var(--hue-grey)';

export const expenseCategories: Record<string, Category> = {
  rent: { name: 'Rent', icon: House, color: 'var(--hue-blue)' },
  transport: { name: 'Transport', icon: Bus, color: 'var(--hue-yellow)' },
  shopping: { name: 'Shopping', icon: ShoppingBag, color: 'var(--hue-purple)' },
  education: { name: 'Education', icon: BookOpen, color: 'var(--hue-green)' },
  food: { name: 'Food', icon: Utensils, color: 'var(--hue-orange)' },
  bills: { name: 'Bills', icon: Receipt, color: grey },
  health: { name: 'Healthcare', icon: HeartPulse, color: grey },
  entertainment: { name: 'Entertainment', icon: Clapperboard, color: grey },
  subscriptions: { name: 'Subscriptions', icon: Repeat, color: grey },
  personal: { name: 'Personal', icon: UserRound, color: grey },
  other: { name: 'Other', icon: CircleEllipsis, color: grey },
};

export const incomeCategories: Record<string, Category> = {
  salary: { name: 'Salary', icon: Briefcase, color: 'var(--income)' },
  freelance: { name: 'Freelance', icon: Banknote, color: 'var(--income)' },
  gift: { name: 'Gift', icon: Gift, color: 'var(--income)' },
  other_income: { name: 'Other', icon: CircleEllipsis, color: 'var(--income)' },
};

export function categoryOf(id: string): Category {
  return expenseCategories[id] ?? incomeCategories[id] ?? { name: id.replaceAll('_', ' '), icon: CircleEllipsis, color: grey };
}

export const categoriesFor = (kind: Transaction['kind']) => (kind === 'income' ? incomeCategories : expenseCategories);

export const accountTypes: Record<Account['kind'], { name: string; icon: LucideIcon }> = {
  cash: { name: 'Cash', icon: Banknote },
  bank: { name: 'Bank account', icon: Landmark },
  esewa: { name: 'eSewa', icon: Smartphone },
  khalti: { name: 'Khalti', icon: Smartphone },
  wallet: { name: 'Digital wallet', icon: Wallet },
  other: { name: 'Other', icon: CircleEllipsis },
};

/** "December 2026" from "2026-12". */
export function monthName(month: string, style: 'long' | 'short' = 'long'): string {
  return new Intl.DateTimeFormat('en', { timeZone: 'UTC', month: style, ...(style === 'long' && { year: 'numeric' }) }).format(new Date(`${month}-01`));
}
