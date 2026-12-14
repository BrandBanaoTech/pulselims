"use client";

import { useEffect, useState } from "react";
import { Wallet, X, IndianRupee, CheckCircle2, HeartPulse, ReceiptText } from "lucide-react";
import { isAxiosError } from "axios";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { toast } from "@/lib/toast";
import { intakeService, PaymentMethodEnum, type PaymentCollectionRecord } from "../api/intake.service";
import type { IntakeRecord } from "../schemas/intake.schema";

interface CollectBalanceModalProps {
  record: IntakeRecord;
  onClose: () => void;
  onSuccess?: () => void;
}

const formatApiError = (error: unknown): string => {
  if (!isAxiosError<{ detail?: unknown }>(error)) {
    return error instanceof Error ? error.message : "Unexpected error.";
  }
  if (!error.response) return "Network error. Please check your connection.";
  const detail = error.response.data?.detail;
  if (typeof detail === "string") return detail;
  if (Array.isArray(detail)) {
    const messages = detail.map((item) => {
      if (typeof item !== "object" || item === null || !("msg" in item)) return null;
      return typeof item.msg === "string" ? item.msg : null;
    }).filter((message): message is string => message !== null);
    if (messages.length) return messages.join(" | ");
  }
  return error.message || "A system error occurred.";
};

const CURRENCY = (num?: number) => new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  maximumFractionDigits: 2,
}).format(Number(num) || 0);

export function CollectBalanceModal({ record, onClose, onSuccess }: CollectBalanceModalProps) {
  const balanceDue = Number(record.balance_due) || 0;

  const [amount, setAmount] = useState<number | "">(balanceDue);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethodEnum>("UPI");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [paymentHistory, setPaymentHistory] = useState<PaymentCollectionRecord[]>([]);
  const [historyLoading, setHistoryLoading] = useState(true);
  const [historyError, setHistoryError] = useState("");

  useEffect(() => {
    let active = true;
    intakeService.listPaymentCollections(record.id)
      .then((payments) => {
        if (active) setPaymentHistory(payments);
      })
      .catch(() => {
        if (active) setHistoryError("Payment history could not be loaded.");
      })
      .finally(() => {
        if (active) setHistoryLoading(false);
      });
    return () => {
      active = false;
    };
  }, [record.id]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const numAmount = Number(amount);

    if (!Number.isFinite(numAmount) || numAmount <= 0 || Number(numAmount.toFixed(2)) !== numAmount) {
      toast.warning("Invalid Amount", "Please enter a valid payment amount.");
      return;
    }

    if (numAmount > balanceDue) {
      toast.warning("Overpayment Error", `Maximum remaining balance is ${CURRENCY(balanceDue)}.`);
      return;
    }

    setIsSubmitting(true);

    try {
      const updated = await intakeService.collectBalance(record.id, numAmount, paymentMethod);
      toast.success(
        "Balance collected",
        updated.status === "completed"
          ? `${record.accession_number} is now complete and has moved to History.`
          : `${CURRENCY(numAmount)} recorded for ${record.patient_name}.`,
      );
      onClose();
      if (onSuccess) onSuccess();
    } catch (error) {
      toast.error("Collection Failed", formatApiError(error));
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[110] flex items-center justify-center p-4">
      {/* Backdrop */}
      <div 
        className="absolute inset-0 bg-slate-900/50 backdrop-blur-sm transition-opacity animate-in fade-in duration-300" 
        onClick={onClose} 
      />

      {/* Modal Container */}
      <div className="relative w-full max-w-md bg-white rounded-3xl shadow-2xl border border-slate-200 overflow-hidden z-10 animate-in zoom-in-95 duration-200">
        
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-5 border-b border-slate-100 bg-slate-50/50">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 bg-amber-500 text-white rounded-2xl flex items-center justify-center shadow-md shadow-amber-500/20">
              <Wallet size={20} strokeWidth={2.5} />
            </div>
            <div>
              <h2 className="text-sm font-extrabold text-slate-900">Collect Pending Balance</h2>
              <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">
                {record.accession_number} • {record.patient_name}
              </p>
            </div>
          </div>
          <button 
            onClick={onClose} 
            className="p-2 text-slate-400 hover:text-slate-900 hover:bg-slate-100 rounded-xl transition-colors outline-none"
          >
            <X size={18} strokeWidth={2.5} />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="p-6 space-y-5">
          
          {/* Balance Due Summary Card */}
          <div className="bg-amber-50 border border-amber-200/80 rounded-2xl p-4 flex items-center justify-between">
            <div>
              <span className="text-[10px] font-black text-amber-700 uppercase tracking-widest block">Total Balance Due</span>
              <span className="text-xl font-black font-mono text-amber-900">{CURRENCY(balanceDue)}</span>
            </div>
            <div className="text-right">
              <span className="text-[10px] font-bold text-slate-500 block">Total Net Amount</span>
              <span className="text-sm font-bold font-mono text-slate-700">{CURRENCY(record.net_amount)}</span>
            </div>
          </div>

          {/* Amount Input */}
          <Input 
            label="Payment Amount (₹)"
            type="number"
            required
            min="0.01"
            step="0.01"
            max={balanceDue}
            value={amount}
            onChange={(e) => setAmount(e.target.value ? Number(e.target.value) : "")}
            placeholder="Enter amount to collect"
            icon={IndianRupee}
          />

          {/* Payment Method Selector */}
          <Select 
            label="Payment Method"
            value={paymentMethod}
            onChange={(e) => setPaymentMethod(e.target.value as PaymentMethodEnum)}
            options={[
              { label: "UPI (Google Pay, PhonePe, Paytm)", value: "UPI" },
              { label: "Cash", value: "Cash" },
              { label: "Credit / Debit Card", value: "Card" },
              { label: "Net Banking", value: "Net_Banking" },
              { label: "Insurance", value: "Insurance" }
            ]}
          />

          <section aria-label="Payment history" className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4">
            <h3 className="flex items-center gap-2 text-xs font-extrabold text-slate-800">
              <ReceiptText size={15} className="text-slate-500" /> Collection history
            </h3>
            {historyLoading ? (
              <p className="mt-3 flex items-center gap-2 text-xs text-slate-500"><HeartPulse size={14} className="animate-pulse" aria-hidden="true" />Loading payment history…</p>
            ) : historyError ? (
              <p role="alert" className="mt-3 text-xs text-rose-700">{historyError}</p>
            ) : paymentHistory.length ? (
              <ul className="mt-3 max-h-28 space-y-2 overflow-y-auto">
                {paymentHistory.map((payment) => (
                  <li key={payment.id} className="flex items-center justify-between gap-3 text-xs">
                    <span className="text-slate-600">
                      {new Date(payment.created_at).toLocaleString()} · {payment.payment_method}
                      {payment.collector_name ? ` · ${payment.collector_name}` : ""}
                    </span>
                    <strong className="shrink-0 text-slate-900">{CURRENCY(payment.amount)}</strong>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-2 text-xs text-slate-500">No collection history is recorded for this intake yet.</p>
            )}
          </section>

          {/* Footer Buttons */}
          <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-100">
            <Button variant="secondary" type="button" onClick={onClose}>
              Cancel
            </Button>
            <Button 
              type="submit" 
              disabled={!amount || Number(amount) <= 0 || isSubmitting}
              isLoading={isSubmitting}
              icon={<CheckCircle2 size={18} strokeWidth={2.5} />}
            >
              Confirm & Collect
            </Button>
          </div>

        </form>

      </div>
    </div>
  );
}