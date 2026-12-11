'use client';

import { useCallback, useEffect, useState } from 'react';
import { AdminLayout } from '@/components/admin-layout';
import {
  Search, Wallet as WalletIcon, ArrowUpRight, ArrowDownRight, RefreshCw, DollarSign
} from 'lucide-react';

type WalletRow = {
  id: string;
  wallet_type: string;
  balance: number | string;
  frozen_balance: number | string;
  currency: string;
  is_active: boolean;
  created_at: string;
};

type WalletTransactionRow = {
  id: string;
  transaction_type: string;
  amount: number | string;
  balance_after: number | string;
  reference_id: string | null;
  created_at: string;
};

type WalletStats = {
  totalWallets: number;
  totalBalance: number;
  totalInactive: number;
  totalFrozen: number;
  todayDeposits: number;
  todayWithdrawals: number;
};

const transactionTypeColors: Record<string, string> = {
  deposit: 'text-green-400',
  withdraw: 'text-red-400',
  withdrawal: 'text-red-400',
  booking_payment: 'text-orange-400',
  refund: 'text-blue-400',
  commission: 'text-teal-400',
  transfer: 'text-purple-400',
};

export default function WalletsPage() {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [wallets, setWallets] = useState<WalletRow[]>([]);
  const [transactions, setTransactions] = useState<WalletTransactionRow[]>([]);
  const [stats, setStats] = useState<WalletStats>({
    totalWallets: 0,
    totalBalance: 0,
    totalInactive: 0,
    totalFrozen: 0,
    todayDeposits: 0,
    todayWithdrawals: 0,
  });
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState('all');
  const [selectedWallet, setSelectedWallet] = useState<WalletRow | null>(null);

  const fetchData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await fetch('/api/admin/wallets', { credentials: 'same-origin' });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Unable to load wallet data.');

      setWallets(result.wallets);
      setTransactions(result.transactions);
      setStats(result.stats);
    } catch (fetchError) {
      setError(fetchError instanceof Error ? fetchError.message : 'Unable to load wallet data.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchData();
  }, [fetchData]);

  const filteredTransactions = transactions.filter((tx) => {
    const searchTerm = search.trim().toLowerCase();
    const matchesSearch = !searchTerm
      || tx.id.toLowerCase().includes(searchTerm)
      || tx.reference_id?.toLowerCase().includes(searchTerm);
    const matchesType = typeFilter === 'all'
      || tx.transaction_type === typeFilter
      || (typeFilter === 'withdrawal' && tx.transaction_type === 'withdraw');
    return matchesSearch && matchesType;
  });

  const formatCurrency = (amount: number) => {
    return new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 }).format(amount);
  };

  return (
    <AdminLayout>
      <div className="space-y-6">
        {/* Header */}
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold text-white">Wallet Management</h1>
            <p className="text-slate-400">Manage operator and agent wallets</p>
          </div>
          <button
            onClick={() => void fetchData()}
            disabled={loading}
            aria-label="Refresh wallet data"
            className="p-2 bg-slate-800 text-slate-300 rounded-lg hover:bg-slate-700 transition-colors"
          >
            <RefreshCw className="h-4 w-4" />
          </button>
        </div>

        {/* Stats */}
        {error && (
          <div role="alert" className="rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-3 text-red-300">
            {error}
          </div>
        )}

        <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-4">
          <div className="bg-slate-900/60 backdrop-blur-sm rounded-xl border border-slate-700/50 p-4">
            <div className="flex items-center gap-3">
              <div className="p-2 rounded-lg bg-blue-500/10">
                <WalletIcon className="h-5 w-5 text-blue-400" />
              </div>
              <div>
                <p className="text-slate-400 text-sm">Total Wallets</p>
                <p className="text-xl font-bold text-white">{stats.totalWallets}</p>
              </div>
            </div>
          </div>
          <div className="bg-slate-900/60 backdrop-blur-sm rounded-xl border border-slate-700/50 p-4">
            <div className="flex items-center gap-3">
              <div className="p-2 rounded-lg bg-teal-500/10">
                <DollarSign className="h-5 w-5 text-teal-400" />
              </div>
              <div>
                <p className="text-slate-400 text-sm">Total Balance</p>
                <p className="text-xl font-bold text-teal-400">MMK {formatCurrency(stats.totalBalance)}</p>
              </div>
            </div>
          </div>
          <div className="bg-slate-900/60 backdrop-blur-sm rounded-xl border border-amber-500/30 p-4">
            <div className="flex items-center gap-3">
              <WalletIcon className="h-5 w-5 text-amber-400" />
              <div>
                <p className="text-slate-400 text-sm">Inactive</p>
                <p className="text-xl font-bold text-amber-400">{stats.totalInactive}</p>
              </div>
            </div>
          </div>
          <div className="bg-slate-900/60 backdrop-blur-sm rounded-xl border border-orange-500/30 p-4">
            <div className="flex items-center gap-3">
              <WalletIcon className="h-5 w-5 text-orange-400" />
              <div>
                <p className="text-slate-400 text-sm">With Frozen Funds</p>
                <p className="text-xl font-bold text-orange-400">{stats.totalFrozen}</p>
              </div>
            </div>
          </div>
          <div className="bg-slate-900/60 backdrop-blur-sm rounded-xl border border-green-500/30 p-4">
            <div className="flex items-center gap-2">
              <ArrowDownRight className="h-4 w-4 text-green-400" />
              <div>
                <p className="text-slate-400 text-xs">Today Deposits</p>
                <p className="text-lg font-bold text-green-400">{formatCurrency(stats.todayDeposits)}</p>
              </div>
            </div>
          </div>
          <div className="bg-slate-900/60 backdrop-blur-sm rounded-xl border border-red-500/30 p-4">
            <div className="flex items-center gap-2">
              <ArrowUpRight className="h-4 w-4 text-red-400" />
              <div>
                <p className="text-slate-400 text-xs">Today Withdrawals</p>
                <p className="text-lg font-bold text-red-400">{formatCurrency(stats.todayWithdrawals)}</p>
              </div>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Wallets List */}
          <div className="lg:col-span-1">
            <div className="bg-slate-900/60 backdrop-blur-sm rounded-xl border border-slate-700/50 p-6">
              <h3 className="text-lg font-semibold text-white mb-4">Wallet Accounts</h3>
              <div className="space-y-3">
                {loading ? (
                  <div className="text-center py-8 text-slate-400">Loading...</div>
                ) : error ? (
                  <div className="text-center py-8 text-slate-400">Wallets could not be loaded.</div>
                ) : wallets.length === 0 ? (
                  <div className="text-center py-8 text-slate-400">No wallets found</div>
                ) : (
                  wallets.map((wallet) => {
                    const walletStatus = wallet.is_active ? 'active' : 'inactive';
                    return (
                      <button
                        key={wallet.id}
                        onClick={() => setSelectedWallet(wallet)}
                        className={`w-full p-4 rounded-xl border transition-all text-left ${
                          selectedWallet?.id === wallet.id
                            ? 'border-teal-500 bg-teal-500/10'
                            : 'border-slate-700 hover:border-slate-600'
                        }`}
                      >
                      <div className="flex items-center justify-between mb-2">
                        <span className="text-white font-medium capitalize">{wallet.wallet_type}</span>
                        <span className={`px-2 py-1 rounded text-xs ${
                          walletStatus === 'active' ? 'bg-green-500/10 text-green-400' :
                          'bg-amber-500/10 text-amber-400'
                        }`}>
                          {walletStatus}
                        </span>
                      </div>
                      <p className="text-teal-400 font-bold text-lg">
                        {wallet.currency} {formatCurrency(Number(wallet.balance))}
                      </p>
                      {Number(wallet.frozen_balance) > 0 && (
                        <p className="mt-1 text-xs text-orange-300">
                          Frozen: {wallet.currency} {formatCurrency(Number(wallet.frozen_balance))}
                        </p>
                      )}
                      </button>
                    );
                  })
                )}
              </div>
            </div>
          </div>

          {/* Transactions */}
          <div className="lg:col-span-2">
            <div className="bg-slate-900/60 backdrop-blur-sm rounded-xl border border-slate-700/50 overflow-hidden">
              <div className="p-6 border-b border-slate-700/50">
                <div className="flex items-center justify-between">
                  <h3 className="text-lg font-semibold text-white">Recent Transactions</h3>
                  <div className="flex items-center gap-2">
                    <label className="relative">
                      <Search className="absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
                      <input
                        type="search"
                        value={search}
                        onChange={(event) => setSearch(event.target.value)}
                        placeholder="Search reference"
                        aria-label="Search transactions"
                        className="input-dark w-40 rounded-lg py-2 pl-8 pr-3 text-sm"
                      />
                    </label>
                    <select
                      value={typeFilter}
                      onChange={(e) => setTypeFilter(e.target.value)}
                      className="input-dark rounded-lg px-3 py-2 text-sm"
                    >
                      <option value="all">All Types</option>
                      <option value="deposit">Deposits</option>
                      <option value="withdrawal">Withdrawals</option>
                      <option value="booking_payment">Booking</option>
                      <option value="refund">Refunds</option>
                      <option value="commission">Commission</option>
                      <option value="transfer">Transfers</option>
                    </select>
                  </div>
                </div>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full">
                  <thead>
                    <tr className="text-left text-sm text-slate-400 border-b border-slate-800">
                      <th className="px-6 py-3 font-medium">Type</th>
                      <th className="px-6 py-3 font-medium">Amount</th>
                      <th className="px-6 py-3 font-medium">Balance After</th>
                      <th className="px-6 py-3 font-medium">Reference</th>
                      <th className="px-6 py-3 font-medium">Date</th>
                    </tr>
                  </thead>
                  <tbody>
                    {loading ? (
                      <tr>
                        <td colSpan={5} className="px-6 py-8 text-center text-slate-400">
                          Loading...
                        </td>
                      </tr>
                    ) : error ? (
                      <tr>
                        <td colSpan={5} className="px-6 py-8 text-center text-slate-400">
                          Transactions could not be loaded.
                        </td>
                      </tr>
                    ) : filteredTransactions.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="px-6 py-8 text-center text-slate-400">
                          No transactions found
                        </td>
                      </tr>
                    ) : (
                      filteredTransactions.map((tx) => (
                        <tr key={tx.id} className="border-b border-slate-800 hover:bg-slate-800/30 transition-colors">
                          <td className="px-6 py-4">
                            <div className="flex items-center gap-2">
                              {tx.transaction_type === 'deposit' || tx.transaction_type === 'refund' ? (
                                <ArrowDownRight className="h-4 w-4 text-green-400" />
                              ) : (
                                <ArrowUpRight className="h-4 w-4 text-red-400" />
                              )}
                              <span className={`capitalize ${transactionTypeColors[tx.transaction_type] || 'text-slate-300'}`}>
                                {tx.transaction_type?.replace('_', ' ')}
                              </span>
                            </div>
                          </td>
                          <td className="px-6 py-4">
                            <span className={`font-medium ${
                              tx.transaction_type === 'deposit' || tx.transaction_type === 'refund'
                                ? 'text-green-400'
                                : 'text-red-400'
                            }`}>
                              {tx.transaction_type === 'deposit' || tx.transaction_type === 'refund' ? '+' : '-'}
                              MMK {formatCurrency(Number(tx.amount))}
                            </span>
                          </td>
                          <td className="px-6 py-4 text-slate-300">
                            MMK {formatCurrency(Number(tx.balance_after))}
                          </td>
                          <td className="px-6 py-4">
                            <span className="font-mono text-slate-400 text-sm">
                              {tx.reference_id ? `${tx.reference_id.slice(0, 12)}...` : '—'}
                            </span>
                          </td>
                          <td className="px-6 py-4 text-slate-400 text-sm">
                            {new Date(tx.created_at).toLocaleDateString()}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      </div>
    </AdminLayout>
  );
}
