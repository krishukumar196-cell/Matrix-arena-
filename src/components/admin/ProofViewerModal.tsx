import { useEffect, useState } from 'react';
import { Loader2, X } from 'lucide-react';
import { fetchProofById } from '../../lib/tournamentService';
import { extractFriendlyError } from '../../lib/firebase';
import type { Proof } from '../../types/models';

interface ProofViewerModalProps {
  proofId: string | null;
  title: string;
  subtitle?: string;
  onClose: () => void;
}

export function ProofViewerModal({
  proofId,
  title,
  subtitle,
  onClose,
}: ProofViewerModalProps) {
  const [proof, setProof] = useState<Proof | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!proofId) return;
    let active = true;
    setLoading(true);
    setError(null);
    setProof(null);

    fetchProofById(proofId)
      .then((res) => {
        if (!active) return;
        if (!res) setError('Proof screenshot document was not found.');
        setProof(res);
      })
      .catch((err) => {
        if (!active) return;
        setError(extractFriendlyError(err, 'Failed to load screenshot.'));
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [proofId]);

  if (!proofId) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="proof-modal-title"
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
    >
      <div className="max-w-2xl w-full bg-[#131A2A] border border-slate-800 rounded-2xl overflow-hidden flex flex-col max-h-[90vh]">
        <div className="px-5 py-4 border-b border-slate-800 flex items-start justify-between gap-3">
          <div>
            <h2
              id="proof-modal-title"
              className="font-display text-2xl font-bold tracking-wide text-white"
            >
              {title}
            </h2>
            {subtitle && <p className="text-xs text-slate-400 mt-0.5">{subtitle}</p>}
          </div>
          <button
            type="button"
            aria-label="Close screenshot viewer"
            onClick={onClose}
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-slate-400 hover:text-white hover:bg-[#1A2338]"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto flex-1 flex items-center justify-center bg-[#0B0F19]">
          {loading ? (
            <div className="py-16 flex flex-col items-center gap-2 text-slate-400">
              <Loader2 className="w-6 h-6 text-[#FF5E1A] animate-spin" aria-hidden="true" />
              <span className="text-xs">Loading compressed screenshot from proofs...</span>
            </div>
          ) : error ? (
            <p className="text-sm text-rose-300 py-10 text-center">{error}</p>
          ) : proof ? (
            <img
              src={proof.imageDataUrl}
              alt={title}
              referrerPolicy="no-referrer"
              className="max-w-full max-h-[65vh] object-contain rounded-lg border border-slate-800"
            />
          ) : null}
        </div>
      </div>
    </div>
  );
}
