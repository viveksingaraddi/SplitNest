import React, { useState } from 'react';
import {
  QrCode,
  MailPlus,
  ReceiptIndianRupee,
  ShieldCheck,
  Bell,
  ArrowRight,
  ArrowLeft,
  X,
} from 'lucide-react';
import type { AccountRole } from '../types/splitnest';

interface TourModalProps {
  accountRole: AccountRole;
  userName: string;
  onComplete: (jumpTab?: string) => void;
}

export const TourModal: React.FC<TourModalProps> = ({ accountRole, userName, onComplete }) => {
  const isAdmin = accountRole === 'ROOM_ADMIN';
  const [stepIndex, setStepIndex] = useState(0);

  const steps = [
    {
      title: '1. Upload Your Payment QR Code',
      tab: 'profile',
      icon: QrCode,
      description:
        'Every member uploads their personal UPI or payment QR code in Profile. Whenever you buy groceries or household supplies for the flat, your QR code is automatically shown to roommates so they can scan and pay you instantly.',
      tip: 'Go to Profile anytime to upload or replace your QR image and UPI ID.',
    },
    {
      title: isAdmin ? '2. Invite Room Members' : '2. Shared Room Access',
      tab: 'room',
      icon: MailPlus,
      description: isAdmin
        ? 'From My Room, send invitations directly to each roommate’s email address or share your 8-character invite code. As soon as they sign in or register, they gain access to the shared room dashboard.'
        : 'You are connected to your shared room dashboard! You can view all roommates, check who has uploaded their Payment QR code, and see your joining history in My Room.',
      tip: isAdmin
        ? 'Only Room Admins can send/revoke invitations and manage room members.'
        : 'Keep your Payment QR code up to date so roommates can settle with you quickly.',
    },
    {
      title: '3. Log Purchases & Edit Member Shares',
      tab: 'expenses',
      icon: ReceiptIndianRupee,
      description:
        'Record groceries, vegetables, milk, rent, or utility bills using Equal, Custom, Percentage, or Exclude Member rules. Need to adjust someone’s share afterward? Open any expense and click Edit Shares to update individual amounts.',
      tip: 'Edited shares automatically check that the sum matches the total bill.',
    },
    {
      title: '4. Room Admin Share Verification',
      tab: 'expenses',
      icon: ShieldCheck,
      description: isAdmin
        ? 'As Room Admin, review every expense split in the Expenses verification queue. You can fine-tune individual member amounts and click Verify & Approve so everyone knows their exact confirmed share.'
        : 'Every split goes to your Room Admin for verification. You can clearly see whether each share is Verified by Admin or Pending Verification before making payment.',
      tip: 'Editing a share resets its status to Pending Verification for transparency.',
    },
    {
      title: '5. Mobile UPI Pay, Alerts & Paid History',
      tab: 'settlements',
      icon: Bell,
      description:
        'Check your personal bell and email notifications for new bills, share approvals, and payment confirmations. On Dashboard and Settlements, view Money You Need to Pay, open any mobile UPI app (GPay, PhonePe, Paytm, BHIM) or scan the receiver’s QR code, mark payments as paid, and track Paid History.',
      tip: 'Mark as Paid notifies the receiver, who then clicks Confirm Receipt to finalize.',
    },
  ];

  const current = steps[stepIndex];
  const Icon = current.icon;
  const isLast = stepIndex === steps.length - 1;

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-lg overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <div className="text-xs font-semibold text-slate-500">
              Welcome to SplitNest, {userName} · Step {stepIndex + 1} of {steps.length}
            </div>
            <h2 className="text-base font-bold text-slate-900 mt-0.5">Quick Feature Walkthrough</h2>
          </div>
          <button
            type="button"
            onClick={() => onComplete()}
            aria-label="Skip tour"
            className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg hover:bg-slate-100"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-4">
          <div className="flex items-start gap-3.5">
            <div className="p-3 rounded-xl bg-slate-900 text-white shrink-0">
              <Icon className="w-5 h-5" />
            </div>
            <div className="space-y-2">
              <h3 className="text-lg font-bold text-slate-900">{current.title}</h3>
              <p className="text-sm text-slate-600 leading-relaxed">{current.description}</p>
            </div>
          </div>

          <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-600">
            <span className="font-semibold text-slate-800">Tip: </span>
            {current.tip}
          </div>

          {/* Step indicators */}
          <div className="flex items-center gap-1.5 pt-1">
            {steps.map((s, idx) => (
              <button
                key={s.title}
                type="button"
                aria-label={`Jump to step ${idx + 1}`}
                onClick={() => setStepIndex(idx)}
                className={`h-1.5 flex-1 rounded-full transition-colors ${
                  idx === stepIndex ? 'bg-slate-900' : idx < stepIndex ? 'bg-emerald-600' : 'bg-slate-200'
                }`}
              />
            ))}
          </div>
        </div>

        <div className="px-6 py-4 border-t border-slate-200 bg-slate-50 flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => onComplete()}
            className="text-xs font-semibold text-slate-500 hover:text-slate-800"
          >
            Skip Tour
          </button>

          <div className="flex items-center gap-2">
            {stepIndex > 0 && (
              <button
                type="button"
                onClick={() => setStepIndex(stepIndex - 1)}
                className="px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-100 inline-flex items-center gap-1"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Back</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => onComplete(current.tab)}
              className="px-3.5 py-2 text-xs font-semibold text-slate-800 bg-white border border-slate-300 rounded-lg hover:bg-slate-100"
            >
              Open Section
            </button>
            {!isLast ? (
              <button
                type="button"
                onClick={() => setStepIndex(stepIndex + 1)}
                className="px-4 py-2 text-xs font-semibold bg-slate-900 hover:bg-slate-800 text-white rounded-lg inline-flex items-center gap-1"
              >
                <span>Next</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => onComplete()}
                className="px-4 py-2 text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg"
              >
                Finish Tour
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
