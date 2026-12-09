import { useState } from 'react';
import { collection, addDoc, serverTimestamp } from 'firebase/firestore';
import { db } from '../../lib/firebase';
import { useAuthStore } from '../../store/useAuthStore';
import { X, AlertTriangle, Send } from 'lucide-react';
import toast from 'react-hot-toast';

const REPORT_REASONS = [
  'Spam or advertising',
  'Harassment or bullying',
  'Inappropriate content',
  'Fake account or impersonation',
  'Hate speech',
  'Other'
];

export default function ReportUserModal({
  targetUser,
  onClose
}: {
  targetUser: any;
  onClose: () => void;
}) {
  const { user } = useAuthStore();
  const [selectedReason, setSelectedReason] = useState(REPORT_REASONS[0]);
  const [details, setDetails] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !targetUser) return;

    setSubmitting(true);
    const toastId = toast.loading('Submitting report...');

    try {
      await addDoc(collection(db, 'reports'), {
        reporterId: user.uid,
        reporterName: user.displayName || user.email || 'Anonymous',
        reportedUserId: targetUser.uid,
        reportedUserName: targetUser.name || 'User',
        reportedUsername: targetUser.username || '',
        reason: selectedReason,
        details: details.trim(),
        createdAt: serverTimestamp()
      });

      toast.success('Thank you. The report has been received.', { id: toastId });
      onClose();
    } catch (err: any) {
      console.error('Report submission failed:', err);
      toast.error('Failed to submit report: ' + err.message, { id: toastId });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Report @${targetUser?.username || 'User'}`}
      className="fixed inset-0 z-[75] bg-[#050814]/85 backdrop-blur-lg flex items-center justify-center p-4"
    >
      <div className="aurora-panel w-full max-w-md rounded-3xl overflow-hidden flex flex-col relative text-text animate-aurora-scale-in">
        {/* Header */}
        <div className="px-5 py-4 border-b border-white/[0.08] flex justify-between items-center bg-background-secondary/70">
          <div className="flex items-center gap-2.5 text-amber-400">
            <div className="w-8 h-8 rounded-xl bg-amber-500/15 border border-amber-500/25 flex items-center justify-center">
              <AlertTriangle size={16} />
            </div>
            <h2 className="font-display text-base font-bold text-text">
              Report @{targetUser?.username || 'User'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close report dialog"
            className="w-9 h-9 rounded-xl hover:bg-white/[0.08] text-text-secondary hover:text-text flex items-center justify-center transition-colors"
          >
            <X size={18} />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          <p className="text-xs text-text-secondary leading-relaxed">
            Your report is confidential and helps keep ChatWave safe and respectful.
          </p>

          <fieldset>
            <legend className="block text-xs font-semibold text-text-secondary mb-2">
              Reason for reporting
            </legend>
            <div className="space-y-1.5">
              {REPORT_REASONS.map((reason) => (
                <label
                  key={reason}
                  className={`flex items-center gap-3 p-2.5 rounded-xl border cursor-pointer transition-colors text-sm ${
                    selectedReason === reason
                      ? 'border-primary/60 bg-primary/12 text-text font-medium'
                      : 'border-white/[0.08] bg-surface/50 hover:border-white/20 text-text-secondary'
                  }`}
                >
                  <input
                    type="radio"
                    name="reportReason"
                    value={reason}
                    checked={selectedReason === reason}
                    onChange={() => setSelectedReason(reason)}
                    className="accent-primary"
                  />
                  <span>{reason}</span>
                </label>
              ))}
            </div>
          </fieldset>

          <div>
            <label
              htmlFor="report-details"
              className="block text-xs font-semibold text-text-secondary mb-1.5"
            >
              Additional details (Optional)
            </label>
            <textarea
              id="report-details"
              value={details}
              onChange={(e) => setDetails(e.target.value)}
              maxLength={300}
              rows={3}
              placeholder="Provide any additional context or details..."
              className="aurora-input w-full px-3.5 py-2.5 text-sm resize-none"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full mt-2 min-h-[44px] py-3 bg-red-600 hover:bg-red-500 text-white font-semibold rounded-xl flex items-center justify-center gap-2 active:scale-95 transition-all text-sm disabled:opacity-50"
          >
            <Send size={16} />
            Submit Report
          </button>
        </form>
      </div>
    </div>
  );
}
